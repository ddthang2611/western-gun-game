import { CardRegistry } from "../../engine/rules/cards/card_registry";
import { SkillRegistry } from "../../engine/rules/cards/skill_registry";
import { EventRuleRegistry } from "../../engine/rules/events/event_rule_registry";
import { SanitizedGameState, SanitizedPlayerState } from "../../engine/core/state/fog_of_war";
import { EngineCard } from "../../engine/types/cards";
import { SeenCardStats } from "../bot_belief_tracker";
import { evaluateBlueCardForJose, evaluateInPlayCardValue, evaluateKeepValue } from "../bot_card_evaluator";
import { AttackOutcome, computeAttackOutcome, getCombatTraits, ResponseTurnState } from "../bot_combat_math";
import { getCachedKeepValue } from "../bot_risk_math";
import {
  calculateVirtualDistance,
  getEquippedBlueCards,
  getLivingContenders,
  getPlayerById,
  isHandBangCard,
  isImmuneToCard,
} from "../bot_state_utils";
import { computeOutlawStateValue, SHERIFF_KILL_VALUE, usesOutlawStateValue } from "../scorer/bot_outlaw_strategy";
import { computeRenegadeSheriffLock } from "../scorer/bot_renegade_strategy";
import {
  computeFriendlyTheftCost,
  computeHostility,
  computeSheriffThreatMetrics,
  computeThreat,
  evaluateTargetStrategicModifiers,
  get3PQuarryRole,
  resolveManipulationStance,
  scoreHealTarget,
} from "../bot_target_scorer";
import { BotDecisionContext, VirtualTurnState } from "../bot_types";
import {
  buildVirtualPlayerView,
  getVirtualBangLimit,
  getVirtualWeaponRange,
  VirtualCandidate,
} from "./bot_candidate_collector";
import { norm } from "./bot_planner_helpers";
import {
  clamp,
  computeHealUtility,
  computeTurnUrgency,
  GREEN_ATTACK_NAMES,
  isAliveInVirtual,
  ScoredStepResult,
} from "./bot_virtual_state";

const DECK_CARD_VALUE = 54;
const SIDE_DRAW_WEIGHT = 0.45;
// Terminal value pays the rest
const BOUNTY_DRAW_WEIGHT = 0.31;
const BOUNTY_CARDS = 3;
const KILL_VALUE = 48;
const DEPUTY_LOSS_VALUE = 40;
const IN_PLAY_LOSS_WEIGHT = 0.9;
const HAND_LOSS_WEIGHT = 0.45;
const DEPUTY_KILL_LOCK_ODDS = 0.45;
const SHERIFF_DEATH_LOCK = 1000;
// State value covers the rest
const COVERED_WIN_SHARE = 0.25;

function makeScored(
  stepScore: number,
  extra?: Partial<Omit<ScoredStepResult, "stepScore">>
): ScoredStepResult {
  return { stepScore, volcanicLeafPenalty: 0, leafUnlockBonus: 0, ...extra };
}

function getRoleProb(
  player: SanitizedPlayerState,
  ctx: BotDecisionContext,
  role: "deputy" | "outlaw" | "renegade"
): number {
  if (player.id === ctx.botId) return ctx.myRole === role ? 1 : 0;
  if (player.isSheriff) return 0;
  if (player.role !== "UNKNOWN") return player.role === role ? 1 : 0;
  return ctx.beliefs.get(player.id)?.[role] ?? (role === "outlaw" ? 0.5 : 0.25);
}

function countVirtualContenders(state: VirtualTurnState, ctx: BotDecisionContext): number {
  return getLivingContenders(ctx.snapshot).filter((p) => isAliveInVirtual(p, state)).length;
}

// Resolve hostility after virtual eliminations
function computeVirtualHostility(target: SanitizedPlayerState, state: VirtualTurnState, ctx: BotDecisionContext): number {
  if (ctx.myRole === "renegade" && target.isSheriff && countVirtualContenders(state, ctx) <= 2) return 100;
  return computeHostility(target, ctx);
}

