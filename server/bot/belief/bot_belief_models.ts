import { SetupDealer } from "../../engine/core/deck/setup_dealer";
import { SanitizedGameState } from "../../engine/core/state/fog_of_war";
import { CardRegistry } from "../../engine/rules/cards/card_registry";
import { DomainEvent } from "../../engine/types/actions";
import { EngineCard } from "../../engine/types/cards";
import { RoleType } from "../../engine/types/state";
import { calculateDistance, getPlayerById, getWeaponRange } from "../bot_state_utils";
import { BotRoleBelief } from "../bot_types";

export type HiddenRole = "deputy" | "outlaw" | "renegade";
export type EvidenceKind = "ATTACK" | "JAIL" | "STRIP_GOOD" | "SUPPORT";

export const HIDDEN_ROLES: HiddenRole[] = ["deputy", "outlaw", "renegade"];
export const BELIEF_FLOOR = 0.02;

export const GREEN_ATTACK_CARD_NAMES = new Set(["BUFFALO RIFLE", "PEPPERBOX", "DERRINGER", "KNIFE"]);

export const ATTACK_EVENT_TYPES = new Set([
  "BANG_ATTACK_LAUNCHED", "PUNCH_LAUNCHED", "SPRINGFIELD_LAUNCHED",
  "RICOCHET_SHOT_LAUNCHED", "DUEL_STARTED", "DOC_HOLYDAY_BANG",
]);

export const STRIP_EVENT_TYPES = new Set([
  "CARD_STOLEN_FROM_HAND", "CARD_DESTROYED_FROM_HAND",
  "EQUIPMENT_STOLEN", "EQUIPMENT_DESTROYED",
  "GREEN_CARD_STOLEN", "GREEN_CARD_DESTROYED",
]);

export const JUDGEMENT_EVENT_TYPES = new Set(["JUDGEMENT_STOLEN", "JUDGEMENT_DESTROYED"]);
export const AOE_EVENT_TYPES = new Set(["REACTION_AOE_LAUNCHED", "BRAWL_RESOLVED", "SALOON_HEALED"]);

export interface LikelihoodWeights {
  deputy: number;
  outlaw: number;
  renegade: number;
}

export interface SeenCardStats {
  seenHeartsCount: number;
  seenDeckTotal: number;
  seenRedCount: number;
  seenBlackCount: number;
}

export interface TurnAttackTracker {
  turnKey: string;
  turnPlayerId: string;
  attackedSheriff: boolean;
  passedReachableSheriff: boolean;
  omissionEvaluated: boolean;
}

export const PROBE_SPADE_CARD: EngineCard = {
  id: "__probe_spade", seq: 0, templateId: "__probe_spade", pack: "base",
  name: "PROBE", border: "brown", category: "brown", rank: "A", suit: "spades", desc: "",
};

export const PROBE_HEART_CARD: EngineCard = {
  ...PROBE_SPADE_CARD, id: "__probe_heart", templateId: "__probe_heart", suit: "hearts",
};

export const LIKELIHOOD_MATRIX = {
  ATTACK: {
    deputy: { deputy: 0.22, outlaw: 2.3, renegade: 1.55 },
    renegade: { deputy: 1.7, outlaw: 1.4, renegade: 0.6 },
    sheriffDefault: { deputy: 0.06, outlaw: 2.8, renegade: 0.9 },
    sheriffLowOutlaws: { deputy: 0.02, outlaw: 0.05, renegade: 4.5 },
    sheriffCritical: { deputy: 0.02, outlaw: 3.6, renegade: 0.2 },
  },
  JAIL: {
    sheriff: { deputy: 0.1, outlaw: 2.3, renegade: 0.75 },
    outlaw: { deputy: 1.9, outlaw: 0.38, renegade: 1.75 },
    deputy: { deputy: 0.28, outlaw: 2.15, renegade: 1.35 },
    renegade: { deputy: 1.0, outlaw: 1.0, renegade: 1.0 },
  },
  STRIP_GOOD: {
    sheriff: { deputy: 0.1, outlaw: 2.3, renegade: 0.75 },
    outlaw: { deputy: 1.9, outlaw: 0.38, renegade: 1.75 },
    deputy: { deputy: 0.28, outlaw: 2.15, renegade: 1.35 },
    renegade: { deputy: 1.0, outlaw: 1.0, renegade: 1.0 },
  },
  SUPPORT: {
    sheriff: { deputy: 3.8, outlaw: 0.04, renegade: 1.75 },
    outlaw: { deputy: 0.15, outlaw: 2.9, renegade: 0.55 },
    deputy: { deputy: 2.6, outlaw: 0.25, renegade: 0.85 },
    renegade: { deputy: 1.0, outlaw: 1.0, renegade: 1.0 },
  },
} as const;

