import { SanitizedPlayerState } from "../engine/core/state/fog_of_war";
import { CardRegistry } from "../engine/rules/cards/card_registry";
import { EventRuleRegistry } from "../engine/rules/events/event_rule_registry";
import { EngineCard } from "../engine/types/cards";
import { estimateTargetDefense, evaluateInPlayCardValue, evaluateKeepValue } from "./bot_card_evaluator";
import {
  calculateDistance, getAllInPlayCards, getLivingContenders,
  getPlayerById, getWeaponRange, hasSkill, isImmuneToCard,
} from "./bot_state_utils";
import { ResponseTurnState } from "./bot_combat_math";
import { BotDecisionContext, ManipulationStance, VirtualTurnState } from "./bot_types";
import { computeOutlawStateValue, usesOutlawStateValue } from "./scorer/bot_outlaw_strategy";
import {
  checkIsSoleBlocker, clamp, computeHostility, computeLawEnemyShare, computeOutlawDmgBeforeSheriff,
  computeRoleUncertainty, computeSheriffThreatMetrics, computeThreat, computeTurnUrgency,
  estimateLivingRoleCount, findNearestAllyAfterBot, get3PQuarryRole, getRoleProb, GREEN_ATTACK_NAMES, normName,
} from "./scorer/bot_strategic_scorer";

export type { SheriffThreatMetrics, TargetStrategicBreakdown, TargetStrategicParams } from "./scorer/bot_strategic_scorer";
export {
  clamp, computeHostility, computeOutlawDmgBeforeSheriff, computeSheriffThreatMetrics, computeThreat,
  estimateLivingRoleCount, evaluateTargetStrategicModifiers, get3PQuarryRole, getRoleProb, GREEN_ATTACK_NAMES, normName,
} from "./scorer/bot_strategic_scorer";

export interface ManipulationSelection {
  targetArea: "HAND" | "EQUIPMENT" | "GREEN" | "JUDGEMENT";
  targetCardId?: string;
  utility: number;
}

export interface AttackScoreOptions {
  card?: EngineCard;
  isLethalAttempt?: boolean;
  ignoreElGringo?: boolean;
}

export interface JailScoreOptions {
  virtualState?: VirtualTurnState;
}

export interface ManipulationAreaOptions {
  allowHand?: boolean;
  sourceCard?: EngineCard;
  selfPlacedJailCardIds?: Set<string>;
  virtualState?: VirtualTurnState;
}

// Resolve 3-band manipulation stance
export function resolveManipulationStance(target: SanitizedPlayerState, ctx: BotDecisionContext): ManipulationStance {
  if (target.id === ctx.botId) return "ALLY_RESCUE";
  const estOutlaws = estimateLivingRoleCount(ctx, "outlaw");
  const isSameRevealedTeam =
    !ctx.snapshot.is3PlayerVariant &&
    target.role !== "UNKNOWN" &&
    ((ctx.myRole === "sheriff" && target.role === "deputy") ||
      (ctx.myRole === "deputy" && target.role === "deputy") ||
      (ctx.myRole === "outlaw" && target.role === "outlaw"));
  const isGuaranteedAlly =
    !ctx.snapshot.is3PlayerVariant &&
    ((ctx.myRole === "deputy" && target.isSheriff) ||
      (ctx.myRole === "renegade" && ctx.difficulty !== "hard" && target.isSheriff && estOutlaws >= 0.8 && target.hp <= 2) ||
      isSameRevealedTeam);

  const h = computeHostility(target, ctx);
  if (isGuaranteedAlly || h <= -30) return "ALLY_RESCUE";
  return h >= 25 ? "HOSTILE" : "NEUTRAL";
}

