import { CardRegistry } from "../cards/card_registry";
import { SkillRegistry } from "../cards/skill_registry";
import { EventRuleRegistry } from "../events/event_rule_registry";
import { SanitizedPlayerState } from "../state/fog_of_war";
import { PlayerCommand } from "../types/actions";
import { EngineCard } from "../types/cards";
import { evaluateBlueCardForJose, evaluateInPlayCardValue, evaluateKeepValue } from "./bot_card_evaluator";
import {
  computeHealUtility,
  computeNextTurnThreat,
  estimateDuelOutcome,
  estimateSingleAttackOutcome,
  getHpMarginalGain,
} from "./bot_combat_math";
import {
  buildCommandSignature,
  calculateDistance,
  canUseBeerHeal,
  getAlivePlayers,
  getAllInPlayCards,
  getBangLimit,
  getBeerHealAmount,
  getEffectiveSuit,
  getEquippedBlueCards,
  getLivingContenders,
  getPlayerById,
  getWeaponRange,
  hasSkill,
  isCardBlockedByEvent,
  isEquipmentEffective,
  isImmuneToCard,
} from "./bot_state_utils";
import {
  computeHostility,
  computeThreat,
  estimateLivingRoleCount,
  scoreJailTarget,
} from "./bot_target_scorer";
import {
  BotDecisionContext,
  VirtualPlayerSnapshot,
  VirtualTurnState,
} from "./bot_types";

export interface PlannedActionCandidate {
  command: PlayerCommand;
  signature: string;
  reason: string;
  cardName?: string;
  stepReward: number;
  hitProb?: number;
  killProb?: number;
  stopExpanding: boolean;
  transition: (state: VirtualTurnState) => VirtualTurnState;
}

const DECK_MEAN_KEEP = 54;
const DRAW_INFO_BONUS = 14;

function norm(name: string): string {
  const u = (name || "").trim().toUpperCase();
  return u === "BINOCULARS" ? "BINOCULAR" : u;
}

// Create initial VirtualTurnState from sanitized snapshot
export function createRootVirtualState(ctx: BotDecisionContext): VirtualTurnState {
  const { snapshot, me, hand, turnMemory } = ctx;
  const turnPlayer = getPlayerById(snapshot, snapshot.turnPlayerId);
  const myEquipEff = isEquipmentEffective(me, turnPlayer, snapshot);
  const eqCards = getEquippedBlueCards(me);

  let offBonus = 0;
  if (myEquipEff) {
    if (eqCards.some((c) => norm(c.name) === "SCOPE")) offBonus += 1;
    if (eqCards.some((c) => norm(c.name) === "BINOCULAR")) offBonus += 1;
  }

  const myInPlayNames = new Set<string>();
  const myEquipIds = new Set<string>();
  for (const c of eqCards) {
    myInPlayNames.add(norm(c.name));
    myEquipIds.add(c.id);
  }
  for (const g of me.greenCards || []) {
    myInPlayNames.add(norm(g.card.name));
    myEquipIds.add(g.card.id);
  }

  const myEndTurnGreenDefCount = myEquipEff
    ? (me.greenCards || []).filter((g) => CardRegistry.isGreenDefenseCard(g.card)).length
    : 0;

  const virtualTargets = new Map<string, VirtualPlayerSnapshot>();
  const jailedTargetIds = new Set<string>();

  for (const p of ctx.alivePlayers) {
    const pEq = getEquippedBlueCards(p);
    const pEff = isEquipmentEffective(p, turnPlayer, snapshot);
    let pHorseDef = 0;
    let pHorseOff = 0;
    if (pEff) {
      if (pEq.some((c) => norm(c.name) === "MUSTANG")) pHorseDef += 1;
      if (pEq.some((c) => norm(c.name) === "HIDEOUT")) pHorseDef += 1;
      if (pEq.some((c) => norm(c.name) === "SCOPE")) pHorseOff += 1;
      if (pEq.some((c) => norm(c.name) === "BINOCULAR")) pHorseOff += 1;
    }
    const pJailed = (p.judgements || []).some(
      (j) => j.type === "JAIL" || norm(j.card.name) === "JAIL"
    );
    if (pJailed) jailedTargetIds.add(p.id);

    virtualTargets.set(p.id, {
      hp: p.hp,
      maxHp: p.maxHp,
      handCount: p.handCount,
      weaponRange: getWeaponRange(snapshot, p),
      hasVolcanic: pEff && norm(p.equipments?.weapon?.name || "") === "VOLCANIC",
      hasBarrel: pEff && Boolean(p.equipments?.barrel),
      horseDefBonus: pHorseDef,
      horseOffBonus: pHorseOff,
      readyGreenDefenseCount: pEff
        ? (p.greenCards || []).filter((g) => !g.isDelay && CardRegistry.isGreenDefenseCard(g.card)).length
        : 0,
      inPlayCount: getAllInPlayCards(p).length,
      hasJail: pJailed,
    });
  }

  return {
    hand: [...hand],
    virtualHandCount: hand.length,
    hp: me.hp,
    bangUsed: snapshot.bangCountThisTurn,
    bangLimit: getBangLimit(snapshot, me),
    docHolydayUsed: turnMemory.docHolydayUsed,
    joseDelgadoUsed: turnMemory.joseDelgadoUsed,
    chuckUsed: 0,
    playedGreenIds: new Set<string>(),
    equippedWeaponRange: getWeaponRange(snapshot, me),
    equippedHasVolcanic: norm(me.equipments?.weapon?.name || "") === "VOLCANIC",
    equippedHasBarrel: myEquipEff && Boolean(me.equipments?.barrel),
    offenseDistBonus: offBonus,
    myEndTurnGreenDefCount,
    myEquipIds,
    myInPlayNames,
    virtualTargets,
    jailedTargetIds,
    removedTargetCardIds: new Set<string>(),
    forcedSatisfied: !me.forcedPlayCardId,
    didStripTarget: false,
    stopExpanding: false,
    pendingLethalDamage: new Map<string, number>(),
  };
}

// Compute distance using virtual equipment modifiers
export function calculateVirtualDistance(
  ctx: BotDecisionContext,
  vState: VirtualTurnState,
  fromPlayer: SanitizedPlayerState,
  toPlayer: SanitizedPlayerState
): number {
  if (fromPlayer.id === toPlayer.id) return 0;
  const { snapshot, botId } = ctx;
  const alive = getAlivePlayers(snapshot, true);
  const fromIdx = alive.findIndex((p) => p.id === fromPlayer.id);
  const toIdx = alive.findIndex((p) => p.id === toPlayer.id);
  if (fromIdx === -1 || toIdx === -1) return Infinity;

  const isAmbush = EventRuleRegistry.usesAmbushDistance(snapshot);
  const count = alive.length;
  const diff = Math.abs(fromIdx - toIdx);
  const baseDistance = isAmbush ? 1 : Math.min(diff, count - diff);

  let defMod = 0;
  const vTo = vState.virtualTargets.get(toPlayer.id);
  defMod += vTo?.horseDefBonus ?? 0;
  if (!isAmbush) {
    for (const def of SkillRegistry.getActiveDefinitions(toPlayer, snapshot)) {
      defMod += def.passive?.defenseDistanceBonus ?? 0;
    }
  }

  let offMod = 0;
  if (fromPlayer.id === botId) {
    offMod += vState.offenseDistBonus;
  } else {
    offMod += vState.virtualTargets.get(fromPlayer.id)?.horseOffBonus ?? 0;
  }
  if (!isAmbush) {
    for (const def of SkillRegistry.getActiveDefinitions(fromPlayer, snapshot)) {
      offMod -= def.passive?.offenseDistanceBonus ?? 0;
    }
  }

  return Math.max(1, baseDistance + defMod - offMod);
}

// Collect all legal planned candidates for beam search
export function collectPlannedCandidates(
  ctx: BotDecisionContext,
  vState: VirtualTurnState,
  isRoot: boolean
): PlannedActionCandidate[] {
  const out: PlannedActionCandidate[] = [];
  collectReadyGreenPlanned(ctx, vState, out);
  collectHandPlanned(ctx, vState, out);
  collectSkillPlanned(ctx, vState, out);

  if (isRoot) {
    return out.filter((c) => !ctx.turnMemory.rejectedSignatures.has(c.signature));
  }
  return out;
}