function computeHeroKillBonus(me: SanitizedPlayerState, snapshot: SanitizedGameState, meHp: number): number {
  const botSkills = SkillRegistry.getActiveDefinitions(me, snapshot);
  return (
    (botSkills.some((d) => Boolean(d.triggers?.onEliminationTakeAllCards)) ? 24 : 0) +
    (botSkills.some((d) => (d.triggers?.onEliminationHeal ?? 0) > 0) && meHp < me.maxHp ? 18 : 0) +
    (botSkills.some((d) => (d.triggers?.onEliminationDraw ?? 0) > 0) ? 16 : 0)
  );
}

function computeOutlawDmgBeforeSheriffVirtual(state: VirtualTurnState, ctx: BotDecisionContext): number {
  let total = 0;
  for (const u of ctx.alivePlayers) {
    if (u.isSheriff || !isAliveInVirtual(u, state)) continue;
    const m = computeSheriffThreatMetrics(u, ctx, state);
    if (m.actsBeforeSheriff) total += getRoleProb(u, ctx, "outlaw") * m.expectedDamage;
  }
  return total;
}

// Compute opportunity cost of discarded cards
export function computeCardOpportunityCost(
  cand: VirtualCandidate,
  state: VirtualTurnState,
  ctx: BotDecisionContext
): number {
  const { me } = ctx;
  const meHp = state.playerMetrics.get(ctx.botId)?.hp ?? me.hp;
  let mainCost = 0;
  if (cand.mainCard && !cand.readyGreenId) {
    const lambdaMain = me.isGhost ? 0 : cand.isCalamityBangSub && meHp <= 2 ? 0.38 : 0.18;
    mainCost = lambdaMain * evaluateKeepValue(cand.mainCard, ctx);
  }
  let extraCost = 0;
  if (cand.extraDiscards.length > 0 && !me.isGhost) {
    const extraMult = cand.category === "SKILL_SID" && meHp <= 1 ? 0.25 : 0.65;
    for (const c of cand.extraDiscards) extraCost += extraMult * evaluateKeepValue(c, ctx);
  }
  return mainCost + extraCost;
}

// Value Sheriff loses with a Deputy
function computeSheriffForfeitValue(state: ResponseTurnState, ctx: BotDecisionContext, playedId?: string): number {
  let lost = SIDE_DRAW_WEIGHT * DECK_CARD_VALUE * (state.extraUnseenCards ?? 0);
  for (const c of state.hand) if (c.id !== playedId) lost += HAND_LOSS_WEIGHT * getCachedKeepValue(c, ctx);
  const inPlay = [
    ...(state.equipByPlayer.get(ctx.botId) ?? getEquippedBlueCards(ctx.me)),
    ...(ctx.me.greenCards || []).filter((g) => !state.removedInPlayIds?.has(g.card.id)).map((g) => g.card),
  ];
  for (const c of inPlay) {
    if (c.id !== playedId) lost += IN_PLAY_LOSS_WEIGHT * (CardRegistry.get(c)?.aiMeta?.baseKeepValue ?? 55);
  }
  return lost;
}

// Price eliminating a probable ally
function computeAllyKillCost(
  target: SanitizedPlayerState, killProb: number, state: VirtualTurnState, ctx: BotDecisionContext, playedId?: string
): number {
  if (killProb <= 0 || ctx.snapshot.is3PlayerVariant || target.isSheriff) return 0;
  if (ctx.myRole === "outlaw") {
    const hand = state.playerMetrics.get(target.id)?.hand ?? target.handCount;
    const inPlay = (state.equipByPlayer.get(target.id) ?? []).length + (target.greenCards || []).length;
    return killProb * getRoleProb(target, ctx, "outlaw") * (35 + 12 * Math.min(6, hand + 2) + 8 * inPlay);
  }
  if (ctx.myRole !== "sheriff" && ctx.myRole !== "deputy") return 0;
  const forfeit = ctx.myRole === "sheriff" ? computeSheriffForfeitValue(state, ctx, playedId) : 0;
  return killProb * getRoleProb(target, ctx, "deputy") * (DEPUTY_LOSS_VALUE + forfeit);
}

