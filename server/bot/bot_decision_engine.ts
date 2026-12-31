import { DomainEvent, PlayerCommand } from "../engine/types/actions";
import { getExpectedActorIdsFromSnapshot } from "../engine/core/state/expected_actors";
import { SanitizedGameState, SanitizedPlayerState } from "../engine/core/state/fog_of_war";
import {
  BotDecisionContext,
  BotDecisionTrace,
  BotDifficulty,
  BotTurnMemory,
} from "./bot_types";
import { BotBeliefTracker } from "./bot_belief_tracker";
import {
  buildCommandSignature,
  getAlivePlayers,
  getPlayerById,
} from "./bot_state_utils";
import {
  solveCharacterSelect,
  solvePhase1Choice,
  solveTurnStartChoice,
} from "./bot_phase1_turn_solver";
import { solveActiveChain, solveReaction } from "./bot_reaction_solver";
import { planNormalPhase2WithTrace } from "./planner/bot_action_planner";
import { solvePhase3Discard } from "./planner/bot_forced_card_fallback";
import { planHardPhase2WithTrace } from "./planner/bot_sequence_planner";

export class BotDecisionEngine {
  public readonly botId: string;
  public readonly difficulty: BotDifficulty;
  private readonly beliefTracker: BotBeliefTracker;
  private readonly turnMemory: BotTurnMemory;
  private readonly selfPlacedJailCardIds = new Set<string>();

  constructor(botId: string, difficulty: BotDifficulty = "hard") {
    this.botId = botId;
    this.difficulty = difficulty;
    this.beliefTracker = new BotBeliefTracker(this.difficulty);
    this.turnMemory = {
      turnKey: "",
      lastStateSeq: -1,
      actionsTaken: 0,
      docHolydayUsed: 0,
      joseDelgadoUsed: 0,
      rejectedSignatures: new Set<string>(),
      jailedTargetIdsThisTurn: new Set<string>(),
      freedJailTargetIdsThisTurn: new Set<string>(),
    };
  }

  // Reset per-match beliefs and turn memory
  public reset(): void {
    this.beliefTracker.reset();
    this.turnMemory.turnKey = "";
    this.turnMemory.lastStateSeq = -1;
    this.turnMemory.actionsTaken = 0;
    this.turnMemory.docHolydayUsed = 0;
    this.turnMemory.joseDelgadoUsed = 0;
    this.turnMemory.rejectedSignatures.clear();
    this.turnMemory.jailedTargetIdsThisTurn?.clear();
    this.turnMemory.freedJailTargetIdsThisTurn?.clear();
    this.selfPlacedJailCardIds.clear();
  }

  // Feed public events filtered for this bot
  public observe(events: DomainEvent[], snapshot: SanitizedGameState): void {
    this.syncTurnMemory(snapshot);
    this.beliefTracker.syncWithSnapshot(snapshot, this.botId, this.difficulty);

    for (const ev of events) {
      const payload = ev.payload || {};
      if (ev.type === "ACTIVE_SKILL_USED" && payload.playerId === this.botId) {
        const skill = String(payload.skill || "");
        if (skill === "DOC_HOLYDAY_BANG" || skill === "Doc Holyday") {
          this.turnMemory.docHolydayUsed += 1;
        }
        if (skill === "JOSE_DELGADO_DRAW" || skill === "Jose Delgado") {
          this.turnMemory.joseDelgadoUsed += 1;
        }
      }
      if (ev.type === "DOC_HOLYDAY_BANG" && payload.playerId === this.botId) {
        this.turnMemory.docHolydayUsed += 1;
      }

      const actorId: string | undefined = payload.sourcePlayerId ?? payload.playerId;
      if (actorId === this.botId) {
        const targetId: string | undefined = payload.targetPlayerId ?? payload.targetId;
        if (ev.type === "JAIL_ATTACHED") {
          if (targetId) this.turnMemory.jailedTargetIdsThisTurn?.add(targetId);
          if (payload.card?.id) this.selfPlacedJailCardIds.add(String(payload.card.id));
        } else if (
          ev.type === "JUDGEMENT_STOLEN" ||
          ev.type === "JUDGEMENT_DESTROYED"
        ) {
          const cardName = String(
            payload.card?.name ?? payload.destroyedCard?.name ?? ""
          )
            .trim()
            .toUpperCase();
          if (cardName === "JAIL") {
            if (targetId) this.turnMemory.freedJailTargetIdsThisTurn?.add(targetId);
            if (payload.card?.id) {
              this.selfPlacedJailCardIds.delete(String(payload.card.id));
            }
          }
        }
      }
    }

    if (events.length > 0) {
      this.beliefTracker.observeEvents(
        events,
        snapshot,
        this.botId,
        this.difficulty
      );
    }
  }

