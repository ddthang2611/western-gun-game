import { SanitizedGameState } from "../engine/core/state/fog_of_war";
import { EventRuleRegistry } from "../engine/rules/events/event_rule_registry";
import { DomainEvent } from "../engine/types/actions";
import { EngineCard } from "../engine/types/cards";
import { RoleType } from "../engine/types/state";
import { getPlayerById } from "./bot_state_utils";
import { BotDifficulty, BotRoleBelief, PlayerHandEstimate } from "./bot_types";
import {
  addSwingScore,
  AOE_EVENT_TYPES,
  applyDiscreteEventBelief,
  computeLikelihoodForTargetRole,
  computeRemainingHiddenCounts,
  couldTargetSheriff,
  enforceGlobalConstraints,
  estimateLivingRoleSum,
  EvidenceKind,
  exactRoleBelief,
  getAreaAttackLikelihood,
  getSparedSheriffLikelihood,
  getTargetDistribution,
  mapEventToEvidence,
  PROBE_HEART_CARD,
  PROBE_SPADE_CARD,
  SeenCardStats,
  STRIP_EVENT_TYPES,
  TurnAttackTracker,
} from "./belief/bot_belief_models";
import { BotHandModel } from "./belief/bot_hand_model";
import { RoleInference, TargetLikelihoods } from "./belief/bot_role_inference";

export type { SeenCardStats } from "./belief/bot_belief_models";

// Evidence weight when Sheriff out of range
const OUT_OF_RANGE_WEIGHT = 0.7;
const STRIP_UNKNOWN_WEIGHT = 0.8;
const JAIL_THEFT_WEIGHT = 0.7;
const DYNAMITE_REMOVAL_WEIGHT = 0.4;
const BRAWL_PICK_EVENTS = new Set(["BRAWL_PICK_STARTED", "BRAWL_PICK_ADVANCED", "BRAWL_RESOLVED"]);

export class BotBeliefTracker {
  private readonly defaultDifficulty: BotDifficulty;
  private beliefs = new Map<string, BotRoleBelief>();
  private swingScores = new Map<string, number>();
  private seenCardIds = new Set<string>();
  private seenRedCount = 0;
  private seenBlackCount = 0;
  private seenHeartsCount = 0;
  private seenDeckTotal = 0;
  private turnCountKey = "";
  private readonly roleInference = new RoleInference();
  private readonly handModel = new BotHandModel();
  private turnAttackTracker: TurnAttackTracker | null = null;
  private initialized = false;

  constructor(difficulty: BotDifficulty = "hard") {
    this.defaultDifficulty = difficulty;
  }

  // Reset tracker for new match
  public reset(): void {
    this.beliefs.clear();
    this.swingScores.clear();
    this.seenCardIds.clear();
    this.seenRedCount = 0;
    this.seenBlackCount = 0;
    this.seenHeartsCount = 0;
    this.seenDeckTotal = 0;
    this.turnCountKey = "";
    this.roleInference.reset();
    this.handModel.reset();
    this.turnAttackTracker = null;
    this.initialized = false;
  }

  public getBeliefMap(): Map<string, BotRoleBelief> {
    return this.beliefs;
  }

  public getSwingScores(): Map<string, number> {
    return this.swingScores;
  }

  // Expose seen deck counts
  public getSeenCardStats(): SeenCardStats {
    return {
      seenHeartsCount: this.seenHeartsCount,
      seenDeckTotal: this.seenDeckTotal,
      seenRedCount: this.seenRedCount,
      seenBlackCount: this.seenBlackCount,
    };
  }

  // Expose opponent hand estimates
  public getHandEstimates(): Map<string, PlayerHandEstimate> {
    return this.handModel.getEstimates();
  }