function cloneVirtualState(s: VirtualTurnState): VirtualTurnState {
  const virtualTargets = new Map<string, VirtualPlayerSnapshot>();
  for (const [k, v] of s.virtualTargets.entries()) {
    virtualTargets.set(k, { ...v });
  }
  return {
    ...s,
    hand: [...s.hand],
    playedGreenIds: new Set(s.playedGreenIds),
    myEquipIds: new Set(s.myEquipIds),
    myInPlayNames: new Set(s.myInPlayNames),
    virtualTargets,
    jailedTargetIds: new Set(s.jailedTargetIds),
    removedTargetCardIds: new Set(s.removedTargetCardIds),
    pendingLethalDamage: new Map(s.pendingLethalDamage),
  };
}

function computeOpportunityCost(
  ctx: BotDecisionContext,
  mainCard: EngineCard | undefined,
  extraDiscards: EngineCard[],
  isDefenseSub: boolean,
  virtualHp: number,
  extraFactor: number = 0.65
): number {
  let cost = 0;
  const effExtraFactor = ctx.me.isGhost ? 0.05 : extraFactor;
  if (mainCard) {
    const lambda = ctx.me.isGhost ? 0 : isDefenseSub && virtualHp <= 2 ? 0.38 : 0.18;
    cost += lambda * evaluateKeepValue(mainCard, ctx);
  }
  for (const c of extraDiscards) {
    cost += effExtraFactor * evaluateKeepValue(c, ctx);
  }
  return cost;
}

function computeSafetyLock(
  ctx: BotDecisionContext,
  vState: VirtualTurnState,
  target: SanitizedPlayerState,
  vTarget: VirtualPlayerSnapshot,
  pZero: number,
  isAoe: boolean
): { lockPenalty: number; outlawBountyOverride: boolean } {
  const contenders = getLivingContenders(ctx.snapshot);
  const estOutlaws = estimateLivingRoleCount(ctx, "outlaw");
  const b = ctx.beliefs.get(target.id) ?? { deputy: 0.25, outlaw: 0.5, renegade: 0.25 };
  const pDeputy = target.role === "deputy" ? 1 : target.role === "UNKNOWN" ? b.deputy : 0;
  const pOutlaw = target.role === "outlaw" ? 1 : target.role === "UNKNOWN" ? b.outlaw : 0;

  let lockPenalty = 0;

  if (ctx.myRole === "deputy" && isAoe && target.isSheriff && vTarget.hp <= 1.05) {
    lockPenalty = Math.max(lockPenalty, 220);
  }

  if (ctx.myRole === "sheriff" && pZero > 0 && pDeputy >= 0.28) {
    lockPenalty = Math.max(lockPenalty, 180);
  }

  if (ctx.myRole === "renegade" && target.isSheriff && contenders.length >= 3 && estOutlaws > 0.25) {
    if (vTarget.hp <= 1.1) {
      lockPenalty = Math.max(lockPenalty, 300);
    } else if (vTarget.hp <= 2.1 && estOutlaws >= 0.8) {
      lockPenalty = Math.max(lockPenalty, 150);
    }
  }

  if (ctx.snapshot.is3PlayerVariant && contenders.length === 3 && pZero > 0) {
    const quarry = ctx.myRole === "deputy" ? "renegade" : ctx.myRole === "renegade" ? "outlaw" : "deputy";
    if (target.role !== quarry) {
      const qPlayer = contenders.find((p) => p.role === quarry);
      const qHp = qPlayer ? vState.virtualTargets.get(qPlayer.id)?.hp ?? qPlayer.hp : 2;
      if (qHp >= 2) {
        lockPenalty = Math.max(lockPenalty, 160);
      }
    }
  }

  let outlawBountyOverride = false;
  if (ctx.myRole === "outlaw" && !target.isSheriff && pOutlaw >= 0.5 && pZero > 0.35) {
    const sheriff = getPlayerById(ctx.snapshot, ctx.snapshot.sheriffId);
    const vSheriff = sheriff ? vState.virtualTargets.get(sheriff.id) : undefined;
    const sheriffHp = vSheriff?.hp ?? sheriff?.hp ?? 4;
    if (sheriff && !sheriff.isDead && sheriffHp <= 2 && vTarget.handCount <= 1 && !vTarget.hasBarrel) {
      outlawBountyOverride = true;
    }
  }

  return { lockPenalty, outlawBountyOverride };
}

function getHeroKillBonus(ctx: BotDecisionContext, vHp: number): number {
  let b = 0;
  for (const def of SkillRegistry.getActiveDefinitions(ctx.me, ctx.snapshot)) {
    if (def.triggers?.onEliminationTakeAllCards) b += 24;
    if ((def.triggers?.onEliminationHeal ?? 0) > 0 && vHp < ctx.me.maxHp) b += 18;
    if ((def.triggers?.onEliminationDraw ?? 0) > 0) b += 16;
  }
  return b;
}

function getTargetMaxThreat(ctx: BotDecisionContext): number {
  const contenders = getLivingContenders(ctx.snapshot);
  return Math.max(1, ...contenders.map((p) => computeThreat(p, ctx.snapshot)));
}

function scoreSingleTargetAttackCandidate(params: {
  ctx: BotDecisionContext;
  vState: VirtualTurnState;
  target: SanitizedPlayerState;
  command: PlayerCommand;
  reason: string;
  cardName: string;
  mainCard?: EngineCard;
  extraDiscards: EngineCard[];
  consumesBangSlot: boolean;
  isStandardBang: boolean;
  isSniperCombo?: boolean;
  isDefenseSub?: boolean;
  allowBarrel: boolean;
  allowGreenDef: boolean;
  extraDrawOnResolve?: number;
  markGreenUsedId?: string;
  markDocHolyday?: boolean;
}): PlannedActionCandidate | null {
  const {
    ctx,
    vState,
    target,
    command,
    reason,
    cardName,
    mainCard,
    extraDiscards,
    consumesBangSlot,
    isStandardBang,
    isSniperCombo = false,
    isDefenseSub = false,
    allowBarrel,
    allowGreenDef,
    extraDrawOnResolve = 0,
    markGreenUsedId,
    markDocHolyday = false,
  } = params;

  const vTarget = vState.virtualTargets.get(target.id);
  if (!vTarget || (!target.isGhost && vTarget.hp <= 0.05)) return null;

  const removedIds = new Set<string>(extraDiscards.map((c) => c.id));
  if (mainCard) removedIds.add(mainCard.id);
  const remainingHand = vState.hand.filter((c) => !removedIds.has(c.id));

  const outcome = estimateSingleAttackOutcome({
    ctx,
    target,
    vTarget,
    allowBarrel,
    allowGreenDef,
    needType: "MISSED",
    isStandardBang,
    isSniperCombo,
    sourceCard: mainCard,
    remainingHandAfterAction: remainingHand,
  });

  if (outcome.pHit <= 0.001) return null;

  const hostility = computeHostility(target, ctx);
  const { lockPenalty, outlawBountyOverride } = computeSafetyLock(
    ctx,
    vState,
    target,
    vTarget,
    outcome.pZero,
    false
  );
  if (lockPenalty >= 150) return null;

  const effHostility = outlawBountyOverride ? 45 : hostility;
  if (effHostility <= 0 && !outlawBountyOverride) return null;

  const maxThreat = getTargetMaxThreat(ctx);
  const threatNorm = computeThreat(target, ctx.snapshot) / maxThreat;

  const b = ctx.beliefs.get(target.id) ?? { deputy: 0.25, outlaw: 0.5, renegade: 0.25 };
  const pOutlaw = target.role === "outlaw" ? 1 : target.role === "UNKNOWN" ? b.outlaw : 0;

  let bKill = 0;
  if (effHostility >= 45) {
    bKill = outcome.pKill * (48 + 28 * pOutlaw + getHeroKillBonus(ctx, vState.hp));
    if (outlawBountyOverride) bKill += outcome.pKill * 35;
  }

  const drainValue =
    0.14 *
    Math.max(0, effHostility) *
    (outcome.deltaHand + 1.2 * outcome.deltaGreenDef);
  const drawBonus = extraDrawOnResolve > 0 ? outcome.pHit * 18 : 0;
  const cCard = computeOpportunityCost(ctx, mainCard, extraDiscards, isDefenseSub, vState.hp);

  const stepReward =
    outcome.pHit * (effHostility * (0.6 + 0.4 * threatNorm)) +
    bKill +
    drainValue +
    drawBonus -
    cCard -
    lockPenalty -
    outcome.gringoRiskCost;

  const forcedId = ctx.me.forcedPlayCardId;

  return {
    command,
    signature: buildCommandSignature(command),
    reason,
    cardName,
    stepReward,
    hitProb: outcome.pHit,
    killProb: outcome.pKill,
    stopExpanding: extraDrawOnResolve > 0,
    transition: (s) => {
      const next = cloneVirtualState(s);
      next.hand = next.hand.filter((c) => !removedIds.has(c.id));
      next.virtualHandCount = Math.max(0, next.virtualHandCount - removedIds.size);
      if (consumesBangSlot) next.bangUsed += 1;
      if (markGreenUsedId) next.playedGreenIds.add(markGreenUsedId);
      if (markDocHolyday) next.docHolydayUsed += 1;
      if (forcedId && mainCard?.id === forcedId) next.forcedSatisfied = true;
      const vt = next.virtualTargets.get(target.id);
      if (vt) {
        vt.hp = outcome.expectedNewHp;
        vt.handCount = outcome.expectedNewHand;
        vt.readyGreenDefenseCount = outcome.expectedNewGreenDef;
      }
      if (extraDrawOnResolve > 0) next.stopExpanding = true;
      return next;
    },
  };
}