// Compute attack score with safety locks
export function scoreAttackTarget(target: SanitizedPlayerState, ctx: BotDecisionContext, options: AttackScoreOptions = {}): number {
  if (target.id === ctx.botId || target.isDead || (!target.isGhost && target.hp <= 0)) return -Infinity;
  if (options.card && isImmuneToCard(target, options.card, ctx.me, ctx.snapshot)) return -Infinity;

  const contenders = getLivingContenders(ctx.snapshot);
  const maxThreat = Math.max(1, ...contenders.map((p) => computeThreat(p, ctx.snapshot)));
  const threatNorm = computeThreat(target, ctx.snapshot) / maxThreat;

  let hostility = computeHostility(target, ctx);
  const estOutlaws = estimateLivingRoleCount(ctx, "outlaw");
  const isPotentialKill = options.isLethalAttempt ?? target.hp <= 1;
  const targetDef = estimateTargetDefense(target, ctx.snapshot);
  const pDeputy = getRoleProb(target, ctx, "deputy");
  const pOutlaw = getRoleProb(target, ctx, "outlaw");
  const deadManMult =
    EventRuleRegistry.getCapabilities(ctx.snapshot).allowsDeadManRevive && !target.isSheriff ? 0.35 : 1.0;

  let finishBonus = 0;
  let penalty = 0;
  let hasSpecialFinishBounty = false;

  if (ctx.snapshot.is3PlayerVariant && contenders.length === 3) {
    const quarryRole = get3PQuarryRole(ctx.myRole);
    if (target.role === quarryRole) {
      if (isPotentialKill) {
        finishBonus += 50 * deadManMult;
        hasSpecialFinishBounty = true;
      }
    } else if (isPotentialKill) {
      const quarryPlayer = contenders.find((p) => p.role === quarryRole);
      if (quarryPlayer ? quarryPlayer.hp >= 2 : true) penalty += 160;
    }
  } else if (ctx.snapshot.is3PlayerVariant && contenders.length === 2 && isPotentialKill) {
    finishBonus += 80;
    hasSpecialFinishBounty = true;
  }

  // Sheriff anti-Deputy kill lock
  if (ctx.myRole === "sheriff" && isPotentialKill && pDeputy >= 0.28) penalty += 180;

  // Renegade early Sheriff kill lock
  if (ctx.difficulty === "hard" && ctx.myRole === "renegade" && target.isSheriff && !ctx.snapshot.is3PlayerVariant) {
    if (contenders.length >= 3 && (isPotentialKill || target.hp <= 1)) penalty += 1000;
  } else if (ctx.myRole === "renegade" && target.isSheriff && contenders.length >= 3 && estOutlaws > 0.25) {
    if (target.hp <= 1) penalty += 300;
    else if (target.hp === 2 && estOutlaws >= 0.8) penalty += 150;
  }

  // Outlaw bounty on dying ally
  if (ctx.myRole === "outlaw" && !target.isSheriff && pOutlaw >= 0.5 && isPotentialKill) {
    const sheriff = getPlayerById(ctx.snapshot, ctx.snapshot.sheriffId);
    if (sheriff && !sheriff.isDead && sheriff.hp <= 2 && targetDef <= 0.6) {
      hostility = 45;
      finishBonus += 35 * deadManMult;
      hasSpecialFinishBounty = true;
    }
  }

  if (!hasSpecialFinishBounty) {
    if (hostility >= 50 && isPotentialKill) finishBonus += (42 - Math.min(24, targetDef * 12)) * deadManMult;
    else if (hostility >= 50 && target.hp <= 2) finishBonus += 14;
  }

  if (!options.ignoreElGringo && hasSkill(target, "El Gringo", ctx.snapshot) && ctx.hand.length <= 2) {
    const maxKeep = Math.max(0, ...ctx.hand.map((c) => evaluateKeepValue(c, ctx)));
    if (maxKeep >= 78 && !isPotentialKill) penalty += 26;
  }

  return hostility * (0.6 + 0.4 * threatNorm) + finishBonus - penalty - Math.min(18, targetDef * 6);
}

