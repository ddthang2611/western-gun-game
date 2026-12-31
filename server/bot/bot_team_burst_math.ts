import { CardRegistry } from "../engine/rules/cards/card_registry";
import { EventRuleRegistry } from "../engine/rules/events/event_rule_registry";
import { SanitizedGameState, SanitizedPlayerState } from "../engine/core/state/fog_of_war";
import { EngineCard } from "../engine/types/cards";
import { SeenCardStats } from "./bot_belief_tracker";
import {
  binomialPmf,
  buildDefenseProfile,
  computeHeartProbability,
  DefenseProfile,
  FALLBACK_HAND_RATES,
  forEachShotResponse,
  getCombatTraits,
  getHandModel,
  HandModel,
  isBeerRescueAllowed,
  PlayerCombatTraits,
  ResponseTurnState,
  ShotSpec,
} from "./bot_combat_math";
import { getEffectiveSuit, getEquippedBlueCards } from "./bot_state_utils";
import { BotDecisionContext, HandCardRates, VirtualTurnState } from "./bot_types";

// Independent shot group of one seat
export interface ShotVolley {
  counts: number[];
  spec: ShotSpec;
}

export interface SeatShotProfile {
  shotDistribution: number[];
  expectedShots: number;
  reach: number;
  pAct: number;
  volleys: ShotVolley[];
}

export interface BurstSeat {
  playerId: string;
  weight: number;
}

export interface TeamBurstParams {
  ctx: BotDecisionContext;
  state: VirtualTurnState;
  targetId: string;
  seats: BurstSeat[];
  ownShots?: number;
  seenStats?: SeenCardStats;
}

export interface TeamBurstResult {
  killProb: number;
  expectedHpLeft: number;
  perSeatShotProb: Map<string, number>;
  distribution: BurstDistribution;
}

export interface TwoWindowBurstParams extends TeamBurstParams {
  secondSeats: BurstSeat[];
  secondOwnShots?: number;
}

export interface TwoWindowBurstResult {
  first: TeamBurstResult;
  second: TeamBurstResult;
}

export interface BurstDpParams {
  hp: number;
  hand: number;
  greenDef?: number;
  rates: HandCardRates;
  shots: Array<{ prob: number } & Partial<ShotSpec>>;
  rescueAllowed?: boolean;
}

export interface SeatEntry {
  player: SanitizedPlayerState;
  traits: PlayerCombatTraits;
  index: number;
  hp: number;
  hand: number;
  greenDef: number;
  survival: number;
  range: number;
  hasVolcanic: boolean;
  hasBarrel: boolean;
  horseDefense: number;
  scopeOffense: number;
}

// Precomputed table geometry
export interface SeatView {
  entries: SeatEntry[];
  byId: Map<string, SeatEntry>;
  negatesEquipment: boolean;
  ambush: boolean;
  heartProb: number;
  beerAllowed: boolean;
}

const MAX_HAND_CELLS = 14;
const MAX_GREEN_CELLS = 4;
const MAX_VOLLEY_SHOTS = 8;
const DYNAMITE_ODDS = 8 / 52;
const DIAMOND_SHARE = 0.5;
const DOC_SHOT_PROB = 0.65;
const PEYOTE_DRAWS = 1;
const WINDOW_EPSILON = 1e-9;
const MIN_SHOT_PROB = 0.002;
// Per-card odds of special attacks
const MISSED_ATTACK_RATE = 0.0125;
const BANG_CHECK_ATTACK_RATE = 0.05;
const SCOPE_RATE = 0.0125;
const GUARD_RATE = 0.05;
const WEAPON_REACH_RATES = [0, 0, 0.075, 0.0375, 0.025, 0.0125];
const GREEN_ATTACK_DISTANCE: Record<string, "ANY" | "RANGE" | "EXACT_1"> = {
  "BUFFALO RIFLE": "ANY",
  HOWITZER: "ANY",
  PEPPERBOX: "RANGE",
  DERRINGER: "EXACT_1",
  KNIFE: "EXACT_1",
};
const DIRECT_ATTACK_NAMES = new Set(["GATLING", "SPRINGFIELD"]);
const BANG_CHECK_ATTACK_NAMES = new Set(["INDIANS!", "DUEL"]);

const NORMALIZED_NAMES = new Map<string, string>();