  // Synchronize priors and revealed roles
  public syncWithSnapshot(snapshot: SanitizedGameState, botId: string, difficulty?: BotDifficulty): void {
    const mode = difficulty ?? this.defaultDifficulty;
    const remainingCounts = computeRemainingHiddenCounts(snapshot, botId);

    if (!this.initialized) {
      const unknownPlayers = snapshot.players.filter((p) => p.role === "UNKNOWN" && p.id !== botId);
      const totalUnknown = Math.max(1, unknownPlayers.length);

      for (const p of snapshot.players) {
        this.swingScores.set(p.id, 0);
        if (p.role !== "UNKNOWN") {
          this.beliefs.set(p.id, exactRoleBelief(p.role));
        } else {
          this.beliefs.set(p.id, {
            deputy: remainingCounts.deputy / totalUnknown,
            outlaw: remainingCounts.outlaw / totalUnknown,
            renegade: remainingCounts.renegade / totalUnknown,
          });
        }
      }
      this.turnCountKey = this.buildTurnKey(snapshot);
      this.turnAttackTracker = this.createTurnTracker(snapshot);
      this.initialized = true;
    } else {
      this.handleTurnTransition(snapshot, botId, mode);
      this.syncRevealedRoles(snapshot);
    }

    this.recordVisibleCardsFromSnapshot(snapshot);
    if (mode === "hard") this.handModel.sync(snapshot, botId);
    this.applyRoleConstraints(snapshot, botId, mode);
  }

  // Update beliefs from domain events
  public observeEvents(
    events: DomainEvent[],
    snapshot: SanitizedGameState,
    botId: string,
    difficulty?: BotDifficulty
  ): void {
    const mode = difficulty ?? this.defaultDifficulty;
    if (!this.initialized) this.syncWithSnapshot(snapshot, botId, mode);
    else this.handleTurnTransition(snapshot, botId, mode);

    const isBrawlBatch =
      Boolean(snapshot.pendingBrawlPick) || events.some((ev) => BRAWL_PICK_EVENTS.has(ev.type));
    const isRicochetBatch = events.some((ev) => ev.type === "RICOCHET_SHOT_RESOLVED");
    for (const ev of events) {
      this.recordCardsFromEvent(ev, snapshot, mode);
      if (mode === "normal") {
        applyDiscreteEventBelief(ev, snapshot, botId, this.beliefs, this.swingScores);
        continue;
      }
      // Forced or already counted removals
      if ((isBrawlBatch || isRicochetBatch) && STRIP_EVENT_TYPES.has(ev.type)) continue;
      this.processEventForBeliefsHard(ev, snapshot, botId);
    }

    if (mode === "hard") this.handModel.observe(events, snapshot);
    this.syncRevealedRoles(snapshot);
    this.applyRoleConstraints(snapshot, botId, mode);
  }

  // Estimate preferred Peyote color guess
  public getPreferredPeyoteColor(snapshot: SanitizedGameState): "RED" | "BLACK" {
    const suitA = EventRuleRegistry.getEffectiveSuit(snapshot, PROBE_SPADE_CARD);
    const suitB = EventRuleRegistry.getEffectiveSuit(snapshot, PROBE_HEART_CARD);
    if (suitA === suitB) {
      return suitA === "hearts" || suitA === "diamonds" ? "RED" : "BLACK";
    }
    const hasDodgeCity = Array.isArray(snapshot.expansions) && snapshot.expansions.includes("dodge_city");
    const totalPerColor = hasDodgeCity ? 60 : 40;
    const remRed = Math.max(1, totalPerColor - this.seenRedCount);
    const remBlack = Math.max(1, totalPerColor - this.seenBlackCount);
    return remRed >= remBlack ? "RED" : "BLACK";
  }

  private buildTurnKey(snapshot: SanitizedGameState): string {
    return `${snapshot.roundNumber}:${snapshot.turnPlayerId}`;
  }

  private createTurnTracker(snapshot: SanitizedGameState): TurnAttackTracker {
    return {
      turnKey: this.buildTurnKey(snapshot),
      turnPlayerId: snapshot.turnPlayerId,
      attackedSheriff: false,
      passedReachableSheriff: false,
      omissionEvaluated: false,
    };
  }

  private handleTurnTransition(snapshot: SanitizedGameState, botId: string, mode: BotDifficulty): void {
    const nextKey = this.buildTurnKey(snapshot);
    this.turnCountKey = nextKey;
    if (this.turnAttackTracker?.turnKey === nextKey) return;
    if (this.turnAttackTracker && mode === "hard") this.evaluateSparedSheriff(snapshot, botId);
    this.turnAttackTracker = this.createTurnTracker(snapshot);
  }

