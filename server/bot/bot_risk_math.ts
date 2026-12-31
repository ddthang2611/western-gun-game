import { CardRegistry } from "../engine/rules/cards/card_registry";
import { SanitizedPlayerState } from "../engine/core/state/fog_of_war";
import { EngineCard } from "../engine/types/cards";
import { RoleType } from "../engine/types/state";
import { evaluateKeepValue } from "./bot_card_evaluator";
import {
  binomialPmf,
  DefenseProfile,
  FALLBACK_HAND_RATES,
  getCombatTraits,
  HandModel,
  ResponseTurnState,
} from "./bot_combat_math";
import {
  applySeatAttack,
  buildSeatView,
  buildSeatVolleys,
  BurstDistribution,
  BurstKernel,
  computeActProbability,
  getSeatDistance,
  getSeatsBetween,
  SeatEntry,
  SeatView,
} from "./bot_team_burst_math";
import { BotDecisionContext, VirtualTurnState } from "./bot_types";

export interface SelfRisk {
  expectedDamage: number;
  deathProb: number;
}

export interface KeptHand {
  cards: EngineCard[];
  unseen: number;
}

// Terminal cost scale for self risk
export const SELF_RISK_DAMAGE_VALUE = 22;
export const SELF_RISK_DEATH_VALUE: Record<RoleType, number> = {
  sheriff: 180,
  renegade: 150,
  deputy: 110,
  outlaw: 110,
};

const HOLD_FIRE_SHARE = 0.25;
const MAX_DEFENSE_CARDS = 12;
const MAX_TOTAL_HP = 12;
const ROLES: RoleType[] = ["sheriff", "deputy", "outlaw", "renegade"];

// Shooter role to target role pressure
const FIRE_PRESSURE: Record<RoleType, Record<RoleType, number>> = {
  sheriff: { sheriff: 0, deputy: 0.25, outlaw: 1, renegade: 0.7 },
  deputy: { sheriff: 0, deputy: 0.15, outlaw: 1, renegade: 0.7 },
  outlaw: { sheriff: 2.2, deputy: 0.9, outlaw: 0.1, renegade: 0.5 },
  renegade: { sheriff: 0.3, deputy: 0.7, outlaw: 0.8, renegade: 0.6 },
};
const QUARRY: Partial<Record<RoleType, RoleType>> = {
  deputy: "renegade",
  renegade: "outlaw",
  outlaw: "deputy",
};

interface RiskCache {
  roles: Map<string, number[]>;
  pressure: Map<string, number[]>;
  keep: Map<string, number>;
}

const RISK_CACHE = new WeakMap<BotDecisionContext, RiskCache>();

function getRiskCache(ctx: BotDecisionContext): RiskCache {
  let cache = RISK_CACHE.get(ctx);
  if (!cache) {
    cache = { roles: new Map(), pressure: new Map(), keep: new Map() };
    RISK_CACHE.set(ctx, cache);
  }
  return cache;
}

function getRoleRow(player: SanitizedPlayerState, ctx: BotDecisionContext): number[] {
  const { roles } = getRiskCache(ctx);
  let row = roles.get(player.id);
  if (row) return row;
  const exact: RoleType | undefined =
    player.id === ctx.botId ? ctx.myRole : player.isSheriff ? "sheriff" : player.role === "UNKNOWN" ? undefined : player.role;
  if (exact) row = ROLES.map((r) => (r === exact ? 1 : 0));
  else {
    const b = ctx.beliefs.get(player.id) ?? { deputy: 0.25, outlaw: 0.5, renegade: 0.25 };
    row = [0, b.deputy, b.outlaw, b.renegade];
  }
  roles.set(player.id, row);
  return row;
}