export function exactRoleBelief(role: RoleType): BotRoleBelief {
  return {
    deputy: role === "deputy" ? 1 : 0,
    outlaw: role === "outlaw" ? 1 : 0,
    renegade: role === "renegade" ? 1 : 0,
  };
}

export function normalizeBeliefRow(b: BotRoleBelief): void {
  const sum = b.deputy + b.outlaw + b.renegade;
  if (sum <= 0) {
    b.deputy = 1 / 3;
    b.outlaw = 1 / 3;
    b.renegade = 1 / 3;
    return;
  }
  b.deputy /= sum;
  b.outlaw /= sum;
  b.renegade /= sum;
}

export function multiplyBeliefRow(beliefs: Map<string, BotRoleBelief>, playerId: string, w: LikelihoodWeights): void {
  const current = beliefs.get(playerId);
  if (!current) return;
  current.deputy = Math.max(BELIEF_FLOOR, current.deputy * w.deputy);
  current.outlaw = Math.max(BELIEF_FLOOR, current.outlaw * w.outlaw);
  current.renegade = Math.max(BELIEF_FLOOR, current.renegade * w.renegade);
  normalizeBeliefRow(current);
}

export function addSwingScore(swingScores: Map<string, number>, playerId: string, delta: number): void {
  swingScores.set(playerId, (swingScores.get(playerId) ?? 0) + delta);
}

export function estimateLivingRoleSum(snapshot: SanitizedGameState, beliefs: Map<string, BotRoleBelief>, role: HiddenRole): number {
  let total = 0;
  for (const p of snapshot.players) {
    if (p.isDead || p.hp <= 0) continue;
    if (p.role === role) total += 1;
    else if (p.role === "UNKNOWN") total += beliefs.get(p.id)?.[role] ?? 0;
  }
  return total;
}

// Compute remaining hidden role counts
export function computeRemainingHiddenCounts(snapshot: SanitizedGameState, botId: string): Record<HiddenRole, number> {
  const counts: Record<HiddenRole, number> = { deputy: 0, outlaw: 0, renegade: 0 };
  const totalPlayers = snapshot.players.length;
  if (totalPlayers < 3 || totalPlayers > 8) return counts;

  const distribution = SetupDealer.getRoleDistribution(totalPlayers, snapshot.is3PlayerVariant);
  for (const r of distribution) {
    if (r === "deputy" || r === "outlaw" || r === "renegade") counts[r] += 1;
  }
  for (const p of snapshot.players) {
    const role = p.id === botId ? snapshot.myState?.role ?? p.role : p.role;
    if (role === "deputy" || role === "outlaw" || role === "renegade") counts[role] = Math.max(0, counts[role] - 1);
  }
  return counts;
}