// Compute role-based friendly-fire safety penalty
export function computeSafetyLockPenalty(
  target: SanitizedPlayerState,
  outcome: AttackOutcome,
  isAoe: boolean,
  state: VirtualTurnState,
  ctx: BotDecisionContext
): number {
  const { snapshot, myRole } = ctx;
  const { zeroProb, hitProb } = outcome;
  const targetHp = state.playerMetrics.get(target.id)?.hp ?? target.hp;
  const livingContenders = getLivingContenders(snapshot).filter((p) => isAliveInVirtual(p, state));
  const nLiving = livingContenders.length;
  const pDeputy = getRoleProb(target, ctx, "deputy");

  let lock = 0;
  if (myRole === "sheriff" && zeroProb > 0 && pDeputy >= DEPUTY_KILL_LOCK_ODDS) lock += 180;
  if (isAoe && myRole === "deputy" && target.isSheriff && targetHp <= 1.1 && hitProb > 0) lock += 220;

  if (myRole === "renegade" && target.isSheriff && nLiving >= 3 && !snapshot.is3PlayerVariant) {
    const balanceLock = computeRenegadeSheriffLock(target, outcome, state, ctx);
    lock += outcome.killProb > 0 ? Math.max(SHERIFF_DEATH_LOCK, balanceLock) : balanceLock;
  }

  if (snapshot.is3PlayerVariant && nLiving === 3 && zeroProb > 0) {
    const quarryRole = get3PQuarryRole(myRole);
    if (target.role !== quarryRole) {
      const quarryPlayer = livingContenders.find((p) => p.role === quarryRole);
      const quarryHp = quarryPlayer ? state.playerMetrics.get(quarryPlayer.id)?.hp ?? quarryPlayer.hp : 2;
      if (quarryHp >= 2) lock += 160;
    }
  }
  return lock;
}

// Discount side targets before Sheriff falls
function computeContinuationShare(
  target: SanitizedPlayerState, rawScore: number, state: VirtualTurnState, ctx: BotDecisionContext
): number {
  if (rawScore <= 0 || target.isSheriff || !usesOutlawStateValue(ctx)) return 1;
  return 1 - 0.5 * Math.min(1, computeOutlawStateValue(state, ctx) / SHERIFF_KILL_VALUE);
}

// Compute shared attack impact terms
function computeTargetAttackCore(
  target: SanitizedPlayerState,
  outcome: AttackOutcome,
  state: VirtualTurnState,
  ctx: BotDecisionContext,
  maxThreat: number,
  heroKillBonus: number,
  isAoe: boolean,
  playedId?: string
) {
  const { snapshot } = ctx;
  const survivalBefore = state.playerMetrics.get(target.id)?.survivalProb ?? 1;
  const vTarget = buildVirtualPlayerView(target, state);
  const hostility = computeVirtualHostility(vTarget, state, ctx);
  const threatNorm = computeThreat(vTarget, snapshot) / Math.max(1, maxThreat);
  const pOutlaw = getRoleProb(target, ctx, "outlaw");
  const mods = evaluateTargetStrategicModifiers(vTarget, ctx, {
    hitProb: outcome.hitProb, killProb: outcome.killProb, virtualState: state, isAoe,
  });

  const isMatchEnding = target.isSheriff || mods.immediateWinBonus > 0;
  const deadManMult = EventRuleRegistry.getCapabilities(snapshot).allowsDeadManRevive && !isMatchEnding ? 0.35 : 1.0;
  const kDeck = snapshot.activeEvent?.effectCode === "EVENT_HN_THIRST" ? 62 : DECK_CARD_VALUE;
  const bKill =
    (hostility >= 45 ? deadManMult * outcome.killProb * (KILL_VALUE + heroKillBonus) : 0) +
    outcome.killProb * pOutlaw * BOUNTY_CARDS * kDeck * BOUNTY_DRAW_WEIGHT -
    computeAllyKillCost(target, outcome.killProb, state, ctx, playedId);
  const winBonus = mods.immediateWinBonus * (usesOutlawStateValue(ctx) ? COVERED_WIN_SHARE : 1);
  const cLock = computeSafetyLockPenalty(target, outcome, isAoe, state, ctx);
  // Dead allies lose no HP
  const pricedHit =
    ctx.myRole === "outlaw" && hostility < 0 ? Math.max(0, outcome.hitProb - outcome.killProb) : outcome.hitProb;

  const hitWeight = isAoe ? 0.6 + 0.4 * threatNorm : 0.55 + 0.45 * threatNorm;
  const rawScore =
    survivalBefore * pricedHit * hostility * hitWeight +
    survivalBefore * (bKill + winBonus + mods.collapseBonus + mods.bridgeBonus) +
    mods.tempoBonus + mods.protectSheriffBonus +
    0.32 * Math.max(0, hostility) * (outcome.deltaHand + 1.2 * outcome.deltaGreenDef) -
    mods.uncertaintyPenalty - cLock - outcome.elGringoCost;

  return { rawScore: rawScore * computeContinuationShare(target, rawScore, state, ctx), hostility, survivalBefore, mods, winBonus };
}

