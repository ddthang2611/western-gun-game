import { SanitizedPlayerState } from "../../engine/core/state/fog_of_war";
import { getCombatTraits, ResponseTurnState } from "../bot_combat_math";
import { getEquippedBlueCards, getPlayerById } from "../bot_state_utils";
import {
  BurstSeat,
  buildSeatView,
  computeActProbability,
  computeTwoWindowBurst,
  getSeatDistance,
  getSeatsBetween,
} from "../bot_team_burst_math";
import { BotDecisionContext, VirtualTurnState } from "../bot_types";

export const SHERIFF_KILL_VALUE = 220;

const SECOND_WINDOW_DISCOUNT = 0.4;
const ALLY_RAMP = 0.25;
const ALLY_RISK_CAP = 0.6;
const HIT_RATE = 0.5;
const SHOTS_PER_SEAT = 3;
const BURST_SHOTS_PER_SEAT = 8;
const OUTLAW_COUNTS: Record<number, number> = { 4: 2, 5: 2, 6: 3, 7: 3, 8: 3 };

interface OutlawCache {
  weights: Map<string, number>;
  values: Map<string, number>;
  supremacy?: number;
}

const OUTLAW_CACHE = new WeakMap<BotDecisionContext, OutlawCache>();

function getOutlawCache(ctx: BotDecisionContext): OutlawCache {
  let cache = OUTLAW_CACHE.get(ctx);
  if (!cache) {
    cache = { weights: new Map(), values: new Map() };
    OUTLAW_CACHE.set(ctx, cache);
  }
  return cache;
}

function getRoleOdds(player: SanitizedPlayerState, ctx: BotDecisionContext, role: "deputy" | "outlaw"): number {
  if (player.id === ctx.botId) return ctx.myRole === role ? 1 : 0;
  if (player.isSheriff) return 0;
  if (player.role !== "UNKNOWN") return player.role === role ? 1 : 0;
  return ctx.beliefs.get(player.id)?.[role] ?? (role === "outlaw" ? 0.5 : 0.25);
}

// Whether team pressure is priced
export function usesOutlawStateValue(ctx: BotDecisionContext): boolean {
  return ctx.difficulty === "hard" && ctx.myRole === "outlaw" && !ctx.snapshot.is3PlayerVariant;
}

// Ally odds beyond the table prior
export function computeAllyWeight(player: SanitizedPlayerState, ctx: BotDecisionContext): number {
  const { weights } = getOutlawCache(ctx);
  let weight = weights.get(player.id);
  if (weight === undefined) {
    const p = getRoleOdds(player, ctx, "outlaw");
    const seats = ctx.snapshot.players.length;
    const prior = Math.max(0, (OUTLAW_COUNTS[seats] ?? 2) - 1) / Math.max(1, seats - 2);
    weight = p >= 1 ? 1 : p * Math.max(0, Math.min(1, (p - prior) / ALLY_RAMP));
    weights.set(player.id, weight);
  }
  return weight;
}

function computePower(player: SanitizedPlayerState): number {
  let power = 0.6 * Math.max(0, player.hp) + 0.35 * Math.min(player.handCount, 6);
  for (const card of getEquippedBlueCards(player)) {
    power += card.weaponRange && card.weaponRange > 1 ? 0.2 * card.weaponRange : 0.6;
  }
  return power + 0.4 * (player.greenCards || []).length;
}

// Outlaw lead in count and power
export function computeOutlawSupremacy(ctx: BotDecisionContext): number {
  const cache = getOutlawCache(ctx);
  if (cache.supremacy === undefined) {
    let countLead = 0;
    let outlawPower = 0;
    let lawPower = 0;
    for (const p of ctx.alivePlayers) {
      if (p.isGhost) continue;
      const outlaw = getRoleOdds(p, ctx, "outlaw");
      const law = p.isSheriff ? 1 : getRoleOdds(p, ctx, "deputy");
      const power = computePower(p);
      countLead += outlaw - law;
      outlawPower += outlaw * power;
      lawPower += law * power;
    }
    const byCount = Math.max(0, Math.min(1, countLead / 0.75));
    const byPower = Math.max(0, Math.min(1, (outlawPower / Math.max(0.1, lawPower) - 1) / 0.25));
    cache.supremacy = byCount * byPower;
  }
  return cache.supremacy;
}

function isRemoved(state: VirtualTurnState, playerId: string): boolean {
  const m = state.playerMetrics.get(playerId);
  return Boolean(m && (m.survivalProb <= 0 || m.hp <= 0));
}

// Keep eliminated seats at the table
function restoreRemovedSeats(state: ResponseTurnState, removed: SanitizedPlayerState[]): ResponseTurnState {
  const playerMetrics = new Map(state.playerMetrics);
  const equipByPlayer = new Map(state.equipByPlayer);
  for (const p of removed) {
    playerMetrics.set(p.id, { hp: Math.max(1, p.hp), hand: p.handCount, greenDef: 0, jailed: false, survivalProb: 1 });
    equipByPlayer.set(p.id, getEquippedBlueCards(p));
  }
  return { ...state, playerMetrics, equipByPlayer };
}