function collectReadyGreenPlanned(
  ctx: BotDecisionContext,
  vState: VirtualTurnState,
  out: PlannedActionCandidate[]
): void {
  const { snapshot, me, botId } = ctx;
  const turnPlayer = getPlayerById(snapshot, snapshot.turnPlayerId);
  if (!isEquipmentEffective(me, turnPlayer, snapshot)) return;

  for (const entry of me.greenCards || []) {
    if (entry.isDelay || vState.playedGreenIds.has(entry.id)) continue;
    if (!CardRegistry.isGreenActiveCard(entry.card)) continue;
    const name = norm(entry.card.name);

    if (name === "PONY EXPRESS") {
      const cmd: PlayerCommand = { playerId: botId, type: "ACTIVATE_GREEN_CARD", greenCardId: entry.id };
      out.push({
        command: cmd,
        signature: buildCommandSignature(cmd),
        reason: "pony_express",
        cardName: name,
        stepReward: 3 * DECK_MEAN_KEEP + DRAW_INFO_BONUS,
        stopExpanding: true,
        transition: (s) => {
          const next = cloneVirtualState(s);
          next.playedGreenIds.add(entry.id);
          next.virtualHandCount += 3;
          next.stopExpanding = true;
          return next;
        },
      });
      continue;
    }

    if (name === "CANTEEN") {
      if (vState.hp < me.maxHp && !me.isGhost) {
        const reward = getHpMarginalGain(vState.hp);
        const cmd: PlayerCommand = { playerId: botId, type: "ACTIVATE_GREEN_CARD", greenCardId: entry.id };
        out.push({
          command: cmd,
          signature: buildCommandSignature(cmd),
          reason: "canteen_heal",
          cardName: name,
          stepReward: reward,
          stopExpanding: false,
          transition: (s) => {
            const next = cloneVirtualState(s);
            next.playedGreenIds.add(entry.id);
            next.hp = Math.min(me.maxHp, next.hp + 1);
            return next;
          },
        });
      }
      continue;
    }

    if (name === "HOWITZER") {
      const cand = scoreAoePlanned(entry.card, ctx, vState, {
        playerId: botId,
        type: "ACTIVATE_GREEN_CARD",
        greenCardId: entry.id,
      }, "howitzer_aoe", undefined, entry.id);
      if (cand) out.push(cand);
      continue;
    }

    if (name === "CAN CAN" || name === "CONESTOGA") {
      collectManipulationTargetCandidates({
        ctx,
        vState,
        sourceCard: entry.card,
        cardName: name,
        isSteal: name === "CONESTOGA",
        extraDiscard: undefined,
        commandFactory: (targetId, area, targetCardId) => ({
          playerId: botId,
          type: "ACTIVATE_GREEN_CARD",
          greenCardId: entry.id,
          targetPlayerId: targetId,
          targetArea: area,
          targetCardId,
        }),
        greenEntryId: entry.id,
        out,
      });
      continue;
    }

    const def = CardRegistry.get(entry.card);
    const distRule = def?.targeting.distance ?? "NONE";
    const range = vState.equippedWeaponRange;

    for (const target of ctx.alivePlayers) {
      if (target.id === botId) continue;
      const dist = calculateVirtualDistance(ctx, vState, me, target);
      if (distRule === "EXACT_1" && dist !== 1) continue;
      if (distRule === "WEAPON_RANGE" && dist > range) continue;

      const cand = scoreSingleTargetAttackCandidate({
        ctx,
        vState,
        target,
        command: {
          playerId: botId,
          type: "ACTIVATE_GREEN_CARD",
          greenCardId: entry.id,
          targetPlayerId: target.id,
        },
        reason: `green_attack_${name.toLowerCase()}`,
        cardName: name,
        mainCard: entry.card,
        extraDiscards: [],
        consumesBangSlot: false,
        isStandardBang: false,
        allowBarrel: true,
        allowGreenDef: true,
        extraDrawOnResolve: name === "DERRINGER" ? 1 : 0,
        markGreenUsedId: entry.id,
      });
      if (cand) out.push(cand);
    }
  }
}