  private syncRevealedRoles(snapshot: SanitizedGameState): void {
    for (const p of snapshot.players) {
      if (p.role !== "UNKNOWN") {
        this.beliefs.set(p.id, exactRoleBelief(p.role));
      } else if (!this.beliefs.has(p.id)) {
        this.beliefs.set(p.id, { deputy: 0.25, outlaw: 0.5, renegade: 0.25 });
      }
    }
  }

  // Match beliefs to remaining role counts
  private applyRoleConstraints(snapshot: SanitizedGameState, botId: string, mode: BotDifficulty): void {
    if (mode === "hard") {
      const rows = this.roleInference.computeBeliefs(snapshot, botId);
      if (rows) {
        for (const [id, row] of rows) this.beliefs.set(id, row);
        return;
      }
    }
    const remainingCounts = computeRemainingHiddenCounts(snapshot, botId);
    enforceGlobalConstraints(this.beliefs, snapshot, botId, remainingCounts, mode === "hard" ? 4 : 2);
  }

  // Judge turns that spared Sheriff
  private evaluateSparedSheriff(snapshot: SanitizedGameState, botId: string): void {
    const tracker = this.turnAttackTracker;
    if (!tracker || tracker.omissionEvaluated) return;
    tracker.omissionEvaluated = true;
    if (!tracker.passedReachableSheriff || tracker.attackedSheriff) return;
    const actor = getPlayerById(snapshot, tracker.turnPlayerId);
    const sheriff = snapshot.players.find((p) => p.isSheriff);
    if (!actor || actor.id === botId || !sheriff || sheriff.isDead) return;
    this.roleInference.addUnary(actor.id, "SPARED_SHERIFF", getSparedSheriffLikelihood(sheriff.hp));
  }

  // Record hard evidence without touching beliefs
  private processEventForBeliefsHard(ev: DomainEvent, snapshot: SanitizedGameState, botId: string): void {
    const payload = ev.payload || {};

    if (ev.type === "TURN_ENDED") {
      if (payload.playerId === this.turnAttackTracker?.turnPlayerId) {
        this.evaluateSparedSheriff(snapshot, botId);
      }
      return;
    }

    const sheriff = snapshot.players.find((p) => p.isSheriff);
    const sheriffHp = sheriff && !sheriff.isDead ? sheriff.hp : 4;

    if (AOE_EVENT_TYPES.has(ev.type)) {
      const aoeActorId: string | undefined = payload.sourcePlayerId ?? payload.playerId;
      if (!aoeActorId) return;
      this.roleInference.addUnary(
        aoeActorId,
        ev.type,
        ev.type === "SALOON_HEALED"
          ? { deputy: 1.15, outlaw: 0.9, renegade: 1.05 }
          : getAreaAttackLikelihood(sheriffHp)
      );
      return;
    }

    const mapped = mapEventToEvidence(ev, snapshot);
    if (!mapped) return;
    const { actorId, targetId, kind } = mapped;
    if (!actorId || !targetId || targetId === actorId) return;
    const actor = getPlayerById(snapshot, actorId);
    const target = getPlayerById(snapshot, targetId);
    if (!actor || !target || actor.isSheriff) return;

    const sheriffInReach = kind !== "ATTACK" || target.isSheriff || couldTargetSheriff(snapshot, actorId, ev);
    const tracker = this.turnAttackTracker;
    if (kind === "ATTACK" && tracker && actorId === tracker.turnPlayerId) {
      if (target.isSheriff) tracker.attackedSheriff = true;
      else if (sheriffInReach) tracker.passedReachableSheriff = true;
    }

    const ctx = {
      sheriffHp,
      estOutlaws: estimateLivingRoleSum(snapshot, this.beliefs, "outlaw"),
      targetHp: target.hp,
    };
    const likelihoods: TargetLikelihoods = {
      sheriff: computeLikelihoodForTargetRole(kind, "sheriff", ctx),
      deputy: computeLikelihoodForTargetRole(kind, "deputy", ctx),
      outlaw: computeLikelihoodForTargetRole(kind, "outlaw", ctx),
      renegade: computeLikelihoodForTargetRole(kind, "renegade", ctx),
    };
    this.roleInference.addTargeted(
      snapshot,
      this.turnCountKey,
      actorId,
      targetId,
      kind,
      likelihoods,
      this.getEvidenceStrength(ev, kind, target.isSheriff, sheriffInReach)
    );

    if (actorId === botId || actor.role !== "UNKNOWN") return;
    const outlawShare = getTargetDistribution(target, this.beliefs).outlaw;
    if (kind === "SUPPORT" && target.isSheriff && sheriffHp <= 2) {
      addSwingScore(this.swingScores, actorId, 0.45);
    } else if (kind === "ATTACK" && outlawShare >= 0.5) {
      addSwingScore(this.swingScores, actorId, 0.35 * outlawShare);
    }
  }

