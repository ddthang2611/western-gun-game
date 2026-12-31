import { CardRegistry } from "../../engine/rules/cards/card_registry";
import { SkillRegistry } from "../../engine/rules/cards/skill_registry";
import { EventRuleRegistry } from "../../engine/rules/events/event_rule_registry";
import { SanitizedGameState, SanitizedPlayerState } from "../../engine/core/state/fog_of_war";
import { EngineCard } from "../../engine/types/cards";
import { AttackOutcome, getCombatTraits, isBeerRescueAllowed, ResponseTurnState } from "../bot_combat_math";
import { computeSelfRiskPenalty, getCachedKeepValue } from "../bot_risk_math";
import {
  calculateVirtualDistance,
  canUseBeerHeal,
  getEquippedBlueCards,
  getPlayerById,
  isCardBlockedByEvent,
  isHandBangCard,
  isImmuneToCard,
} from "../bot_state_utils";
import { computeHostility, getRoleProb } from "../bot_target_scorer";
import {
  BotDecisionContext,
  ResponseBranch,
  VirtualPlayerMetrics,
  VirtualTurnState,
} from "../bot_types";
import type { VirtualCandidate } from "./bot_candidate_collector";
import { norm } from "./bot_planner_helpers";
import { getVirtualWeaponRange } from "./bot_virtual_hand_candidates";

export type { ResponseTurnState } from "../bot_combat_math";

export const GAMMA = 0.96;
const OUTLAW_BOUNTY_CARDS = 3;
const UNSEEN_CARD_VALUE = 54;
const HAND_VALUE_WEIGHT = 0.14;

export const GREEN_ATTACK_NAMES = new Set([
  "BUFFALO RIFLE",
  "PEPPERBOX",
  "DERRINGER",
  "KNIFE",
  "HOWITZER",
]);

export interface ScoredStepResult {
  stepScore: number;
  hitProb?: number;
  killProb?: number;
  targetMetrics?: { tempo: number; sheriffDelta: number; winBonus: number };
  volcanicLeafPenalty: number;
  leafUnlockBonus: number;
  aoeOutcomes?: Array<{ targetId: string; outcome: AttackOutcome }>;
}

// Exact response of one target
export interface TargetResponse {
  targetId: string;
  branch: ResponseBranch;
}

// Turn state between two moves
export interface PlanNode {
  state: ResponseTurnState;
  removedInPlayIds: Set<string>;
  placedGreenNames: Set<string>;
  placedDynamite: boolean;
}

// Clamp number to inclusive range
export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

// Check if player survives in virtual state
export function isAliveInVirtual(player: SanitizedPlayerState, state: VirtualTurnState): boolean {
  if (player.isDead) return false;
  const m = state.playerMetrics.get(player.id);
  if (!m) return player.isGhost || player.hp > 0;
  return m.survivalProb > 0 && (player.isGhost || m.hp > 0);
}

// Compute turn-order urgency decay factor
export function computeTurnUrgency(
  snapshot: SanitizedGameState,
  fromId: string,
  toId: string,
  state: VirtualTurnState
): number {
  const alive = snapshot.players.filter((p) => isAliveInVirtual(p, state)).sort((a, b) => a.seatIndex - b.seatIndex);
  const n = alive.length;
  if (n === 0) return 1;
  const fromIdx = alive.findIndex((p) => p.id === fromId);
  const toIdx = alive.findIndex((p) => p.id === toId);
  if (fromIdx === -1 || toIdx === -1) return 1;
  const steps = snapshot.direction === 1 ? (toIdx - fromIdx + n) % n : (fromIdx - toIdx + n) % n;
  return steps <= 0 ? 1 : Math.pow(0.68, steps - 1);
}