// Score single-target attack or Duel
export function scoreSingleTargetAttack(
  cand: VirtualCandidate,
  target: SanitizedPlayerState,
  outcome: AttackOutcome,
  state: VirtualTurnState,
  ctx: BotDecisionContext,
  maxThreat: number,
  isDuel: boolean
): ScoredStepResult {
  const { snapshot, me } = ctx;
  const meHp = state.playerMetrics.get(ctx.botId)?.hp ?? me.hp;
  const heroKillBonus = computeHeroKillBonus(me, snapshot, meHp);
  const { rawScore, survivalBefore, mods, winBonus } = computeTargetAttackCore(
    target, outcome, state, ctx, maxThreat, heroKillBonus, false, cand.mainCard?.id
  );

  let stepScore = rawScore - computeCardOpportunityCost(cand, state, ctx);
  if (cand.drawCount && cand.drawCount > 0) {
    const kDeck = snapshot.activeEvent?.effectCode === "EVENT_HN_THIRST" ? 62 : DECK_CARD_VALUE;
    stepScore += cand.drawCount * kDeck * SIDE_DRAW_WEIGHT;
  }

  if (isDuel && !me.isGhost) {
    const bangCards = state.hand.filter(
      (c) => (!cand.mainCard || c.id !== cand.mainCard.id) && isHandBangCard(c, me, snapshot)
    );
    const avgBangKeep =
      bangCards.length > 0 ? bangCards.reduce((s, c) => s + evaluateKeepValue(c, ctx), 0) / bangCards.length : 58;
    const uSelfHp = computeHealUtility(Math.max(0, meHp - 1), me.maxHp, 1);
    stepScore -= outcome.selfDmgProb * uSelfHp + 0.35 * outcome.expectedBotBangsSpent * avgBangKeep;
  }

  return makeScored(stepScore, {
    hitProb: outcome.hitProb,
    killProb: outcome.killProb,
    targetMetrics: {
      tempo: mods.tempoBonus + survivalBefore * mods.bridgeBonus,
      sheriffDelta: mods.protectSheriffBonus,
      winBonus: survivalBefore * winBonus,
    },
  });
}

