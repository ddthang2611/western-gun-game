import { SanitizedGameState, SanitizedPlayerState } from "../../engine/core/state/fog_of_war";
import { CardRegistry } from "../../engine/rules/cards/card_registry";
import { SkillRegistry } from "../../engine/rules/cards/skill_registry";
import { EventRuleRegistry } from "../../engine/rules/events/event_rule_registry";
import { EngineCard } from "../../engine/types/cards";
import { RoleType } from "../../engine/types/state";
import { estimateTargetDefense } from "../bot_card_evaluator";
import {
  calculateDistance, calculateVirtualDistance, getAlivePlayers,
  getEquippedBlueCards, getLivingContenders, getPlayerById, getWeaponRange,
} from "../bot_state_utils";
import { BotDecisionContext, VirtualTurnState } from "../bot_types";
import { usesOutlawStateValue } from "./bot_outlaw_strategy";
import { computeRenegadeHostility } from "./bot_renegade_strategy";

export const GREEN_ATTACK_NAMES = new Set(["BUFFALO RIFLE", "PEPPERBOX", "DERRINGER", "KNIFE", "HOWITZER"]);

export function normName(name: string): string {
  const u = (name || "").trim().toUpperCase();
  return u === "BINOCULARS" ? "BINOCULAR" : u;
}