export function mapEventToEvidence(
  ev: DomainEvent,
  snapshot: SanitizedGameState
): { actorId?: string; targetId?: string; kind: EvidenceKind } | null {
  const payload = ev.payload || {};
  if (ATTACK_EVENT_TYPES.has(ev.type)) {
    return {
      actorId: payload.initiatorId ?? payload.attackerId ?? payload.sourcePlayerId ?? payload.playerId,
      targetId: payload.targetId ?? payload.targetPlayerId ?? payload.victimId,
      kind: "ATTACK",
    };
  }
  if (ev.type === "GREEN_CARD_ACTIVATED") {
    const cardName = String(payload.card?.name || "").trim().toUpperCase();
    if (!GREEN_ATTACK_CARD_NAMES.has(cardName)) return null;
    return { actorId: payload.playerId ?? payload.sourcePlayerId, targetId: payload.targetId ?? payload.targetPlayerId, kind: "ATTACK" };
  }
  if (ev.type === "JAIL_ATTACHED") {
    return { actorId: payload.sourcePlayerId ?? payload.playerId, targetId: payload.targetPlayerId ?? payload.targetId, kind: "JAIL" };
  }
  if (JUDGEMENT_EVENT_TYPES.has(ev.type)) {
    return { actorId: payload.sourcePlayerId ?? payload.playerId, targetId: payload.targetPlayerId ?? payload.targetId, kind: "SUPPORT" };
  }
  if (STRIP_EVENT_TYPES.has(ev.type)) {
    return { actorId: payload.sourcePlayerId ?? payload.playerId, targetId: payload.targetPlayerId ?? payload.targetId, kind: "STRIP_GOOD" };
  }
  if (ev.type === "EVENT_BLOOD_BROTHERS_RESOLVED") {
    return { actorId: payload.fromPlayerId ?? payload.sourcePlayerId, targetId: payload.targetPlayerId ?? payload.targetId, kind: "SUPPORT" };
  }
  if (ev.type === "HEAL_RESOLVED") {
    const targetId: string | undefined = payload.targetPlayerId ?? payload.targetId ?? payload.playerId;
    const isTequila = String(payload.sourceCard?.name || "").trim().toUpperCase() === "TEQUILA";
    const actorId: string | undefined =
      payload.sourcePlayerId ?? (isTequila ? snapshot.turnPlayerId : undefined);
    if (!actorId || !targetId || actorId === targetId) return null;
    return { actorId, targetId, kind: "SUPPORT" };
  }
  return null;
}

export function getTargetDistribution(
  target: ReturnType<typeof getPlayerById>,
  beliefs: Map<string, BotRoleBelief>
): Record<RoleType, number> {
  if (!target) return { sheriff: 0, deputy: 0, outlaw: 0, renegade: 0 };
  if (target.isSheriff || target.role === "sheriff") return { sheriff: 1, deputy: 0, outlaw: 0, renegade: 0 };
  if (target.role === "deputy") return { sheriff: 0, deputy: 1, outlaw: 0, renegade: 0 };
  if (target.role === "outlaw") return { sheriff: 0, deputy: 0, outlaw: 1, renegade: 0 };
  if (target.role === "renegade") return { sheriff: 0, deputy: 0, outlaw: 0, renegade: 1 };
  const b = beliefs.get(target.id) ?? { deputy: 0.25, outlaw: 0.5, renegade: 0.25 };
  return { sheriff: 0, deputy: b.deputy, outlaw: b.outlaw, renegade: b.renegade };
}

export function computeLikelihoodForTargetRole(
  kind: EvidenceKind,
  targetRole: RoleType,
  ctx: { sheriffHp: number; estOutlaws: number; targetHp: number }
): LikelihoodWeights {
  if (kind === "ATTACK") {
    if (targetRole === "sheriff") {
      if (ctx.estOutlaws < 0.25) return LIKELIHOOD_MATRIX.ATTACK.sheriffLowOutlaws;
      if (ctx.sheriffHp <= 2 && ctx.estOutlaws >= 0.8) return LIKELIHOOD_MATRIX.ATTACK.sheriffCritical;
      return LIKELIHOOD_MATRIX.ATTACK.sheriffDefault;
    }
    if (targetRole === "outlaw") {
      const outlawWeight = ctx.targetHp <= 1 && ctx.sheriffHp <= 2 ? 0.75 : 0.35;
      return { deputy: 2.2, outlaw: outlawWeight, renegade: 1.95 };
    }
    return LIKELIHOOD_MATRIX.ATTACK[targetRole];
  }
  return LIKELIHOOD_MATRIX[kind][targetRole];
}