function scoreAoeStep(
  cand: VirtualCandidate,
  state: VirtualTurnState,
  ctx: BotDecisionContext,
  meHp: number,
  maxThreat: number,
  seenStats?: SeenCardStats
): ScoredStepResult {
  const { snapshot, me, botId } = ctx;
  const card = cand.mainCard!;
  const isIndians = norm(card.name) === "INDIANS!";
  const exclude = new Set<string>(cand.mainCard ? [cand.mainCard.id] : []);
  const remainingAfter = state.hand.filter((c) => !exclude.has(c.id));
  const avgKeep =
    remainingAfter.length > 0
      ? remainingAfter.reduce((s, c) => s + evaluateKeepValue(c, ctx), 0) / remainingAfter.length
      : 0;

  let total = 0;
  let aggHit = 0;
  let aggKill = 0;
  let aggTempo = 0;
  let aggSheriff = 0;
  let aggWin = 0;
  const aoeOutcomes: Array<{ targetId: string; outcome: AttackOutcome }> = [];
  const heroKillBonus = computeHeroKillBonus(me, snapshot, meHp);

  for (const target of ctx.alivePlayers) {
    if (target.id === botId || !isAliveInVirtual(target, state)) continue;
    if (isImmuneToCard(target, card, me, snapshot)) continue;

    const outcome = computeAttackOutcome({
      ctx, virtualState: state, target, card, isIndians, allowBarrel: !isIndians, avgBotKeepValue: avgKeep, seenStats,
    });
    aoeOutcomes.push({ targetId: target.id, outcome });

    const { rawScore, hostility, survivalBefore, mods, winBonus } = computeTargetAttackCore(
      target, outcome, state, ctx, maxThreat, heroKillBonus, true, card.id
    );
    total += rawScore;
    if (hostility > 25) {
      aggHit = Math.max(aggHit, outcome.hitProb);
      aggKill = Math.max(aggKill, outcome.killProb);
    }
    aggTempo += mods.tempoBonus + survivalBefore * mods.bridgeBonus;
    aggSheriff += mods.protectSheriffBonus;
    aggWin += survivalBefore * winBonus;
  }

  total -= computeCardOpportunityCost(cand, state, ctx);
  return makeScored(total, {
    hitProb: aggHit, killProb: aggKill,
    targetMetrics: { tempo: aggTempo, sheriffDelta: aggSheriff, winBonus: aggWin },
    aoeOutcomes,
  });
}

function scoreManipulationStep(
  cand: VirtualCandidate,
  state: VirtualTurnState,
  ctx: BotDecisionContext,
  removedInPlayIds?: ReadonlySet<string>
): ScoredStepResult {
  const { snapshot, me, botId } = ctx;
  const target = getPlayerById(snapshot, cand.targetPlayerId!);
  if (!target) return makeScored(-200);

  const vTarget = buildVirtualPlayerView(target, state, removedInPlayIds);
  const hostility = computeHostility(vTarget, ctx);
  const stance = resolveManipulationStance(vTarget, ctx);
  const urgency = computeTurnUrgency(snapshot, botId, target.id, state);
  const wH = stance === "HOSTILE" ? 0.55 + 0.45 * Math.min(1, hostility / 100) : 1;

  let baseUtility = 0;
  let targetCardObj: EngineCard | undefined;
  if (cand.targetArea === "HAND") {
    if (stance === "HOSTILE") {
      const tHand = state.playerMetrics.get(target.id)?.hand ?? target.handCount;
      baseUtility = (58 + (tHand <= 2 ? 16 : 0) + (cand.isSteal ? 18 : 0)) * (0.85 + 0.15 * urgency);
    } else {
      baseUtility = stance === "NEUTRAL" ? -40 : -90;
    }
  } else if (cand.targetCardId) {
    if (cand.targetArea === "EQUIPMENT") {
      targetCardObj = (state.equipByPlayer.get(target.id) ?? []).find((c) => c.id === cand.targetCardId);
    } else if (cand.targetArea === "GREEN") {
      targetCardObj = vTarget.greenCards?.find((g) => g.card.id === cand.targetCardId)?.card;
    } else if (cand.targetArea === "JUDGEMENT") {
      targetCardObj = vTarget.judgements?.find((j) => j.card.id === cand.targetCardId)?.card;
    }
    if (targetCardObj) baseUtility = evaluateInPlayCardValue(targetCardObj, cand.targetArea!, vTarget, stance, urgency);
  }
  if (!Number.isFinite(baseUtility)) return makeScored(-200);

  let stepVal = wH * baseUtility;
  if (stance === "HOSTILE") stepVal -= computeFriendlyTheftCost(vTarget, ctx, Math.max(0, baseUtility));
  if (cand.isSteal && stance === "HOSTILE" && cand.targetArea !== "JUDGEMENT" && targetCardObj) {
    stepVal += 0.25 * evaluateKeepValue(targetCardObj, ctx);
  }

  if (stance === "HOSTILE" && cand.targetArea !== "JUDGEMENT" && !snapshot.is3PlayerVariant && targetCardObj) {
    const sheriff = getPlayerById(snapshot, snapshot.sheriffId);
    if (sheriff && !sheriff.isDead) {
      const cName = norm(targetCardObj.name);
      if (!target.isSheriff && (ctx.myRole === "sheriff" || ctx.myRole === "deputy")) {
        const m = computeSheriffThreatMetrics(vTarget, ctx, state);
        const isOff =
          (cand.targetArea === "EQUIPMENT" &&
            (cName === "VOLCANIC" || cName === "SCOPE" || cName === "BINOCULAR" || (targetCardObj.weaponRange ?? 0) >= 2)) ||
          (cand.targetArea === "GREEN" && GREEN_ATTACK_NAMES.has(cName));
        if (m.expectedDamage >= 0.7 && isOff) stepVal += wH * 20 * m.expectedDamage;
      }
    }
  }

  stepVal -= computeCardOpportunityCost(cand, state, ctx);

  let leafUnlockBonus = 0;
  if (
    stance === "HOSTILE" &&
    cand.targetArea === "EQUIPMENT" &&
    targetCardObj &&
    state.bangCount < getVirtualBangLimit(state, snapshot, me)
  ) {
    const remIds = new Set<string>(cand.mainCard ? [cand.mainCard.id] : []);
    for (const e of cand.extraDiscards) remIds.add(e.id);
    if (state.hand.some((c) => !remIds.has(c.id) && isHandBangCard(c, me, snapshot))) {
      const curDist = calculateVirtualDistance(state, snapshot, botId, target.id);
      const strippedMap = new Map(state.equipByPlayer);
      strippedMap.set(target.id, (state.equipByPlayer.get(target.id) ?? []).filter((c) => c.id !== targetCardObj!.id));
      const nextDist = calculateVirtualDistance({ ...state, equipByPlayer: strippedMap }, snapshot, botId, target.id);
      const range = getVirtualWeaponRange(state, snapshot, me);
      if ((curDist > range && nextDist <= range) || norm(targetCardObj.name) === "BARREL") leafUnlockBonus = 14;
    }
  }
  return makeScored(stepVal, { leafUnlockBonus });
}