function collectHandPlanned(
  ctx: BotDecisionContext,
  vState: VirtualTurnState,
  out: PlannedActionCandidate[]
): void {
  const { snapshot, me, botId } = ctx;
  const canBang = vState.bangUsed < vState.bangLimit;
  const isCalamity = hasSkill(me, "Calamity Janet", snapshot);
  const range = vState.equippedWeaponRange;
  const forcedId = me.forcedPlayCardId;

  for (const card of vState.hand) {
    if (isCardBlockedByEvent(snapshot, me, card)) continue;

    const name = norm(card.name);
    const isBangSub = name === "MISSED!" && isCalamity;
    const def = isBangSub ? CardRegistry.get("BANG!") : CardRegistry.get(card);
    if (!def) continue;
    if (def.zone === "REACTION_ONLY" && !isBangSub) continue;

    if (name === "WELLS FARGO" || name === "STAGECOACH") {
      const nDraw = name === "WELLS FARGO" ? 3 : 2;
      const cCost = computeOpportunityCost(ctx, card, [], false, vState.hp);
      const cmd: PlayerCommand = { playerId: botId, type: "PLAY_CARD", cardId: card.id };
      out.push({
        command: cmd,
        signature: buildCommandSignature(cmd),
        reason: `draw_${name}`,
        cardName: name,
        stepReward: nDraw * DECK_MEAN_KEEP + DRAW_INFO_BONUS - cCost,
        stopExpanding: true,
        transition: (s) => {
          const next = cloneVirtualState(s);
          next.hand = next.hand.filter((c) => c.id !== card.id);
          next.virtualHandCount += nDraw - 1;
          if (forcedId === card.id) next.forcedSatisfied = true;
          next.stopExpanding = true;
          return next;
        },
      });
      continue;
    }

    if (name === "GENERAL STORE") {
      const cCost = computeOpportunityCost(ctx, card, [], false, vState.hp);
      const lowHandBonus = vState.hand.length <= 2 ? 18 : 0;
      const cmd: PlayerCommand = { playerId: botId, type: "PLAY_CARD", cardId: card.id };
      out.push({
        command: cmd,
        signature: buildCommandSignature(cmd),
        reason: "general_store",
        cardName: name,
        stepReward: DECK_MEAN_KEEP * 0.7 + lowHandBonus - cCost,
        stopExpanding: true,
        transition: (s) => {
          const next = cloneVirtualState(s);
          next.hand = next.hand.filter((c) => c.id !== card.id);
          if (forcedId === card.id) next.forcedSatisfied = true;
          next.stopExpanding = true;
          return next;
        },
      });
      continue;
    }

    if (def.zone === "EQUIP_BLUE" || def.zone === "EQUIP_GREEN" || def.zone === "JUDGEMENT") {
      collectEquipOrJudgementPlanned(card, def.zone, ctx, vState, out);
      continue;
    }

    if (name === "BEER") {
      if (canUseBeerHeal(snapshot) && vState.hp < me.maxHp && !me.isGhost) {
        const healAmt = getBeerHealAmount(me, snapshot);
        const gain = computeHealUtility(vState.hp, me.maxHp, healAmt);
        const cCost = computeOpportunityCost(ctx, card, [], false, vState.hp);
        const cmd: PlayerCommand = { playerId: botId, type: "PLAY_CARD", cardId: card.id };
        out.push({
          command: cmd,
          signature: buildCommandSignature(cmd),
          reason: "play_beer",
          cardName: name,
          stepReward: gain - cCost,
          stopExpanding: false,
          transition: (s) => {
            const next = cloneVirtualState(s);
            next.hand = next.hand.filter((c) => c.id !== card.id);
            next.virtualHandCount = Math.max(0, next.virtualHandCount - 1);
            next.hp = Math.min(me.maxHp, next.hp + healAmt);
            if (forcedId === card.id) next.forcedSatisfied = true;
            return next;
          },
        });
      }
      continue;
    }

    if (name === "SALOON") {
      const cmd: PlayerCommand = { playerId: botId, type: "PLAY_CARD", cardId: card.id };
      let total = 0;
      for (const target of ctx.alivePlayers) {
        const vt = vState.virtualTargets.get(target.id);
        const curHp = target.id === botId ? vState.hp : vt?.hp ?? target.hp;
        if (target.isGhost || curHp >= target.maxHp) continue;
        if (target.id !== botId && isImmuneToCard(target, card, me, snapshot)) continue;
        if (target.id === botId) {
          total += getHpMarginalGain(curHp);
        } else {
          const h = computeHostility(target, ctx);
          if (h < -25) {
            total += curHp <= 2 ? 70 : 32;
          } else if (h > 25) {
            total -= curHp <= 2 ? 56 : 28;
          }
        }
      }
      const net = total - computeOpportunityCost(ctx, card, [], false, vState.hp);
      if (net > 4) {
        out.push({
          command: cmd,
          signature: buildCommandSignature(cmd),
          reason: "play_saloon",
          cardName: name,
          stepReward: net,
          stopExpanding: false,
          transition: (s) => {
            const next = cloneVirtualState(s);
            next.hand = next.hand.filter((c) => c.id !== card.id);
            next.virtualHandCount = Math.max(0, next.virtualHandCount - 1);
            if (!me.isGhost && next.hp < me.maxHp) next.hp += 1;
            if (forcedId === card.id) next.forcedSatisfied = true;
            return next;
          },
        });
      }
      continue;
    }

    if (name === "WHISKY") {
      if (vState.hp < me.maxHp && !me.isGhost && vState.hand.length >= 2) {
        const costCard = pickCheapestExtraFromHand(vState.hand, card.id, ctx);
        if (costCard) {
          const healVal = computeHealUtility(vState.hp, me.maxHp, 2);
          const costFactor = vState.hp <= 1 ? 0.25 : 0.65;
          const cCost = computeOpportunityCost(ctx, card, [costCard], false, vState.hp, costFactor);
          const cmd: PlayerCommand = {
            playerId: botId,
            type: "PLAY_CARD",
            cardId: card.id,
            discardCardIds: [costCard.id],
          };
          out.push({
            command: cmd,
            signature: buildCommandSignature(cmd),
            reason: "play_whisky",
            cardName: name,
            stepReward: healVal - cCost,
            stopExpanding: false,
            transition: (s) => {
              const next = cloneVirtualState(s);
              next.hand = next.hand.filter((c) => c.id !== card.id && c.id !== costCard.id);
              next.virtualHandCount = Math.max(0, next.virtualHandCount - 2);
              next.hp = Math.min(me.maxHp, next.hp + 2);
              if (forcedId === card.id) next.forcedSatisfied = true;
              return next;
            },
          });
        }
      }
      continue;
    }

    if (name === "TEQUILA") {
      if (vState.hand.length >= 2) {
        const costCard = pickCheapestExtraFromHand(vState.hand, card.id, ctx);
        if (costCard) {
          const cCost = computeOpportunityCost(ctx, card, [costCard], false, vState.hp);
          for (const target of ctx.alivePlayers) {
            const vt = vState.virtualTargets.get(target.id);
            const curHp = target.id === botId ? vState.hp : vt?.hp ?? target.hp;
            if (target.isGhost || curHp >= target.maxHp) continue;
            if (target.id !== botId && isImmuneToCard(target, card, me, snapshot)) continue;

            let healVal = 0;
            if (target.id === botId) {
              healVal = getHpMarginalGain(curHp);
            } else {
              const h = computeHostility(target, ctx);
              const estOutlaws = estimateLivingRoleCount(ctx, "outlaw");
              if (ctx.myRole === "deputy" && target.isSheriff) {
                healVal = curHp <= 1 ? 125 : curHp <= 2 ? 96 : 52;
              } else if (ctx.myRole === "renegade" && target.isSheriff && estOutlaws >= 0.8) {
                healVal = curHp <= 1 ? 105 : curHp <= 2 ? 68 : -20;
              } else if (h <= -60 && curHp <= 2) {
                healVal = 65;
              } else {
                continue;
              }
            }

            if (healVal - cCost > 4) {
              const cmd: PlayerCommand = {
                playerId: botId,
                type: "PLAY_CARD",
                cardId: card.id,
                targetPlayerId: target.id,
                discardCardIds: [costCard.id],
              };
              out.push({
                command: cmd,
                signature: buildCommandSignature(cmd),
                reason: "play_tequila",
                cardName: name,
                stepReward: healVal - cCost,
                stopExpanding: false,
                transition: (s) => {
                  const next = cloneVirtualState(s);
                  next.hand = next.hand.filter((c) => c.id !== card.id && c.id !== costCard.id);
                  next.virtualHandCount = Math.max(0, next.virtualHandCount - 2);
                  if (target.id === botId) {
                    next.hp = Math.min(me.maxHp, next.hp + 1);
                  } else {
                    const nextVt = next.virtualTargets.get(target.id);
                    if (nextVt) nextVt.hp = Math.min(nextVt.maxHp, nextVt.hp + 1);
                  }
                  if (forcedId === card.id) next.forcedSatisfied = true;
                  return next;
                },
              });
            }
          }
        }
      }
      continue;
    }

    if (name === "PANIC!" || name === "CAT BALOU" || name === "RAG TIME") {
      const needsExtra = def.extraHandDiscard > 0;
      const costCard = needsExtra ? pickCheapestExtraFromHand(vState.hand, card.id, ctx) : undefined;
      if (needsExtra && !costCard) continue;
      const isSteal = name === "PANIC!" || name === "RAG TIME";

      collectManipulationTargetCandidates({
        ctx,
        vState,
        sourceCard: card,
        cardName: name,
        isSteal,
        exactDist1: def.targeting.distance === "EXACT_1",
        extraDiscard: costCard ?? undefined,
        commandFactory: (targetId, area, targetCardId) => ({
          playerId: botId,
          type: "PLAY_CARD",
          cardId: card.id,
          targetPlayerId: targetId,
          targetArea: area,
          targetCardId,
          ...(costCard ? { discardCardIds: [costCard.id] } : {}),
        }),
        out,
      });
      continue;
    }

    if (name === "GATLING" || name === "INDIANS!") {
      const cand = scoreAoePlanned(card, ctx, vState, {
        playerId: botId,
        type: "PLAY_CARD",
        cardId: card.id,
      }, `aoe_${name}`, card);
      if (cand) out.push(cand);
      continue;
    }

    if (name === "BRAWL") {
      if (vState.hand.length >= 2) {
        const costCard = pickCheapestExtraFromHand(vState.hand, card.id, ctx);
        if (costCard) {
          let total = 0;
          const bestPerTarget = new Map<string, { area: "HAND" | "EQUIPMENT" | "GREEN" | "JUDGEMENT"; card?: EngineCard }>();
          for (const target of ctx.alivePlayers) {
            if (target.id === botId || isImmuneToCard(target, card, me, snapshot)) continue;
            const pick = pickBestStripChoiceForTarget(target, false, ctx, vState);
            if (pick) {
              total += pick.reward * 0.65;
              bestPerTarget.set(target.id, { area: pick.area, card: pick.card });
            }
          }
          const cCost = computeOpportunityCost(ctx, card, [costCard], false, vState.hp);
          const net = total - cCost;
          if (net > 8) {
            const cmd: PlayerCommand = {
              playerId: botId,
              type: "PLAY_CARD",
              cardId: card.id,
              discardCardIds: [costCard.id],
            };
            out.push({
              command: cmd,
              signature: buildCommandSignature(cmd),
              reason: "play_brawl",
              cardName: name,
              stepReward: net,
              stopExpanding: false,
              transition: (s) => {
                const next = cloneVirtualState(s);
                next.hand = next.hand.filter((c) => c.id !== card.id && c.id !== costCard.id);
                next.virtualHandCount = Math.max(0, next.virtualHandCount - 2);
                for (const [tid, choice] of bestPerTarget.entries()) {
                  applyInPlayOrHandRemoval(next, tid, choice.area, choice.card);
                }
                if (forcedId === card.id) next.forcedSatisfied = true;
                return next;
              },
            });
          }
        }
      }
      continue;
    }

    if (name === "DUEL") {
      const remainingBangs = countBangCardsInList(vState.hand, me, snapshot, card.id);
      const maxThreat = getTargetMaxThreat(ctx);
      for (const target of ctx.alivePlayers) {
        if (target.id === botId) continue;
        const vt = vState.virtualTargets.get(target.id);
        if (!vt || (!target.isGhost && vt.hp <= 0.05)) continue;

        const outcome = estimateDuelOutcome(ctx, target, vt, remainingBangs, card);
        if (outcome.pHit <= 0.001) continue;
        if (vState.hp <= 1.05 && outcome.pSelfDmg > 0.35) continue;

        const hostility = computeHostility(target, ctx);
        const { lockPenalty, outlawBountyOverride } = computeSafetyLock(
          ctx,
          vState,
          target,
          vt,
          outcome.pZero,
          false
        );
        if (lockPenalty >= 150) continue;

        const effHostility = outlawBountyOverride ? 45 : hostility;
        if (effHostility <= 0 && !outlawBountyOverride) continue;

        const threatNorm = computeThreat(target, snapshot) / maxThreat;
        const b = ctx.beliefs.get(target.id) ?? { deputy: 0.25, outlaw: 0.5, renegade: 0.25 };
        const pOutlaw = target.role === "outlaw" ? 1 : target.role === "UNKNOWN" ? b.outlaw : 0;
        const bKill =
          effHostility >= 45
            ? outcome.pKill * (48 + 28 * pOutlaw + getHeroKillBonus(ctx, vState.hp)) +
              (outlawBountyOverride ? outcome.pKill * 35 : 0)
            : 0;

        const selfDmgRisk =
          outcome.pSelfDmg * getHpMarginalGain(Math.max(1, Math.floor(vState.hp) - 1));
        const bangSpendCost = 0.35 * outcome.expectedBotBangsSpent * 58;
        const drainValue = 0.14 * Math.max(0, effHostility) * outcome.deltaHand;
        const cCard = computeOpportunityCost(ctx, card, [], false, vState.hp);

        const net =
          outcome.pHit * (effHostility * (0.6 + 0.4 * threatNorm)) +
          bKill +
          drainValue -
          selfDmgRisk -
          bangSpendCost -
          cCard -
          lockPenalty;

        const cmd: PlayerCommand = {
          playerId: botId,
          type: "PLAY_CARD",
          cardId: card.id,
          targetPlayerId: target.id,
        };
        out.push({
          command: cmd,
          signature: buildCommandSignature(cmd),
          reason: "play_duel",
          cardName: name,
          stepReward: net,
          hitProb: outcome.pHit,
          killProb: outcome.pKill,
          stopExpanding: false,
          transition: (s) => {
            const next = cloneVirtualState(s);
            next.hand = next.hand.filter((c) => c.id !== card.id);
            next.virtualHandCount = Math.max(0, next.virtualHandCount - 1);
            next.hp = Math.max(0, next.hp - outcome.pSelfDmg);
            const nextVt = next.virtualTargets.get(target.id);
            if (nextVt) {
              nextVt.hp = outcome.expectedNewHp;
              nextVt.handCount = outcome.expectedNewHand;
            }
            if (forcedId === card.id) next.forcedSatisfied = true;
            return next;
          },
        });
      }
      continue;
    }

    if (name === "PUNCH") {
      for (const target of ctx.alivePlayers) {
        if (target.id === botId) continue;
        if (calculateVirtualDistance(ctx, vState, me, target) !== 1) continue;
        const cand = scoreSingleTargetAttackCandidate({
          ctx,
          vState,
          target,
          command: { playerId: botId, type: "PLAY_CARD", cardId: card.id, targetPlayerId: target.id },
          reason: "play_punch",
          cardName: name,
          mainCard: card,
          extraDiscards: [],
          consumesBangSlot: false,
          isStandardBang: false,
          allowBarrel: true,
          allowGreenDef: true,
        });
        if (cand) out.push(cand);
      }
      continue;
    }

    if (name === "SPRINGFIELD") {
      if (vState.hand.length >= 2) {
        const costCard = pickCheapestExtraFromHand(vState.hand, card.id, ctx);
        if (costCard) {
          for (const target of ctx.alivePlayers) {
            if (target.id === botId) continue;
            const cand = scoreSingleTargetAttackCandidate({
              ctx,
              vState,
              target,
              command: {
                playerId: botId,
                type: "PLAY_CARD",
                cardId: card.id,
                targetPlayerId: target.id,
                discardCardIds: [costCard.id],
              },
              reason: "play_springfield",
              cardName: name,
              mainCard: card,
              extraDiscards: [costCard],
              consumesBangSlot: false,
              isStandardBang: false,
              allowBarrel: true,
              allowGreenDef: true,
            });
            if (cand) out.push(cand);
          }
        }
      }
      continue;
    }

    if (name === "BANG!" || isBangSub) {
      if (EventRuleRegistry.allowsRicochetTarget(snapshot)) {
        collectManipulationTargetCandidates({
          ctx,
          vState,
          sourceCard: card,
          cardName: "RICOCHET",
          isSteal: false,
          allowHand: false,
          commandFactory: (targetId, area, targetCardId) => ({
            playerId: botId,
            type: "PLAY_CARD",
            cardId: card.id,
            targetPlayerId: targetId,
            targetArea: area,
            targetCardId,
          }),
          out,
        });
      }

      if (canBang) {
        for (const target of ctx.alivePlayers) {
          if (target.id === botId) continue;
          if (calculateVirtualDistance(ctx, vState, me, target) > range) continue;
          const cand = scoreSingleTargetAttackCandidate({
            ctx,
            vState,
            target,
            command: { playerId: botId, type: "PLAY_CARD", cardId: card.id, targetPlayerId: target.id },
            reason: isBangSub ? "calamity_bang" : "play_bang",
            cardName: name,
            mainCard: card,
            extraDiscards: [],
            consumesBangSlot: true,
            isStandardBang: true,
            isDefenseSub: isBangSub,
            allowBarrel: true,
            allowGreenDef: true,
          });
          if (cand) out.push(cand);
        }
      }

      if (EventRuleRegistry.allowsSniperCombo(snapshot)) {
        const secondBang = vState.hand.find(
          (c) =>
            c.id !== card.id &&
            (norm(c.name) === "BANG!" || (norm(c.name) === "MISSED!" && isCalamity))
        );
        if (secondBang) {
          for (const target of ctx.alivePlayers) {
            if (target.id === botId) continue;
            if (calculateVirtualDistance(ctx, vState, me, target) > range) continue;
            const cand = scoreSingleTargetAttackCandidate({
              ctx,
              vState,
              target,
              command: {
                playerId: botId,
                type: "PLAY_CARD",
                cardId: card.id,
                targetPlayerId: target.id,
                discardCardIds: [secondBang.id],
              },
              reason: "sniper_double_bang",
              cardName: "SNIPER",
              mainCard: card,
              extraDiscards: [secondBang],
              consumesBangSlot: false,
              isStandardBang: false,
              isSniperCombo: true,
              isDefenseSub: isBangSub,
              allowBarrel: true,
              allowGreenDef: true,
            });
            if (cand) out.push(cand);
          }
        }
      }
    }
  }
}

