import { SkillRegistry } from "../cards/skill_registry";
import { EventRuleRegistry } from "../events/event_rule_registry";
import { SanitizedGameState, SanitizedPlayerState } from "../state/fog_of_war";
import { EngineCard } from "../types/cards";
import { evaluateKeepValue } from "./bot_card_evaluator";
import {
  getDrawCheckFlipCount,
  getPlayerById,
  getStandardBangMissedRequired,
  isEquipmentEffective,
  isImmuneToCard,
} from "./bot_state_utils";
import { computeHostility } from "./bot_target_scorer";
import { BotDecisionContext, VirtualPlayerSnapshot, VirtualTurnState } from "./bot_types";

export interface AttackOutcomeEstimate {
  pBlock: number;
  pHit: number;
  pZero: number;
  pRescue: number;
  pKill: number;
  deltaHand: number;
  deltaGreenDef: number;
  expectedNewHp: number;
  expectedNewHand: number;
  expectedNewGreenDef: number;
  gringoRiskCost: number;
}

export interface DuelOutcomeEstimate {
  pHit: number;
  pSelfDmg: number;
  pZero: number;
  pRescue: number;
  pKill: number;
  deltaHand: number;
  expectedBotBangsSpent: number;
  expectedNewHp: number;
  expectedNewHand: number;
}

// Compute binomial coefficient n choose k
function binom(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  const r = Math.min(k, n - k);
  let res = 1;
  for (let i = 1; i <= r; i++) {
    res = (res * (n - r + i)) / i;
  }
  return res;
}

// Compute Binomial(n, q) probability P(X >= req)
export function probAtLeast(n: number, q: number, req: number): number {
  if (req <= 0) return 1;
  if (req > n || n <= 0) return 0;
  const clampedQ = Math.max(0, Math.min(1, q));
  let cdfLess = 0;
  for (let j = 0; j < req; j++) {
    cdfLess += binom(n, j) * Math.pow(clampedQ, j) * Math.pow(1 - clampedQ, n - j);
  }
  return Math.max(0, Math.min(1, 1 - cdfLess));
}

// Resolve draw-check heart probability
export function computeHeartProbability(ctx: BotDecisionContext): number {
  const raw = ctx.heartProbability;
  if (raw === 0 || raw === 1) return raw;
  const base = typeof raw === "number" ? raw : 0.25;
  return Math.max(0.15, Math.min(0.38, base));
}

// Resolve defense card match rate per hand card
export function getDefenseRatePerCard(
  target: SanitizedPlayerState,
  needType: "MISSED" | "BANG",
  snapshot: SanitizedGameState
): number {
  const defs = SkillRegistry.getActiveDefinitions(target, snapshot);
  if (needType === "MISSED") {
    if (defs.some((d) => d.substitution?.allowAnyHandAsMissed)) return 0.92;
    if (defs.some((d) => d.substitution?.allowBangAsMissed)) return 0.48;
    return 0.26;
  }
  if (defs.some((d) => d.substitution?.allowMissedAsBang)) return 0.48;
  return 0.28;
}

// Marginal HP utility curve
export function getHpMarginalGain(currentHp: number): number {
  if (currentHp <= 1) return 118;
  if (currentHp === 2) return 82;
  if (currentHp === 3) return 40;
  return 22;
}

// Sum multi-point heal utility up to maxHp
export function computeHealUtility(
  currentHp: number,
  maxHp: number,
  healAmount: number
): number {
  const actual = Math.min(Math.max(0, maxHp - currentHp), Math.max(0, healAmount));
  let sum = 0;
  for (let i = 0; i < actual; i++) {
    sum += getHpMarginalGain(currentHp + i);
  }
  return sum;
}