function norm(name: string): string {
  let u = NORMALIZED_NAMES.get(name);
  if (u === undefined) {
    u = (name || "").trim().toUpperCase();
    if (u === "BINOCULARS") u = "BINOCULAR";
    NORMALIZED_NAMES.set(name, u);
  }
  return u;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// Joint odds of HP, hand, green defense
export class BurstDistribution {
  public dead = 0;
  public readonly cells: number[];
  public readonly handStride: number;
  public readonly hpStride: number;

  constructor(
    public readonly maxHp: number,
    public readonly maxHand: number,
    public readonly maxGreen: number
  ) {
    this.handStride = maxGreen + 1;
    this.hpStride = (maxHand + 1) * this.handStride;
    this.cells = new Array<number>((maxHp + 1) * this.hpStride).fill(0);
  }

  public static single(hp: number, hand: number, greenDef: number, hpCap: number, handCap: number): BurstDistribution {
    const dist = new BurstDistribution(
      Math.max(1, hpCap, hp),
      Math.min(MAX_HAND_CELLS, Math.max(hand, handCap)),
      Math.min(MAX_GREEN_CELLS, greenDef)
    );
    dist.add(hp, hand, greenDef, 1);
    return dist;
  }

  public empty(maxHand: number = this.maxHand, maxGreen: number = this.maxGreen): BurstDistribution {
    return new BurstDistribution(this.maxHp, maxHand, maxGreen);
  }

  public add(hp: number, hand: number, green: number, prob: number): void {
    if (hp <= 0) {
      this.dead += prob;
      return;
    }
    const h = Math.min(hp, this.maxHp);
    const n = Math.max(0, Math.min(hand, this.maxHand));
    const g = Math.max(0, Math.min(green, this.maxGreen));
    this.cells[h * this.hpStride + n * this.handStride + g] += prob;
  }

  public addScaled(other: BurstDistribution, factor: number): void {
    if (factor <= 0) return;
    this.dead += other.dead * factor;
    for (let i = 0; i < this.cells.length; i++) this.cells[i] += other.cells[i] * factor;
  }

  public scale(factor: number): void {
    this.dead *= factor;
    for (let i = 0; i < this.cells.length; i++) this.cells[i] *= factor;
  }

  public forEach(visit: (hp: number, hand: number, green: number, prob: number) => void): void {
    let i = this.hpStride;
    for (let hp = 1; hp <= this.maxHp; hp++) {
      for (let hand = 0; hand <= this.maxHand; hand++) {
        for (let green = 0; green <= this.maxGreen; green++, i++) {
          const p = this.cells[i];
          if (p !== 0) visit(hp, hand, green, p);
        }
      }
    }
  }

  public expectedHp(): number {
    let total = 0;
    this.forEach((hp, _hand, _green, p) => {
      total += hp * p;
    });
    return total;
  }
}

interface ShotTable {
  spec: ShotSpec;
  ready: boolean[];
  blockProb: number[];
  blockCell: number[];
  hitProb: number[];
  hitCell: number[];
  rescueProb: number[];
  rescueCell: number[];
}

const MAX_BLOCK_ROUTES = 3;

// Memoized shot transitions per run
export class BurstKernel {
  private readonly tables = new Map<number, ShotTable>();

  constructor(private readonly profile: DefenseProfile, private readonly shape: BurstDistribution) {}

  private getTable(spec: ShotSpec): ShotTable {
    const key =
      Math.round(spec.checkProb * 1e6) * 100 +
      spec.required * 20 + spec.barrels * 4 + (spec.greenEffective ? 2 : 0) + (spec.needsBang ? 1 : 0);
    let table = this.tables.get(key);
    if (!table) {
      table = {
        spec, ready: [], blockProb: [], blockCell: [], hitProb: [], hitCell: [], rescueProb: [], rescueCell: [],
      };
      this.tables.set(key, table);
    }
    return table;
  }

  private cellOf(hand: number, green: number): number {
    const { maxHand, maxGreen, handStride } = this.shape;
    return Math.max(0, Math.min(hand, maxHand)) * handStride + Math.max(0, Math.min(green, maxGreen));
  }

  // Resolve transitions of one cell
  private fill(table: ShotTable, cell: number): void {
    const { handStride, hpStride, maxHp } = this.shape;
    const green = cell % handStride;
    const hand = (cell - green) / handStride;
    const base = cell * MAX_BLOCK_ROUTES;
    for (let i = 0; i < MAX_BLOCK_ROUTES; i++) {
      table.blockProb[base + i] = 0;
      table.blockCell[base + i] = 0;
    }
    table.hitProb[cell] = 0;
    table.hitCell[cell] = cell;
    table.rescueProb[cell] = 0;
    table.rescueCell[cell] = 0;
    let routes = 0;
    forEachShotResponse(this.profile, table.spec, 2, hand, green, (kind, prob, _hp, h, g) => {
      if (kind === "BLOCKED") {
        table.blockProb[base + routes] = prob;
        table.blockCell[base + routes] = this.cellOf(h, g);
        routes += 1;
      } else {
        table.hitProb[cell] = prob;
        table.hitCell[cell] = this.cellOf(h, g);
      }
    });
    if (table.hitProb[cell] > 0) {
      forEachShotResponse(this.profile, table.spec, 1, hand, green, (kind, prob, hp, h, g) => {
        if (kind !== "RESCUED") return;
        table.rescueProb[cell] = prob;
        table.rescueCell[cell] = Math.min(hp, maxHp) * hpStride + this.cellOf(h, g);
      });
    }
    table.ready[cell] = true;
  }

  // Apply one certain shot
  public applyShot(dist: BurstDistribution, spec: ShotSpec, factor: number = 1): BurstDistribution {
    const table = this.getTable(spec);
    const out = dist.empty();
    const { hpStride, cells } = dist;
    const next = out.cells;
    let dead = dist.dead * factor;
    for (let hp = 1; hp <= dist.maxHp; hp++) {
      const offset = hp * hpStride;
      for (let cell = 0; cell < hpStride; cell++) {
        const mass = cells[offset + cell] * factor;
        if (mass === 0) continue;
        if (!table.ready[cell]) this.fill(table, cell);
        const base = cell * MAX_BLOCK_ROUTES;
        for (let i = base; i < base + MAX_BLOCK_ROUTES; i++) {
          const p = table.blockProb[i];
          if (p > 0) next[offset + table.blockCell[i]] += mass * p;
        }
        const hit = table.hitProb[cell];
        if (hit <= 0) continue;
        if (hp > 1) next[offset - hpStride + table.hitCell[cell]] += mass * hit;
        else {
          const rescued = table.rescueProb[cell];
          if (rescued > 0) next[table.rescueCell[cell]] += mass * rescued;
          dead += mass * (hit - rescued);
        }
      }
    }
    out.dead = dead;
    return out;
  }
}

// Nested evaluation of shot counts
function applyVolley(dist: BurstDistribution, kernel: BurstKernel, volley: ShotVolley): BurstDistribution {
  const { counts, spec } = volley;
  let top = counts.length - 1;
  let tail = counts[top];
  while (top > 0 && tail < MIN_SHOT_PROB) tail += counts[--top];
  if (top === 0) return dist;
  let current = kernel.applyShot(dist, spec, tail);
  for (let s = top - 1; s > 0; s--) {
    current.addScaled(dist, counts[s]);
    current = kernel.applyShot(current, spec);
  }
  current.addScaled(dist, counts[0]);
  return current;
}

// Apply one seat with attack odds
export function applySeatAttack(
  dist: BurstDistribution,
  kernel: BurstKernel,
  volleys: ShotVolley[],
  attackProb: number
): BurstDistribution {
  if (attackProb <= 0) return dist;
  let attacked = dist;
  for (const v of volleys) attacked = applyVolley(attacked, kernel, v);
  if (attacked === dist || attackProb >= 1) return attacked;
  attacked.scale(attackProb);
  attacked.addScaled(dist, 1 - attackProb);
  return attacked;
}

// Run burst model with explicit rates
export function runBurstDp(params: BurstDpParams): { killProb: number; expectedHpLeft: number } {
  const hand = new HandModel({ knownCards: [], unknownCount: params.hand, rates: params.rates });
  const profile: DefenseProfile = {
    hand, maxHp: Math.max(params.hp, 1), bartDraw: 0, mollyDraw: 0, suzyDraw: 0,
    sidRescue: false, beerAllowed: params.rescueAllowed ?? true, beerHeal: 1,
  };
  let dist = BurstDistribution.single(params.hp, params.hand, params.greenDef ?? 0, params.hp, params.hand);
  const kernel = new BurstKernel(profile, dist);
  for (const shot of params.shots) {
    const spec: ShotSpec = {
      required: shot.required ?? 1, barrels: shot.barrels ?? 0, checkProb: shot.checkProb ?? 0.25,
      greenEffective: shot.greenEffective ?? true, needsBang: shot.needsBang,
    };
    dist = applySeatAttack(dist, kernel, [{ counts: [0, 1], spec }], clamp01(shot.prob));
  }
  return { killProb: dist.dead, expectedHpLeft: dist.expectedHp() };
}

function isSeatAlive(player: SanitizedPlayerState, state: VirtualTurnState): boolean {
  if (player.isDead || (!player.isGhost && player.hp <= 0)) return false;
  const m = state.playerMetrics.get(player.id);
  return !m || (m.survivalProb > 0 && (player.isGhost || m.hp > 0));
}

const SEAT_ORDER_CACHE = new WeakMap<SanitizedGameState, SanitizedPlayerState[]>();

function getSeatOrder(snapshot: SanitizedGameState): SanitizedPlayerState[] {
  let order = SEAT_ORDER_CACHE.get(snapshot);
  if (!order) {
    order = [...snapshot.players].sort((a, b) => a.seatIndex - b.seatIndex);
    SEAT_ORDER_CACHE.set(snapshot, order);
  }
  return order;
}

// List living seats strictly between players
export function getSeatsBetween(
  ctx: BotDecisionContext,
  state: VirtualTurnState,
  fromId: string,
  toId: string
): string[] {
  const order = getSeatOrder(ctx.snapshot);
  const n = order.length;
  const from = order.findIndex((p) => p.id === fromId);
  if (from === -1) return [];
  const step = ctx.snapshot.direction === 1 ? 1 : -1;
  const out: string[] = [];
  for (let i = 1; i < n; i++) {
    const p = order[(from + step * i + n * n) % n];
    if (p.id === toId) break;
    if (isSeatAlive(p, state)) out.push(p.id);
  }
  return out;
}

// Build table geometry for one state
export function buildSeatView(
  ctx: BotDecisionContext,
  state: VirtualTurnState,
  seenStats?: SeenCardStats
): SeatView {
  const { snapshot } = ctx;
  const negatesEquipment = EventRuleRegistry.negatesEquipment(snapshot);
  const entries: SeatEntry[] = [];
  const byId = new Map<string, SeatEntry>();
  for (const player of getSeatOrder(snapshot)) {
    if (!isSeatAlive(player, state)) continue;
    const m = state.playerMetrics.get(player.id);
    const entry: SeatEntry = {
      player,
      traits: getCombatTraits(ctx, player),
      index: entries.length,
      hp: m ? m.hp : player.hp,
      hand: Math.max(0, Math.floor(m ? m.hand : player.handCount)),
      greenDef: m
        ? Math.max(0, Math.floor(m.greenDef))
        : (player.greenCards || []).filter((g) => !g.isDelay && CardRegistry.isGreenDefenseCard(g.card)).length,
      survival: m ? clamp01(m.survivalProb) : 1,
      range: 1,
      hasVolcanic: false,
      hasBarrel: false,
      horseDefense: 0,
      scopeOffense: 0,
    };
    if (!negatesEquipment) {
      for (const card of state.equipByPlayer.get(player.id) ?? getEquippedBlueCards(player)) {
        const name = norm(card.name);
        if (name === "BARREL") entry.hasBarrel = true;
        else if (name === "MUSTANG" || name === "HIDEOUT") entry.horseDefense += 1;
        else if (name === "SCOPE" || name === "BINOCULAR") entry.scopeOffense += 1;
        else {
          const range = card.weaponRange || (CardRegistry.isWeaponCard(card) ? CardRegistry.get(card)?.weaponRange ?? 1 : 0);
          if (range > 0) {
            entry.range = range;
            entry.hasVolcanic = name === "VOLCANIC";
          }
        }
      }
    }
    entries.push(entry);
    byId.set(player.id, entry);
  }
  return {
    entries,
    byId,
    negatesEquipment,
    ambush: EventRuleRegistry.usesAmbushDistance(snapshot),
    heartProb: computeHeartProbability(snapshot, seenStats),
    beerAllowed: isBeerRescueAllowed(ctx, state),
  };
}

// Distance on the attacker's own turn
export function getSeatDistance(view: SeatView, attacker: SeatEntry, target: SeatEntry): number {
  if (attacker.index === target.index) return 0;
  const diff = Math.abs(attacker.index - target.index);
  let distance = view.ambush ? 1 : Math.min(diff, view.entries.length - diff);
  if (!attacker.traits.negatesOthers) distance += target.horseDefense;
  distance -= attacker.scopeOffense;
  if (!view.ambush) distance += target.traits.defenseBonus - attacker.traits.offenseBonus;
  return Math.max(1, distance);
}

function computeDrawCount(entry: SeatEntry, ctx: BotDecisionContext): number {
  if (entry.player.isGhost) return 3;
  const code = ctx.snapshot.activeEvent?.effectCode;
  if (code === "EVENT_FOC_PEYOTE") return PEYOTE_DRAWS;
  const thirst = code === "EVENT_HN_THIRST";
  let base = 2;
  if (entry.traits.phase1Trait === "EXCLUSIVE_PIXIE_PETE") base = 3;
  else if (entry.traits.phase1Trait === "EXCLUSIVE_BILL_NOFACE") {
    base = 1 + Math.max(0, entry.player.maxHp - Math.floor(entry.hp));
  }
  let draws = Math.max(1, base - (thirst ? 1 : 0));
  if (entry.traits.phase1Trait === "SECOND_CARD_BLACK_JACK" && !thirst) draws += 0.5;
  return draws + (code === "EVENT_HN_TRAIN_ARRIVAL" ? 1 : 0);
}

// Chance that a seat plays its turn
export function computeActProbability(
  entry: SeatEntry,
  ctx: BotDecisionContext,
  state: ResponseTurnState,
  view: SeatView
): number {
  const { player, traits } = entry;
  if (player.isGhost) return entry.survival;
  let p = entry.survival;
  const m = state.playerMetrics.get(player.id);
  const jailed = m ? m.jailed : (player.judgements || []).some((j) => j.type === "JAIL");
  if (jailed) p *= 1 - Math.pow(1 - view.heartProb, traits.flipCount);
  const hasDynamite = (player.judgements || []).some(
    (j) => j.type === "DYNAMITE" && !state.removedInPlayIds?.has(j.card.id)
  );
  if (hasDynamite && entry.hp <= 3) {
    const code = ctx.snapshot.activeEvent?.effectCode;
    const odds = code === "EVENT_HN_BLESSING" ? 0 : code === "EVENT_HN_CURSE" ? 8 / 13 : DYNAMITE_ODDS;
    p *= 1 - Math.pow(odds, traits.flipCount);
  }
  if (ctx.snapshot.activeEvent?.effectCode === "EVENT_HN_HIGH_NOON" && entry.hp <= 1) {
    p *= view.beerAllowed ? getHandModel(ctx, player).beerProb(entry.hand) : 0;
  }
  return p;
}

function atLeastOne(rate: number, draws: number): number {
  return draws <= 0 ? 0 : 1 - Math.pow(1 - clamp01(rate), draws);
}

// Distribute BANG! count under limit
function buildBangCounts(sure: number, unknown: number, rate: number, limit: number): number[] {
  if (limit <= 0) return [1];
  if (limit === 1) {
    const none = sure > 0 ? 0 : Math.pow(1 - rate, unknown);
    return [none, 1 - none];
  }
  const whole = Math.floor(unknown);
  const frac = unknown - whole;
  const top = Math.min(limit, sure + whole + (frac > 0 ? 1 : 0));
  const counts: number[] = [];
  let used = 0;
  for (let s = 0; s < top; s++) {
    const p = (1 - frac) * binomialPmf(whole, rate, s - sure) + (frac > 0 ? frac * binomialPmf(whole + 1, rate, s - sure) : 0);
    counts.push(p);
    used += p;
  }
  counts.push(Math.max(0, 1 - used));
  return counts;
}

function scaleCounts(counts: number[], factor: number): number[] {
  if (factor >= 1) return counts;
  const out = counts.map((p) => p * factor);
  out[0] += 1 - factor;
  return out;
}

interface AttackerHand {
  model: HandModel;
  sureBangs: number;
  unknown: number;
  cards: readonly EngineCard[];
}

function resolveAttackerHand(
  entry: SeatEntry,
  ctx: BotDecisionContext,
  state: ResponseTurnState,
  targetImmune: boolean
): AttackerHand {
  const { player, traits } = entry;
  const isUsable = (c: EngineCard): boolean => !targetImmune || getEffectiveSuit(c, ctx.snapshot) !== "diamonds";
  const isBang = (c: EngineCard): boolean => {
    const n = norm(c.name);
    return n === "BANG!" || (traits.missedAsBang && n === "MISSED!");
  };
  const model = getHandModel(ctx, player);
  if (player.id === ctx.botId) {
    const cards = state.hand.filter(isUsable);
    return { model, cards, sureBangs: cards.filter(isBang).length, unknown: state.extraUnseenCards ?? 0 };
  }
  const supply = model.bangSupply(entry.hand);
  if (model.knownCards.length === 0) return { model, cards: [], sureBangs: 0, unknown: supply.unknown };
  const cards = model.knownCards.filter(isUsable);
  return {
    model,
    cards: entry.hand > 0 ? cards : [],
    sureBangs: Math.min(supply.sure, cards.filter(isBang).length),
    unknown: supply.unknown,
  };
}

interface AttackOdds {
  cards: readonly EngineCard[];
  unknown: number;
  bangCounts: number[];
  direct: number[];
  bangCheck: number[];
}

const ATTACK_ODDS_CACHE = new WeakMap<BotDecisionContext, Map<string, AttackOdds>>();

// Resolve target-independent attack odds
function getAttackOdds(
  attacker: SeatEntry,
  ctx: BotDecisionContext,
  state: ResponseTurnState,
  immune: boolean
): AttackOdds {
  const isBot = attacker.player.id === ctx.botId;
  let cache = ATTACK_ODDS_CACHE.get(ctx);
  if (!cache) {
    cache = new Map();
    ATTACK_ODDS_CACHE.set(ctx, cache);
  }
  const flags = (immune ? 1 : 0) + (attacker.hasVolcanic ? 2 : 0);
  const key = `${attacker.player.id}|${attacker.hand}|${Math.floor(attacker.hp)}|${flags}`;
  const cached = isBot ? undefined : cache.get(key);
  if (cached) return cached;

  const usable = immune ? 1 - DIAMOND_SHARE : 1;
  const hand = resolveAttackerHand(attacker, ctx, state, immune);
  const unknown = hand.unknown + computeDrawCount(attacker, ctx);
  const unlimited = attacker.hasVolcanic || attacker.traits.unlimitedBang;
  const limit = Math.min(
    MAX_VOLLEY_SHOTS,
    EventRuleRegistry.getBangLimit(
      { activeEvent: ctx.snapshot.activeEvent, turnPlayerId: attacker.player.id },
      attacker.player,
      unlimited ? Infinity : 1
    )
  );
  const chance = (names: Set<string>, rate: number): number[] => {
    const p = hand.cards.some((c) => names.has(norm(c.name))) ? 1 : atLeastOne(rate * usable, unknown);
    return [1 - p, p];
  };
  const odds: AttackOdds = {
    cards: hand.cards,
    unknown,
    bangCounts: buildBangCounts(hand.sureBangs, unknown, hand.model.bangRate * usable, limit),
    direct: chance(DIRECT_ATTACK_NAMES, MISSED_ATTACK_RATE),
    bangCheck: chance(BANG_CHECK_ATTACK_NAMES, BANG_CHECK_ATTACK_RATE),
  };
  if (!isBot) cache.set(key, odds);
  return odds;
}

const BANG_CHECK_SPEC: ShotSpec = {
  required: 1, barrels: 0, checkProb: 0, greenEffective: false, needsBang: true,
};

// Build volleys of one attacking seat
export function buildSeatVolleys(
  attacker: SeatEntry,
  target: SeatEntry,
  ctx: BotDecisionContext,
  state: ResponseTurnState,
  view: SeatView
): { volleys: ShotVolley[]; reach: number } {
  const { snapshot } = ctx;
  const caps = snapshot.activeEvent?.effectCode;
  const suitOverridden = caps === "EVENT_HN_BLESSING" || caps === "EVENT_HN_CURSE";
  const immune = target.traits.diamondImmune && !suitOverridden;
  const odds = getAttackOdds(attacker, ctx, state, immune);
  const equipActive = !view.negatesEquipment && !attacker.traits.negatesOthers;
  const distance = getSeatDistance(view, attacker, target);
  const gap = distance - attacker.range;

  let reach = 1;
  if (gap > 0) {
    const known = odds.cards.some((c) => {
      const n = norm(c.name);
      return (c.weaponRange ?? 0) >= distance || (gap === 1 && (n === "SCOPE" || n === "BINOCULAR"));
    });
    const rate = (WEAPON_REACH_RATES[distance] ?? 0) + (gap === 1 ? SCOPE_RATE : 0);
    reach = view.negatesEquipment || caps === "EVENT_FOC_THE_JUDGE" ? 0 : known ? 1 : atLeastOne(rate, odds.unknown);
  }

  const single: ShotSpec = {
    required: 1,
    barrels: (target.hasBarrel && equipActive ? 1 : 0) + (target.traits.innateBarrel ? 1 : 0),
    checkProb: 1 - Math.pow(1 - view.heartProb, target.traits.flipCount),
    greenEffective: equipActive,
  };
  const volleys: ShotVolley[] = [];

  if (odds.bangCounts.length > 1 && reach > 0) {
    volleys.push({
      counts: scaleCounts(odds.bangCounts, reach),
      spec: attacker.traits.slab ? { ...single, required: 2 } : single,
    });
  }
  if (attacker.traits.docHolyday && attacker.hand + 2 >= 4 && reach > 0) {
    volleys.push({ counts: scaleCounts([1 - DOC_SHOT_PROB, DOC_SHOT_PROB], reach), spec: single });
  }

  if (!view.negatesEquipment) {
    for (const g of attacker.player.greenCards || []) {
      const mode = GREEN_ATTACK_DISTANCE[norm(g.card.name)];
      if (!mode || state.removedInPlayIds?.has(g.card.id)) continue;
      if (attacker.player.id === ctx.botId) {
        if (!g.isDelay && !state.readyGreens.some((r) => r.card.id === g.card.id)) continue;
      } else if (g.isDelay) continue;
      if (immune && getEffectiveSuit(g.card, snapshot) === "diamonds") continue;
      if ((mode === "RANGE" && gap > 0) || (mode === "EXACT_1" && distance !== 1)) continue;
      volleys.push({ counts: [0, 1], spec: single });
    }
  }

  volleys.push({ counts: odds.direct, spec: single });
  volleys.push({ counts: odds.bangCheck, spec: BANG_CHECK_SPEC });
  return { volleys, reach };
}

// Describe attacker shots at a target
export function computeSeatShotProfile(
  attacker: SanitizedPlayerState,
  target: SanitizedPlayerState,
  ctx: BotDecisionContext,
  state: VirtualTurnState,
  seenStats?: SeenCardStats
): SeatShotProfile {
  const view = buildSeatView(ctx, state, seenStats);
  const a = view.byId.get(attacker.id);
  const t = view.byId.get(target.id);
  if (!a || !t || a === t) {
    return { shotDistribution: [1], expectedShots: 0, reach: 0, pAct: 0, volleys: [] };
  }
  const { volleys, reach } = buildSeatVolleys(a, t, ctx, state, view);
  let shotDistribution = [1];
  for (const v of volleys) {
    const next = new Array<number>(shotDistribution.length + v.counts.length - 1).fill(0);
    shotDistribution.forEach((p, i) => v.counts.forEach((q, j) => (next[i + j] += p * q)));
    shotDistribution = next;
  }
  return {
    shotDistribution,
    expectedShots: shotDistribution.reduce((sum, p, i) => sum + p * i, 0),
    reach,
    pAct: computeActProbability(a, ctx, state, view),
    volleys,
  };
}

function resolveTargetProfile(
  target: SeatEntry,
  ctx: BotDecisionContext,
  state: VirtualTurnState,
  view: SeatView
): DefenseProfile {
  const model =
    target.player.id === ctx.botId
      ? new HandModel({ knownCards: state.hand, unknownCount: 0, rates: FALLBACK_HAND_RATES }, target.traits)
      : undefined;
  return buildDefenseProfile(ctx, target.player, view.beerAllowed, model);
}

function createTargetDistribution(target: SeatEntry): BurstDistribution {
  const { bartDraw, mollyDraw, suzyDraw } = target.traits;
  const canDraw = bartDraw + mollyDraw + suzyDraw > 0;
  const handCap = target.hand + (canDraw ? Math.ceil(target.hp) + 2 : 0);
  const make = (hp: number): BurstDistribution =>
    BurstDistribution.single(hp, target.hand, target.greenDef, target.player.maxHp, handCap);
  const low = Math.floor(target.hp);
  const frac = target.hp - low;
  if (frac < WINDOW_EPSILON) return make(low);
  const base = make(low + 1);
  const out = base.empty();
  out.addScaled(base, frac);
  out.add(low, target.hand, target.greenDef, 1 - frac);
  return out;
}

function runSeatWindow(
  start: BurstDistribution,
  profile: DefenseProfile,
  target: SeatEntry,
  params: TeamBurstParams,
  view: SeatView
): TeamBurstResult {
  const { ctx, state } = params;
  const perSeatShotProb = new Map<string, number>();
  let dist = start;
  const kernel = new BurstKernel(profile, start);
  const ownShots = Math.max(0, params.ownShots ?? 0);
  const me = view.byId.get(ctx.botId);
  if (ownShots > 0 && me && me !== target) {
    const equipActive = !view.negatesEquipment && !me.traits.negatesOthers;
    const whole = Math.floor(ownShots);
    const counts = new Array<number>(whole).fill(0);
    counts.push(1 - (ownShots - whole));
    if (ownShots > whole) counts.push(ownShots - whole);
    dist = applySeatAttack(dist, kernel, [{
      counts,
      spec: {
        required: me.traits.slab ? 2 : 1,
        barrels: (target.hasBarrel && equipActive ? 1 : 0) + (target.traits.innateBarrel ? 1 : 0),
        checkProb: 1 - Math.pow(1 - view.heartProb, target.traits.flipCount),
        greenEffective: equipActive,
      },
    }], 1);
  }
  for (const seat of params.seats) {
    const attacker = view.byId.get(seat.playerId);
    if (!attacker || attacker === target || seat.weight <= 0) {
      perSeatShotProb.set(seat.playerId, 0);
      continue;
    }
    const act = clamp01(seat.weight) * computeActProbability(attacker, ctx, state, view);
    const { volleys } = buildSeatVolleys(attacker, target, ctx, state, view);
    const silent = volleys.reduce((p, v) => p * v.counts[0], 1);
    perSeatShotProb.set(seat.playerId, act * (1 - silent));
    dist = applySeatAttack(dist, kernel, volleys, act);
  }
  return { killProb: dist.dead, expectedHpLeft: dist.expectedHp(), perSeatShotProb, distribution: dist };
}

function emptyBurst(isDead: boolean): TeamBurstResult {
  const distribution = new BurstDistribution(1, 0, 0);
  distribution.dead = isDead ? 1 : 0;
  return { killProb: distribution.dead, expectedHpLeft: 0, perSeatShotProb: new Map(), distribution };
}

// Odds that ordered seats kill target
export function computeTeamBurst(params: TeamBurstParams): TeamBurstResult {
  const view = buildSeatView(params.ctx, params.state, params.seenStats);
  const target = view.byId.get(params.targetId);
  if (!target || target.player.isGhost) return emptyBurst(!target);
  const profile = resolveTargetProfile(target, params.ctx, params.state, view);
  return runSeatWindow(createTargetDistribution(target), profile, target, params, view);
}

// Approximate target turn between windows
export function simulateRebuild(
  distribution: BurstDistribution,
  target: SanitizedPlayerState,
  ctx: BotDecisionContext,
  state: VirtualTurnState,
  view: SeatView = buildSeatView(ctx, state)
): BurstDistribution {
  const entry = view.byId.get(target.id);
  if (!entry) return distribution;
  const act = computeActProbability(entry, ctx, state, view) / Math.max(WINDOW_EPSILON, entry.survival);
  const draws = Math.max(1, Math.round(computeDrawCount(entry, ctx)));
  const model = getHandModel(ctx, target);
  const guard = atLeastOne(GUARD_RATE, draws);
  const out = distribution.empty(
    Math.min(MAX_HAND_CELLS, distribution.maxHand + draws),
    Math.min(MAX_GREEN_CELLS, distribution.maxGreen + 1)
  );
  out.dead = distribution.dead;
  distribution.forEach((hp, hand, green, p) => {
    if (act < 1) out.add(hp, hand, green, p * (1 - act));
    const drawn = hand + draws;
    const heal = view.beerAllowed && hp < target.maxHp ? model.beerProb(drawn) : 0;
    const settle = (nextHp: number, spent: number, prob: number): void => {
      if (prob <= 0) return;
      const kept = Math.min(Math.max(0, drawn - spent), entry.traits.handLimit ?? nextHp);
      out.add(nextHp, kept, green, prob * (1 - guard));
      out.add(nextHp, Math.min(kept, Math.max(0, drawn - spent - 1)), green + 1, prob * guard);
    };
    // One attack leaves hand
    settle(Math.min(target.maxHp, hp + entry.traits.beerHeal), 2, p * act * heal);
    settle(hp, 1, p * act * (1 - heal));
  });
  return out;
}

// Burst across one target rebuild
export function computeTwoWindowBurst(params: TwoWindowBurstParams): TwoWindowBurstResult {
  const { ctx, state } = params;
  const view = buildSeatView(ctx, state, params.seenStats);
  const target = view.byId.get(params.targetId);
  if (!target || target.player.isGhost) {
    const done = emptyBurst(!target);
    return { first: done, second: done };
  }
  const profile = resolveTargetProfile(target, ctx, state, view);
  const first = runSeatWindow(createTargetDistribution(target), profile, target, params, view);
  const rebuilt = simulateRebuild(first.distribution, target.player, ctx, state, view);
  const second = runSeatWindow(
    rebuilt,
    profile,
    target,
    { ...params, seats: params.secondSeats, ownShots: params.secondOwnShots },
    view
  );
  return { first, second };
}
