import { SanitizedGameState, SanitizedPlayerState } from "../../engine/core/state/fog_of_war";
import { CardRegistry } from "../../engine/rules/cards/card_registry";
import { DomainEvent } from "../../engine/types/actions";
import { EngineCard } from "../../engine/types/cards";
import { canUseBeerHeal, getAllInPlayCards, getPlayerById, hasSkill } from "../bot_state_utils";
import { HandCardRates, PlayerHandEstimate } from "../bot_types";

type RateKey = keyof HandCardRates;

const RATE_KEYS: RateKey[] = ["missed", "bang", "beer"];

// Deck composition by pack
const PACK_COUNTS: Record<string, { total: number } & HandCardRates> = {
  base: { total: 80, missed: 12, bang: 25, beer: 6 },
  dodge_city: { total: 40, missed: 3, bang: 4, beer: 2 },
};
// Held cards versus deck frequency
const RETENTION: HandCardRates = { missed: 1.65, bang: 1, beer: 1.4 };
const RATE_BOUNDS: Record<RateKey, [number, number]> = {
  missed: [0.01, 0.6],
  bang: [0.01, 0.6],
  beer: [0.005, 0.4],
};
// Rate cut after undefended hit
const HIT_CUT_LOW_HP = 0.12;
const HIT_CUT_MID_HP = 0.22;
const HIT_CUT_HIGH_HP = 0.4;
const DUEL_LOSS_CUT = 0.25;
// Two defences needed weakens evidence
const DOUBLE_DEFENSE_CUT = 0.6;
const NO_BEER_CUT = 0.05;
const UNHEALED_TURN_CUT = 0.55;
const MIN_FACTOR = 0.05;

const HAND_LOSS_EVENTS = new Set(["CARD_STOLEN_FROM_HAND", "CARD_DESTROYED_FROM_HAND"]);
const IN_PLAY_THEFT_EVENTS = new Set([
  "EQUIPMENT_STOLEN", "GREEN_CARD_STOLEN", "JUDGEMENT_STOLEN",
]);
const REVEALED_GAIN_EVENTS = new Set([
  "GENERAL_STORE_CARD_PICKED", "PEDRO_RAMIREZ_DRAW", "ABANDONED_MINE_DRAW",
  "BLACK_JACK_REVEAL", "LAW_OF_THE_WEST_REVEAL",
]);
const SINGLE_ATTACK_EVENTS = new Set([
  "BANG_ATTACK_LAUNCHED", "DOC_HOLYDAY_BANG", "PUNCH_LAUNCHED",
  "SPRINGFIELD_LAUNCHED", "GREEN_CARD_ACTIVATED",
]);

interface HandRecord {
  known: Map<string, EngineCard>;
  // Cards possibly lost to random theft
  faded: Map<string, { card: EngineCard; prob: number }>;
  factors: HandCardRates;
  inPlay: EngineCard[];
  handCount: number;
  // Losses without any visible card
  unexplainedLosses: number;
}

function isRealCard(card: EngineCard | undefined): card is EngineCard {
  return Boolean(card?.id && card.name && card.suit && card.id !== "SECRET");
}

function classify(name: string): RateKey | null {
  const upper = name.trim().toUpperCase();
  if (upper === "MISSED!" || upper === "DODGE") return "missed";
  if (upper === "BANG!") return "bang";
  if (upper === "BEER") return "beer";
  return null;
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, value));
}

function freshFactors(): HandCardRates {
  return { missed: 1, bang: 1, beer: 1 };
}

// Track opponent hands from visible information
export class BotHandModel {
  private records = new Map<string, HandRecord>();
  // Cards whose location is known
  private located = new Map<string, string>();
  private seenArenaEntries = new Set<string>();
  private arenaChainId = "";
  private estates = new Map<string, EngineCard[]>();
  private requiredDefense = new Map<string, number>();
  private snapshot: SanitizedGameState | null = null;
  private botId = "";