function collectEquipOrJudgementPlanned(
  card: EngineCard,
  zone: "EQUIP_BLUE" | "EQUIP_GREEN" | "JUDGEMENT",
  ctx: BotDecisionContext,
  vState: VirtualTurnState,
  out: PlannedActionCandidate[]
): void {
  const { snapshot, me, botId } = ctx;
  const name = norm(card.name);
  const forcedId = me.forcedPlayCardId;
  const isForcedCard = forcedId === card.id;

  if (zone === "JUDGEMENT") {
    if (name === "JAIL") {
      for (const target of ctx.alivePlayers) {
        if (vState.jailedTargetIds.has(target.id)) continue;
        const s = scoreJailTarget(target, ctx, card);
        if (s > 18) {
          const cmd: PlayerCommand = { playerId: botId, type: "PLAY_CARD", cardId: card.id, targetPlayerId: target.id };
          const cCost = computeOpportunityCost(ctx, card, [], false, vState.hp);
          out.push({
            command: cmd,
            signature: buildCommandSignature(cmd),
            reason: "play_jail",
            cardName: name,
            stepReward: s + 10 - cCost,
            stopExpanding: false,
            transition: (s0) => {
              const next = cloneVirtualState(s0);
              next.hand = next.hand.filter((c) => c.id !== card.id);
              next.virtualHandCount = Math.max(0, next.virtualHandCount - 1);
              next.jailedTargetIds.add(target.id);
              const vt = next.virtualTargets.get(target.id);
              if (vt) vt.hasJail = true;
              if (isForcedCard) next.forcedSatisfied = true;
              return next;
            },
          });
        }
      }
      return;
    }

    if (name === "DYNAMITE") {
      if (vState.jailedTargetIds.has("__self_dynamite")) return;
      if ((me.judgements || []).some((j) => j.type === "DYNAMITE" || norm(j.card.name) === "DYNAMITE")) return;
      const isLucky = hasSkill(me, "Lucky Duke", snapshot);
      const living = getLivingContenders(snapshot).length;
      if ((isLucky && living >= 4) || (ctx.myRole === "outlaw" && living >= 5 && vState.hp >= 3)) {
        const cmd: PlayerCommand = { playerId: botId, type: "PLAY_CARD", cardId: card.id };
        out.push({
          command: cmd,
          signature: buildCommandSignature(cmd),
          reason: "play_dynamite",
          cardName: name,
          stepReward: isLucky ? 32 : 16,
          stopExpanding: false,
          transition: (s0) => {
            const next = cloneVirtualState(s0);
            next.hand = next.hand.filter((c) => c.id !== card.id);
            next.jailedTargetIds.add("__self_dynamite");
            if (isForcedCard) next.forcedSatisfied = true;
            return next;
          },
        });
      }
      return;
    }
  }

  if (zone === "EQUIP_GREEN") {
    if (vState.myInPlayNames.has(name)) return;
    const isGreenDef = CardRegistry.isGreenDefenseCard(card);
    const stepReward = me.isGhost
      ? -50
      : 0.72 * evaluateKeepValue(card, ctx) - computeOpportunityCost(ctx, card, [], false, vState.hp);
    const cmd: PlayerCommand = { playerId: botId, type: "PLAY_CARD", cardId: card.id };
    out.push({
      command: cmd,
      signature: buildCommandSignature(cmd),
      reason: `place_green_${name}`,
      cardName: name,
      stepReward,
      stopExpanding: false,
      transition: (s0) => {
        const next = cloneVirtualState(s0);
        next.hand = next.hand.filter((c) => c.id !== card.id);
        next.virtualHandCount = Math.max(0, next.virtualHandCount - 1);
        next.myInPlayNames.add(name);
        next.myEquipIds.add(card.id);
        if (isGreenDef) next.myEndTurnGreenDefCount += 1;
        if (isForcedCard) next.forcedSatisfied = true;
        return next;
      },
    });
    return;
  }

  const def = CardRegistry.get(card);
  const isWeapon = def?.slotKey === "weapon" || Boolean(card.weaponRange);

  if (!isWeapon) {
    if (name === "BARREL" && vState.equippedHasBarrel) return;
    if (name === "MUSTANG" && vState.myInPlayNames.has("MUSTANG")) return;
    if (name === "SCOPE" && vState.myInPlayNames.has("SCOPE")) return;
    if (vState.myInPlayNames.has(name)) return;

    const cCost = computeOpportunityCost(ctx, card, [], false, vState.hp);
    let baseVal = 52;
    if (name === "BARREL") baseVal = 74 + (vState.hp <= 2 ? 10 : 0);
    else if (name === "MUSTANG" || name === "HIDEOUT") baseVal = 66 + (vState.hp <= 2 ? 10 : 0);

    const cmd: PlayerCommand = { playerId: botId, type: "PLAY_CARD", cardId: card.id };
    out.push({
      command: cmd,
      signature: buildCommandSignature(cmd),
      reason: `equip_${name}`,
      cardName: name,
      stepReward: baseVal - cCost,
      stopExpanding: false,
      transition: (s0) => {
        const next = cloneVirtualState(s0);
        next.hand = next.hand.filter((c) => c.id !== card.id);
        next.virtualHandCount = Math.max(0, next.virtualHandCount - 1);
        next.myInPlayNames.add(name);
        next.myEquipIds.add(card.id);
        if (name === "BARREL") next.equippedHasBarrel = true;
        if (name === "SCOPE" || name === "BINOCULAR") next.offenseDistBonus += 1;
        if (isForcedCard) next.forcedSatisfied = true;
        return next;
      },
    });
    return;
  }

  const isSuzyLastCard =
    hasSkill(me, "Suzy Lafayette", snapshot) && vState.hand.length === 1;
  const newRange = card.weaponRange ?? def?.weaponRange ?? 1;
  const curRange = vState.equippedWeaponRange;
  const bangCount = countBangCardsInList(vState.hand, me, snapshot, card.id);

  if (name === "VOLCANIC") {
    if (vState.equippedHasVolcanic && !isForcedCard && !isSuzyLastCard) return;
    const hasDist1Enemy = ctx.alivePlayers.some(
      (p) =>
        p.id !== botId &&
        computeHostility(p, ctx) > 25 &&
        calculateVirtualDistance(ctx, vState, me, p) === 1
    );
    const reward =
      28 + (hasDist1Enemy ? 18 * Math.min(2, bangCount) : 0) - computeOpportunityCost(ctx, card, [], false, vState.hp);
    const cmd: PlayerCommand = { playerId: botId, type: "PLAY_CARD", cardId: card.id };
    out.push({
      command: cmd,
      signature: buildCommandSignature(cmd),
      reason: "equip_volcanic",
      cardName: name,
      stepReward: reward,
      stopExpanding: false,
      transition: (s0) => {
        const next = cloneVirtualState(s0);
        next.hand = next.hand.filter((c) => c.id !== card.id);
        next.virtualHandCount = Math.max(0, next.virtualHandCount - 1);
        next.equippedWeaponRange = 1;
        next.equippedHasVolcanic = true;
        next.bangLimit = Infinity;
        next.myEquipIds.add(card.id);
        if (isForcedCard) next.forcedSatisfied = true;
        return next;
      },
    });
    return;
  }

  const upgradesRange = newRange > curRange;
  if (!upgradesRange && !isForcedCard && !isSuzyLastCard) return;

  const reward =
    (upgradesRange ? 36 + 8 * (newRange - curRange) : isForcedCard ? 6 : 24) -
    computeOpportunityCost(ctx, card, [], false, vState.hp);
  const cmd: PlayerCommand = { playerId: botId, type: "PLAY_CARD", cardId: card.id };
  out.push({
    command: cmd,
    signature: buildCommandSignature(cmd),
    reason: upgradesRange ? `equip_weapon_${name}` : "replace_weapon",
    cardName: name,
    stepReward: reward,
    stopExpanding: false,
    transition: (s0) => {
      const next = cloneVirtualState(s0);
      next.hand = next.hand.filter((c) => c.id !== card.id);
      next.virtualHandCount = Math.max(0, next.virtualHandCount - 1);
      next.equippedWeaponRange = newRange;
      next.equippedHasVolcanic = false;
      const hasWilly = hasSkill(me, "Willy the Kid", snapshot);
      next.bangLimit = EventRuleRegistry.getBangLimit(snapshot, me, hasWilly ? Infinity : 1);
      next.myEquipIds.add(card.id);
      if (isForcedCard) next.forcedSatisfied = true;
      return next;
    },
  });
}