// Check adjacent hostile target
function hasEnemyAtDistanceOne(state: VirtualTurnState, ctx: BotDecisionContext): boolean {
  return ctx.alivePlayers.some(
    (p) =>
      p.id !== ctx.botId && isAliveInVirtual(p, state) && computeHostility(p, ctx) > 25 &&
      calculateVirtualDistance(state, ctx.snapshot, ctx.botId, p.id) === 1
  );
}

// Price HP and overflowing draws
function computeChuckCost(state: ResponseTurnState, ctx: BotDecisionContext, meHp: number, nDraw: number, kDeck: number): number {
  if (meHp <= 2) return 9999;
  const limit = getCombatTraits(ctx, ctx.me).handLimit ?? Math.floor(meHp - 1);
  // Two cards usually leave hand
  const overflow = Math.max(0, state.hand.length + (state.extraUnseenCards ?? 0) + nDraw - 2 - limit);
  return 0.75 * computeHealUtility(meHp - 1, ctx.me.maxHp, 1) + 0.8 * kDeck * overflow;
}

function scoreEquipBlueStep(cand: VirtualCandidate, state: VirtualTurnState, ctx: BotDecisionContext, meHp: number): ScoredStepResult {
  const { snapshot, me, botId } = ctx;
  const card = cand.mainCard!;
  const name = norm(card.name);
  const cCard = computeCardOpportunityCost(cand, state, ctx);
  const unlimitedSkill = SkillRegistry.getActiveDefinitions(me, snapshot).some((d) => Boolean(d.passive?.unlimitedBang));

  if (name === "BARREL") return makeScored(74 + (meHp <= 2 ? 10 : 0) - cCard);
  if (name === "MUSTANG" || name === "HIDEOUT") return makeScored(66 + (meHp <= 2 ? 10 : 0) - cCard);
  if (name === "SCOPE" || name === "BINOCULAR") return makeScored(52 - cCard);

  if (name === "VOLCANIC") {
    if (unlimitedSkill) return makeScored(0 - cCard);
    const nBangHand = state.hand.filter((c) => c.id !== card.id && isHandBangCard(c, me, snapshot)).length;
    const burstBonus = hasEnemyAtDistanceOne(state, ctx) && nBangHand >= 1 ? 18 * Math.min(2, nBangHand) : 0;
    return makeScored(28 + burstBonus - cCard, { volcanicLeafPenalty: nBangHand < 2 ? burstBonus : 0 });
  }

  const curRange = getVirtualWeaponRange(state, snapshot, me);
  const dropsVolcanic =
    !unlimitedSkill && (state.equipByPlayer.get(botId) ?? []).some((c) => norm(c.name) === "VOLCANIC") &&
    state.hand.filter((c) => c.id !== card.id && isHandBangCard(c, me, snapshot)).length >= 2;
  if (dropsVolcanic && hasEnemyAtDistanceOne(state, ctx)) return makeScored(-40 - cCard);
  const newRange = card.weaponRange ?? CardRegistry.get(card)?.weaponRange ?? 1;
  return makeScored((newRange > curRange ? 36 + 8 * (newRange - curRange) : -12) - cCard);
}