// Compute marginal utility of healing HP
export function computeHealUtility(currentHp: number, maxHp: number, amount: number): number {
  const actual = Math.max(0, Math.min(maxHp - currentHp, amount));
  if (actual <= 0) return 0;
  let total = 0;
  let rem = actual;
  let cur = currentHp;
  while (rem > 1e-6) {
    const step = Math.min(1, rem);
    const marginal = cur <= 1 ? 118 : cur <= 2 ? 82 : cur <= 3 ? 40 : 22;
    total += marginal * step;
    cur += step;
    rem -= step;
  }
  return total;
}

// Deep clone virtual player metrics map
export function cloneMetricsMap(source: Map<string, VirtualPlayerMetrics>): Map<string, VirtualPlayerMetrics> {
  const next = new Map<string, VirtualPlayerMetrics>();
  for (const [k, v] of source.entries()) next.set(k, { ...v });
  return next;
}

// Apply single manipulation card removal
export function applySingleManipulationTransition(
  targetId: string,
  area: "HAND" | "EQUIPMENT" | "GREEN" | "JUDGEMENT",
  targetCardId: string | undefined,
  snapshot: SanitizedGameState,
  equipByPlayer: Map<string, EngineCard[]>,
  playerMetrics: Map<string, VirtualPlayerMetrics>,
  removedInPlayIds: Set<string>
): void {
  const tm = playerMetrics.get(targetId);
  if (area === "HAND") {
    if (tm) tm.hand = Math.max(0, tm.hand - 1);
    return;
  }
  if (!targetCardId) return;
  if (area === "EQUIPMENT") {
    equipByPlayer.set(targetId, (equipByPlayer.get(targetId) ?? []).filter((c) => c.id !== targetCardId));
    return;
  }

  removedInPlayIds.add(targetCardId);
  const target = getPlayerById(snapshot, targetId);
  if (!target || !tm) return;

  if (area === "GREEN") {
    const entry = (target.greenCards || []).find((g) => g.card.id === targetCardId);
    if (entry && !entry.isDelay && CardRegistry.isGreenDefenseCard(entry.card)) {
      tm.greenDef = Math.max(0, tm.greenDef - 1);
    }
  } else if (area === "JUDGEMENT") {
    const entry = (target.judgements || []).find((j) => j.card.id === targetCardId);
    if (entry && (entry.type === "JAIL" || norm(entry.card.name) === "JAIL")) tm.jailed = false;
  }
}

function applyOutcomeMetrics(
  metricsMap: Map<string, VirtualPlayerMetrics>,
  targetId: string,
  outcome: AttackOutcome
): void {
  const tm = metricsMap.get(targetId);
  if (!tm) return;
  tm.hp = outcome.nextHp;
  tm.hand = outcome.nextHand;
  tm.greenDef = outcome.nextGreenDef;
  tm.survivalProb = outcome.nextSurvivalProb;
}

// Spend cheapest BANG! cards
function spendBangs(hand: EngineCard[], count: number, ctx: BotDecisionContext): EngineCard[] {
  if (count <= 0) return hand;
  const spent = new Set(
    hand
      .filter((c) => isHandBangCard(c, ctx.me, ctx.snapshot))
      .sort((a, b) => getCachedKeepValue(a, ctx) - getCachedKeepValue(b, ctx))
      .slice(0, count)
      .map((c) => c.id)
  );
  return hand.filter((c) => !spent.has(c.id));
}

// Resolve bot HP loss with rescue
function applySelfDamage(state: ResponseTurnState, hpLoss: number, ctx: BotDecisionContext): void {
  const mm = state.playerMetrics.get(ctx.botId);
  if (!mm || hpLoss <= 0 || ctx.me.isGhost) return;
  const traits = getCombatTraits(ctx, ctx.me);
  mm.hp = Math.max(0, mm.hp - hpLoss);
  if (mm.hp <= 0) {
    const beer = isBeerRescueAllowed(ctx, state) ? state.hand.find((c) => norm(c.name) === "BEER") : undefined;
    if (beer) {
      state.hand = state.hand.filter((c) => c.id !== beer.id);
      mm.hp = Math.min(ctx.me.maxHp, traits.beerHeal);
    } else if (traits.sidKetchum && state.hand.length >= 2) {
      const dropped = new Set(
        [...state.hand]
          .sort((a, b) => getCachedKeepValue(a, ctx) - getCachedKeepValue(b, ctx))
          .slice(0, 2)
          .map((c) => c.id)
      );
      state.hand = state.hand.filter((c) => !dropped.has(c.id));
      mm.hp = 1;
    }
  }
  if (mm.hp <= 0) mm.survivalProb = 0;
  else if (traits.bartDraw > 0) state.extraUnseenCards = (state.extraUnseenCards ?? 0) + traits.bartDraw * hpLoss;
  mm.hand = state.hand.length;
}