  // Record command rejection to prevent retry loops
  public recordRejection(stateSeq: number, command: PlayerCommand): void {
    if (this.turnMemory.lastStateSeq !== stateSeq) {
      this.turnMemory.lastStateSeq = stateSeq;
      this.turnMemory.rejectedSignatures.clear();
    }
    this.turnMemory.rejectedSignatures.add(buildCommandSignature(command));
  }

  // Expose beliefs for diagnostics and benchmarks
  public getBeliefSnapshot(): Map<
    string,
    { deputy: number; outlaw: number; renegade: number }
  > {
    return new Map(this.beliefTracker.getBeliefMap());
  }

  // Produce next legal command for this bot or null if idle
  public decideNextCommand(snapshot: SanitizedGameState): PlayerCommand | null {
    return this.decideNextCommandWithTrace(snapshot).command;
  }

  // Produce next command and optional decision trace
  public decideNextCommandWithTrace(snapshot: SanitizedGameState): {
    command: PlayerCommand | null;
    trace: BotDecisionTrace | null;
  } {
    if (snapshot.gameOver || snapshot.matchPhase === "FINISHED") {
      return { command: null, trace: null };
    }

    this.syncTurnMemory(snapshot);
    this.beliefTracker.syncWithSnapshot(snapshot, this.botId, this.difficulty);

    // Point 1: Character selection
    if (snapshot.matchPhase === "CHARACTER_SELECT") {
      return {
        command: solveCharacterSelect(snapshot, this.botId),
        trace: null,
      };
    }

    const me = getPlayerById(snapshot, this.botId);
    if (!me || me.isDead) {
      return { command: null, trace: null };
    }

    const ctx = this.buildContext(snapshot, me);

    // Point 4: Active chain interrupts
    const hasAnyActiveChain = Boolean(
      snapshot.pendingLuckyDukePick ||
        snapshot.pendingElGringoPick ||
        snapshot.pendingVultureSamSplit ||
        snapshot.pendingBrawlPick ||
        snapshot.generalStore
    );
    if (hasAnyActiveChain) {
      const cmd = solveActiveChain(ctx);
      this.recordPlannedCommandEffects(cmd, ctx);
      return { command: cmd, trace: null };
    }

    // Point 5: Pending reaction interrupts
    if (snapshot.pendingReactionTargets.length > 0 || snapshot.myPendingReaction) {
      return { command: solveReaction(ctx), trace: null };
    }

    // Point 2: Turn-start choices
    if (snapshot.pendingTurnStartChoice) {
      return { command: solveTurnStartChoice(ctx), trace: null };
    }

    // Point 3: Phase 1 choices
    if (snapshot.pendingPhase1Choice) {
      return {
        command: solvePhase1Choice(ctx, this.beliefTracker.getSeenCardStats()),
        trace: null,
      };
    }

    // Point 6: Own active turn
    if (snapshot.turnPlayerId !== this.botId) {
      return { command: null, trace: null };
    }

    if (snapshot.currentPhase === 3) {
      return { command: solvePhase3Discard(ctx), trace: null };
    }

    if (snapshot.currentPhase === 2) {
      const result =
        this.difficulty === "hard"
          ? planHardPhase2WithTrace(ctx, this.beliefTracker.getSeenCardStats())
          : planNormalPhase2WithTrace(ctx);

      this.recordPlannedCommandEffects(result.command, ctx);
      if (result.command.type !== "END_TURN") {
        this.turnMemory.actionsTaken += 1;
      }
      return result;
    }

    return { command: null, trace: null };
  }