function scoreHealStep(cand: VirtualCandidate, state: VirtualTurnState, ctx: BotDecisionContext, meHp: number): ScoredStepResult {
  const { snapshot, me, botId } = ctx;
  const cCard = computeCardOpportunityCost(cand, state, ctx);

  if (cand.mainCard && norm(cand.mainCard.name) === "SALOON") {
    let saloonVal = 0;
    const outlawDmgBeforeS = !snapshot.is3PlayerVariant ? computeOutlawDmgBeforeSheriffVirtual(state, ctx) : 0;
    for (const p of ctx.alivePlayers) {
      if (p.isGhost || !isAliveInVirtual(p, state)) continue;
      const pHp = state.playerMetrics.get(p.id)?.hp ?? p.hp;
      if (pHp >= p.maxHp || (p.id !== botId && isImmuneToCard(p, cand.mainCard, me, snapshot))) continue;
      if (p.id === botId) {
        saloonVal += computeHealUtility(meHp, me.maxHp, 1);
      } else {
        const h = computeHostility(p, ctx);
        if (h < -25) {
          saloonVal += pHp <= 2 ? 65 : 30;
          if (p.isSheriff && ctx.myRole !== "renegade" && outlawDmgBeforeS >= 0.75 * Math.max(1, pHp)) {
            saloonVal += 25 * clamp(outlawDmgBeforeS / Math.max(1, pHp), 0.5, 1.4);
          }
        } else if (h > 25) {
          saloonVal -= pHp <= 2 ? 52 : 28;
        }
      }
    }
    return makeScored(saloonVal - cCard);
  }

  if (cand.mainCard && norm(cand.mainCard.name) === "TEQUILA" && cand.targetPlayerId && cand.targetPlayerId !== botId) {
    const target = getPlayerById(snapshot, cand.targetPlayerId);
    const tScore = target ? scoreHealTarget(buildVirtualPlayerView(target, state), ctx) : 0;
    return makeScored(tScore - cCard);
  }

  return makeScored(computeHealUtility(meHp, me.maxHp, cand.healAmount ?? 1) - cCard);
}