// Apply one exact target response
function applyBranchMetrics(state: ResponseTurnState, response: TargetResponse, ctx: BotDecisionContext): void {
  const { targetId, branch } = response;
  const tm = state.playerMetrics.get(targetId);
  if (!tm) return;
  tm.hp = branch.targetHp;
  tm.hand = branch.targetHand;
  tm.greenDef = branch.targetGreenDef;
  if (branch.kind !== "ELIMINATED") return;

  tm.hp = 0;
  tm.hand = 0;
  tm.greenDef = 0;
  tm.jailed = false;
  tm.survivalProb = 0;
  state.equipByPlayer.set(targetId, []);

  const target = getPlayerById(ctx.snapshot, targetId);
  if (!target) return;
  let drawn = OUTLAW_BOUNTY_CARDS * getRoleProb(target, ctx, "outlaw");
  const mm = state.playerMetrics.get(ctx.botId);
  for (const d of SkillRegistry.getActiveDefinitions(ctx.me, ctx.snapshot)) {
    drawn += d.triggers?.onEliminationDraw ?? 0;
    const heal = d.triggers?.onEliminationHeal ?? 0;
    if (mm && heal > 0 && !ctx.me.isGhost) mm.hp = Math.min(ctx.me.maxHp, mm.hp + heal);
  }
  if (drawn > 0) state.extraUnseenCards = (state.extraUnseenCards ?? 0) + drawn;
}

// Move to expected next state
export function applyTransition(
  node: PlanNode,
  cand: VirtualCandidate,
  scored: ScoredStepResult,
  ctx: BotDecisionContext
): PlanNode {
  return buildChildNode(node, cand, scored, ctx);
}

// Move to state after one response
export function applyResponse(
  node: PlanNode,
  cand: VirtualCandidate,
  scored: ScoredStepResult,
  branch: ResponseBranch,
  ctx: BotDecisionContext
): PlanNode {
  const responses = cand.targetPlayerId ? [{ targetId: cand.targetPlayerId, branch }] : [];
  return buildChildNode(node, cand, scored, ctx, responses);
}

// Move to state after several responses
export function applyResponses(
  node: PlanNode,
  cand: VirtualCandidate,
  scored: ScoredStepResult,
  responses: TargetResponse[],
  ctx: BotDecisionContext
): PlanNode {
  return buildChildNode(node, cand, scored, ctx, responses);
}

// Resolve stolen card visible on table
function findPublicStolenCard(
  cand: VirtualCandidate,
  node: PlanNode,
  ctx: BotDecisionContext
): EngineCard | undefined {
  const { targetArea, targetCardId, targetPlayerId } = cand;
  if (!targetPlayerId || !targetCardId) return undefined;
  if (targetArea === "EQUIPMENT") {
    return node.state.equipByPlayer.get(targetPlayerId)?.find((c) => c.id === targetCardId);
  }
  if (targetArea !== "GREEN") return undefined;
  const target = getPlayerById(ctx.snapshot, targetPlayerId);
  return target?.greenCards?.find((g) => g.card.id === targetCardId)?.card;
}