// Weigh passing up a reachable Sheriff
export function getSparedSheriffLikelihood(sheriffHp: number): LikelihoodWeights {
  return sheriffHp <= 2
    ? { deputy: 1.5, outlaw: 0.45, renegade: 1.4 }
    : { deputy: 1.35, outlaw: 0.55, renegade: 1.3 };
}

// Weigh area attacks by Sheriff danger
export function getAreaAttackLikelihood(sheriffHp: number): LikelihoodWeights {
  return sheriffHp <= 2
    ? { deputy: 0.5, outlaw: 1.5, renegade: 0.8 }
    : { deputy: 0.85, outlaw: 1.2, renegade: 1.1 };
}

// Check Sheriff reachable with same attack
export function couldTargetSheriff(
  snapshot: SanitizedGameState,
  actorId: string,
  ev: DomainEvent
): boolean {
  const actor = getPlayerById(snapshot, actorId);
  const sheriff = snapshot.players.find((p) => p.isSheriff);
  if (!actor || !sheriff || sheriff.isDead || sheriff.id === actorId) return false;

  const cardName = ev.type === "DOC_HOLYDAY_BANG" ? "BANG!" : String(ev.payload?.card?.name || "BANG!");
  const rule =
    ev.type === "BANG_ATTACK_LAUNCHED" || ev.type === "RICOCHET_SHOT_LAUNCHED"
      ? "WEAPON_RANGE"
      : CardRegistry.get(cardName)?.targeting.distance ?? "WEAPON_RANGE";
  if (rule === "NONE" || ev.payload?.isSniper) return true;
  const reach = rule === "EXACT_1" ? 1 : getWeaponRange(snapshot, actor);
  return calculateDistance(snapshot, actor, sheriff) <= reach;
}

// Iterative proportional fitting across unknown seats
export function enforceGlobalConstraints(
  beliefs: Map<string, BotRoleBelief>,
  snapshot: SanitizedGameState,
  botId: string,
  remainingCounts: Record<HiddenRole, number>,
  passes: number = 2
): void {
  const unknownIds = snapshot.players.filter((p) => p.role === "UNKNOWN" && p.id !== botId).map((p) => p.id);
  if (unknownIds.length === 0) return;

  for (const id of unknownIds) {
    const b = beliefs.get(id);
    if (!b) continue;
    for (const r of HIDDEN_ROLES) {
      if (remainingCounts[r] <= 0) b[r] = 0;
      else if (b[r] < BELIEF_FLOOR) b[r] = BELIEF_FLOOR;
    }
    normalizeBeliefRow(b);
  }

  for (let pass = 0; pass < passes; pass++) {
    for (const r of HIDDEN_ROLES) {
      const targetSum = remainingCounts[r];
      if (targetSum <= 0) continue;
      let colSum = 0;
      for (const id of unknownIds) colSum += beliefs.get(id)?.[r] ?? 0;
      if (colSum > 0) {
        const scale = targetSum / colSum;
        for (const id of unknownIds) {
          const b = beliefs.get(id);
          if (b) b[r] *= scale;
        }
      }
    }
    for (const id of unknownIds) {
      const b = beliefs.get(id);
      if (b) normalizeBeliefRow(b);
    }
  }
}