// Score single candidate step on state
export function scoreStep(
  cand: VirtualCandidate,
  state: VirtualTurnState,
  ctx: BotDecisionContext,
  seenStats?: SeenCardStats,
  removedInPlayIds?: ReadonlySet<string>,
  depthIndex: number = 0
): ScoredStepResult {
  const { snapshot, me, botId } = ctx;
  const meHp = state.playerMetrics.get(botId)?.hp ?? me.hp;
  const maxThreat = Math.max(
    1,
    ...ctx.alivePlayers.filter((p) => isAliveInVirtual(p, state)).map((p) => computeThreat(buildVirtualPlayerView(p, state), snapshot))
  );

  if (
    (cand.category === "PLAY_ATTACK" || cand.category === "GREEN_ATTACK" || cand.category === "SKILL_DOC" || cand.category === "PLAY_DUEL") &&
    cand.targetPlayerId &&
    cand.outcome
  ) {
    const target = getPlayerById(snapshot, cand.targetPlayerId);
    return target
      ? scoreSingleTargetAttack(cand, target, cand.outcome, state, ctx, maxThreat, cand.category === "PLAY_DUEL")
      : makeScored(-200);
  }
  if (cand.category === "PLAY_AOE" || cand.category === "GREEN_AOE") return scoreAoeStep(cand, state, ctx, meHp, maxThreat, seenStats);
  if ((cand.category === "PLAY_MANIP" || cand.category === "GREEN_MANIP") && cand.targetPlayerId && cand.targetArea) {
    return scoreManipulationStep(cand, state, ctx, removedInPlayIds);
  }
  if (cand.category === "PLAY_BRAWL" && cand.brawlTargets) {
    let total = 0;
    for (const bt of cand.brawlTargets) total += bt.utility;
    return makeScored(total - computeCardOpportunityCost(cand, state, ctx));
  }
  if (cand.category === "PLAY_EQUIP_BLUE" && cand.mainCard) return scoreEquipBlueStep(cand, state, ctx, meHp);
  if (cand.category === "PLAY_EQUIP_GREEN" && cand.mainCard) {
    return me.isGhost ? makeScored(-50) : makeScored(0.72 * evaluateKeepValue(cand.mainCard, ctx) - computeCardOpportunityCost(cand, state, ctx));
  }
  if (cand.category === "PLAY_JUDGEMENT" && cand.mainCard) {
    const cCard = computeCardOpportunityCost(cand, state, ctx);
    if (norm(cand.mainCard.name) === "JAIL") return makeScored((cand.jailScore ?? -100) - cCard);
    const isLucky = SkillRegistry.getActiveDefinitions(me, snapshot).some((d) => (d.passive?.drawCheckFlipCount ?? 1) > 1);
    const living = getLivingContenders(snapshot).length;
    const dynScore = (isLucky && living >= 4) || (ctx.myRole === "outlaw" && living >= 5 && meHp >= 3) ? (isLucky ? 42 : 24) : -30;
    return makeScored(dynScore - cCard);
  }
  if (cand.category === "PLAY_DRAW" || cand.category === "GREEN_DRAW" || cand.category === "SKILL_JOSE" || cand.category === "SKILL_CHUCK") {
    const kDeck = snapshot.activeEvent?.effectCode === "EVENT_HN_THIRST" ? 62 : 54;
    const nDraw = cand.drawCount ?? 2;
    const isGeneralStore = Boolean(cand.mainCard && norm(cand.mainCard.name) === "GENERAL STORE");
    const infoBonus = !isGeneralStore && depthIndex === 0 ? 72 : 0;
    if (cand.category === "SKILL_CHUCK") return makeScored(nDraw * kDeck + infoBonus - computeChuckCost(state, ctx, meHp, nDraw, kDeck));
    if (cand.category === "SKILL_JOSE") {
      const blueCard = cand.extraDiscards[0];
      return makeScored(nDraw * kDeck + infoBonus - (blueCard ? evaluateBlueCardForJose(blueCard, ctx) : 50));
    }
    const cCost = computeCardOpportunityCost(cand, state, ctx);
    if (isGeneralStore) {
      return makeScored(nDraw * kDeck + (state.hand.length <= 2 ? 10 : -24) - cCost);
    }
    return makeScored(nDraw * kDeck + infoBonus - cCost);
  }
  if (cand.category === "PLAY_HEAL" || cand.category === "GREEN_HEAL" || cand.category === "SKILL_SID") {
    return scoreHealStep(cand, state, ctx, meHp);
  }
  return makeScored(0);
}