// Pressure on target by shooter role
function getPressureRow(target: SanitizedPlayerState, ctx: BotDecisionContext): number[] {
  const { pressure } = getRiskCache(ctx);
  let row = pressure.get(target.id);
  if (row) return row;
  const targetRoles = getRoleRow(target, ctx);
  row = ROLES.map((shooter) =>
    ROLES.reduce((sum, role, i) => {
      const base = ctx.snapshot.is3PlayerVariant
        ? QUARRY[shooter] === role ? 1 : 0.3
        : FIRE_PRESSURE[shooter][role];
      return sum + base * targetRoles[i];
    }, 0)
  );
  pressure.set(target.id, row);
  return row;
}

// Resolve cached card keep value
export function getCachedKeepValue(card: EngineCard, ctx: BotDecisionContext): number {
  const { keep } = getRiskCache(ctx);
  let value = keep.get(card.id);
  if (value === undefined) {
    value = evaluateKeepValue(card, ctx);
    keep.set(card.id, value);
  }
  return value;
}

// Select cards surviving Phase 3
export function selectKeptHand(state: ResponseTurnState, ctx: BotDecisionContext): KeptHand {
  const meHp = state.playerMetrics.get(ctx.botId)?.hp ?? ctx.me.hp;
  const limit = getCombatTraits(ctx, ctx.me).handLimit ?? Math.max(0, Math.floor(meHp));
  const cards =
    state.hand.length <= limit
      ? state.hand
      : [...state.hand].sort((a, b) => getCachedKeepValue(b, ctx) - getCachedKeepValue(a, ctx)).slice(0, limit);
  return { cards, unseen: Math.min(state.extraUnseenCards ?? 0, limit - cards.length) };
}

// Chance that one seat targets bot
export function computeFireShare(attacker: SeatEntry, me: SeatEntry, ctx: BotDecisionContext, view: SeatView): number {
  let contenders = 0;
  for (const e of view.entries) if (!e.player.isGhost) contenders += 1;
  if (contenders <= 2) return 1;
  const totals = [0, 0, 0, 0];
  let mine: number[] = totals;
  for (const target of view.entries) {
    if (target === attacker || target.player.isGhost) continue;
    if (target !== me && getSeatDistance(view, attacker, target) > attacker.range) continue;
    const focus = target.survival * (target.hp <= 1 ? 1.6 : target.hp <= 2 ? 1.3 : 1);
    const row = getPressureRow(target.player, ctx);
    if (target === me) mine = row.map((v) => v * focus);
    for (let r = 0; r < 4; r++) totals[r] += row[r] * focus;
  }
  const roles = getRoleRow(attacker.player, ctx);
  let share = 0;
  for (let r = 0; r < 4; r++) share += (roles[r] * mine[r]) / (totals[r] + HOLD_FIRE_SHARE);
  return Math.min(1, share);
}

interface OwnDefense {
  profile: DefenseProfile;
  start: BurstDistribution;
  totalHp: number;
}

