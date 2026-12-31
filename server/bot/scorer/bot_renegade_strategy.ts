import { SanitizedPlayerState } from "../../engine/core/state/fog_of_war";
import { CardRegistry } from "../../engine/rules/cards/card_registry";
import { EngineCard } from "../../engine/types/cards";
import { AttackOutcome, ResponseTurnState } from "../bot_combat_math";
import { getEquippedBlueCards, getLivingContenders } from "../bot_state_utils";
import {
  buildSeatView,
  BurstSeat,
  computeTwoWindowBurst,
  getSeatDistance,
  getSeatsBetween,
  SeatEntry,
  SeatView,
} from "../bot_team_burst_math";
import { BotDecisionContext, BotRoleBelief, VirtualPlayerMetrics, VirtualTurnState } from "../bot_types";

export interface FactionBalance {
  sheriff: number;
  deputies: number;
  outlaws: number;
  rivals: number;
  me: number;
  // Law minus Outlaw, confidence weighted
  lean: number;
}

interface TableFacts {
  lawLead: number;
  outlawLead: number;
  deputyCount: number;
  outlawCount: number;
  contenders: number;
  beforeSheriff: Set<string>;
  threatToMe: Map<string, number>;
  state: VirtualTurnState;
}

interface RenegadeCache {
  odds: Map<string, BotRoleBelief>;
  danger: Map<string, number>;
  facts?: TableFacts;
}

const WIN_VALUE = 220;
// Share kept by weak positions
const ALIVE_FLOOR = 0.3;
const SECOND_WINDOW_WEIGHT = 0.5;
const OUTLAW_FOCUS = 0.8;
const TEMPO_PER_OPPONENT = 0.93;
const DUEL_EXPONENT = 1.6;
const BANG_RATE = 0.28;
const LEAD_DEADZONE = 0.05;
const LEAD_SPAN = 0.35;
const HIDE_ROLE_BIAS = 4;
const KILL_LOCK = 520;
const EXPOSE_LOCK = 60;
const GREEN_ATTACKS = new Set(["BUFFALO RIFLE", "PEPPERBOX", "DERRINGER", "KNIFE", "HOWITZER"]);

const CACHE = new WeakMap<BotDecisionContext, RenegadeCache>();
const EQUIP_KEYS = new WeakMap<EngineCard[], string>();