function collectSkillPlanned(
  ctx: BotDecisionContext,
  vState: VirtualTurnState,
  out: PlannedActionCandidate[]
): void {
  const { snapshot, me, botId } = ctx;

  if (hasSkill(me, "Chuck Wengam", snapshot) && !me.isGhost && vState.chuckUsed < 1) {
    const intHp = Math.floor(vState.hp);
    if (intHp >= 3) {
      const dThreat = computeNextTurnThreat(ctx, vState, (attacker) =>
        calculateVirtualDistance(ctx, vState, attacker, me)
      );
      if (!(intHp === 3 && dThreat >= 1.4 && vState.myEndTurnGreenDefCount === 0)) {
        const hpCost = intHp === 3 ? 64 : 32;
        const cmd: PlayerCommand = {
          playerId: botId,
          type: "USE_ACTIVE_SKILL",
          payload: { skillType: "CHUCK_WENGAM_HP" },
        };
        out.push({
          command: cmd,
          signature: buildCommandSignature(cmd),
          reason: "skill_chuck_wengam",
          cardName: "CHUCK_WENGAM",
          stepReward: 2 * DECK_MEAN_KEEP + DRAW_INFO_BONUS - hpCost,
          stopExpanding: true,
          transition: (s0) => {
            const next = cloneVirtualState(s0);
            next.hp = Math.max(1, next.hp - 1);
            next.chuckUsed += 1;
            next.virtualHandCount += 2;
            next.stopExpanding = true;
            return next;
          },
        });
      }
    }
  }

  if (hasSkill(me, "Jose Delgado", snapshot) && vState.joseDelgadoUsed < 2) {
    const blueCards = vState.hand.filter((c) => c.border === "blue");
    if (blueCards.length > 0) {
      const cheapest = [...blueCards].sort(
        (a, b) => evaluateBlueCardForJose(a, ctx) - evaluateBlueCardForJose(b, ctx)
      )[0];
      const cost = evaluateBlueCardForJose(cheapest, ctx);
      if (cost < 60) {
        const cmd: PlayerCommand = {
          playerId: botId,
          type: "USE_ACTIVE_SKILL",
          cardId: cheapest.id,
          payload: { skillType: "JOSE_DELGADO_DRAW", cardId: cheapest.id },
        };
        out.push({
          command: cmd,
          signature: buildCommandSignature(cmd),
          reason: "skill_jose_delgado",
          cardName: "JOSE_DELGADO",
          stepReward: 2 * DECK_MEAN_KEEP + DRAW_INFO_BONUS - cost * 0.65,
          stopExpanding: true,
          transition: (s0) => {
            const next = cloneVirtualState(s0);
            next.hand = next.hand.filter((c) => c.id !== cheapest.id);
            next.virtualHandCount += 1;
            next.joseDelgadoUsed += 1;
            next.stopExpanding = true;
            return next;
          },
        });
      }
    }
  }

  if (hasSkill(me, "Sid Ketchum", snapshot) && !me.isGhost && vState.hp < me.maxHp && vState.hand.length >= 2) {
    const sorted = [...vState.hand].sort(
      (a, b) => evaluateKeepValue(a, ctx) - evaluateKeepValue(b, ctx)
    );
    const pair: [EngineCard, EngineCard] = [sorted[0], sorted[1]];
    const factor = vState.hp <= 1 ? 0.25 : 0.65;
    const cost = factor * (evaluateKeepValue(pair[0], ctx) + evaluateKeepValue(pair[1], ctx));
    const reward = getHpMarginalGain(vState.hp) - cost;
    if (reward > 6) {
      const cmd: PlayerCommand = {
        playerId: botId,
        type: "USE_ACTIVE_SKILL",
        discardCardIds: [pair[0].id, pair[1].id],
        payload: {
          skillType: "SID_KETCHUM_HEAL",
          discardCardIds: [pair[0].id, pair[1].id],
        },
      };
      out.push({
        command: cmd,
        signature: buildCommandSignature(cmd),
        reason: "skill_sid_ketchum",
        cardName: "SID_KETCHUM",
        stepReward: reward,
        stopExpanding: false,
        transition: (s0) => {
          const next = cloneVirtualState(s0);
          next.hand = next.hand.filter((c) => c.id !== pair[0].id && c.id !== pair[1].id);
          next.virtualHandCount = Math.max(0, next.virtualHandCount - 2);
          next.hp = Math.min(me.maxHp, next.hp + 1);
          return next;
        },
      });
    }
  }

  if (hasSkill(me, "Doc Holyday", snapshot) && vState.docHolydayUsed < 1 && vState.hand.length >= 2) {
    const range = vState.equippedWeaponRange;
    const sorted = [...vState.hand].sort(
      (a, b) => evaluateKeepValue(a, ctx) - evaluateKeepValue(b, ctx)
    );
    for (const target of ctx.alivePlayers) {
      if (target.id === botId) continue;
      if (calculateVirtualDistance(ctx, vState, me, target) > range) continue;
      const pair = pickDocPair(sorted, target, ctx);
      if (!pair) continue;

      const cand = scoreSingleTargetAttackCandidate({
        ctx,
        vState,
        target,
        command: {
          playerId: botId,
          type: "USE_ACTIVE_SKILL",
          targetPlayerId: target.id,
          discardCardIds: [pair[0].id, pair[1].id],
          payload: {
            skillType: "DOC_HOLYDAY_BANG",
            targetPlayerId: target.id,
            discardCardIds: [pair[0].id, pair[1].id],
          },
        },
        reason: "skill_doc_holyday",
        cardName: "DOC_HOLYDAY",
        extraDiscards: [pair[0], pair[1]],
        consumesBangSlot: false,
        isStandardBang: false,
        allowBarrel: true,
        allowGreenDef: true,
        markDocHolyday: true,
      });
      if (cand) out.push(cand);
    }
  }
}