// Estimate attack hit, defense drain, and kill probability
export function estimateSingleAttackOutcome(params: {
  ctx: BotDecisionContext;
  target: SanitizedPlayerState;
  vTarget: VirtualPlayerSnapshot;
  allowBarrel: boolean;
  allowGreenDef: boolean;
  needType: "MISSED" | "BANG";
  isStandardBang: boolean;
  isSniperCombo?: boolean;
  sourceCard?: EngineCard;
  remainingHandAfterAction: EngineCard[];
}): AttackOutcomeEstimate {
  const {
    ctx,
    target,
    vTarget,
    allowBarrel,
    allowGreenDef,
    needType,
    isStandardBang,
    isSniperCombo = false,
    sourceCard,
    remainingHandAfterAction,
  } = params;

  const { snapshot, me } = ctx;
  const livingCount = ctx.alivePlayers.filter((p) => !p.isGhost && p.hp > 0).length;

  if (sourceCard && isImmuneToCard(target, sourceCard, me, snapshot)) {
    return {
      pBlock: 1,
      pHit: 0,
      pZero: 0,
      pRescue: 0,
      pKill: 0,
      deltaHand: 0,
      deltaGreenDef: 0,
      expectedNewHp: vTarget.hp,
      expectedNewHand: vTarget.handCount,
      expectedNewGreenDef: vTarget.readyGreenDefenseCount,
      gringoRiskCost: 0,
    };
  }

  const turnPlayer = getPlayerById(snapshot, snapshot.turnPlayerId);
  const equipEff = isEquipmentEffective(target, turnPlayer, snapshot);
  const targetDefs = SkillRegistry.getActiveDefinitions(target, snapshot);

  const kRequired = isSniperCombo
    ? 2
    : isStandardBang
    ? getStandardBangMissedRequired(me, snapshot)
    : 1;

  const pHeart = computeHeartProbability(ctx);
  const flips = getDrawCheckFlipCount(target, snapshot);
  const pCheck = 1 - Math.pow(1 - pHeart, flips);

  const hasEquippedBarrel = vTarget.hasBarrel && equipEff;
  const hasInnateBarrel = targetDefs.some((d) => Boolean(d.passive?.innateBarrel));
  const barrelSources = allowBarrel
    ? (hasEquippedBarrel ? 1 : 0) + (hasInnateBarrel ? 1 : 0)
    : 0;

  const greenCount = allowGreenDef && equipEff ? Math.floor(vTarget.readyGreenDefenseCount) : 0;
  const handCountInt = Math.max(0, Math.floor(vTarget.handCount));
  const qRate = getDefenseRatePerCard(target, needType, snapshot);

  let pBlock = 0;
  if (barrelSources === 0) {
    pBlock = probAtLeast(handCountInt, qRate, Math.max(0, kRequired - greenCount));
  } else {
    for (let r = 0; r <= barrelSources; r++) {
      const pBarrelSuccess =
        binom(barrelSources, r) *
        Math.pow(pCheck, r) *
        Math.pow(1 - pCheck, barrelSources - r);
      const handNeed = Math.max(0, kRequired - r - greenCount);
      pBlock += pBarrelSuccess * probAtLeast(handCountInt, qRate, handNeed);
    }
  }
  pBlock = Math.max(0, Math.min(1, pBlock));
  const pHit = 1 - pBlock;

  const muBarrel = barrelSources * pCheck;
  const deltaGreenDef = Math.min(greenCount, Math.max(0, kRequired - muBarrel));
  const deltaHand = pBlock * Math.max(0, kRequired - muBarrel - deltaGreenDef);

  let reactiveDraw = 0;
  if (targetDefs.some((d) => (d.triggers?.onDamageDrawPerHp ?? 0) > 0)) {
    reactiveDraw += pHit;
  }
  if (targetDefs.some((d) => (d.triggers?.onOutOfTurnHandCardDeferredDraw ?? 0) > 0)) {
    reactiveDraw += deltaHand;
  }

  const expectedNewHp = Math.max(0, vTarget.hp - pHit);
  const expectedNewGreenDef = Math.max(0, vTarget.readyGreenDefenseCount - deltaGreenDef);
  const expectedNewHand = Math.max(0, vTarget.handCount - deltaHand) + reactiveDraw;

  let pZero = 0;
  if (expectedNewHp < vTarget.hp && vTarget.hp <= 1.35) {
    pZero = vTarget.hp <= 1.0 ? pHit : (pHit * Math.max(0, 1.35 - vTarget.hp)) / 0.35;
  }

  const pRescue = computeSelfRescueProbability(
    target,
    expectedNewHand,
    livingCount,
    snapshot
  );
  const pKill = pZero * (1 - pRescue);

  let gringoRiskCost = 0;
  if (
    pKill < 0.6 &&
    remainingHandAfterAction.length > 0 &&
    targetDefs.some((d) => (d.triggers?.onDamageStealAttackerPerHp ?? 0) > 0)
  ) {
    const meanKeep =
      remainingHandAfterAction.reduce((sum, c) => sum + evaluateKeepValue(c, ctx), 0) /
      remainingHandAfterAction.length;
    gringoRiskCost = pHit * meanKeep;
  }

  return {
    pBlock,
    pHit,
    pZero,
    pRescue,
    pKill,
    deltaHand,
    deltaGreenDef,
    expectedNewHp,
    expectedNewHand,
    expectedNewGreenDef,
    gringoRiskCost,
  };
}