// Score Jail target with anti-loop guard
export function scoreJailTarget(
  target: SanitizedPlayerState, ctx: BotDecisionContext, jailCard: EngineCard, options: JailScoreOptions = {}
): number {
  if (target.id === ctx.botId || target.isDead || target.isGhost || target.isSheriff) return -Infinity;
  if ((target.judgements || []).some((j) => j.type === "JAIL")) return -Infinity;
  if (isImmuneToCard(target, jailCard, ctx.me, ctx.snapshot)) return -Infinity;
  if (ctx.turnMemory.freedJailTargetIdsThisTurn?.has(target.id)) return -Infinity;

  const contenders = getLivingContenders(ctx.snapshot);
  const threat = computeThreat(target, ctx.snapshot);
  const stance = resolveManipulationStance(target, ctx);

  if (ctx.snapshot.is3PlayerVariant) {
    if (contenders.length === 3) {
      const quarryRole = get3PQuarryRole(ctx.myRole);
      if (target.role !== quarryRole) {
        const quarryPlayer = contenders.find((p) => p.role === quarryRole);
        const quarryJailed = Boolean(quarryPlayer && (quarryPlayer.judgements || []).some((j) => j.type === "JAIL"));
        if (!(quarryJailed && ctx.me.hp <= 2 && threat >= 3.2)) return -Infinity;
      }
    }
  } else {
    if (stance !== "HOSTILE") return -Infinity;
    if (ctx.myRole === "outlaw" && getRoleProb(target, ctx, "outlaw") >= 0.35) return -Infinity;
  }

  const h = computeHostility(target, ctx);
  const omegaTurn = computeTurnUrgency(ctx.snapshot, ctx.botId, target.id);
  let deltaJail = 0;
  let uncertPenalty = 0;
  let enemyShare = 1;

  if (ctx.difficulty === "hard") {
    if (isLawAlliance(ctx)) enemyShare = computeLawEnemyShare(target, ctx);
    const metrics = computeSheriffThreatMetrics(target, ctx, options.virtualState);
    const estOutlaws = estimateLivingRoleCount(ctx, "outlaw");
    const aStar = findNearestAllyAfterBot(ctx, estOutlaws);
    const soleBlocker = aStar ? checkIsSoleBlocker(target, aStar, ctx) : false;
    deltaJail = 24 * metrics.expectedDamage * omegaTurn + 18 * (soleBlocker ? 1 : 0) * omegaTurn;

    const uTarget = computeRoleUncertainty(target, ctx);
    if (uTarget > 0) {
      const hasClearerEnemy = ctx.alivePlayers.some(
        (j) =>
          j.id !== ctx.botId && j.id !== target.id && !j.isGhost &&
          computeHostility(j, ctx) >= 55 && computeRoleUncertainty(j, ctx) < 0.45
      );
      if (hasClearerEnemy) uncertPenalty = 18 * uTarget;
    }
  }

  return 0.9 * h + enemyShare * (14 * threat * (0.55 + 0.45 * omegaTurn) + deltaJail) - uncertPenalty;
}

function isLawAlliance(ctx: BotDecisionContext): boolean {
  return !ctx.snapshot.is3PlayerVariant && (ctx.myRole === "sheriff" || ctx.myRole === "deputy");
}

// Price theft from probable Deputy
export function computeFriendlyTheftCost(target: SanitizedPlayerState, ctx: BotDecisionContext, value: number): number {
  if (ctx.difficulty !== "hard" || !isLawAlliance(ctx)) return 0;
  return 0.6 * getRoleProb(target, ctx, "deputy") * value;
}