export function getRoleProb(player: SanitizedPlayerState, ctx: BotDecisionContext, role: "deputy" | "outlaw" | "renegade"): number {
  if (player.id === ctx.botId) return ctx.myRole === role ? 1 : 0;
  if (player.isSheriff) return 0;
  if (player.role !== "UNKNOWN") return player.role === role ? 1 : 0;
  return ctx.beliefs.get(player.id)?.[role] ?? (role === "outlaw" ? 0.5 : 0.25);
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

// Resolve circular 3-player quarry role
export function get3PQuarryRole(myRole: RoleType): RoleType {
  if (myRole === "deputy") return "renegade";
  if (myRole === "renegade") return "outlaw";
  if (myRole === "outlaw") return "deputy";
  return "outlaw";
}

// Estimate living hidden role count
export function estimateLivingRoleCount(ctx: BotDecisionContext, role: "deputy" | "outlaw" | "renegade"): number {
  let sum = 0;
  for (const p of ctx.alivePlayers) {
    if (p.isGhost) continue;
    if (p.id === ctx.botId) {
      if (ctx.myRole === role) sum += 1;
    } else if (p.role === role) {
      sum += 1;
    } else if (p.role === "UNKNOWN") {
      sum += ctx.beliefs.get(p.id)?.[role] ?? 0;
    }
  }
  return sum;
}

// Compute player threat index T(i)
export function computeThreat(player: SanitizedPlayerState, snapshot: SanitizedGameState): number {
  const weaponRange = getWeaponRange(snapshot, player);
  const hasVolcanic = normName(player.equipments?.weapon?.name || "") === "VOLCANIC";
  const weaponBonus = hasVolcanic ? 1.15 : weaponRange * 0.22;

  let equipBonus = 0;
  if (player.equipments?.barrel) equipBonus += 0.6;
  if (player.equipments?.horseDef) equipBonus += 0.5;
  if (player.equipments?.horseOff) equipBonus += 0.35;
  equipBonus += (player.greenCards?.length || 0) * 0.3;

  let heroBonus = 0;
  for (const def of SkillRegistry.getActiveDefinitions(player, snapshot)) heroBonus += def.aiMeta?.threatBonus ?? 0;

  return 1.0 + 0.35 * Math.max(0, player.hp) + 0.25 * Math.min(player.handCount, 6) + weaponBonus + equipBonus + heroBonus;
}

// Compute role-specific hostility H(i)
export function computeHostility(target: SanitizedPlayerState, ctx: BotDecisionContext): number {
  if (target.id === ctx.botId || target.isDead) return -100;
  const contenders = getLivingContenders(ctx.snapshot);

  if (ctx.snapshot.is3PlayerVariant) {
    if (contenders.length <= 2) return 100;
    return target.role === get3PQuarryRole(ctx.myRole) ? 100 : 10;
  }
  if (contenders.length <= 2) return ctx.myRole === "deputy" && target.isSheriff ? -100 : 100;

  const isHard = ctx.difficulty === "hard";
  if (isHard && ctx.myRole === "renegade") {
    const balanced = computeRenegadeHostility(target, ctx);
    if (balanced !== undefined) return balanced;
  }

  const pDeputy = getRoleProb(target, ctx, "deputy");
  const pOutlaw = getRoleProb(target, ctx, "outlaw");
  const pRenegade = getRoleProb(target, ctx, "renegade");
  const estOutlaws = estimateLivingRoleCount(ctx, "outlaw");

  if (ctx.myRole === "sheriff") {
    let h = 100 * pOutlaw + (estOutlaws < 0.25 ? 100 : 55) * pRenegade - (isHard ? 115 : 95) * pDeputy;
    if (estOutlaws < 0.25 && contenders.length <= 3) {
      const swing = ctx.swingScores.get(target.id) ?? 0;
      if (swing > 0.3 && target.hp >= 2) h += Math.min(25, swing * 12);
    }
    return clamp(h, -100, 100);
  }
  if (ctx.myRole === "deputy") {
    return target.isSheriff ? -100 : clamp(100 * pOutlaw + 65 * pRenegade - (isHard ? 105 : 85) * pDeputy, -100, 100);
  }
  if (ctx.myRole === "outlaw") {
    return target.isSheriff ? 100 : clamp(75 * pDeputy + 45 * pRenegade - 70 * pOutlaw, -100, 100);
  }
  if (ctx.myRole === "renegade") {
    if (target.isSheriff) {
      if (estOutlaws >= 0.8 && target.hp <= 2) return -80;
      if (estOutlaws >= 0.8 && target.hp === 3) return -25;
      if (estOutlaws <= 1.2 && target.hp >= 4) return 30;
      return -15;
    }
    return clamp(95 * pOutlaw + 80 * pDeputy + 20 * pRenegade, -100, 100);
  }
  return 20;
}

export interface SheriffThreatMetrics {
  expectedDamage: number;
  killSheriffRatio: number;
  burstCount: number;
  reachFactor: number;
  pierceProb: number;
  turnsUntilAttacker: number;
  turnsUntilSheriff: number;
  actsBeforeSheriff: boolean;
}

export interface TargetStrategicBreakdown {
  tempoBonus: number;
  bridgeBonus: number;
  protectSheriffBonus: number;
  collapseBonus: number;
  immediateWinBonus: number;
  uncertaintyPenalty: number;
  totalDelta: number;
}

export interface TargetStrategicParams {
  hitProb?: number;
  killProb?: number;
  virtualState?: VirtualTurnState;
  isAoe?: boolean;
}

export function computeRoleUncertainty(player: SanitizedPlayerState, ctx: BotDecisionContext): number {
  if (player.id === ctx.botId || player.isSheriff || player.role !== "UNKNOWN") return 0;
  const b = ctx.beliefs.get(player.id) ?? { deputy: 0.25, outlaw: 0.5, renegade: 0.25 };
  const entropy = -(
    b.deputy * Math.log(Math.max(b.deputy, 1e-6)) +
    b.outlaw * Math.log(Math.max(b.outlaw, 1e-6)) +
    b.renegade * Math.log(Math.max(b.renegade, 1e-6))
  );
  return clamp(entropy / Math.log(3), 0, 1);
}

export function computeTurnSteps(alive: SanitizedPlayerState[], direction: 1 | -1, fromId: string, toId: string): number {
  const n = alive.length;
  if (n === 0) return 0;
  const fromIdx = alive.findIndex((p) => p.id === fromId);
  const toIdx = alive.findIndex((p) => p.id === toId);
  if (fromIdx === -1 || toIdx === -1) return n;
  return direction === 1 ? (toIdx - fromIdx + n) % n : (fromIdx - toIdx + n) % n;
}

export function computeTurnUrgency(snapshot: SanitizedGameState, fromId: string, toId: string): number {
  const alive = getAlivePlayers(snapshot, true);
  const steps = computeTurnSteps(alive, snapshot.direction, fromId, toId);
  return steps <= 0 ? 1 : Math.pow(0.68, steps - 1);
}

export function getEffectiveHp(player: SanitizedPlayerState, virtualState?: VirtualTurnState): number {
  return virtualState?.playerMetrics.get(player.id)?.hp ?? player.hp;
}

export function getEffectiveHandCount(player: SanitizedPlayerState, virtualState?: VirtualTurnState): number {
  return virtualState?.playerMetrics.get(player.id)?.hand ?? player.handCount;
}

export function getEffectiveEquips(player: SanitizedPlayerState, virtualState?: VirtualTurnState): EngineCard[] {
  return virtualState?.equipByPlayer.get(player.id) ?? getEquippedBlueCards(player);
}

export function getEffectiveWeaponRange(
  player: SanitizedPlayerState, snapshot: SanitizedGameState,
  turnPlayer: SanitizedPlayerState | undefined, virtualState?: VirtualTurnState
): number {
  const weapon = getEffectiveEquips(player, virtualState).find((c) => CardRegistry.isWeaponCard(c) || Boolean(c.weaponRange));
  if (!weapon || EventRuleRegistry.negatesEquipment(snapshot)) return 1;
  if (
    turnPlayer && turnPlayer.id !== player.id &&
    SkillRegistry.getActiveDefinitions(turnPlayer, snapshot).some((d) => Boolean(d.passive?.negateOthersInPlayDuringOwnTurn))
  ) {
    return 1;
  }
  return weapon.weaponRange || CardRegistry.get(weapon)?.weaponRange || 1;
}

export function getEffectiveDistance(
  snapshot: SanitizedGameState, attacker: SanitizedPlayerState,
  defender: SanitizedPlayerState, turnPlayerId: string, virtualState?: VirtualTurnState
): number {
  const scoped = snapshot.turnPlayerId === turnPlayerId ? snapshot : { ...snapshot, turnPlayerId };
  return virtualState
    ? calculateVirtualDistance(virtualState, scoped, attacker.id, defender.id)
    : calculateDistance(scoped, attacker, defender);
}

export function isProtectedAlly(player: SanitizedPlayerState, ctx: BotDecisionContext, estOutlaws: number): boolean {
  if (player.id === ctx.botId) return true;
  if (ctx.snapshot.is3PlayerVariant) return false;
  if (player.isSheriff && (ctx.myRole === "deputy" || (ctx.myRole === "renegade" && estOutlaws >= 0.8))) {
    return true;
  }
  return computeHostility(player, ctx) <= -50;
}

export function findNearestAllyAfterBot(ctx: BotDecisionContext, estOutlaws: number): SanitizedPlayerState | undefined {
  const alive = getAlivePlayers(ctx.snapshot, true);
  let best: SanitizedPlayerState | undefined;
  let bestSteps = Infinity;
  for (const p of alive) {
    if (p.id === ctx.botId || !isProtectedAlly(p, ctx, estOutlaws)) continue;
    const steps = computeTurnSteps(alive, ctx.snapshot.direction, ctx.botId, p.id);
    if (steps > 0 && steps < bestSteps) {
      bestSteps = steps;
      best = p;
    }
  }
  return best;
}

export function checkIsSoleBlocker(target: SanitizedPlayerState, ally: SanitizedPlayerState, ctx: BotDecisionContext): boolean {
  const alive = getAlivePlayers(ctx.snapshot, true);
  const allySteps = computeTurnSteps(alive, ctx.snapshot.direction, ctx.botId, ally.id);
  const targetSteps = computeTurnSteps(alive, ctx.snapshot.direction, ctx.botId, target.id);
  if (targetSteps <= 0 || targetSteps >= allySteps) return false;
  const blockers = alive.filter((e) => {
    if (e.id === ctx.botId) return false;
    const steps = computeTurnSteps(alive, ctx.snapshot.direction, ctx.botId, e.id);
    return steps >= 1 && steps < allySteps && computeHostility(e, ctx) >= 45;
  });
  return blockers.length === 1 && blockers[0].id === target.id;
}

// Compute expected next-turn Sheriff damage
export function computeSheriffThreatMetrics(
  player: SanitizedPlayerState, ctx: BotDecisionContext, virtualState?: VirtualTurnState
): SheriffThreatMetrics {
  const alive = getAlivePlayers(ctx.snapshot, true);
  const sheriff = getPlayerById(ctx.snapshot, ctx.snapshot.sheriffId);
  const turnsUntilAttacker = computeTurnSteps(alive, ctx.snapshot.direction, ctx.botId, player.id);
  const turnsUntilSheriff = sheriff ? computeTurnSteps(alive, ctx.snapshot.direction, ctx.botId, sheriff.id) : alive.length;
  const actsBeforeSheriff = turnsUntilAttacker > 0 && turnsUntilAttacker < turnsUntilSheriff;

  if (ctx.snapshot.is3PlayerVariant || !sheriff || sheriff.isDead || player.isDead || player.isSheriff) {
    return {
      expectedDamage: 0, killSheriffRatio: 0, burstCount: 0, reachFactor: 0,
      pierceProb: 0, turnsUntilAttacker, turnsUntilSheriff, actsBeforeSheriff: false,
    };
  }

  const negatesEquip = EventRuleRegistry.negatesEquipment(ctx.snapshot);
  const etaSermon = EventRuleRegistry.getCapabilities(ctx.snapshot).forbidsTurnBang ? 0.3 : 1.0;
  const hPlayer = player.id === ctx.botId && virtualState ? virtualState.hand.length : getEffectiveHandCount(player, virtualState);
  const hSheriff = getEffectiveHandCount(sheriff, virtualState);
  const hpSheriff = getEffectiveHp(sheriff, virtualState);

  const uEquips = getEffectiveEquips(player, virtualState);
  const hasVolcanic = !negatesEquip && uEquips.some((c) => normName(c.name) === "VOLCANIC");
  const uSkills = SkillRegistry.getActiveDefinitions(player, ctx.snapshot);
  const unlimitedBang = hasVolcanic || uSkills.some((d) => Boolean(d.passive?.unlimitedBang));
  const isDocHolyday = uSkills.some((d) => d.activeSkill?.code === "DOC_HOLYDAY_BANG");
  const isBelle = uSkills.some((d) => Boolean(d.passive?.negateOthersInPlayDuringOwnTurn));
  const isSlab = uSkills.some((d) => (d.passive?.standardBangMissedRequired ?? 1) >= 2);

  const readyGreenAtk = negatesEquip
    ? 0
    : (player.greenCards || []).filter((g) => !g.isDelay && GREEN_ATTACK_NAMES.has(normName(g.card.name))).length;
  const hasGlobalGreenAtk = !negatesEquip && (player.greenCards || []).some((g) => {
    const n = normName(g.card.name);
    return !g.isDelay && (n === "BUFFALO RIFLE" || n === "HOWITZER");
  });

  const burstCount =
    etaSermon * (unlimitedBang ? Math.min(4.0, 0.35 * (hPlayer + 2)) : Math.min(1.0, 0.4 * (hPlayer + 2)) + (isDocHolyday && hPlayer >= 1 ? 0.65 : 0)) +
    readyGreenAtk;

  const dist = getEffectiveDistance(ctx.snapshot, player, sheriff, player.id, virtualState);
  const weaponRange = getEffectiveWeaponRange(player, ctx.snapshot, player, virtualState);
  const reachFactor = dist <= weaponRange ? 1.0 : hasGlobalGreenAtk || hPlayer >= 3 ? 0.55 : 0.15;

  const sEquips = getEffectiveEquips(sheriff, virtualState);
  const sSkills = SkillRegistry.getActiveDefinitions(sheriff, ctx.snapshot);
  const sHasBarrelEquip = !negatesEquip && sEquips.some((c) => normName(c.name) === "BARREL");
  const barrelEff = sHasBarrelEquip || sSkills.some((d) => Boolean(d.passive?.innateBarrel));
  const gSheriff = negatesEquip
    ? 0
    : virtualState?.playerMetrics.get(sheriff.id)?.greenDef ??
      (sheriff.greenCards || []).filter((g) => !g.isDelay && CardRegistry.isGreenDefenseCard(g.card)).length;
  const hasDefEquip = !negatesEquip && (
    sHasBarrelEquip ||
    sEquips.some((c) => { const n = normName(c.name); return n === "MUSTANG" || n === "HIDEOUT"; }) ||
    gSheriff > 0
  );

  const pierceProb = clamp(
    1 - 0.18 * Math.min(hSheriff, 4) - 0.2 * (barrelEff && !isBelle ? 1 : 0) -
      0.15 * Math.min(gSheriff, 2) * (!isBelle ? 1 : 0) + 0.25 * (isSlab ? 1 : 0) + 0.18 * (isBelle && hasDefEquip ? 1 : 0),
    0.15,
    0.95
  );

  const jailed = virtualState?.playerMetrics.get(player.id)?.jailed ?? (player.judgements || []).some((j) => j.type === "JAIL");
  const expectedDamage = (jailed && !player.isGhost ? 0.25 : 1.0) * reachFactor * burstCount * pierceProb;
  const killSheriffRatio = clamp(expectedDamage / Math.max(1, hpSheriff), 0, 1.5);

  return {
    expectedDamage, killSheriffRatio, burstCount, reachFactor,
    pierceProb, turnsUntilAttacker, turnsUntilSheriff, actsBeforeSheriff,
  };
}

export function computeOutlawDmgBeforeSheriff(ctx: BotDecisionContext, virtualState?: VirtualTurnState): number {
  const sheriff = getPlayerById(ctx.snapshot, ctx.snapshot.sheriffId);
  if (!sheriff || sheriff.isDead || ctx.snapshot.is3PlayerVariant) return 0;
  let total = 0;
  for (const u of ctx.alivePlayers) {
    if (u.id === sheriff.id || u.isDead) continue;
    const metrics = computeSheriffThreatMetrics(u, ctx, virtualState);
    if (metrics.actsBeforeSheriff) total += getRoleProb(u, ctx, "outlaw") * metrics.expectedDamage;
  }
  return total;
}

// Discount targets who may be Deputies
export function computeLawEnemyShare(target: SanitizedPlayerState, ctx: BotDecisionContext): number {
  return clamp(1 - 2 * getRoleProb(target, ctx, "deputy"), 0, 1);
}

// Compute hard-mode strategic target modifiers
export function evaluateTargetStrategicModifiers(
  target: SanitizedPlayerState, ctx: BotDecisionContext, params: TargetStrategicParams = {}
): TargetStrategicBreakdown {
  if (target.id === ctx.botId || target.isDead) {
    return {
      tempoBonus: 0, bridgeBonus: 0, protectSheriffBonus: 0,
      collapseBonus: 0, immediateWinBonus: 0, uncertaintyPenalty: 0, totalDelta: 0,
    };
  }

  const vs = params.virtualState;
  const hitProb = params.hitProb ?? 1 - clamp(estimateTargetDefense(target, ctx.snapshot) * 0.25, 0.05, 0.85);
  const killProb = params.killProb ?? (getEffectiveHp(target, vs) <= 1 ? hitProb * 0.85 : 0);

  const alive = getAlivePlayers(ctx.snapshot, true);
  const estOutlaws = estimateLivingRoleCount(ctx, "outlaw");
  const estRenegades = estimateLivingRoleCount(ctx, "renegade");
  const hostility = computeHostility(target, ctx);
  const omegaTurn = computeTurnUrgency(ctx.snapshot, ctx.botId, target.id);

  const threat = computeThreat(target, ctx.snapshot);
  const jailed = vs?.playerMetrics.get(target.id)?.jailed ?? (target.judgements || []).some((j) => j.type === "JAIL");
  const targetWeaponRange = getEffectiveWeaponRange(target, ctx.snapshot, target, vs);

  let maxAllyThreat = 0;
  for (const ally of alive) {
    if (!isProtectedAlly(ally, ctx, estOutlaws)) continue;
    if (getEffectiveDistance(ctx.snapshot, target, ally, target.id, vs) <= targetWeaponRange) {
      const allyHp = getEffectiveHp(ally, vs);
      const val = 1 + (allyHp <= 2 ? 0.8 : 0) + (ally.isSheriff && allyHp <= 2 ? 0.7 : 0);
      if (val > maxAllyThreat) maxAllyThreat = val;
    }
  }
  const dNext = (1 - 0.65 * (jailed ? 1 : 0)) * (threat + 0.55 * maxAllyThreat);
  const isLaw = ctx.myRole === "sheriff" || ctx.myRole === "deputy";
  const enemyShare = isLaw ? computeLawEnemyShare(target, ctx) : 1;
  const tempoBonus = hostility >= 35 ? enemyShare * omegaTurn * 18 * dNext * (0.45 + 0.55 * killProb) : 0;

  let bridgeBonus = 0;
  const aStar = findNearestAllyAfterBot(ctx, estOutlaws);
  if (aStar && hostility >= 45) {
    const tTarget = computeTurnSteps(alive, ctx.snapshot.direction, ctx.botId, target.id);
    const tAlly = computeTurnSteps(alive, ctx.snapshot.direction, ctx.botId, aStar.id);
    if (tTarget > 0 && tTarget < tAlly) {
      const soleBlocker = checkIsSoleBlocker(target, aStar, ctx);
      const allyHp = getEffectiveHp(aStar, vs);
      bridgeBonus = killProb * omegaTurn * (22 + (aStar.isSheriff ? 12 : 0) + (soleBlocker ? 10 : 0) + (allyHp <= 2 ? 8 : 0));
    }
  }

  // Protect Sheriff from Outlaw pressure
  let protectSheriffBonus = 0;
  const sheriff = getPlayerById(ctx.snapshot, ctx.snapshot.sheriffId);

  if (!ctx.snapshot.is3PlayerVariant && sheriff && !sheriff.isDead) {
    const hpSheriff = getEffectiveHp(sheriff, vs);
    if (
      isLaw && !target.isSheriff && hostility >= 35 && estOutlaws >= 0.8 &&
      (hpSheriff <= 2 || computeOutlawDmgBeforeSheriff(ctx, vs) >= 0.75 * hpSheriff)
    ) {
      const metrics = computeSheriffThreatMetrics(target, ctx, vs);
      protectSheriffBonus =
        1.25 * enemyShare * omegaTurn *
        (28 * metrics.expectedDamage + 36 * metrics.killSheriffRatio * killProb) *
        (1 + 0.35 * (metrics.actsBeforeSheriff ? 1 : 0));
    }
  }

  // Geometric seat-collapse bonus
  const collapseBonus =
    killProb > 0 && alive.length > 2 ? killProb * computeSeatCollapseDelta(target, alive, ctx, vs) : 0;

  // Immediate game-win bonus
  const nLiving = getLivingContenders(ctx.snapshot).filter((p) => {
    const m = vs?.playerMetrics.get(p.id);
    return m ? m.survivalProb > 0 : true;
  }).length;
  const pOutlaw = getRoleProb(target, ctx, "outlaw");
  const pRenegade = getRoleProb(target, ctx, "renegade");
  let immediateWinBonus = 0;
  if ((ctx.myRole === "outlaw" || (ctx.myRole === "renegade" && nLiving === 2)) && target.isSheriff) {
    immediateWinBonus = 220 * killProb;
  } else if (
    (ctx.myRole === "sheriff" || ctx.myRole === "deputy") &&
    estOutlaws + estRenegades <= 1.15 &&
    pOutlaw + pRenegade >= 0.85
  ) {
    immediateWinBonus = 180 * killProb;
  } else if (ctx.snapshot.is3PlayerVariant && (nLiving === 2 || target.role === get3PQuarryRole(ctx.myRole))) {
    immediateWinBonus = 180 * killProb;
  }

  // Role-uncertainty penalty
  let uncertaintyPenalty = 0;
  const uTarget = computeRoleUncertainty(target, ctx);
  if (uTarget > 0) {
    const pAlly =
      isLaw
        ? getRoleProb(target, ctx, "deputy")
        : ctx.myRole === "outlaw"
        ? pOutlaw
        : 0;
    if (pAlly >= 0.22) {
      const hasClearerEnemy = alive.some(
        (j) =>
          j.id !== ctx.botId && j.id !== target.id && !j.isGhost &&
          computeHostility(j, ctx) >= 65 && computeRoleUncertainty(j, ctx) < 0.45
      );
      if (hasClearerEnemy) uncertaintyPenalty = (isLaw ? 60 * pAlly : 16) * uTarget;
    }
  }

  const totalDelta =
    tempoBonus + bridgeBonus + protectSheriffBonus + collapseBonus + immediateWinBonus - uncertaintyPenalty;

  return {
    tempoBonus, bridgeBonus, protectSheriffBonus,
    collapseBonus, immediateWinBonus, uncertaintyPenalty, totalDelta,
  };
}

function computeSeatCollapseDelta(
  target: SanitizedPlayerState, alive: SanitizedPlayerState[], ctx: BotDecisionContext, vs?: VirtualTurnState
): number {
  const aliveAfterKill = alive.filter((p) => p.id !== target.id);
  const virtualAfterKill: VirtualTurnState | undefined = vs ? { ...vs, playerMetrics: new Map(vs.playerMetrics) } : undefined;
  if (virtualAfterKill) {
    const prevM = virtualAfterKill.playerMetrics.get(target.id);
    virtualAfterKill.playerMetrics.set(target.id, {
      hp: 0, hand: prevM?.hand ?? 0, greenDef: prevM?.greenDef ?? 0, jailed: prevM?.jailed ?? false, survivalProb: 0,
    });
  }
  const reducedSnap: SanitizedGameState = {
    ...ctx.snapshot,
    players: ctx.snapshot.players.map((p) => p.id === target.id ? { ...p, isDead: true, hp: 0, isGhost: false } : p),
  };
  const meRange = getEffectiveWeaponRange(ctx.me, ctx.snapshot, ctx.me, vs);
  const meHp = getEffectiveHp(ctx.me, vs);
  let reachPlus = 0;
  let exposeMinus = 0;

  for (const k of aliveAfterKill) {
    if (k.id === ctx.botId || computeHostility(k, ctx) < 50) continue;
    const dBefore = getEffectiveDistance(ctx.snapshot, ctx.me, k, ctx.botId, vs);
    const dAfter = virtualAfterKill
      ? calculateVirtualDistance(virtualAfterKill, reducedSnap, ctx.botId, k.id)
      : calculateDistance(reducedSnap, ctx.me, k);
    if (dBefore > meRange && dAfter <= meRange) reachPlus += 14 + (k.isSheriff && !usesOutlawStateValue(ctx) ? 10 : 0);

    const kRange = getEffectiveWeaponRange(k, ctx.snapshot, k, vs);
    const eBefore = getEffectiveDistance(ctx.snapshot, k, ctx.me, k.id, vs);
    const eAfter = virtualAfterKill
      ? calculateVirtualDistance(virtualAfterKill, { ...reducedSnap, turnPlayerId: k.id }, k.id, ctx.botId)
      : calculateDistance({ ...reducedSnap, turnPlayerId: k.id }, k, ctx.me);
    if (eBefore > kRange && eAfter <= kRange) exposeMinus += 8 + (meHp <= 2 ? 10 : 0);
  }
  return reachPlus - exposeMinus;
}