  public reset(): void {
    this.records.clear();
    this.located.clear();
    this.seenArenaEntries.clear();
    this.arenaChainId = "";
    this.estates.clear();
    this.requiredDefense.clear();
    this.snapshot = null;
    this.botId = "";
  }

  // Align records with public table
  public sync(snapshot: SanitizedGameState, botId: string): void {
    this.snapshot = snapshot;
    this.botId = botId;
    const exits = this.absorbArenaEntries(snapshot);
    for (const p of snapshot.players) {
      const record = this.getRecord(p.id);
      const lost = record.handCount - p.handCount - (exits.get(p.id) ?? 0);
      if (lost > 0) record.unexplainedLosses += lost;
      record.handCount = p.handCount;
    }
    this.reconcile(snapshot);
  }

  // Apply visible events after sync
  public observe(events: DomainEvent[], snapshot: SanitizedGameState): void {
    for (const ev of events) this.applyEvent(ev, snapshot);
    this.reconcile(snapshot);
    this.settleUnexplainedLosses();
  }

  // Build estimates for living opponents
  public getEstimates(): Map<string, PlayerHandEstimate> {
    const result = new Map<string, PlayerHandEstimate>();
    if (!this.snapshot) return result;
    this.settleUnexplainedLosses();
    const baseRates = this.computeDeckRates(this.snapshot);
    for (const p of this.snapshot.players) {
      if (p.id === this.botId || p.isDead) continue;
      const record = this.getRecord(p.id);
      const unknownCount = Math.max(0, p.handCount - record.known.size);
      result.set(p.id, {
        knownCards: [...record.known.values()],
        unknownCount,
        rates: this.computeRates(record, unknownCount, baseRates),
      });
    }
    return result;
  }

  private getRecord(playerId: string): HandRecord {
    let record = this.records.get(playerId);
    if (!record) {
      record = {
        known: new Map(),
        faded: new Map(),
        factors: freshFactors(),
        inPlay: [],
        handCount: 0,
        unexplainedLosses: 0,
      };
      this.records.set(playerId, record);
    }
    return record;
  }

  private computeDeckRates(snapshot: SanitizedGameState): HandCardRates {
    const remaining = { total: 0, missed: 0, bang: 0, beer: 0 };
    for (const [pack, counts] of Object.entries(PACK_COUNTS)) {
      if (pack !== "base" && !(snapshot.expansions || []).includes(pack)) continue;
      remaining.total += counts.total;
      for (const k of RATE_KEYS) remaining[k] += counts[k];
    }
    remaining.total = Math.max(1, remaining.total - this.located.size);
    for (const name of this.located.values()) {
      const key = classify(name);
      if (key) remaining[key] = Math.max(0, remaining[key] - 1);
    }
    return {
      missed: remaining.missed / remaining.total,
      bang: remaining.bang / remaining.total,
      beer: remaining.beer / remaining.total,
    };
  }

  private computeRates(
    record: HandRecord,
    unknownCount: number,
    baseRates: HandCardRates
  ): HandCardRates {
    const fadedMass: HandCardRates = { missed: 0, bang: 0, beer: 0 };
    let fadedTotal = 0;
    for (const { card, prob } of record.faded.values()) {
      fadedTotal += prob;
      const key = classify(card.name);
      if (key) fadedMass[key] += prob;
    }
    const slots = Math.max(1, unknownCount);
    const scale = fadedTotal > slots ? slots / fadedTotal : 1;
    const freshShare = 1 - Math.min(1, fadedTotal / slots);

    const rates = freshFactors();
    for (const key of RATE_KEYS) {
      const [lo, hi] = RATE_BOUNDS[key];
      const drawn = clamp(baseRates[key] * RETENTION[key] * record.factors[key], lo, hi);
      rates[key] = clamp((fadedMass[key] * scale) / slots + freshShare * drawn, 0, 1);
    }
    return rates;
  }

  private locate(card: EngineCard | undefined): void {
    if (isRealCard(card) && !this.located.has(card.id)) this.located.set(card.id, card.name);
  }