  private getEvidenceStrength(
    ev: DomainEvent,
    kind: EvidenceKind,
    targetIsSheriff: boolean,
    sheriffInReach: boolean
  ): number {
    if (ev.type === "JUDGEMENT_STOLEN" || ev.type === "JUDGEMENT_DESTROYED") {
      const isDynamite = String(ev.payload?.card?.name || "").trim().toUpperCase() === "DYNAMITE";
      if (isDynamite) return DYNAMITE_REMOVAL_WEIGHT;
      return ev.type === "JUDGEMENT_STOLEN" ? JAIL_THEFT_WEIGHT : 1;
    }
    if (targetIsSheriff) return 1;
    if (kind === "STRIP_GOOD") return STRIP_UNKNOWN_WEIGHT;
    return sheriffInReach ? 1 : OUT_OF_RANGE_WEIGHT;
  }

  private recordVisibleCardsFromSnapshot(snapshot: SanitizedGameState): void {
    if (snapshot.topDiscardCard) this.trackPublicCard(snapshot.topDiscardCard);
    for (const c of snapshot.myState?.handCards || []) this.trackPublicCard(c);
    for (const p of snapshot.players) {
      const eq = p.equipments || {};
      if (eq.weapon) this.trackPublicCard(eq.weapon);
      if (eq.horseDef) this.trackPublicCard(eq.horseDef);
      if (eq.horseOff) this.trackPublicCard(eq.horseOff);
      if (eq.barrel) this.trackPublicCard(eq.barrel);
      if (eq.extra) this.trackPublicCard(eq.extra);
      for (const c of eq.extras || []) this.trackPublicCard(c);
      for (const g of p.greenCards || []) this.trackPublicCard(g.card);
      for (const j of p.judgements || []) this.trackPublicCard(j.card);
    }
  }

  private recordCardsFromEvent(ev: DomainEvent, snapshot: SanitizedGameState, mode: BotDifficulty): void {
    const p = ev.payload || {};
    // Masked cards carry no information
    if (mode === "hard" && p.card?.id === "SECRET") return;
    if (ev.type === "DECK_RESHUFFLED") {
      this.seenCardIds.clear();
      this.seenRedCount = 0;
      this.seenBlackCount = 0;
      this.seenHeartsCount = 0;
      this.seenDeckTotal = 0;
      this.recordVisibleCardsFromSnapshot(snapshot);
      return;
    }
    for (const c of [p.card, p.sourceCard, p.chosenCard, p.destroyedCard] as Array<EngineCard | undefined>) {
      if (c?.id && c.suit) this.trackPublicCard(c);
    }
    if (Array.isArray(p.drawnCards)) {
      for (const c of p.drawnCards) {
        if (c?.id && c.suit) this.trackPublicCard(c);
      }
    }
  }

  private trackPublicCard(card: EngineCard): void {
    if (!card?.id || !card?.suit || this.seenCardIds.has(card.id)) return;
    this.seenCardIds.add(card.id);
    this.seenDeckTotal += 1;
    if (card.suit === "hearts") {
      this.seenHeartsCount += 1;
      this.seenRedCount += 1;
    } else if (card.suit === "diamonds") {
      this.seenRedCount += 1;
    } else if (card.suit === "spades" || card.suit === "clubs") {
      this.seenBlackCount += 1;
    }
  }
}