function scoreAoePlanned(
  sourceCard: EngineCard,
  ctx: BotDecisionContext,
  vState: VirtualTurnState,
  command: PlayerCommand,
  reason: string,
  handCard?: EngineCard,
  greenEntryId?: string
): PlannedActionCandidate | null {
  const { snapshot, me, botId } = ctx;
  const maxThreat = getTargetMaxThreat(ctx);
  let totalReward = 0;
  let hitEnemyCount = 0;
  const outcomes = new Map<string, ReturnType<typeof estimateSingleAttackOutcome>>();
  const removedIds = new Set<string>(handCard ? [handCard.id] : []);
  const remainingHand = vState.hand.filter((c) => !removedIds.has(c.id));

  for (const target of ctx.alivePlayers) {
    if (target.id === botId) continue;
    const vt = vState.virtualTargets.get(target.id);
    if (!vt || (!target.isGhost && vt.hp <= 0.05)) continue;
    if (isImmuneToCard(target, sourceCard, me, snapshot)) continue;

    const allowBarrel = norm(sourceCard.name) !== "INDIANS!";
    const outcome = estimateSingleAttackOutcome({
      ctx,
      target,
      vTarget: vt,
      allowBarrel,
      allowGreenDef: allowBarrel,
      needType: allowBarrel ? "MISSED" : "BANG",
      isStandardBang: false,
      sourceCard,
      remainingHandAfterAction: remainingHand,
    });
    if (outcome.pHit <= 0.001) continue;

    const h = computeHostility(target, ctx);
    const { lockPenalty } = computeSafetyLock(ctx, vState, target, vt, outcome.pZero, true);
    if (lockPenalty >= 150) return null;

    if (h > 20) hitEnemyCount += 1;
    const threatNorm = computeThreat(target, snapshot) / maxThreat;
    const b = ctx.beliefs.get(target.id) ?? { deputy: 0.25, outlaw: 0.5, renegade: 0.25 };
    const pOutlaw = target.role === "outlaw" ? 1 : target.role === "UNKNOWN" ? b.outlaw : 0;
    const bKill =
      h >= 45
        ? outcome.pKill * (48 + 28 * pOutlaw + getHeroKillBonus(ctx, vState.hp))
        : 0;

    totalReward +=
      outcome.pHit * (h * (0.6 + 0.4 * threatNorm)) +
      bKill -
      lockPenalty -
      outcome.gringoRiskCost;
    outcomes.set(target.id, outcome);
  }

  if (hitEnemyCount === 0) return null;
  const cCard = computeOpportunityCost(ctx, handCard, [], false, vState.hp);
  const net = totalReward - cCard;
  if (net <= 6) return null;
  const forcedId = ctx.me.forcedPlayCardId;

  return {
    command,
    signature: buildCommandSignature(command),
    reason,
    cardName: norm(sourceCard.name),
    stepReward: net,
    stopExpanding: false,
    transition: (s0) => {
      const next = cloneVirtualState(s0);
      if (handCard) {
        next.hand = next.hand.filter((c) => c.id !== handCard.id);
        next.virtualHandCount = Math.max(0, next.virtualHandCount - 1);
      }
      if (greenEntryId) next.playedGreenIds.add(greenEntryId);
      for (const [tid, outRes] of outcomes.entries()) {
        const vt = next.virtualTargets.get(tid);
        if (vt) {
          vt.hp = outRes.expectedNewHp;
          vt.handCount = outRes.expectedNewHand;
          vt.readyGreenDefenseCount = outRes.expectedNewGreenDef;
        }
      }
      if (forcedId && handCard?.id === forcedId) next.forcedSatisfied = true;
      return next;
    },
  };
}