// Discrete threshold update for normal difficulty
export function applyDiscreteEventBelief(
  ev: DomainEvent,
  snapshot: SanitizedGameState,
  botId: string,
  beliefs: Map<string, BotRoleBelief>,
  swingScores: Map<string, number>
): void {
  const payload = ev.payload || {};
  const actorId: string | undefined =
    payload.sourcePlayerId ?? payload.initiatorId ?? payload.fromPlayerId ?? payload.playerId ?? payload.attackerId;
  const targetId: string | undefined = payload.targetPlayerId ?? payload.targetId ?? payload.victimId;

  if (!actorId || actorId === botId) return;
  const actor = getPlayerById(snapshot, actorId);
  if (!actor || actor.role !== "UNKNOWN") return;

  const target = getPlayerById(snapshot, targetId);
  const targetIsSheriff = Boolean(target?.isSheriff);
  const targetBelief = targetId ? beliefs.get(targetId) : undefined;
  const targetLikelyOutlaw = (targetBelief?.outlaw ?? 0) >= 0.65;
  const targetLikelyDeputy = (targetBelief?.deputy ?? 0) >= 0.55;
  const sheriffHp = targetIsSheriff ? target?.hp ?? 4 : 4;
  const estimatedOutlaws = estimateLivingRoleSum(snapshot, beliefs, "outlaw");

  if (ATTACK_EVENT_TYPES.has(ev.type)) {
    if (!target || target.id === actor.id) return;
    if (targetIsSheriff) {
      multiplyBeliefRow(
        beliefs,
        actorId,
        sheriffHp <= 2 && estimatedOutlaws >= 0.8
          ? { deputy: 0.02, outlaw: 3.5, renegade: 0.25 }
          : { deputy: 0.08, outlaw: 2.6, renegade: 0.85 }
      );
    } else if (targetLikelyOutlaw) {
      multiplyBeliefRow(beliefs, actorId, { deputy: 2.0, outlaw: 0.45, renegade: 1.8 });
      addSwingScore(swingScores, actorId, 0.35);
    } else if (targetLikelyDeputy) {
      multiplyBeliefRow(beliefs, actorId, { deputy: 0.3, outlaw: 2.1, renegade: 1.45 });
      addSwingScore(swingScores, actorId, 0.2);
    }
    return;
  }

  if (STRIP_EVENT_TYPES.has(ev.type) || JUDGEMENT_EVENT_TYPES.has(ev.type)) {
    if (!target || target.id === actor.id) return;
    const cardName = String(payload.card?.name ?? payload.destroyedCard?.name ?? "").toUpperCase();
    const removedHazard = JUDGEMENT_EVENT_TYPES.has(ev.type) || cardName === "DYNAMITE" || cardName === "JAIL";

    if (targetIsSheriff) {
      if (removedHazard) {
        multiplyBeliefRow(beliefs, actorId, { deputy: 3.2, outlaw: 0.1, renegade: 1.4 });
        addSwingScore(swingScores, actorId, 0.4);
      } else {
        multiplyBeliefRow(beliefs, actorId, { deputy: 0.12, outlaw: 2.1, renegade: 0.75 });
      }
    } else if (targetLikelyOutlaw && !removedHazard) {
      multiplyBeliefRow(beliefs, actorId, { deputy: 1.65, outlaw: 0.55, renegade: 1.45 });
    } else if (targetLikelyDeputy && !removedHazard) {
      multiplyBeliefRow(beliefs, actorId, { deputy: 0.35, outlaw: 1.9, renegade: 1.3 });
    }
    return;
  }

  if (ev.type === "JAIL_ATTACHED") {
    if (!target || target.id === actor.id || targetIsSheriff) return;
    if (targetLikelyOutlaw) multiplyBeliefRow(beliefs, actorId, { deputy: 1.9, outlaw: 0.4, renegade: 1.7 });
    else if (targetLikelyDeputy) multiplyBeliefRow(beliefs, actorId, { deputy: 0.3, outlaw: 2.2, renegade: 1.3 });
    return;
  }

  if (ev.type === "EVENT_BLOOD_BROTHERS_RESOLVED" || ev.type === "HEAL_RESOLVED") {
    if (!target || target.id === actor.id) return;
    if (targetIsSheriff) {
      multiplyBeliefRow(beliefs, actorId, { deputy: 3.6, outlaw: 0.05, renegade: 1.6 });
      addSwingScore(swingScores, actorId, 0.5);
    } else if (targetLikelyOutlaw) {
      multiplyBeliefRow(beliefs, actorId, { deputy: 0.25, outlaw: 2.3, renegade: 0.7 });
    }
    return;
  }

  if (AOE_EVENT_TYPES.has(ev.type)) {
    multiplyBeliefRow(
      beliefs,
      actorId,
      ev.type === "SALOON_HEALED"
        ? { deputy: 1.15, outlaw: 0.9, renegade: 1.05 }
        : { deputy: 0.85, outlaw: 1.2, renegade: 1.15 }
    );
  }
}