// Estimate Duel hit, self-damage risk, and BANG! drain
export function estimateDuelOutcome(
  ctx: BotDecisionContext,
  target: SanitizedPlayerState,
  vTarget: VirtualPlayerSnapshot,
  botBangsRemaining: number,
  sourceCard: EngineCard
): DuelOutcomeEstimate {
  const { snapshot, me } = ctx;
  const livingCount = ctx.alivePlayers.filter((p) => !p.isGhost && p.hp > 0).length;

  if (isImmuneToCard(target, sourceCard, me, snapshot)) {
    return {
      pHit: 0,
      pSelfDmg: 0,
      pZero: 0,
      pRescue: 0,
      pKill: 0,
      deltaHand: 0,
      expectedBotBangsSpent: 0,
      expectedNewHp: vTarget.hp,
      expectedNewHand: vTarget.handCount,
    };
  }

  const handInt = Math.max(0, Math.floor(vTarget.handCount));
  const qBang = getDefenseRatePerCard(target, "BANG", snapshot);
  const maxOppWins = Math.min(handInt, Math.max(0, botBangsRemaining));

  let pHit = 0;
  for (let j = 0; j <= maxOppWins; j++) {
    pHit += binom(handInt, j) * Math.pow(qBang, j) * Math.pow(1 - qBang, handInt - j);
  }
  pHit = Math.max(0, Math.min(1, pHit));
  const pSelfDmg = 1 - pHit;

  const expectedOppBangs = handInt * qBang;
  const expectedBotBangsSpent = Math.min(botBangsRemaining, expectedOppBangs);
  const deltaHand = Math.min(vTarget.handCount, expectedOppBangs);

  const targetDefs = SkillRegistry.getActiveDefinitions(target, snapshot);
  let reactiveDraw = 0;
  if (targetDefs.some((d) => (d.triggers?.onDamageDrawPerHp ?? 0) > 0)) {
    reactiveDraw += pHit;
  }
  if (targetDefs.some((d) => (d.triggers?.onOutOfTurnHandCardDeferredDraw ?? 0) > 0)) {
    reactiveDraw += deltaHand;
  }

  const expectedNewHp = Math.max(0, vTarget.hp - pHit);
  const expectedNewHand = Math.max(0, vTarget.handCount - deltaHand) + reactiveDraw;

  let pZero = 0;
  if (expectedNewHp < vTarget.hp && vTarget.hp <= 1.35) {
    pZero = vTarget.hp <= 1.0 ? pHit : (pHit * Math.max(0, 1.35 - vTarget.hp)) / 0.35;
  }
  const pRescue = computeSelfRescueProbability(
    target,
    expectedNewHand,
    livingCount,
    snapshot
  );
  const pKill = pZero * (1 - pRescue);

  return {
    pHit,
    pSelfDmg,
    pZero,
    pRescue,
    pKill,
    deltaHand,
    expectedBotBangsSpent,
    expectedNewHp,
    expectedNewHand,
  };
}

// Compute self-rescue probability from 0 HP
export function computeSelfRescueProbability(
  target: SanitizedPlayerState,
  expectedHandAfter: number,
  livingCount: number,
  snapshot: SanitizedGameState
): number {
  if (target.isGhost) return 0;
  const intHand = Math.max(0, Math.floor(expectedHandAfter));
  if (
    SkillRegistry.getActiveDefinitions(target, snapshot).some(
      (d) => d.activeSkill?.code === "SID_KETCHUM_HEAL"
    ) &&
    intHand >= 2
  ) {
    return 0.85;
  }
  if (EventRuleRegistry.disablesBeerRescue(snapshot) || livingCount <= 2) {
    return 0;
  }
  return 1 - Math.pow(1 - 0.11, intHand);
}

// Compute incoming threat index before Chuck Wengam sacrifice
export function computeNextTurnThreat(
  ctx: BotDecisionContext,
  vState: VirtualTurnState,
  calcDistToMe: (attacker: SanitizedPlayerState, vAttacker: VirtualPlayerSnapshot) => number
): number {
  let dThreat = 0;
  for (const enemy of ctx.alivePlayers) {
    if (enemy.id === ctx.botId) continue;
    const vEnemy = vState.virtualTargets.get(enemy.id);
    if (!vEnemy) continue;
    if (computeHostility(enemy, ctx) <= 25) continue;
    const dist = calcDistToMe(enemy, vEnemy);
    if (dist <= vEnemy.weaponRange) {
      dThreat += 0.55 + 0.15 * Math.min(4, Math.max(0, vEnemy.handCount));
    }
  }
  return dThreat;
}