function buildChildNode(
  node: PlanNode,
  cand: VirtualCandidate,
  scored: ScoredStepResult,
  ctx: BotDecisionContext,
  responses?: TargetResponse[]
): PlanNode {
  const { snapshot, me, botId } = ctx;
  const prev = node.state;

  const removedHandIds = new Set<string>();
  if (cand.mainCard && !cand.readyGreenId) removedHandIds.add(cand.mainCard.id);
  for (const d of cand.extraDiscards) removedHandIds.add(d.id);

  let nextHand = prev.hand.filter((c) => !removedHandIds.has(c.id));
  let unseenCards = (prev.extraUnseenCards ?? 0) + (cand.drawCount ?? 0);
  if (cand.isSteal && cand.targetPlayerId) {
    const stolen = findPublicStolenCard(cand, node, ctx);
    if (stolen) nextHand = [...nextHand, stolen];
    else unseenCards += 1;
  }
  const nextGreens = cand.readyGreenId
    ? prev.readyGreens.filter((g) => (g.greenEntryId ?? g.card.id) !== cand.readyGreenId)
    : prev.readyGreens;
  const nextBangCount = cand.consumesBangLimit ? prev.bangCount + 1 : prev.bangCount;
  const nextSkillUses = {
    doc: prev.skillUses.doc + (cand.category === "SKILL_DOC" ? 1 : 0),
    jose: prev.skillUses.jose + (cand.category === "SKILL_JOSE" ? 1 : 0),
    chuck: prev.skillUses.chuck + (cand.category === "SKILL_CHUCK" ? 1 : 0),
  };

  let nextForcedSatisfied = prev.forcedSatisfied;
  if (!nextForcedSatisfied && me.forcedPlayCardId && cand.mainCard?.id === me.forcedPlayCardId) {
    nextForcedSatisfied = true;
  }

  const nextEquips = new Map(prev.equipByPlayer);
  const nextMetrics = cloneMetricsMap(prev.playerMetrics);
  const nextRemovedInPlay = new Set(node.removedInPlayIds);
  const nextPlacedGreenNames = new Set(node.placedGreenNames);
  let nextPlacedDynamite = node.placedDynamite;
  let nextPendingGreenDef = prev.pendingGreenDef ?? 0;

  if (cand.category === "PLAY_EQUIP_BLUE" && cand.mainCard) {
    const card = cand.mainCard;
    const slotKey = CardRegistry.getSlotKey(card);
    const isWeapon = slotKey === "weapon" || Boolean(card.weaponRange);
    const myEq = [...(nextEquips.get(botId) ?? [])].filter((c) => {
      if (isWeapon) return !(CardRegistry.isWeaponCard(c) || Boolean(c.weaponRange));
      if (slotKey === "barrel" || slotKey === "horseDef" || slotKey === "horseOff") {
        return CardRegistry.getSlotKey(c) !== slotKey;
      }
      return true;
    });
    myEq.push(card);
    nextEquips.set(botId, myEq);
  }

  if (cand.category === "PLAY_EQUIP_GREEN" && cand.mainCard) {
    nextPlacedGreenNames.add(norm(cand.mainCard.name));
    if (CardRegistry.isGreenDefenseCard(cand.mainCard)) nextPendingGreenDef += 1;
  }

  if (cand.category === "PLAY_JUDGEMENT" && cand.mainCard) {
    if (norm(cand.mainCard.name) === "JAIL" && cand.targetPlayerId) {
      const tm = nextMetrics.get(cand.targetPlayerId);
      if (tm) tm.jailed = true;
    } else if (norm(cand.mainCard.name) === "DYNAMITE") {
      nextPlacedDynamite = true;
    }
  }

  const meMetrics = nextMetrics.get(botId);
  if (meMetrics) {
    if (cand.category === "SKILL_CHUCK") {
      meMetrics.hp = Math.max(0, meMetrics.hp - 1);
    } else if (
      (cand.category === "PLAY_HEAL" || cand.category === "GREEN_HEAL" || cand.category === "SKILL_SID") &&
      (cand.targetPlayerId === botId || !cand.targetPlayerId)
    ) {
      meMetrics.hp = Math.min(me.maxHp, meMetrics.hp + (cand.healAmount ?? 1));
    } else if (cand.category === "PLAY_DUEL" && cand.outcome && !responses) {
      meMetrics.hp = Math.max(0, meMetrics.hp - cand.outcome.selfDmgProb);
      nextHand = spendBangs(nextHand, Math.floor(cand.outcome.expectedBotBangsSpent), ctx);
    }
    meMetrics.hand = nextHand.length;
  }

  if (cand.mainCard && norm(cand.mainCard.name) === "SALOON") {
    for (const p of ctx.alivePlayers) {
      if (p.isGhost || (p.id !== botId && isImmuneToCard(p, cand.mainCard, me, snapshot))) continue;
      const pm = nextMetrics.get(p.id);
      if (pm && pm.survivalProb > 0 && pm.hp < p.maxHp) pm.hp = Math.min(p.maxHp, pm.hp + 1);
    }
  } else if (cand.category === "PLAY_HEAL" && cand.targetPlayerId && cand.targetPlayerId !== botId) {
    const tPlayer = getPlayerById(snapshot, cand.targetPlayerId);
    const tm = nextMetrics.get(cand.targetPlayerId);
    if (tPlayer && tm) tm.hp = Math.min(tPlayer.maxHp, tm.hp + (cand.healAmount ?? 1));
  }

  if (cand.outcome && cand.targetPlayerId && !responses) {
    applyOutcomeMetrics(nextMetrics, cand.targetPlayerId, cand.outcome);
  }
  // Uncovered AoE targets stay expected
  for (const { targetId, outcome } of scored.aoeOutcomes ?? []) {
    if (!responses?.some((x) => x.targetId === targetId)) applyOutcomeMetrics(nextMetrics, targetId, outcome);
  }

  if ((cand.category === "PLAY_MANIP" || cand.category === "GREEN_MANIP") && cand.targetPlayerId && cand.targetArea) {
    applySingleManipulationTransition(cand.targetPlayerId, cand.targetArea, cand.targetCardId, snapshot, nextEquips, nextMetrics, nextRemovedInPlay);
  }
  if (cand.category === "PLAY_BRAWL" && cand.brawlTargets) {
    for (const bt of cand.brawlTargets) {
      applySingleManipulationTransition(bt.targetPlayerId, bt.targetArea, bt.targetCardId, snapshot, nextEquips, nextMetrics, nextRemovedInPlay);
    }
  }

  const nextState: ResponseTurnState = {
    hand: nextHand,
    readyGreens: nextGreens,
    bangCount: nextBangCount,
    skillUses: nextSkillUses,
    equipByPlayer: nextEquips,
    playerMetrics: nextMetrics,
    forcedSatisfied: nextForcedSatisfied,
    extraUnseenCards: unseenCards,
    pendingGreenDef: nextPendingGreenDef,
    removedInPlayIds: nextRemovedInPlay,
  };
  if (responses) {
    let hpLoss = 0;
    let bangsSpent = 0;
    for (const { branch } of responses) {
      hpLoss -= branch.selfHpDelta;
      bangsSpent += branch.selfBangsSpent;
    }
    nextState.hand = spendBangs(nextState.hand, bangsSpent, ctx);
    if (meMetrics) meMetrics.hand = nextState.hand.length;
    applySelfDamage(nextState, hpLoss, ctx);
    for (const response of responses) applyBranchMetrics(nextState, response, ctx);
  }

  return {
    state: nextState,
    removedInPlayIds: nextRemovedInPlay,
    placedGreenNames: nextPlacedGreenNames,
    placedDynamite: nextPlacedDynamite,
  };
}