// Scale allies by law-side fire
function buildSecondSeats(
  ctx: BotDecisionContext, state: VirtualTurnState, seatIds: string[], allySum: number
): BurstSeat[] {
  const view = buildSeatView(ctx, state);
  const shooters: Array<{ id: string; fire: number }> = [];
  for (const e of view.entries) {
    const law = e.player.isSheriff ? 1 : e.player.isGhost ? 0 : getRoleOdds(e.player, ctx, "deputy");
    if (law >= 0.05) {
      const fire = law * computeActProbability(e, ctx, state, view) * (e.hasVolcanic || e.traits.unlimitedBang ? 1.6 : 1);
      shooters.push({ id: e.player.id, fire });
    }
  }
  return seatIds.map((playerId) => {
    const ally = view.byId.get(playerId);
    if (playerId === ctx.botId || !ally) return { playerId, weight: 1 };
    let fire = 0;
    for (const s of shooters) {
      const shooter = view.byId.get(s.id)!;
      if (shooter !== ally) fire += s.fire * (getSeatDistance(view, shooter, ally) <= shooter.range ? 1 : 0.25);
    }
    const risk = (HIT_RATE * fire) / (1 + allySum) / (Math.max(1, ally.hp) + 0.3 * Math.min(4, ally.hand));
    return { playerId, weight: computeAllyWeight(ally.player, ctx) * (1 - Math.min(ALLY_RISK_CAP, risk)) };
  });
}

function buildValueKey(state: ResponseTurnState, ctx: BotDecisionContext): string {
  let key = `${state.extraUnseenCards ?? 0}`;
  for (const c of state.hand) key += `,${c.id}`;
  for (const g of state.readyGreens) key += `;${g.card.id}`;
  for (const p of ctx.alivePlayers) {
    const m = state.playerMetrics.get(p.id);
    if (m) key += `|${m.hp}:${m.hand}:${m.greenDef}:${m.jailed ? 1 : 0}:${m.survivalProb}`;
    for (const c of state.equipByPlayer.get(p.id) ?? []) key += `.${c.id}`;
  }
  if (state.removedInPlayIds) for (const id of state.removedInPlayIds) key += `~${id}`;
  return key;
}

function computeBurstValue(
  state: ResponseTurnState, ctx: BotDecisionContext, sheriff: SanitizedPlayerState
): number {
  const byId = new Map(ctx.alivePlayers.map((p) => [p.id, p]));
  const seats: BurstSeat[] = [];
  for (const id of getSeatsBetween(ctx, state, ctx.botId, sheriff.id)) {
    const player = byId.get(id);
    const weight = player ? computeAllyWeight(player, ctx) : 0;
    if (weight > 0) seats.push({ playerId: id, weight });
  }

  const secondIds: string[] = [];
  let allySum = 0;
  let maxShots = 0;
  for (const id of getSeatsBetween(ctx, state, sheriff.id, sheriff.id)) {
    const player = byId.get(id);
    if (!player || player.isGhost) continue;
    const weight = id === ctx.botId ? 1 : computeAllyWeight(player, ctx);
    if (weight <= 0) continue;
    secondIds.push(id);
    if (id !== ctx.botId) allySum += weight;
  }
  const sheriffHp = state.playerMetrics.get(sheriff.id)?.hp ?? sheriff.hp;
  for (const id of [...seats.map((s) => s.playerId), ...secondIds]) {
    const player = byId.get(id)!;
    const isBurst =
      getCombatTraits(ctx, player).unlimitedBang ||
      (state.equipByPlayer.get(id) ?? []).some((c) => c.name.toUpperCase() === "VOLCANIC");
    maxShots += (isBurst ? BURST_SHOTS_PER_SEAT : SHOTS_PER_SEAT) + player.greenCards.length;
  }
  if (maxShots < sheriffHp) return 0;

  const run = (table: ResponseTurnState): { first: number; second: number } => {
    const res = computeTwoWindowBurst({
      ctx, state: table, targetId: sheriff.id, seats,
      secondSeats: buildSecondSeats(ctx, table, secondIds, allySum),
    });
    return { first: res.first.killProb, second: res.second.killProb };
  };

  const actual = run(state);
  let second = actual.second;
  const removed = ctx.alivePlayers.filter((p) => !p.isGhost && !p.isSheriff && p.id !== ctx.botId && isRemoved(state, p.id));
  const supremacy = removed.length > 0 ? computeOutlawSupremacy(ctx) : 1;
  if (supremacy < 1) {
    const held = run(restoreRemovedSeats(state, removed));
    second = supremacy * second + (1 - supremacy) * Math.min(second, Math.max(actual.first, held.second));
  }
  return actual.first + SECOND_WINDOW_DISCOUNT * Math.max(0, second - actual.first);
}

// Value team pressure on Sheriff
export function computeOutlawStateValue(state: VirtualTurnState, ctx: BotDecisionContext): number {
  if (!usesOutlawStateValue(ctx)) return 0;
  const sheriff = getPlayerById(ctx.snapshot, ctx.snapshot.sheriffId);
  if (!sheriff || sheriff.isDead) return 0;
  if (isRemoved(state, sheriff.id)) return SHERIFF_KILL_VALUE;

  const { values } = getOutlawCache(ctx);
  const key = buildValueKey(state, ctx);
  let value = values.get(key);
  if (value === undefined) {
    const alive = state.playerMetrics.get(sheriff.id)?.survivalProb ?? 1;
    value = SHERIFF_KILL_VALUE * (1 - alive + alive * computeBurstValue(state, ctx, sheriff));
    values.set(key, value);
  }
  return value;
}
