import { CardRegistry } from "../engine/rules/cards/card_registry";
import { SkillRegistry } from "../engine/rules/cards/skill_registry";
import { EventRuleRegistry } from "../engine/rules/events/event_rule_registry";
import { SanitizedGameState, SanitizedPlayerState } from "../engine/core/state/fog_of_war";
import { EngineCard } from "../engine/types/cards";
import { SeenCardStats } from "./bot_belief_tracker";
import {
  getEquippedBlueCards,
  isEquipmentEffective,
  isHandBangCard,
  isImmuneToCard,
} from "./bot_state_utils";
import {
  BotDecisionContext,
  HandCardRates,
  PlayerHandEstimate,
  ResponseBranch,
  ResponseKind,
  VirtualTurnState,
} from "./bot_types";

export interface AttackOutcomeParams {
  ctx: BotDecisionContext;
  virtualState: VirtualTurnState;
  target: SanitizedPlayerState;
  card?: EngineCard;
  isStandardBang?: boolean;
  isSniper?: boolean;
  isDuel?: boolean;
  isIndians?: boolean;
  allowBarrel?: boolean;
  avgBotKeepValue?: number;
  seenStats?: SeenCardStats;
}

export interface AttackOutcome {
  hitProb: number;
  blockProb: number;
  zeroProb: number;
  rescueProb: number;
  killProb: number;
  selfDmgProb: number;
  expectedBotBangsSpent: number;
  barrelCount: number;
  checkSuccessProb: number;
  requiredMissed: number;
  deltaHand: number;
  deltaGreenDef: number;
  nextHp: number;
  nextHand: number;
  nextGreenDef: number;
  nextSurvivalProb: number;
  elGringoCost: number;
  branches: ResponseBranch[];
}

// Virtual state after exact responses
export interface ResponseTurnState extends VirtualTurnState {
  extraUnseenCards?: number;
  pendingGreenDef?: number;
  removedInPlayIds?: ReadonlySet<string>;
}

// Cached character combat flags
export interface PlayerCombatTraits {
  flipCount: number;
  innateBarrel: boolean;
  slab: boolean;
  negatesOthers: boolean;
  unlimitedBang: boolean;
  docHolyday: boolean;
  anyAsMissed: boolean;
  bangAsMissed: boolean;
  missedAsBang: boolean;
  bartDraw: number;
  mollyDraw: number;
  suzyDraw: number;
  elGringo: boolean;
  sidKetchum: boolean;
  beerHeal: number;
  offenseBonus: number;
  defenseBonus: number;
  diamondImmune: boolean;
  phase1Trait?: string;
  handLimit?: number;
}

// Target side of one shot
export interface DefenseProfile {
  hand: HandModel;
  maxHp: number;
  bartDraw: number;
  mollyDraw: number;
  suzyDraw: number;
  sidRescue: boolean;
  beerAllowed: boolean;
  beerHeal: number;
}

// Attacker side of one shot
export interface ShotSpec {
  required: number;
  barrels: number;
  checkProb: number;
  greenEffective: boolean;
  needsBang?: boolean;
}

export type ResponseEmitter = (
  kind: ResponseKind,
  prob: number,
  hp: number,
  hand: number,
  green: number,
  handSpent: number,
  greenSpent: number
) => void;

export const FALLBACK_HAND_RATES: HandCardRates = { missed: 0.26, bang: 0.28, beer: 0.11 };
const CALAMITY_FALLBACK_RATE = 0.48;
const SID_RESCUE_PROB = 0.85;

const PROBE_SPADE_CARD: EngineCard = {
  id: "__math_probe_spade",
  seq: 0,
  templateId: "__math_probe_spade",
  pack: "base",
  name: "PROBE",
  border: "brown",
  category: "brown",
  rank: "A",
  suit: "spades",
  desc: "",
};