  private addKnown(playerId: string | undefined, card: EngineCard | undefined): void {
    if (!isRealCard(card)) return;
    this.locate(card);
    this.removeFromHands(card.id);
    if (playerId && playerId !== this.botId) this.getRecord(playerId).known.set(card.id, card);
  }

  private removeFromHands(cardId: string): void {
    for (const record of this.records.values()) {
      record.known.delete(cardId);
      record.faded.delete(cardId);
    }
  }

  // Known cards may leave with theft
  private fadeKnownCards(playerId: string, handBefore: number): void {
    if (playerId === this.botId || handBefore <= 0) return;
    const record = this.getRecord(playerId);
    const keep = Math.max(0, (handBefore - 1) / handBefore);
    for (const entry of record.faded.values()) entry.prob *= keep;
    for (const card of record.known.values()) record.faded.set(card.id, { card, prob: keep });
    record.known.clear();
  }

  private clearHand(playerId: string): void {
    const record = this.getRecord(playerId);
    record.known.clear();
    record.faded.clear();
    record.factors = freshFactors();
    record.unexplainedLosses = 0;
  }

  // Silent plays may remove known cards
  private settleUnexplainedLosses(): void {
    for (const [playerId, record] of this.records) {
      for (; record.unexplainedLosses > 0; record.unexplainedLosses--) {
        this.fadeKnownCards(playerId, record.handCount + record.unexplainedLosses);
      }
    }
  }

  // Returns visible hand exits per player
  private absorbArenaEntries(snapshot: SanitizedGameState): Map<string, number> {
    const exits = new Map<string, number>();
    const chain = snapshot.arenaChain;
    if (!chain) return exits;
    if (chain.chainId !== this.arenaChainId) {
      this.arenaChainId = chain.chainId;
      this.seenArenaEntries.clear();
    }
    for (const entry of chain.entries || []) {
      if (this.seenArenaEntries.has(entry.id)) continue;
      this.seenArenaEntries.add(entry.id);
      if (entry.kind === "CHECK_SOURCE") continue;
      if (entry.destinationZone === "HAND") {
        this.addKnown(entry.destinationPlayerId ?? entry.actorPlayerId, entry.card);
        continue;
      }
      if (entry.originZone === "HAND") {
        exits.set(entry.actorPlayerId, (exits.get(entry.actorPlayerId) ?? 0) + 1);
      }
      this.locate(entry.card);
      this.removeFromHands(entry.card.id);
    }
    return exits;
  }

  private reconcile(snapshot: SanitizedGameState): void {
    const publicCards: EngineCard[] = [
      ...(snapshot.myState?.handCards ?? []),
      ...(snapshot.topDiscardCard ? [snapshot.topDiscardCard] : []),
      ...(snapshot.generalStore?.pool ?? []),
    ];
    for (const p of snapshot.players) {
      const inPlay = getAllInPlayCards(p).map((e) => e.card);
      publicCards.push(...inPlay);
      const record = this.getRecord(p.id);
      if (p.isDead) {
        const estate = [
          ...record.known.values(),
          ...record.inPlay,
        ];
        if (estate.length > 0) this.estates.set(p.id, estate);
        this.clearHand(p.id);
      }
      record.inPlay = inPlay;
    }
    for (const card of publicCards) {
      this.locate(card);
      this.removeFromHands(card.id);
    }
    for (const p of snapshot.players) {
      const record = this.getRecord(p.id);
      if (p.handCount <= 0) this.clearHand(p.id);
      else if (record.known.size > p.handCount) this.fadeKnownCards(p.id, p.handCount + 1);
    }
  }