// Value one strip for Outlaw team
function computeTeamStripGain(
  targetId: string, state: VirtualTurnState, ctx: BotDecisionContext, removed?: { area: string; card: EngineCard }
): number {
  const metrics = state.playerMetrics.get(targetId);
  if (!metrics) return 0;
  const next: ResponseTurnState = { ...state };
  if (removed?.area === "EQUIPMENT") {
    next.equipByPlayer = new Map(state.equipByPlayer);
    next.equipByPlayer.set(targetId, (state.equipByPlayer.get(targetId) ?? []).filter((c) => c.id !== removed.card.id));
  } else {
    if (removed && !CardRegistry.isGreenDefenseCard(removed.card)) return 0;
    next.playerMetrics = new Map(state.playerMetrics);
    next.playerMetrics.set(targetId, {
      ...metrics,
      hand: Math.max(0, metrics.hand - (removed ? 0 : 1)),
      greenDef: Math.max(0, metrics.greenDef - (removed ? 1 : 0)),
    });
  }
  return computeOutlawStateValue(next, ctx) - computeOutlawStateValue(state, ctx);
}

// Score heal target
export function scoreHealTarget(target: SanitizedPlayerState, ctx: BotDecisionContext): number {
  if (target.isDead || target.isGhost || target.hp >= target.maxHp) return -Infinity;
  if (target.id === ctx.botId) return ctx.me.hp <= 1 ? 110 : ctx.me.hp <= 2 ? 80 : 42;
  if (ctx.snapshot.is3PlayerVariant) return -100;
  if (ctx.difficulty === "hard" && ctx.myRole === "renegade" && target.isSheriff) {
    const hostility = computeHostility(target, ctx);
    return hostility <= -30 ? -hostility : -100;
  }

  const estOutlaws = estimateLivingRoleCount(ctx, "outlaw");
  const outlawDmgBeforeS = computeOutlawDmgBeforeSheriff(ctx);
  const emergencyHealS =
    target.isSheriff && outlawDmgBeforeS >= 0.75 * Math.max(1, target.hp)
      ? 25 * clamp(outlawDmgBeforeS / Math.max(1, target.hp), 0.5, 1.4)
      : 0;

  if (ctx.myRole === "deputy" && target.isSheriff) {
    return (target.hp <= 1 ? 125 : target.hp <= 2 ? 96 : 52) + emergencyHealS;
  }
  if (ctx.myRole === "renegade" && target.isSheriff && estOutlaws >= 0.8) {
    return (target.hp <= 1 ? 105 : target.hp <= 2 ? 68 : -20) + emergencyHealS;
  }
  return computeHostility(target, ctx) <= -60 && target.hp <= 2 ? 65 : -100;
}