function getCache(ctx: BotDecisionContext): RenegadeCache {
  let cache = CACHE.get(ctx);
  if (!cache) {
    cache = { odds: new Map(), danger: new Map() };
    CACHE.set(ctx, cache);
  }
  return cache;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(v: number): number {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
}

function cardName(card: EngineCard): string {
  return (card.name || "").trim().toUpperCase();
}

// Resolve role odds of another player
function getRoleOdds(player: SanitizedPlayerState, ctx: BotDecisionContext): BotRoleBelief {
  const { odds } = getCache(ctx);
  let row = odds.get(player.id);
  if (row) return row;
  if (player.isSheriff) row = { deputy: 0, outlaw: 0, renegade: 0 };
  else if (player.role !== "UNKNOWN") {
    row = {
      deputy: player.role === "deputy" ? 1 : 0,
      outlaw: player.role === "outlaw" ? 1 : 0,
      renegade: player.role === "renegade" ? 1 : 0,
    };
  } else row = ctx.beliefs.get(player.id) ?? { deputy: 0.25, outlaw: 0.5, renegade: 0.25 };
  odds.set(player.id, row);
  return row;
}

function computeToughness(e: SeatEntry): number {
  return (
    e.hp +
    0.35 * Math.min(e.hand, 6) +
    0.5 * Math.min(e.greenDef, 2) +
    0.8 * ((e.hasBarrel ? 1 : 0) + (e.traits.innateBarrel ? 1 : 0)) +
    0.5 * (e.horseDefense + e.traits.defenseBonus)
  );
}

function countReadyGreenAttacks(e: SeatEntry, view: SeatView, state: ResponseTurnState): number {
  if (view.negatesEquipment) return 0;
  let count = 0;
  for (const g of e.player.greenCards || []) {
    if (!g.isDelay && !state.removedInPlayIds?.has(g.card.id) && GREEN_ATTACKS.has(cardName(g.card))) count += 1;
  }
  return count;
}

// Expected shots on one turn
function computeFirepower(e: SeatEntry, view: SeatView, state: ResponseTurnState): number {
  const cards = e.hand + 2;
  const shots = e.hasVolcanic || e.traits.unlimitedBang ? Math.min(3, BANG_RATE * cards) : 1 - Math.pow(1 - BANG_RATE, cards);
  return shots + (e.traits.docHolyday ? 0.4 : 0) + 0.7 * countReadyGreenAttacks(e, view, state);
}

function computeStrength(
  e: SeatEntry,
  reach: number,
  view: SeatView,
  state: ResponseTurnState
): number {
  const jailed = state.playerMetrics.get(e.player.id)?.jailed ?? (e.player.judgements || []).some((j) => j.type === "JAIL");
  return e.survival * computeToughness(e) * (0.5 + 0.5 * reach * computeFirepower(e, view, state)) * (jailed ? 0.8 : 1);
}

// Sum believed strength of both factions
function measureBalance(view: SeatView, state: ResponseTurnState, ctx: BotDecisionContext): FactionBalance {
  const out: FactionBalance = { sheriff: 0, deputies: 0, outlaws: 0, rivals: 0, me: 0, lean: 0 };
  const sheriff = view.byId.get(ctx.snapshot.sheriffId);
  const beforeSheriff = new Set(getSeatsBetween(ctx, state, ctx.botId, ctx.snapshot.sheriffId));
  let certainty = 0;
  let hidden = 0;
  for (const e of view.entries) {
    if (e.player.isGhost) continue;
    if (e === sheriff) {
      let inRange = 0;
      for (const t of view.entries) if (t !== e && getSeatDistance(view, e, t) <= e.range) inRange += 1;
      out.sheriff = computeStrength(e, 0.5 + (0.5 * inRange) / Math.max(1, view.entries.length - 1), view, state);
      continue;
    }
    const reach = !sheriff || getSeatDistance(view, e, sheriff) <= e.range ? 1 : 0.5;
    const strength = computeStrength(e, reach, view, state);
    if (e.player.id === ctx.botId) {
      out.me = strength;
      continue;
    }
    const odds = getRoleOdds(e.player, ctx);
    out.deputies += odds.deputy * strength;
    out.outlaws += odds.outlaw * strength * (beforeSheriff.has(e.player.id) ? 1.1 : 1);
    out.rivals += odds.renegade * strength;
    let entropy = 0;
    for (const p of [odds.deputy, odds.outlaw, odds.renegade]) if (p > 1e-6) entropy -= p * Math.log(p);
    certainty += strength * (1 - entropy / Math.log(3));
    hidden += strength;
  }
  const law = out.sheriff + out.deputies;
  const total = law + out.outlaws;
  const confidence = hidden > 0 ? clamp01((1.6 * certainty) / hidden) : 1;
  out.lean = total > 0 ? (confidence * (law - out.outlaws)) / total : 0;
  return out;
}

function getEquipKey(cards: EngineCard[] | undefined): string {
  if (!cards) return "-";
  let key = EQUIP_KEYS.get(cards);
  if (key === undefined) {
    key = cards.map((c) => c.id).join(",");
    EQUIP_KEYS.set(cards, key);
  }
  return key;
}

function buildDangerKey(state: ResponseTurnState, ctx: BotDecisionContext): string {
  let key = "";
  for (const p of ctx.alivePlayers) {
    const m = state.playerMetrics.get(p.id);
    if (!m) key += "*;";
    else if (m.survivalProb <= 0 || (!p.isGhost && m.hp <= 0)) key += "x;";
    else if (p.id === ctx.botId) key += "m;";
    else {
      key += `${m.hp}|${m.hand}|${m.greenDef}|${m.jailed ? 1 : 0}|${m.survivalProb}|${getEquipKey(state.equipByPlayer.get(p.id))};`;
    }
  }
  if (state.removedInPlayIds && state.removedInPlayIds.size > 0) key += [...state.removedInPlayIds].sort().join(",");
  return key;
}

// Odds that Outlaws finish Sheriff soon
function computeSheriffDanger(state: ResponseTurnState, ctx: BotDecisionContext): number {
  const { danger } = getCache(ctx);
  const key = buildDangerKey(state, ctx);
  let value = danger.get(key);
  if (value !== undefined) return value;
  const { sheriffId } = ctx.snapshot;
  const toSeats = (ids: string[]): BurstSeat[] => {
    const seats: BurstSeat[] = [];
    for (const playerId of ids) {
      const player = ctx.alivePlayers.find((p) => p.id === playerId);
      const weight = player ? OUTLAW_FOCUS * getRoleOdds(player, ctx).outlaw : 0;
      if (weight >= 0.02) seats.push({ playerId, weight });
    }
    return seats;
  };
  const seats = toSeats(getSeatsBetween(ctx, state, ctx.botId, sheriffId));
  const secondSeats = toSeats(getSeatsBetween(ctx, state, sheriffId, ctx.botId));
  value = 0;
  if (seats.length + secondSeats.length > 0) {
    const { first, second } = computeTwoWindowBurst({ ctx, state, targetId: sheriffId, seats, secondSeats });
    value = clamp01(first.killProb + SECOND_WINDOW_WEIGHT * (second.killProb - first.killProb));
  }
  danger.set(key, value);
  return value;
}

function withPlayerMetrics(
  state: VirtualTurnState,
  playerId: string,
  metrics: VirtualPlayerMetrics,
  equips?: EngineCard[]
): VirtualTurnState {
  const equipByPlayer = equips ? new Map(state.equipByPlayer).set(playerId, equips) : state.equipByPlayer;
  return { ...state, equipByPlayer, playerMetrics: new Map(state.playerMetrics).set(playerId, metrics) };
}

function describeMetrics(player: SanitizedPlayerState): VirtualPlayerMetrics {
  return {
    hp: player.hp,
    hand: player.handCount,
    greenDef: (player.greenCards || []).filter((g) => !g.isDelay && CardRegistry.isGreenDefenseCard(g.card)).length,
    jailed: (player.judgements || []).some((j) => j.type === "JAIL"),
    survivalProb: 1,
  };
}

function getTableFacts(ctx: BotDecisionContext): TableFacts {
  const cache = getCache(ctx);
  if (cache.facts) return cache.facts;
  const state: VirtualTurnState = {
    hand: ctx.hand, readyGreens: [], bangCount: 0, skillUses: { doc: 0, jose: 0, chuck: 0 },
    equipByPlayer: new Map(), playerMetrics: new Map(), forcedSatisfied: true,
  };
  const view = buildSeatView(ctx, state);
  const { lean } = measureBalance(view, state, ctx);
  const me = view.byId.get(ctx.botId);
  const threatToMe = new Map<string, number>();
  let deputyCount = 0;
  let outlawCount = 0;
  let contenders = 0;
  for (const e of view.entries) {
    if (e.player.isGhost) continue;
    contenders += 1;
    if (!me || e === me) continue;
    const odds = getRoleOdds(e.player, ctx);
    deputyCount += odds.deputy;
    outlawCount += odds.outlaw;
    const reach = getSeatDistance(view, e, me) <= e.range ? 1 : 0.4;
    threatToMe.set(e.player.id, clamp01((reach * computeFirepower(e, view, state)) / 1.5));
  }
  cache.facts = {
    lawLead: smoothstep((lean - LEAD_DEADZONE) / LEAD_SPAN),
    outlawLead: smoothstep((-lean - LEAD_DEADZONE) / LEAD_SPAN),
    deputyCount,
    outlawCount,
    contenders,
    beforeSheriff: new Set(getSeatsBetween(ctx, state, ctx.botId, ctx.snapshot.sheriffId)),
    threatToMe,
    state,
  };
  return cache.facts;
}

function computeSheriffHostility(target: SanitizedPlayerState, ctx: BotDecisionContext, facts: TableFacts): number {
  const danger = computeSheriffDanger(
    withPlayerMetrics(facts.state, target.id, describeMetrics(target), getEquippedBlueCards(target)),
    ctx
  );
  const pressure = 0.4 + 0.6 * clamp01(facts.outlawCount);
  const hide = facts.contenders >= 5 ? HIDE_ROLE_BIAS : 0;
  return (
    -12 + 48 * facts.lawLead - 20 * facts.outlawLead -
    90 * smoothstep(danger / 0.5) -
    60 * pressure * clamp01((3.2 - target.hp) / 2) - hide
  );
}

// Balance-aware hostility, undefined keeps default
export function computeRenegadeHostility(
  target: SanitizedPlayerState,
  ctx: BotDecisionContext
): number | undefined {
  if (ctx.myRole !== "renegade" || ctx.snapshot.is3PlayerVariant || target.id === ctx.botId || target.isDead) return undefined;
  if (getLivingContenders(ctx.snapshot).length <= 2) return undefined;
  const facts = getTableFacts(ctx);
  if (target.isSheriff) return Math.max(-100, Math.min(100, computeSheriffHostility(target, ctx, facts)));

  const { lawLead, outlawLead, contenders } = facts;
  const odds = getRoleOdds(target, ctx);
  const threat = facts.threatToMe.get(target.id) ?? 0.5;
  const selfFear = 10 + 12 * clamp01((3 - ctx.me.hp) / 2);
  const hide = contenders >= 5 ? HIDE_ROLE_BIAS : 0;
  const danger = odds.outlaw > 0.02 ? computeSheriffDanger(facts.state, ctx) : 0;
  const spare = lawLead * clamp01(facts.deputyCount);
  const early = facts.beforeSheriff.has(target.id);

  // Outlaws balance surviving Deputies
  const outlaw =
    55 + 20 * (1 - clamp01(facts.deputyCount)) + 32 * outlawLead + (early ? 10 * outlawLead : 0) -
    52 * spare + (early ? 60 : 30) * danger + hide;
  const deputy = 50 + 42 * lawLead - 48 * outlawLead - hide;
  const rival = 25 + 45 * clamp01((6 - contenders) / 3);
  const hostility = odds.outlaw * outlaw + odds.deputy * deputy + odds.renegade * rival + selfFear * (threat - 0.5);
  return Math.max(-100, Math.min(100, hostility));
}

function countContenders(state: VirtualTurnState, ctx: BotDecisionContext): number {
  let count = 0;
  for (const p of ctx.alivePlayers) {
    if (p.isGhost || p.isDead) continue;
    const m = state.playerMetrics.get(p.id);
    if (m ? m.survivalProb > 0 && m.hp > 0 : p.hp > 0) count += 1;
  }
  return count;
}

// Penalty for risking early Sheriff death
export function computeRenegadeSheriffLock(
  target: SanitizedPlayerState,
  outcome: AttackOutcome,
  state: VirtualTurnState,
  ctx: BotDecisionContext
): number {
  if (ctx.myRole !== "renegade" || !target.isSheriff || ctx.snapshot.is3PlayerVariant) return 0;
  if (countContenders(state, ctx) <= 2) return 0;
  const lock = outcome.killProb > 0 ? KILL_LOCK * Math.pow(clamp01(outcome.killProb), 0.6) : 0;
  const metrics = state.playerMetrics.get(target.id) ?? describeMetrics(target);
  const wounded = Math.max(0, outcome.hitProb - outcome.killProb);
  if (wounded <= 0 || metrics.hp <= 0) return lock;
  const after = withPlayerMetrics(state, target.id, {
    ...metrics,
    hp: Math.max(1, metrics.hp - 1),
    hand: Math.max(0, Math.floor(metrics.hand - outcome.deltaHand)),
  });
  const added = computeSheriffDanger(after, ctx) - computeSheriffDanger(state, ctx);
  return lock + EXPOSE_LOCK * wounded * Math.max(0, added);
}

// Own fighting power against Sheriff
function computeOwnDuelPower(
  me: SeatEntry,
  sheriff: SeatEntry,
  view: SeatView,
  state: ResponseTurnState,
  beerUsable: boolean
): number {
  const { traits } = me;
  let bangs = 0;
  let missed = 0;
  let beers = 0;
  let other = 0;
  for (const c of state.hand) {
    const n = cardName(c);
    if (n === "BANG!") bangs += 1;
    else if (n === "MISSED!" || n === "DODGE") missed += 1;
    else if (n === "BEER") beers += 1;
    else other += 1;
  }
  const unseen = state.extraUnseenCards ?? 0;
  const heal = beerUsable ? Math.min(beers * traits.beerHeal, Math.max(0, me.player.maxHp - me.hp)) : 0;
  const greenDef = Math.min(3, me.greenDef + (state.pendingGreenDef ?? 0));
  const tough =
    Math.max(0.3, me.hp) + 0.7 * heal + 0.5 * Math.min(missed, 4) +
    0.3 * Math.min(traits.anyAsMissed ? other + bangs + beers : 0, 4) +
    0.12 * Math.min(other, 3) + 0.35 * unseen + 0.5 * greenDef +
    0.8 * ((me.hasBarrel ? 1 : 0) + (traits.innateBarrel ? 1 : 0)) + 0.5 * (me.horseDefense + traits.defenseBonus);
  const supply = bangs + (traits.missedAsBang ? missed : 0) + BANG_RATE * (unseen + 2);
  const shots =
    (me.hasVolcanic || traits.unlimitedBang ? Math.min(3, supply) : 1 - Math.exp(-1.3 * supply)) +
    (traits.docHolyday ? 0.4 : 0) + 0.6 * state.readyGreens.filter((g) => GREEN_ATTACKS.has(cardName(g.card))).length;
  return tough * (0.4 + 0.6 * getDuelReach(me, sheriff) * shots);
}

// Reach once only two remain
function getDuelReach(attacker: SeatEntry, target: SeatEntry): number {
  const distance =
    1 + (attacker.traits.negatesOthers ? 0 : target.horseDefense) + target.traits.defenseBonus -
    attacker.scopeOffense - attacker.traits.offenseBonus;
  return attacker.range >= distance ? 1 : 0.4;
}

// Chance to win the final duel
function computeDuelOdds(me: SeatEntry, sheriff: SeatEntry, view: SeatView, state: ResponseTurnState, contenders: number): number {
  const mine = Math.pow(computeOwnDuelPower(me, sheriff, view, state, contenders > 2), DUEL_EXPONENT);
  const foe = computeToughness(sheriff) * (0.4 + 0.6 * getDuelReach(sheriff, me) * computeFirepower(sheriff, view, state));
  const raw = mine / (mine + Math.pow(foe, DUEL_EXPONENT));
  // Distant duels stay less certain
  const focus = contenders <= 2 ? 1 : Math.max(0.35, 0.95 - 0.2 * (contenders - 2));
  return 0.5 + (raw - 0.5) * focus;
}

// Chance to reach the final duel
function computePathOdds(b: FactionBalance, opponents: number): number {
  const lawCrush = b.deputies > 0 ? b.deputies / (b.deputies + 0.8 * b.outlaws + 0.5 * b.me) : 0;
  const guard = b.sheriff + b.deputies + 0.4 * b.me;
  const outlawCrush = (b.outlaws * b.outlaws) / (b.outlaws * b.outlaws + guard * guard + 1e-9);
  const rivalCrush = (0.35 * b.rivals) / (b.rivals + b.me + 1e-9);
  return (1 - lawCrush) * (1 - outlawCrush) * (1 - rivalCrush) * Math.pow(TEMPO_PER_OPPONENT, opponents);
}

// Value faction balance and endgame
export function computeRenegadeStateValue(state: VirtualTurnState, ctx: BotDecisionContext): number {
  if (ctx.myRole !== "renegade" || ctx.snapshot.is3PlayerVariant || ctx.me.isGhost) return 0;
  const view = buildSeatView(ctx, state);
  const { sheriffId } = ctx.snapshot;
  let opponents = 0;
  let clearedProb = 1;
  for (const e of view.entries) {
    if (e.player.isGhost || e.player.id === ctx.botId || e.player.id === sheriffId) continue;
    opponents += e.survival;
    clearedProb *= 1 - e.survival;
  }
  const sheriff = view.byId.get(sheriffId);
  if (!sheriff) return WIN_VALUE * clearedProb;

  // Fallen bot is priced elsewhere
  const me = view.byId.get(ctx.botId) ?? {
    ...sheriff, player: ctx.me, hp: 0, hand: 0, greenDef: 0, range: 1,
    hasVolcanic: false, hasBarrel: false, horseDefense: 0, scopeOffense: 0,
  };
  const duel = computeDuelOdds(me, sheriff, view, state, 2 + opponents);
  const path = opponents > 0 ? computePathOdds(measureBalance(view, state, ctx), opponents) : 1;
  const danger = opponents > 0 ? computeSheriffDanger(state, ctx) : 0;
  const position = ALIVE_FLOOR + (1 - ALIVE_FLOOR) * Math.sqrt(path * duel);
  return WIN_VALUE * (sheriff.survival * (1 - danger) * position + (1 - sheriff.survival) * clearedProb);
}