  private applyEvent(ev: DomainEvent, snapshot: SanitizedGameState): void {
    const p = ev.payload || {};

    if (ev.type === "DECK_RESHUFFLED") {
      this.rebuildLocated(snapshot);
      return;
    }
    this.locate(p.card);
    this.locate(p.chosenCard);
    for (const list of [p.drawnCards, p.cards, p.pool]) {
      if (Array.isArray(list)) for (const c of list) this.locate(c);
    }

    if (REVEALED_GAIN_EVENTS.has(ev.type)) this.addKnown(p.playerId, p.card);
    else if (ev.type === "EVENT_PEYOTE_GUESS" && p.matched) this.addKnown(p.playerId, p.card);
    else if (IN_PLAY_THEFT_EVENTS.has(ev.type)) this.addKnown(p.sourcePlayerId, p.card);
    else if (HAND_LOSS_EVENTS.has(ev.type)) {
      const thiefId = ev.type === "CARD_STOLEN_FROM_HAND" ? p.sourcePlayerId : undefined;
      this.moveRandomCard(snapshot, p.targetPlayerId, thiefId, p.card);
    } else if (ev.type === "EL_GRINGO_STOLEN") {
      this.moveRandomCard(snapshot, p.attackerId, p.victimId, p.card);
    } else if (ev.type === "VULTURE_SAM_SCAVENGED") {
      this.inheritEstate(snapshot, p.scavengerId, p.victimId);
    } else if (ev.type === "SHERIFF_PENALTY_DISCARD") {
      this.clearHand(p.sheriffId);
    }

    this.applyFreshDraws(ev, snapshot);
    this.applyHandEvidence(ev, snapshot);
  }

  private moveRandomCard(
    snapshot: SanitizedGameState,
    loserId: string | undefined,
    thiefId: string | undefined,
    card: EngineCard | undefined
  ): void {
    if (loserId && thiefId) {
      const record = this.getRecord(loserId);
      record.unexplainedLosses = Math.max(0, record.unexplainedLosses - 1);
    }
    if (isRealCard(card)) {
      if (thiefId) this.addKnown(thiefId, card);
      else this.removeFromHands(card.id);
      return;
    }
    // Destroyed cards surface through arena
    if (!loserId || !thiefId) return;
    const loser = getPlayerById(snapshot, loserId);
    if (loser) this.fadeKnownCards(loserId, loser.handCount + 1);
    this.blendFresh(snapshot, thiefId, 1);
  }

  private inheritEstate(
    snapshot: SanitizedGameState,
    scavengerId: string | undefined,
    victimId: string | undefined
  ): void {
    const estate = victimId ? this.estates.get(victimId) : undefined;
    if (!scavengerId || !victimId || !estate) return;
    this.estates.delete(victimId);
    const publicIds = new Set<string>();
    if (snapshot.topDiscardCard) publicIds.add(snapshot.topDiscardCard.id);
    for (const entry of snapshot.arenaChain?.entries ?? []) {
      if (entry.destinationZone === "DISCARD") publicIds.add(entry.card.id);
    }
    for (const card of estate) {
      if (!publicIds.has(card.id)) this.addKnown(scavengerId, card);
    }
  }

  private rebuildLocated(snapshot: SanitizedGameState): void {
    this.located.clear();
    for (const record of this.records.values()) {
      for (const card of record.known.values()) this.locate(card);
      for (const { card } of record.faded.values()) this.locate(card);
    }
    for (const p of snapshot.players) {
      for (const e of getAllInPlayCards(p)) this.locate(e.card);
    }
    for (const c of snapshot.myState?.handCards ?? []) this.locate(c);
    this.locate(snapshot.topDiscardCard);
  }

  // New cards dilute old evidence
  private blendFresh(snapshot: SanitizedGameState, playerId: string, gained: number): void {
    const player = getPlayerById(snapshot, playerId);
    if (!player || playerId === this.botId || gained <= 0) return;
    const record = this.getRecord(playerId);
    const unknown = Math.max(1, player.handCount - record.known.size);
    const share = Math.min(1, gained / unknown);
    for (const key of RATE_KEYS) {
      record.factors[key] = record.factors[key] * (1 - share) + share;
    }
  }