// Pick best card area for steal/destroy
export function pickBestManipulationArea(
  target: SanitizedPlayerState, isSteal: boolean, ctx: BotDecisionContext, options: ManipulationAreaOptions = {}
): ManipulationSelection | null {
  const allowHand = options.allowHand ?? true;
  if (options.sourceCard && isImmuneToCard(target, options.sourceCard, ctx.me, ctx.snapshot)) return null;

  const stance = resolveManipulationStance(target, ctx);
  const hostility = computeHostility(target, ctx);
  const turnUrgency = computeTurnUrgency(ctx.snapshot, ctx.botId, target.id);
  const selfPlaced = options.selfPlacedJailCardIds ?? ctx.selfPlacedJailCardIds;
  const inPlay = getAllInPlayCards(target);

  const sheriff = getPlayerById(ctx.snapshot, ctx.snapshot.sheriffId);
  const teamState =
    stance === "HOSTILE" && target.isSheriff && usesOutlawStateValue(ctx) ? options.virtualState : undefined;
  let sheriffManipThreat = 0;
  if (ctx.difficulty === "hard" && !ctx.snapshot.is3PlayerVariant && sheriff && !sheriff.isDead) {
    if (!target.isSheriff && (ctx.myRole === "sheriff" || ctx.myRole === "deputy" || ctx.myRole === "renegade")) {
      sheriffManipThreat = computeSheriffThreatMetrics(target, ctx, options.virtualState).expectedDamage;
    }
  }

  let best: ManipulationSelection | null = null;
  let bestRank = -Infinity;
  const consider = (selection: ManipulationSelection, teamGain: number): void => {
    const rank = selection.utility + teamGain;
    if (best && rank <= bestRank) return;
    best = selection;
    bestRank = rank;
  };
  for (const entry of inPlay) {
    const entryName = normName(entry.card.name);
    if (entry.area === "JUDGEMENT") {
      if (entryName === "JAIL" && ctx.turnMemory.jailedTargetIdsThisTurn?.has(target.id)) continue;
      if (selfPlaced?.has(entry.card.id) && hostility > -45) continue;
    }

    let base = evaluateInPlayCardValue(entry.card, entry.area, target, stance, turnUrgency);
    if (!Number.isFinite(base)) continue;

    if (stance === "HOSTILE" && entry.area !== "JUDGEMENT") {
      if (isSteal) base += evaluateKeepValue(entry.card, ctx) * 0.25;
      base += computeStripUnlockBonus(target, entry.card, ctx);
      if (sheriffManipThreat >= 0.7 && isSheriffOffenseCard(entry)) base += 20 * sheriffManipThreat;
    }

    const weighted =
      stance === "HOSTILE"
        ? base * (0.55 + 0.45 * Math.min(1, hostility / 100)) - computeFriendlyTheftCost(target, ctx, Math.max(0, base))
        : base;
    const gain =
      teamState && entry.area !== "JUDGEMENT" && !entry.isDelay ? computeTeamStripGain(target.id, teamState, ctx, entry) : 0;
    consider({ targetArea: entry.area, targetCardId: entry.card.id, utility: weighted }, gain);
  }

  if (allowHand && target.handCount > 0) {
    const weighted =
      stance === "HOSTILE"
        ? (58 + (target.handCount <= 2 ? 16 : 0) + (isSteal ? 18 : 0)) *
          (0.85 + 0.15 * turnUrgency) *
          (0.55 + 0.45 * Math.min(1, hostility / 100)) -
          computeFriendlyTheftCost(target, ctx, 70)
        : stance === "NEUTRAL"
        ? -40
        : -90;
    consider({ targetArea: "HAND", utility: weighted }, teamState ? computeTeamStripGain(target.id, teamState, ctx) : 0);
  }

  return best;
}

function isSheriffOffenseCard(entry: { area: string; card: EngineCard; isDelay?: boolean }): boolean {
  const name = normName(entry.card.name);
  if (entry.area === "EQUIPMENT") {
    return (
      name === "VOLCANIC" || name === "SCOPE" || name === "BINOCULAR" ||
      (entry.card.weaponRange ?? CardRegistry.get(entry.card)?.weaponRange ?? 0) >= 2
    );
  }
  return entry.area === "GREEN" && !entry.isDelay && GREEN_ATTACK_NAMES.has(name);
}

// Estimate strip unlock bonus
function computeStripUnlockBonus(target: SanitizedPlayerState, removedCard: EngineCard, ctx: BotDecisionContext): number {
  const name = normName(removedCard.name);
  const readyBangCount = ctx.hand.filter((c) => {
    const n = normName(c.name);
    return n === "BANG!" || n === "PUNCH" || (n === "MISSED!" && hasSkill(ctx.me, "Calamity Janet", ctx.snapshot));
  }).length;
  if (readyBangCount === 0) return 0;

  const curDist = calculateDistance(ctx.snapshot, ctx.me, target);
  const newDist = calculateDistance(ctx.snapshot, ctx.me, target, { removedDefenderCardId: removedCard.id });
  const range = getWeaponRange(ctx.snapshot, ctx.me);

  let bonus = 0;
  if (curDist > range && newDist <= range) bonus += 38 + Math.min(2, readyBangCount) * 14;
  else if (curDist > 1 && newDist === 1 && ctx.hand.some((c) => normName(c.name) === "PANIC!")) bonus += 24;
  const canFollowUp = ctx.difficulty !== "hard" || newDist <= range;
  if (canFollowUp && (name === "BARREL" || name === "BIBLE")) bonus += 22 + (target.hp <= 2 ? 16 : 0);
  return bonus;
}