function joinSortedIds(cards: EngineCard[]): string {
  if (cards.length < 2) return cards[0]?.id ?? "";
  return cards.map((c) => c.id).sort().join(",");
}

// Build key for merging equal nodes
export function buildTranspositionKey(node: PlanNode): string {
  const { state } = node;
  const { skillUses } = state;
  let key =
    `${joinSortedIds(state.hand)}|${state.readyGreens.map((g) => g.card.id).sort().join(",")}|${state.bangCount}|` +
    `${skillUses.doc},${skillUses.jose},${skillUses.chuck}|${state.forcedSatisfied ? 1 : 0}|` +
    `${(state.extraUnseenCards ?? 0).toFixed(3)}|${state.pendingGreenDef ?? 0}|${node.placedDynamite ? 1 : 0}|` +
    `${[...node.removedInPlayIds].sort().join(",")}|${[...node.placedGreenNames].sort().join(",")}`;
  for (const [pid, m] of state.playerMetrics) {
    key += `;${pid}:${m.hp.toFixed(3)}:${m.hand.toFixed(3)}:${m.greenDef.toFixed(3)}:${m.jailed ? 1 : 0}:${m.survivalProb.toFixed(4)}:${joinSortedIds(state.equipByPlayer.get(pid) ?? [])}`;
  }
  return key;
}