  private applyFreshDraws(ev: DomainEvent, snapshot: SanitizedGameState): void {
    const p = ev.payload || {};
    let playerId: string | undefined = p.playerId;
    let gained = 0;
    switch (ev.type) {
      case "CARDS_DRAWN":
        gained = Number(p.count) || 0;
        break;
      case "PHASE_CHANGED":
      case "BART_CASSIDY_TRIGGERED":
      case "SUZY_LAFAYETTE_TRIGGERED":
      case "MOLLY_STARK_TRIGGERED":
      case "HERB_HUNTER_DRAW":
      case "EVENT_RANCH_EXCHANGE":
      case "EVENT_DEAD_MAN_REVIVED":
        gained = Number(p.drawnCount) || 0;
        break;
      case "OUTLAW_BOUNTY_REWARD":
        playerId = p.killerId;
        gained = Number(p.rewardCount) || 0;
        break;
      default:
        return;
    }
    if (playerId) this.blendFresh(snapshot, playerId, gained);
  }

  private cutFactor(playerId: string, key: RateKey, cut: number): void {
    if (playerId === this.botId) return;
    const factors = this.getRecord(playerId).factors;
    factors[key] = Math.max(MIN_FACTOR, factors[key] * cut);
  }

  private applyHandEvidence(ev: DomainEvent, snapshot: SanitizedGameState): void {
    const p = ev.payload || {};
    if (SINGLE_ATTACK_EVENTS.has(ev.type) && (p.targetId ?? p.targetPlayerId)) {
      this.requiredDefense.set(p.targetId ?? p.targetPlayerId, Number(p.requiredMissedCount) || 1);
      return;
    }
    if (ev.type === "ATTACK_EVADED" && p.targetId) {
      this.requiredDefense.delete(p.targetId);
      return;
    }
    if (ev.type === "RUSSIAN_ROULETTE_HIT") {
      this.cutFactor(p.playerId, "missed", HIT_CUT_LOW_HP);
      return;
    }
    if (ev.type === "PLAYER_DAMAGED") {
      this.applyHitEvidence(p, snapshot);
      return;
    }

    const player = getPlayerById(snapshot, p.playerId);
    if (!player || !canUseBeerHeal(snapshot)) return;
    if (ev.type === "NEAR_DEATH_RESCUE_PENDING" && p.canUseBeer === false) {
      this.cutFactor(player.id, "beer", NO_BEER_CUT);
    } else if (ev.type === "TURN_ENDED" && player.hp <= 2 && player.hp < player.maxHp) {
      this.cutFactor(player.id, "beer", UNHEALED_TURN_CUT);
    }
  }

  private applyHitEvidence(p: Record<string, any>, snapshot: SanitizedGameState): void {
    const victim: SanitizedPlayerState | undefined = getPlayerById(snapshot, p.victimId);
    const cardName = String(p.sourceCard?.name ?? "").trim().toUpperCase();
    if (!victim || victim.isDead || !cardName) return;
    if (cardName === "DUEL") {
      this.cutFactor(victim.id, "bang", DUEL_LOSS_CUT);
      return;
    }
    if (!p.attackerId) return;

    const hpAfter = Number(p.currentHp) || 0;
    const cut = hpAfter <= 1 ? HIT_CUT_LOW_HP : hpAfter === 2 ? HIT_CUT_MID_HP : HIT_CUT_HIGH_HP;
    const reactionType = CardRegistry.get(cardName)?.combat.reactionType;
    if (reactionType === "INDIANS_DEFENSE") {
      this.cutFactor(victim.id, "bang", cut);
      return;
    }
    if (!reactionType && cardName !== "MISSED!") return;
    // Any card would have defended
    if (hasSkill(victim, "Elena Fuente", snapshot)) return;

    const required = this.requiredDefense.get(victim.id) ?? 1;
    this.requiredDefense.delete(victim.id);
    this.cutFactor(victim.id, "missed", required > 1 ? DOUBLE_DEFENSE_CUT : cut);
    if (hasSkill(victim, "Calamity Janet", snapshot)) {
      this.cutFactor(victim.id, "bang", required > 1 ? DOUBLE_DEFENSE_CUT : cut);
    }
  }
}