  // Identify player IDs currently expected to act
  public static getExpectedActorIds(snapshot: SanitizedGameState): string[] {
    return getExpectedActorIdsFromSnapshot(snapshot);
  }

  private recordPlannedCommandEffects(
    command: PlayerCommand | null,
    ctx: BotDecisionContext
  ): void {
    if (!command) return;

    if (command.type === "PLAY_CARD" && command.cardId && command.targetPlayerId) {
      const playedCard = ctx.hand.find((c) => c.id === command.cardId);
      if (playedCard && playedCard.name.trim().toUpperCase() === "JAIL") {
        this.selfPlacedJailCardIds.add(playedCard.id);
        this.turnMemory.jailedTargetIdsThisTurn?.add(command.targetPlayerId);
      }
    }

    if (
      command.targetArea === "JUDGEMENT" &&
      command.targetPlayerId &&
      command.targetCardId
    ) {
      const target = getPlayerById(ctx.snapshot, command.targetPlayerId);
      const isJail = (target?.judgements || []).some(
        (j) =>
          j.card?.id === command.targetCardId &&
          (j.type === "JAIL" || j.card.name.trim().toUpperCase() === "JAIL")
      );
      if (isJail) {
        this.turnMemory.freedJailTargetIdsThisTurn?.add(command.targetPlayerId);
        this.selfPlacedJailCardIds.delete(command.targetCardId);
      }
    }
  }

  private syncTurnMemory(snapshot: SanitizedGameState): void {
    const key = `${snapshot.roundNumber}:${snapshot.turnPlayerId}`;
    if (this.turnMemory.turnKey !== key) {
      this.turnMemory.turnKey = key;
      this.turnMemory.actionsTaken = 0;
      this.turnMemory.docHolydayUsed = 0;
      this.turnMemory.joseDelgadoUsed = 0;
      this.turnMemory.rejectedSignatures.clear();
      this.turnMemory.jailedTargetIdsThisTurn?.clear();
      this.turnMemory.freedJailTargetIdsThisTurn?.clear();
    }
    if (this.turnMemory.lastStateSeq !== snapshot.stateSeq) {
      this.turnMemory.lastStateSeq = snapshot.stateSeq;
      this.turnMemory.rejectedSignatures.clear();
    }

    const activeJudgementIds = new Set<string>();
    for (const p of snapshot.players) {
      for (const j of p.judgements || []) {
        if (j.card?.id) {
          activeJudgementIds.add(j.card.id);
        }
      }
    }
    for (const id of this.selfPlacedJailCardIds) {
      if (!activeJudgementIds.has(id)) {
        this.selfPlacedJailCardIds.delete(id);
      }
    }
  }

  private buildContext(
    snapshot: SanitizedGameState,
    me: SanitizedPlayerState
  ): BotDecisionContext {
    return {
      botId: this.botId,
      difficulty: this.difficulty,
      snapshot,
      me,
      myRole:
        snapshot.myState?.role ?? (me.role !== "UNKNOWN" ? me.role : "outlaw"),
      hand: snapshot.myState?.handCards ?? me.handCards ?? [],
      alivePlayers: getAlivePlayers(snapshot, true),
      beliefs: this.beliefTracker.getBeliefMap(),
      swingScores: this.beliefTracker.getSwingScores(),
      turnMemory: this.turnMemory,
      preferredPeyoteColor: this.beliefTracker.getPreferredPeyoteColor(snapshot),
      selfPlacedJailCardIds: this.selfPlacedJailCardIds,
      handEstimates:
        this.difficulty === "hard" ? this.beliefTracker.getHandEstimates() : undefined,
    };
  }
}