const PROBE_HEART_CARD: EngineCard = {
  ...PROBE_SPADE_CARD,
  id: "__math_probe_heart",
  templateId: "__math_probe_heart",
  suit: "hearts",
};

function normCardName(name: string): string {
  const upper = (name || "").trim().toUpperCase();
  return upper === "BINOCULARS" ? "BINOCULAR" : upper;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

// Compute binomial coefficient C(n, k)
export function binomialCoeff(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  const r = Math.min(k, n - k);
  let res = 1;
  for (let i = 1; i <= r; i++) {
    res = (res * (n - r + i)) / i;
  }
  return res;
}

// Compute binomial probability mass P(X = k)
export function binomialPmf(n: number, p: number, k: number): number {
  if (k < 0 || k > n) return 0;
  const prob = clamp(p, 0, 1);
  return binomialCoeff(n, k) * Math.pow(prob, k) * Math.pow(1 - prob, n - k);
}

// Compute probability of having at least rNeed valid cards
export function computeHandDefenseProb(
  handCount: number,
  perCardProb: number,
  rNeed: number
): number {
  if (rNeed <= 0) return 1;
  if (rNeed > handCount) return 0;
  let missSum = 0;
  for (let j = 0; j < rNeed; j++) {
    missSum += binomialPmf(handCount, perCardProb, j);
  }
  return clamp(1 - missSum, 0, 1);
}

// Compute draw-check heart probability from visible deck stats
export function computeHeartProbability(
  snapshot: SanitizedGameState,
  seenStats?: SeenCardStats
): number {
  const suitA = EventRuleRegistry.getEffectiveSuit(snapshot, PROBE_SPADE_CARD);
  const suitB = EventRuleRegistry.getEffectiveSuit(snapshot, PROBE_HEART_CARD);
  if (suitA === "hearts" && suitB === "hearts") return 1.0;
  if (suitA === "spades" && suitB === "spades") return 0.0;

  if (!seenStats) return 0.25;

  const hasDodgeCity =
    Array.isArray(snapshot.expansions) && snapshot.expansions.includes("dodge_city");
  const deckTotal0 = hasDodgeCity ? 120 : 80;
  const hearts0 = deckTotal0 / 4;
  const remaining = Math.max(1, deckTotal0 - seenStats.seenDeckTotal);
  return clamp((hearts0 - seenStats.seenHeartsCount) / remaining, 0.15, 0.38);
}

interface HandComposition {
  missed: number;
  bang: number;
  beer: number;
  other: number;
  unknown: number;
}

export interface HandModelOptions {
  anyAsMissed?: boolean;
  bangAsMissed?: boolean;
  missedAsBang?: boolean;
}

// Hand odds by remaining card count
// Losses: known defense, unknown, other known
export class HandModel {
  public readonly knownCards: readonly EngineCard[];
  public readonly missedRate: number;
  public readonly bangRate: number;
  public readonly beerRate: number;
  private readonly known: HandComposition;
  private readonly blockOne: number[] = [];
  private readonly blockTwo: number[] = [];
  private readonly beerOdds: number[] = [];
  private readonly noBangOdds: number[] = [];

  constructor(estimate: PlayerHandEstimate, private readonly options: HandModelOptions = {}) {
    const { rates } = estimate;
    this.knownCards = estimate.knownCards;
    this.missedRate = options.anyAsMissed
      ? 1
      : clamp(rates.missed + (options.bangAsMissed ? rates.bang : 0), 0, 1);
    this.bangRate = clamp(rates.bang + (options.missedAsBang ? rates.missed : 0), 0, 1);
    this.beerRate = clamp(rates.beer, 0, 1);
    this.known = { missed: 0, bang: 0, beer: 0, other: 0, unknown: Math.max(0, estimate.unknownCount) };
    for (const c of estimate.knownCards) {
      const n = normCardName(c.name);
      if (n === "MISSED!" || n === "DODGE") this.known.missed += 1;
      else if (n === "BANG!") this.known.bang += 1;
      else if (n === "BEER") this.known.beer += 1;
      else this.known.other += 1;
    }
  }

  // Resolve remaining cards by type
  public compose(count: number): HandComposition {
    const k = this.known;
    const out = { ...k };
    const total = k.missed + k.bang + k.beer + k.other + k.unknown;
    if (count >= total) {
      out.unknown += count - total;
      return out;
    }
    let loss = total - Math.max(0, count);
    for (const key of ["missed", "unknown", "bang", "other", "beer"] as const) {
      const cut = Math.min(loss, out[key]);
      out[key] -= cut;
      loss -= cut;
    }
    return out;
  }

  // Chance of enough Missed! effects
  public blockProb(count: number, need: number): number {
    if (need <= 0) return 1;
    if (need > count) return 0;
    const memo = need === 1 ? this.blockOne : this.blockTwo;
    let p = memo[count];
    if (p === undefined) {
      const c = this.compose(count);
      const sure = this.options.anyAsMissed ? count : c.missed + (this.options.bangAsMissed ? c.bang : 0);
      p = computeHandDefenseProb(c.unknown, this.missedRate, need - sure);
      memo[count] = p;
    }
    return p;
  }

  // Resolve certain and unknown BANG! cards
  public bangSupply(count: number): { sure: number; unknown: number } {
    const c = this.compose(count);
    return { sure: c.bang + (this.options.missedAsBang ? c.missed : 0), unknown: c.unknown };
  }

  // Chance of exactly k BANG! cards
  public bangPmf(count: number, k: number): number {
    const s = this.bangSupply(count);
    return binomialPmf(s.unknown, this.bangRate, k - s.sure);
  }

  // Chance of answering a BANG! demand
  public bangAnswerProb(count: number): number {
    let none = this.noBangOdds[count];
    if (none === undefined) {
      none = this.bangPmf(count, 0);
      this.noBangOdds[count] = none;
    }
    return 1 - none;
  }

  // Chance of holding a Beer
  public beerProb(count: number): number {
    if (count <= 0) return 0;
    let p = this.beerOdds[count];
    if (p === undefined) {
      const c = this.compose(count);
      p = c.beer > 0 ? 1 : 1 - Math.pow(1 - this.beerRate, c.unknown);
      this.beerOdds[count] = p;
    }
    return p;
  }
}

interface CombatCache {
  traits: Map<string, PlayerCombatTraits>;
  hands: Map<string, HandModel>;
}

const COMBAT_CACHE = new WeakMap<BotDecisionContext, CombatCache>();

function getCombatCache(ctx: BotDecisionContext): CombatCache {
  let cache = COMBAT_CACHE.get(ctx);
  if (!cache) {
    cache = { traits: new Map(), hands: new Map() };
    COMBAT_CACHE.set(ctx, cache);
  }
  return cache;
}

// Resolve cached character combat flags
export function getCombatTraits(ctx: BotDecisionContext, player: SanitizedPlayerState): PlayerCombatTraits {
  const cache = getCombatCache(ctx);
  const cached = cache.traits.get(player.id);
  if (cached) return cached;
  const t: PlayerCombatTraits = {
    flipCount: 1, innateBarrel: false, slab: false, negatesOthers: false, unlimitedBang: false,
    docHolyday: false, anyAsMissed: false, bangAsMissed: false, missedAsBang: false,
    bartDraw: 0, mollyDraw: 0, suzyDraw: 0, elGringo: false, sidKetchum: false,
    beerHeal: 1, offenseBonus: 0, defenseBonus: 0, diamondImmune: false,
  };
  for (const d of SkillRegistry.getActiveDefinitions(player, ctx.snapshot)) {
    const { passive, substitution, triggers } = d;
    t.flipCount = Math.max(t.flipCount, passive?.drawCheckFlipCount ?? 1);
    t.innateBarrel ||= Boolean(passive?.innateBarrel);
    t.slab ||= (passive?.standardBangMissedRequired ?? 1) >= 2;
    t.negatesOthers ||= Boolean(passive?.negateOthersInPlayDuringOwnTurn);
    t.unlimitedBang ||= Boolean(passive?.unlimitedBang);
    t.docHolyday ||= d.activeSkill?.code === "DOC_HOLYDAY_BANG";
    t.anyAsMissed ||= Boolean(substitution?.allowAnyHandAsMissed);
    t.bangAsMissed ||= Boolean(substitution?.allowBangAsMissed);
    t.missedAsBang ||= Boolean(substitution?.allowMissedAsBang);
    t.bartDraw = Math.max(t.bartDraw, triggers?.onDamageDrawPerHp ?? 0);
    t.mollyDraw = Math.max(t.mollyDraw, triggers?.onOutOfTurnHandCardDeferredDraw ?? 0);
    t.suzyDraw = Math.max(t.suzyDraw, triggers?.onEmptyHandDraw ?? 0);
    t.elGringo ||= (triggers?.onDamageStealAttackerPerHp ?? 0) > 0;
    t.sidKetchum ||= d.activeSkill?.code === "SID_KETCHUM_HEAL";
    t.beerHeal = Math.max(t.beerHeal, passive?.beerHealAmount ?? 1);
    t.offenseBonus -= passive?.offenseDistanceBonus ?? 0;
    t.defenseBonus += passive?.defenseDistanceBonus ?? 0;
    t.diamondImmune ||= passive?.immuneToOtherPlayersSuit === "diamonds";
    t.phase1Trait ??= d.phase1Trait;
    t.handLimit ??= passive?.phase3HandLimit;
  }
  cache.traits.set(player.id, t);
  return t;
}

// Resolve cached hidden hand odds
export function getHandModel(ctx: BotDecisionContext, player: SanitizedPlayerState): HandModel {
  const cache = getCombatCache(ctx);
  const cached = cache.hands.get(player.id);
  if (cached) return cached;
  const traits = getCombatTraits(ctx, player);
  const estimate = ctx.handEstimates?.get(player.id);
  const model = estimate
    ? new HandModel(estimate, traits)
    : new HandModel(
        {
          knownCards: [],
          unknownCount: player.handCount,
          rates: {
            missed: traits.bangAsMissed ? CALAMITY_FALLBACK_RATE : FALLBACK_HAND_RATES.missed,
            bang: traits.missedAsBang ? CALAMITY_FALLBACK_RATE : FALLBACK_HAND_RATES.bang,
            beer: FALLBACK_HAND_RATES.beer,
          },
        },
        { anyAsMissed: traits.anyAsMissed }
      );
  cache.hands.set(player.id, model);
  return model;
}

// Check Beer rescue in virtual state
export function isBeerRescueAllowed(ctx: BotDecisionContext, state: VirtualTurnState): boolean {
  if (EventRuleRegistry.disablesBeerRescue(ctx.snapshot)) return false;
  let living = 0;
  for (const p of ctx.snapshot.players) {
    if (p.isDead || p.isGhost || p.hp <= 0) continue;
    const m = state.playerMetrics.get(p.id);
    if (!m || m.survivalProb > 0) living += 1;
  }
  return living > 2;
}

// Build target defense for shot math
export function buildDefenseProfile(
  ctx: BotDecisionContext,
  player: SanitizedPlayerState,
  beerAllowed: boolean,
  hand: HandModel = getHandModel(ctx, player)
): DefenseProfile {
  const t = getCombatTraits(ctx, player);
  return {
    hand,
    maxHp: player.maxHp,
    bartDraw: t.bartDraw,
    mollyDraw: t.mollyDraw,
    suzyDraw: t.suzyDraw,
    sidRescue: t.sidKetchum,
    beerAllowed,
    beerHeal: t.beerHeal,
  };
}

// Chance to survive reaching zero HP
export function computeRescueProb(profile: DefenseProfile, handCount: number): number {
  if (profile.sidRescue && handCount >= 2) return SID_RESCUE_PROB;
  return profile.beerAllowed ? profile.hand.beerProb(handCount) : 0;
}

function handAfterSpend(profile: DefenseProfile, hand: number, spent: number): number {
  const left = hand - spent;
  return spent > 0 && left <= 0 ? profile.suzyDraw : left;
}

// Emit outcomes of losing one HP
function emitDamage(
  profile: DefenseProfile,
  prob: number,
  hp: number,
  hand: number,
  green: number,
  spent: number,
  emit: ResponseEmitter
): void {
  if (prob <= 0) return;
  const draws = profile.bartDraw + profile.mollyDraw * spent;
  if (hp > 1) {
    emit("HIT", prob, hp - 1, hand + draws, green, spent, 0);
    return;
  }
  const rescue = computeRescueProb(profile, hand);
  if (rescue > 0) {
    const bySid = profile.sidRescue && hand >= 2;
    const cost = bySid ? 2 : 1;
    emit(
      "RESCUED",
      prob * rescue,
      Math.min(profile.maxHp, bySid ? 1 : profile.beerHeal),
      handAfterSpend(profile, hand, cost) + draws + (bySid ? 0 : profile.mollyDraw),
      green,
      spent + cost,
      0
    );
  }
  if (rescue < 1) emit("ELIMINATED", prob * (1 - rescue), 0, 0, 0, spent, 0);
}

// Odds of successful Barrel flips
function flipOdds(barrels: number, p: number, successes: number): number {
  if (barrels === 0) return 1;
  if (barrels === 1) return successes === 1 ? p : 1 - p;
  return successes === 2 ? p * p : successes === 1 ? 2 * p * (1 - p) : (1 - p) * (1 - p);
}

// Emit every response to one shot
export function forEachShotResponse(
  profile: DefenseProfile,
  spec: ShotSpec,
  hp: number,
  hand: number,
  green: number,
  emit: ResponseEmitter
): void {
  if (spec.needsBang) {
    const block = profile.hand.bangAnswerProb(hand);
    if (block > 0) {
      emit("BLOCKED", block, hp, handAfterSpend(profile, hand, 1) + profile.mollyDraw, green, 1, 0);
    }
    emitDamage(profile, 1 - block, hp, hand, green, 0, emit);
    return;
  }
  let hit = 0;
  for (let flips = 0; flips <= spec.barrels; flips++) {
    const pFlips = flipOdds(spec.barrels, spec.checkProb, flips);
    if (pFlips <= 0) continue;
    const need = Math.max(0, spec.required - flips);
    const greenUsed = spec.greenEffective ? Math.min(green, need) : 0;
    const handUsed = need - greenUsed;
    const block = profile.hand.blockProb(hand, handUsed);
    if (block > 0) {
      const left = handAfterSpend(profile, hand, handUsed) + profile.mollyDraw * handUsed;
      emit("BLOCKED", pFlips * block, hp, handUsed > 0 ? left : hand, green - greenUsed, handUsed, greenUsed);
    }
    hit += pFlips * (1 - block);
  }
  emitDamage(profile, hit, hp, hand, green, 0, emit);
}

function pushBranch(branches: ResponseBranch[], next: ResponseBranch): void {
  if (next.prob <= 1e-12) return;
  const same = branches.find(
    (b) =>
      b.kind === next.kind &&
      b.targetHp === next.targetHp &&
      b.targetHand === next.targetHand &&
      b.targetGreenDef === next.targetGreenDef &&
      b.selfBangsSpent === next.selfBangsSpent
  );
  if (same) same.prob += next.prob;
  else branches.push(next);
}

// Compute exact attack defense, damage, and kill probabilities
export function computeAttackOutcome(params: AttackOutcomeParams): AttackOutcome {
  const { ctx, virtualState, target, card } = params;
  const { snapshot, me } = ctx;
  const metrics = virtualState.playerMetrics.get(target.id);
  const targetHp = metrics ? metrics.hp : target.hp;
  const targetHandFloat = metrics ? metrics.hand : target.handCount;
  const targetGreenDefFloat = metrics
    ? metrics.greenDef
    : (target.greenCards || []).filter(
        (g) => !g.isDelay && CardRegistry.isGreenDefenseCard(g.card)
      ).length;
  const survivalProb = metrics ? metrics.survivalProb : 1;
  const nHand = Math.max(0, Math.floor(targetHandFloat));
  const nGreen = Math.max(0, Math.floor(targetGreenDefFloat));
  const isIntegerState =
    Number.isInteger(targetHp) && Number.isInteger(targetHandFloat) && Number.isInteger(targetGreenDefFloat);

  if ((card && isImmuneToCard(target, card, me, snapshot)) || (targetHp <= 0 && !target.isGhost)) {
    return {
      hitProb: 0,
      blockProb: 1,
      zeroProb: 0,
      rescueProb: 0,
      killProb: 0,
      selfDmgProb: 0,
      expectedBotBangsSpent: 0,
      barrelCount: 0,
      checkSuccessProb: 0,
      requiredMissed: 1,
      deltaHand: 0,
      deltaGreenDef: 0,
      nextHp: targetHp,
      nextHand: targetHandFloat,
      nextGreenDef: targetGreenDefFloat,
      nextSurvivalProb: survivalProb,
      elGringoCost: 0,
      branches: [
        {
          kind: "BLOCKED", prob: 1, targetHp, targetHand: targetHandFloat,
          targetGreenDef: targetGreenDefFloat, selfHpDelta: 0, selfBangsSpent: 0,
        },
      ],
    };
  }

  const isDuel = Boolean(params.isDuel);
  const needsBang = isDuel || Boolean(params.isIndians);
  const allowBarrel = !needsBang && (params.allowBarrel ?? true);
  const targetTraits = getCombatTraits(ctx, target);

  const pHeart = computeHeartProbability(snapshot, params.seenStats);
  const checkSuccessProb = 1 - Math.pow(1 - pHeart, targetTraits.flipCount);
  const equipEff = isEquipmentEffective(target, me, snapshot);
  const targetEquips =
    virtualState.equipByPlayer.get(target.id) ?? getEquippedBlueCards(target);
  const hasBarrelEquip = targetEquips.some((c) => normCardName(c.name) === "BARREL");
  const barrelCount = allowBarrel
    ? (hasBarrelEquip && equipEff ? 1 : 0) + (targetTraits.innateBarrel ? 1 : 0)
    : 0;
  const requiredMissed =
    params.isSniper || (params.isStandardBang && getCombatTraits(ctx, me).slab) ? 2 : 1;

  const handModel = getHandModel(ctx, target);
  const profile = buildDefenseProfile(ctx, target, isBeerRescueAllowed(ctx, virtualState), handModel);
  const gReady = !needsBang && equipEff ? nGreen : 0;
  const isGhost = target.isGhost;
  // Ghosts cannot lose HP
  const branchHp = isGhost ? 2 : targetHp <= 1.35 ? 1 : Math.round(targetHp);

  const branches: ResponseBranch[] = [];
  let hitProb = 0;
  let selfDmgProb = 0;
  let expectedBotBangsSpent = 0;
  let deltaHandSpent = 0;
  let deltaGreenDef = 0;
  let selfBangsSpent = 0;

  const emit: ResponseEmitter = (kind, prob, hp, hand, green, handSpent, greenSpent) => {
    if (kind !== "BLOCKED") hitProb += prob;
    else {
      deltaHandSpent += prob * handSpent;
      deltaGreenDef += prob * greenSpent;
    }
    pushBranch(branches, {
      kind, prob, targetHp: isGhost ? targetHp : hp, targetHand: hand, targetGreenDef: green,
      selfHpDelta: 0, selfBangsSpent,
    });
  };

  if (isDuel) {
    const botBangs = virtualState.hand.filter(
      (c) => (!card || c.id !== card.id) && isHandBangCard(c, me, snapshot)
    ).length;
    for (let j = 0; j <= Math.min(nHand, botBangs); j++) {
      const p = handModel.bangPmf(nHand, j);
      selfBangsSpent = j;
      expectedBotBangsSpent += p * j;
      deltaHandSpent += p * j;
      emitDamage(profile, p, branchHp, handAfterSpend(profile, nHand, j), nGreen, j, emit);
    }
    hitProb = clamp(hitProb, 0, 1);
    selfDmgProb = nHand > botBangs ? 1 - hitProb : 0;
    if (selfDmgProb > 0) {
      const spent = botBangs + 1;
      expectedBotBangsSpent += selfDmgProb * botBangs;
      deltaHandSpent += selfDmgProb * spent;
      pushBranch(branches, {
        kind: "SELF_HIT",
        prob: selfDmgProb,
        targetHp: isGhost ? targetHp : branchHp,
        targetHand: handAfterSpend(profile, nHand, spent) + profile.mollyDraw * spent,
        targetGreenDef: nGreen,
        selfHpDelta: me.isGhost ? 0 : -1,
        selfBangsSpent: botBangs,
      });
    }
  } else {
    const spec: ShotSpec = {
      required: requiredMissed, barrels: barrelCount, checkProb: checkSuccessProb,
      greenEffective: gReady > 0, needsBang,
    };
    forEachShotResponse(profile, spec, branchHp, nHand, nGreen, emit);
    hitProb = clamp(hitProb, 0, 1);
  }
  const blockProb = 1 - hitProb;

  if (!isIntegerState && !isDuel) {
    const muBar = barrelCount * checkSuccessProb;
    deltaGreenDef = Math.min(gReady, Math.max(0, requiredMissed - muBar));
    deltaHandSpent = blockProb * Math.max(0, requiredMissed - muBar - deltaGreenDef);
  }

  const nextHp = Math.max(0, targetHp - hitProb);
  const nextHand =
    Math.max(0, targetHandFloat - deltaHandSpent) +
    hitProb * targetTraits.bartDraw +
    deltaHandSpent * targetTraits.mollyDraw;
  const nextGreenDef = Math.max(0, targetGreenDefFloat - deltaGreenDef);

  let zeroProb = 0;
  let rescueProb = 0;
  if (targetHp <= 1.35 && nextHp < targetHp && survivalProb > 0) {
    zeroProb =
      targetHp <= 1.0
        ? hitProb
        : hitProb * clamp((1.35 - targetHp) / 0.35, 0, 1);
  }
  if (!isGhost) {
    let killMass = 0;
    for (const b of branches) if (b.kind === "ELIMINATED") killMass += b.prob;
    rescueProb =
      isIntegerState && targetHp === 1 && hitProb > 0
        ? clamp(1 - killMass / hitProb, 0, 1)
        : computeRescueProb(profile, Math.max(0, Math.floor(nextHand)));
  }

  const killProb = zeroProb * (1 - rescueProb);
  const nextSurvivalProb = Math.max(0, survivalProb * (1 - killProb));
  const elGringoCost =
    targetTraits.elGringo && killProb < 0.6
      ? hitProb * (params.avgBotKeepValue ?? 0)
      : 0;

  return {
    hitProb,
    blockProb,
    zeroProb,
    rescueProb,
    killProb,
    selfDmgProb,
    expectedBotBangsSpent,
    barrelCount,
    checkSuccessProb,
    requiredMissed,
    deltaHand: deltaHandSpent,
    deltaGreenDef,
    nextHp,
    nextHand,
    nextGreenDef,
    nextSurvivalProb,
    elGringoCost,
    branches,
  };
}