// Create root virtual state from snapshot
export function createInitialVirtualState(ctx: BotDecisionContext): VirtualTurnState {
  const { snapshot, me, botId, hand, alivePlayers } = ctx;
  const equipByPlayer = new Map<string, EngineCard[]>();
  const playerMetrics = new Map<string, VirtualPlayerMetrics>();

  for (const p of alivePlayers) {
    equipByPlayer.set(p.id, getEquippedBlueCards(p));
    const readyGreenDef = (p.greenCards || []).filter((g) => !g.isDelay && CardRegistry.isGreenDefenseCard(g.card)).length;
    playerMetrics.set(p.id, {
      hp: p.hp,
      hand: p.id === botId ? hand.length : p.handCount,
      greenDef: readyGreenDef,
      jailed: (p.judgements || []).some((j) => j.type === "JAIL"),
      survivalProb: 1,
    });
  }

  const readyGreens = (me.greenCards || [])
    .filter((g) => !g.isDelay)
    .map((g) => ({ area: "GREEN" as const, card: g.card, isDelay: g.isDelay, greenEntryId: g.id }));

  const forcedId = me.forcedPlayCardId;
  return {
    hand: [...hand],
    readyGreens,
    bangCount: snapshot.bangCountThisTurn,
    skillUses: { doc: ctx.turnMemory.docHolydayUsed, jose: ctx.turnMemory.joseDelgadoUsed, chuck: 0 },
    equipByPlayer,
    playerMetrics,
    forcedSatisfied: !forcedId || !hand.some((c) => c.id === forcedId),
  };
}

export interface TerminalValueOptions {
  includeSelfRisk?: boolean;
}