function collectManipulationTargetCandidates(params: {
  ctx: BotDecisionContext;
  vState: VirtualTurnState;
  sourceCard: EngineCard;
  cardName: string;
  isSteal: boolean;
  exactDist1?: boolean;
  allowHand?: boolean;
  extraDiscard?: EngineCard;
  greenEntryId?: string;
  commandFactory: (
    targetId: string,
    area: "HAND" | "EQUIPMENT" | "GREEN" | "JUDGEMENT",
    targetCardId?: string
  ) => PlayerCommand;
  out: PlannedActionCandidate[];
}): void {
  const {
    ctx,
    vState,
    sourceCard,
    cardName,
    isSteal,
    exactDist1 = false,
    allowHand = true,
    extraDiscard,
    greenEntryId,
    commandFactory,
    out,
  } = params;

  const { snapshot, me, botId } = ctx;
  const forcedId = me.forcedPlayCardId;
  const handCardCost = greenEntryId ? undefined : sourceCard;
  const cCard = computeOpportunityCost(
    ctx,
    handCardCost,
    extraDiscard ? [extraDiscard] : [],
    false,
    vState.hp
  );

  for (const target of ctx.alivePlayers) {
    if (target.id === botId) continue;
    if (exactDist1 && calculateVirtualDistance(ctx, vState, me, target) !== 1) continue;
    if (isImmuneToCard(target, sourceCard, me, snapshot)) continue;

    const pick = pickBestStripChoiceForTarget(target, isSteal, ctx, vState, allowHand);
    if (!pick) continue;

    const net = pick.reward - cCard;
    if (net <= 6) continue;

    const cmd = commandFactory(target.id, pick.area, pick.card?.id);
    out.push({
      command: cmd,
      signature: buildCommandSignature(cmd),
      reason: `manip_${cardName.toLowerCase()}`,
      cardName,
      stepReward: net,
      stopExpanding: false,
      transition: (s0) => {
        const next = cloneVirtualState(s0);
        if (!greenEntryId) {
          next.hand = next.hand.filter(
            (c) => c.id !== sourceCard.id && c.id !== extraDiscard?.id
          );
          next.virtualHandCount = Math.max(
            0,
            next.virtualHandCount - (extraDiscard ? 2 : 1) + (isSteal ? 1 : 0)
          );
        } else {
          next.playedGreenIds.add(greenEntryId);
          if (isSteal) next.virtualHandCount += 1;
        }
        applyInPlayOrHandRemoval(next, target.id, pick.area, pick.card);
        if (pick.area === "EQUIPMENT" || pick.area === "GREEN") {
          next.didStripTarget = true;
        }
        if (forcedId && !greenEntryId && forcedId === sourceCard.id) {
          next.forcedSatisfied = true;
        }
        return next;
      },
    });
  }
}

function pickBestStripChoiceForTarget(
  target: SanitizedPlayerState,
  isSteal: boolean,
  ctx: BotDecisionContext,
  vState: VirtualTurnState,
  allowHand: boolean = true
): { area: "HAND" | "EQUIPMENT" | "GREEN" | "JUDGEMENT"; card?: EngineCard; reward: number } | null {
  const hostility = computeHostility(target, ctx);
  const isEnemy = hostility > 15;
  const wH = isEnemy ? 0.55 + 0.45 * Math.min(1, hostility / 100) : 1;
  const vt = vState.virtualTargets.get(target.id);
  const inPlay = getAllInPlayCards(target).filter(
    (entry) => !vState.removedTargetCardIds.has(entry.card.id)
  );

  let best: { area: "HAND" | "EQUIPMENT" | "GREEN" | "JUDGEMENT"; card?: EngineCard; reward: number } | null = null;

  for (const entry of inPlay) {
    let base = evaluateInPlayCardValue(entry.card, entry.area, target, isEnemy);
    if (isSteal && isEnemy) {
      base += 0.25 * evaluateKeepValue(entry.card, ctx);
    }
    const reward = entry.area === "JUDGEMENT" ? base : wH * base;
    if (!best || reward > best.reward) {
      best = { area: entry.area, card: entry.card, reward };
    }
  }

  const curHand = Math.floor(vt?.handCount ?? target.handCount);
  if (allowHand && curHand > 0) {
    let handUtil = isEnemy ? 58 + (curHand <= 2 ? 16 : 0) : -65;
    if (isSteal && isEnemy) handUtil += 18;
    const reward = isEnemy ? wH * handUtil : handUtil;
    if (!best || reward > best.reward) {
      best = { area: "HAND", reward };
    }
  }

  return best;
}

function applyInPlayOrHandRemoval(
  state: VirtualTurnState,
  targetId: string,
  area: "HAND" | "EQUIPMENT" | "GREEN" | "JUDGEMENT",
  card?: EngineCard
): void {
  const vt = state.virtualTargets.get(targetId);
  if (!vt) return;
  if (area === "HAND") {
    vt.handCount = Math.max(0, vt.handCount - 1);
    return;
  }
  if (!card) return;
  state.removedTargetCardIds.add(card.id);
  vt.inPlayCount = Math.max(0, vt.inPlayCount - 1);
  const name = norm(card.name);
  if (area === "EQUIPMENT") {
    if (name === "BARREL") vt.hasBarrel = false;
    if (name === "MUSTANG" || name === "HIDEOUT") vt.horseDefBonus = Math.max(0, vt.horseDefBonus - 1);
    if (name === "SCOPE" || name === "BINOCULAR") vt.horseOffBonus = Math.max(0, vt.horseOffBonus - 1);
    if (name === "VOLCANIC") {
      vt.hasVolcanic = false;
      vt.weaponRange = 1;
    } else if (card.weaponRange) {
      vt.weaponRange = 1;
    }
  } else if (area === "GREEN") {
    if (CardRegistry.isGreenDefenseCard(card)) {
      vt.readyGreenDefenseCount = Math.max(0, vt.readyGreenDefenseCount - 1);
    }
  } else if (area === "JUDGEMENT" && name === "JAIL") {
    state.jailedTargetIds.delete(targetId);
    vt.hasJail = false;
  }
}

function pickCheapestExtraFromHand(
  hand: EngineCard[],
  excludeCardId: string,
  ctx: BotDecisionContext
): EngineCard | null {
  const others = hand.filter((c) => c.id !== excludeCardId);
  if (others.length === 0) return null;
  others.sort((a, b) => evaluateKeepValue(a, ctx) - evaluateKeepValue(b, ctx));
  return others[0];
}

function countBangCardsInList(
  hand: EngineCard[],
  me: SanitizedPlayerState,
  snapshot: BotDecisionContext["snapshot"],
  excludeId?: string
): number {
  const isCalamity = hasSkill(me, "Calamity Janet", snapshot);
  return hand.filter((c) => {
    if (c.id === excludeId) return false;
    const n = norm(c.name);
    return n === "BANG!" || (n === "MISSED!" && isCalamity);
  }).length;
}

function pickDocPair(
  sortedHand: EngineCard[],
  target: SanitizedPlayerState,
  ctx: BotDecisionContext
): [EngineCard, EngineCard] | null {
  if (sortedHand.length < 2) return null;
  if (hasSkill(target, "Apache Kid", ctx.snapshot)) {
    const firstNonDiamond = sortedHand.find(
      (c) => getEffectiveSuit(c, ctx.snapshot) !== "diamonds"
    );
    if (firstNonDiamond) {
      const partner = sortedHand.find((c) => c.id !== firstNonDiamond.id);
      if (partner) return [firstNonDiamond, partner];
    }
  }
  return [sortedHand[0], sortedHand[1]];
}