// Model own cards as spare HP
function buildOwnDefense(state: ResponseTurnState, ctx: BotDecisionContext, me: SeatEntry, view: SeatView): OwnDefense {
  const { traits } = me;
  const kept = selectKeptHand(state, ctx);
  let missed = 0;
  let bangs = 0;
  let beers = 0;
  for (const c of kept.cards) {
    const n = (c.name || "").trim().toUpperCase();
    const isMissed = n === "MISSED!" || n === "DODGE";
    if (n === "BANG!" || (traits.missedAsBang && n === "MISSED!")) bangs += 1;
    if (view.beerAllowed && n === "BEER") beers += 1;
    else if (isMissed || traits.anyAsMissed || (traits.bangAsMissed && n === "BANG!")) missed += 1;
  }
  let spareHp = beers * traits.beerHeal;
  if (traits.sidKetchum) spareHp += Math.floor((kept.cards.length - missed - beers) / 2);

  const pendingGreen =
    (state.pendingGreenDef ?? 0) +
    (me.player.greenCards || []).filter(
      (g) => g.isDelay && CardRegistry.isGreenDefenseCard(g.card) && !state.removedInPlayIds?.has(g.card.id)
    ).length;
  const green = me.greenDef + pendingGreen;
  const unseenTop = Math.ceil(kept.unseen);
  const handCap = Math.min(MAX_DEFENSE_CARDS, missed + unseenTop);
  const totalHp = Math.min(MAX_TOTAL_HP, me.hp + spareHp);
  const start = BurstDistribution.single(Math.ceil(totalHp), handCap, green, Math.ceil(totalHp), handCap).empty();

  const missedRate = traits.anyAsMissed
    ? 1
    : FALLBACK_HAND_RATES.missed + (traits.bangAsMissed ? FALLBACK_HAND_RATES.bang : 0);
  const low = Math.floor(totalHp);
  const hpFrac = totalHp - low;
  const wholeUnseen = Math.floor(kept.unseen);
  const unseenFrac = kept.unseen - wholeUnseen;
  for (let extra = 0; extra <= unseenTop; extra++) {
    const p =
      (1 - unseenFrac) * binomialPmf(wholeUnseen, missedRate, extra) +
      (unseenFrac > 0 ? unseenFrac * binomialPmf(wholeUnseen + 1, missedRate, extra) : 0);
    if (hpFrac > 0) start.add(low + 1, missed + extra, green, p * hpFrac);
    start.add(low, missed + extra, green, p * (1 - hpFrac));
  }

  // Own BANG! answers stay unspent
  const bangRate = bangs >= 2 ? 1 : bangs === 1 ? 0.8 : 0;
  const hand = new OwnHandModel(bangRate);
  return {
    totalHp,
    start,
    profile: {
      hand, maxHp: MAX_TOTAL_HP, bartDraw: 0, mollyDraw: 0, suzyDraw: 0,
      sidRescue: false, beerAllowed: false, beerHeal: 1,
    },
  };
}

// Hand model counting certain Missed! cards
class OwnHandModel extends HandModel {
  constructor(private readonly bangAnswer: number) {
    super({ knownCards: [], unknownCount: 0, rates: { missed: 0, bang: 0, beer: 0 } });
  }

  public override blockProb(count: number, need: number): number {
    return count >= need ? 1 : 0;
  }

  public override bangAnswerProb(): number {
    return this.bangAnswer;
  }
}

// Risk before the bot's next turn
export function computeSelfRisk(state: VirtualTurnState, ctx: BotDecisionContext): SelfRisk {
  if (ctx.me.isGhost) return { expectedDamage: 0, deathProb: 0 };
  const view = buildSeatView(ctx, state);
  const me = view.byId.get(ctx.botId);
  if (!me) return { expectedDamage: 0, deathProb: 1 };
  const { profile, start, totalHp } = buildOwnDefense(state, ctx, me, view);
  let dist = start;
  const kernel = new BurstKernel(profile, start);
  for (const seatId of getSeatsBetween(ctx, state, ctx.botId, ctx.botId)) {
    const attacker = view.byId.get(seatId);
    if (!attacker) continue;
    const weight = computeFireShare(attacker, me, ctx, view) * computeActProbability(attacker, ctx, state, view);
    if (weight < 0.01) continue;
    dist = applySeatAttack(dist, kernel, buildSeatVolleys(attacker, me, ctx, state, view).volleys, weight);
  }
  return { expectedDamage: Math.max(0, totalHp - dist.expectedHp()), deathProb: Math.min(1, dist.dead) };
}

// Convert self risk to score
export function computeSelfRiskPenalty(state: VirtualTurnState, ctx: BotDecisionContext): number {
  if (ctx.me.isGhost) return 0;
  const risk = computeSelfRisk(state, ctx);
  const deathValue = ctx.snapshot.is3PlayerVariant ? SELF_RISK_DEATH_VALUE.sheriff : SELF_RISK_DEATH_VALUE[ctx.myRole];
  return deathValue * risk.deathProb + SELF_RISK_DAMAGE_VALUE * risk.expectedDamage;
}