// Evaluate end-of-turn terminal state value
export function computeTerminalValue(
  state: ResponseTurnState,
  ctx: BotDecisionContext,
  isDepthCutoffLeaf: boolean = false,
  options: TerminalValueOptions = {}
): number {
  const { snapshot, me, botId } = ctx;
  const skills = SkillRegistry.getActiveDefinitions(me, snapshot);
  const hasSuzy = skills.some((d) => (d.triggers?.onEmptyHandDraw ?? 0) > 0);
  const bSuzy = hasSuzy && state.hand.length === 0 && !state.extraUnseenCards ? 48 : 0;

  let pForced = 0;
  if (!state.forcedSatisfied && me.forcedPlayCardId) {
    const forcedCard = state.hand.find((c) => c.id === me.forcedPlayCardId);
    if (forcedCard && !isCardBlockedByEvent(snapshot, me, forcedCard)) pForced = 160;
  }
  if (me.isGhost) return bSuzy - pForced;

  const meHp = state.playerMetrics.get(botId)?.hp ?? me.hp;
  let lHand = Math.max(0, Math.floor(meHp));
  for (const d of skills) {
    if (d.passive?.phase3HandLimit !== undefined) {
      lHand = d.passive.phase3HandLimit;
      break;
    }
  }

  const caps = EventRuleRegistry.getCapabilities(snapshot);
  const isTheJudge = caps.forbidsInPlayCards;
  const keepValues = state.hand
    .map((c) => {
      const base = getCachedKeepValue(c, ctx);
      return isTheJudge && CardRegistry.isEquippableCard(c) ? base * 0.45 : base;
    })
    .sort((a, b) => b - a);

  let vHand = 0;
  const keepLimit = Math.min(keepValues.length, lHand);
  for (let i = 0; i < keepLimit; i++) vHand += keepValues[i];
  vHand += UNSEEN_CARD_VALUE * Math.min(state.extraUnseenCards ?? 0, lHand - keepLimit);
  vHand *= HAND_VALUE_WEIGHT;

  const isCalamity = skills.some((d) => Boolean(d.substitution?.allowMissedAsBang));
  const isElena = skills.some((d) => Boolean(d.substitution?.allowAnyHandAsMissed));
  const hasInnateBarrel = skills.some((d) => Boolean(d.passive?.innateBarrel));
  const beerAllowed = canUseBeerHeal(snapshot);

  let directMissed = 0;
  let beerDef = 0;
  let otherHand = 0;
  for (const c of state.hand) {
    const n = norm(c.name);
    if (n === "MISSED!" || n === "DODGE" || (isCalamity && n === "BANG!")) directMissed += 1;
    else if (beerAllowed && n === "BEER") beerDef += 1;
    else otherHand += 1;
  }

  const myEquips = state.equipByPlayer.get(botId) ?? [];
  const equipEff = !caps.negatesEquipment;
  const hasBarrel = (equipEff && myEquips.some((c) => norm(c.name) === "BARREL")) || hasInnateBarrel;
  const readyGreenDef = equipEff
    ? state.readyGreens.filter((g) => !g.isDelay && CardRegistry.isGreenDefenseCard(g.card)).length
    : 0;
  const mDef = directMissed + beerDef + (isElena ? Math.min(2, otherHand) : 0) + (hasBarrel ? 0.5 : 0) + readyGreenDef;
  const usesSelfRisk = ctx.difficulty === "hard";
  const pSurvival = usesSelfRisk
    ? options.includeSelfRisk === false ? 0 : computeSelfRiskPenalty(state, ctx)
    : meHp <= 2 && mDef < 1 ? 45 * (1 - mDef) : 0;

  const effectCode = snapshot.activeEvent?.effectCode;
  const pFistful =
    effectCode === "EVENT_FOC_FISTFUL_OF_CARDS"
      ? Math.max(0, Math.min(state.hand.length, lHand) - mDef - 0.5) * (26 + (meHp <= 2 ? 28 : 0))
      : 0;
  const pHighNoon = effectCode === "EVENT_HN_HIGH_NOON" && meHp <= 1 ? 110 : 0;

  const bVolcanicCarry = isDepthCutoffLeaf ? computeVolcanicCarry(state, ctx) : 0;
  return vHand - pSurvival - pForced + bSuzy - pFistful - pHighNoon + bVolcanicCarry;
}

// Value unspent shots beyond window
export function computeVolcanicCarry(state: ResponseTurnState, ctx: BotDecisionContext): number {
  const { snapshot, me, botId } = ctx;
  if (me.isGhost) return 0;
  const remBangs = state.hand.filter((c) => isHandBangCard(c, me, snapshot)).length;
  if (remBangs === 0) return 0;
  const equipEff = !EventRuleRegistry.getCapabilities(snapshot).negatesEquipment;
  const hasVolcanic = equipEff && (state.equipByPlayer.get(botId) ?? []).some((c) => norm(c.name) === "VOLCANIC");
  if (!hasVolcanic && !getCombatTraits(ctx, me).unlimitedBang) return 0;
  const range = getVirtualWeaponRange(state, snapshot, me);
  const hasEnemyInRange = ctx.alivePlayers.some(
    (p) =>
      p.id !== botId &&
      isAliveInVirtual(p, state) &&
      computeHostility(p, ctx) > 25 &&
      calculateVirtualDistance(state, snapshot, botId, p.id) <= range
  );
  return hasEnemyInRange ? 14 * Math.min(2, remBangs) : 0;
}
