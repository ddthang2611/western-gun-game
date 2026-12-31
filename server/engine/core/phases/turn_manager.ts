import {
  SimulationState,
  EnginePlayer,
  PendingPhase0Continuation,
  PendingTurnStartChoice,
} from "../../types/state";
import { EngineCard } from "../../types/cards";
import { CommandResult, DomainEvent, PlayerCommand } from "../../types/actions";
import { SeatManager } from "../board/seat_manager";
import { JudgementPhase } from "./judgement_phase";
import { EventEngine } from "../../rules/events/event_engine";
import { EventRuleRegistry } from "../../rules/events/event_rule_registry";
import { WinConditionEvaluator } from "../elimination/win_condition";
import { AtomicEffects } from "../../rules/interact/primitives/atomic_effects";
import { ArenaChainManager } from "../arena/arena_chain_manager";
import { finalizePhase1 } from "./phase1_draw_helpers";
import { Phase1DrawResolver } from "./phase1_draw_resolver";
import { Phase3DiscardService } from "./phase3_discard_service";

export class TurnManager {
  // Read current turn start choice
  private static getTurnStartChoice(
    state: SimulationState
  ): PendingTurnStartChoice | null {
    return state.pendingTurnStartChoice;
  }

  // Check dead pivot seat crossing
  private static didCrossSeat(
    state: SimulationState,
    fromId: string,
    toId: string,
    pivotId: string
  ): boolean {
    const seats = Array.from(state.players.values()).sort(
      (a, b) => a.seatIndex - b.seatIndex
    );
    const startIdx = seats.findIndex((p) => p.id === fromId);
    if (startIdx === -1 || seats.length <= 1) return false;

    const step = state.direction === -1 ? -1 : 1;
    for (let offset = 1; offset <= seats.length; offset++) {
      const idx =
        (((startIdx + offset * step) % seats.length) + seats.length) % seats.length;
      const seat = seats[idx];
      if (seat.id === pivotId) return true;
      if (seat.id === toId) return false;
    }
    return false;
  }

  // Start turn and turn-start hooks
  public static startTurn(
    state: SimulationState,
    player: EnginePlayer,
    events: DomainEvent[],
    forceAdvanceRoundEvent: boolean = false
  ): void {
    const prevTurnPlayerId = state.turnPlayerId;
    if (prevTurnPlayerId && prevTurnPlayerId !== player.id) {
      state.vendettaExtraTurnUsed = false;
    }

    state.turnPlayerId = player.id;
    state.currentPhase = 0;
    state.bangCountThisTurn = 0;
    state.docHolydayUsedThisTurn = 0;
    state.joseDelgadoCountThisTurn = 0;
    state.pendingTurnStartChoice = null;
    state.pendingTurnStartStep = null;
    state.pendingPhase1Choice = null;
    player.copiedCharacter = null;
    player.forcedPlayCardId = null;
    player.greenCards.forEach((g) => {
      g.isDelay = false;
    });

    events.push({
      type: "TURN_STARTED",
      payload: {
        playerId: player.id,
        playerName: player.name,
        roundNumber: state.roundNumber,
      },
      timestamp: Date.now(),
    });

    if (
      state.roundNumber >= 2 &&
      (player.id === state.sheriffId || forceAdvanceRoundEvent) &&
      !state.vendettaExtraTurnUsed
    ) {
      EventEngine.advanceRoundEvent(state, events);
    }

    EventEngine.resolveDeadPlayerTurnEntry(state, player, events);
    if (player.isDead) {
      state.pendingTurnStartChoice = null;
      state.pendingTurnStartStep = null;
      if (state.pendingReactions.length > 0 || state.activeChain.length > 0) {
        return;
      }
      this.advanceToNextTurn(state, player.id, events);
      return;
    }

    state.pendingTurnStartStep = "CHOICES";
    this.advanceTurnStartFlow(state, player, events);
  }

  // Advance turn-start choices and hazards
  public static advanceTurnStartFlow(
    state: SimulationState,
    player: EnginePlayer,
    events: DomainEvent[]
  ): void {
    if (
      state.gameOver ||
      state.pendingReactions.length > 0 ||
      state.activeChain.length > 0
    ) {
      return;
    }

    if (player.isDead) {
      state.pendingTurnStartChoice = null;
      state.pendingTurnStartStep = null;
      this.advanceToNextTurn(state, player.id, events);
      return;
    }

    const existingChoice = this.getTurnStartChoice(state);
    if (existingChoice) {
      if (existingChoice.type === "BLOOD_BROTHERS") {
        const validTargets = (existingChoice.eligibleTargetIds || []).filter((id) => {
          const target = state.players.get(id);
          return Boolean(target && !target.isDead && !target.isGhost && target.hp > 0);
        });
        if (player.isGhost || player.hp <= 1 || validTargets.length === 0) {
          state.pendingTurnStartChoice = null;
          EventEngine.maybeQueueVeraOrBloodBrothers(state, player, false);
        } else {
          existingChoice.eligibleTargetIds = validTargets;
        }
      } else if (existingChoice.type === "VERA_CUSTER_COPY") {
        const validChars = (existingChoice.availableCharacters || []).filter((entry) => {
          const owner = state.players.get(entry.ownerPlayerId);
          return Boolean(owner && !owner.isDead && !owner.isGhost);
        });
        if (validChars.length === 0) {
          state.pendingTurnStartChoice = null;
        } else {
          existingChoice.availableCharacters = validChars;
        }
      }
    }

    if (this.getTurnStartChoice(state)) {
      return;
    }

    if (state.pendingTurnStartStep === "CHOICES") {
      state.pendingTurnStartStep = "HAZARDS";
      EventEngine.maybeQueueVeraOrBloodBrothers(state, player, true);
      if (this.getTurnStartChoice(state)) {
        return;
      }
    }

    if (state.pendingTurnStartStep === "HAZARDS") {
      state.pendingTurnStartStep = null;
      const hazardPolicy = EventRuleRegistry.getTurnStartHazardPolicy(state);
      if (hazardPolicy === "HIGH_NOON_DAMAGE" && !player.isGhost) {
        AtomicEffects.applyDamage(state, undefined, player, 1, events);
        if (player.isDead) {
          this.advanceToNextTurn(state, player.id, events);
          return;
        }
        if (state.pendingReactions.length > 0 || state.activeChain.length > 0) {
          return;
        }
      }
      if (
        hazardPolicy === "FISTFUL_BANG_PER_HAND" &&
        !player.isGhost &&
        player.handCards.length > 0 &&
        !player.isDead
      ) {
        state.pendingReactions.push(
          ...EventEngine.createFistfulBangReactions(
            state,
            player,
            player.handCards.length
          )
        );
        if (state.pendingReactions.length > 0) {
          return;
        }
      }
    }

    this.continueTurnAfterTurnStart(state, player, events);
  }

  // Resume Phase 0 and Phase 1
  public static continueTurnAfterTurnStart(
    state: SimulationState,
    player: EnginePlayer,
    events: DomainEvent[]
  ): void {
    if (state.gameOver) return;

    const winCheck = WinConditionEvaluator.evaluate(state);
    if (winCheck.gameOver) {
      state.gameOver = {
        winner: winCheck.winner,
        message: winCheck.message || "",
      };
      state.matchPhase = "FINISHED";
      if (!events.some((e) => e.type === "GAME_OVER")) {
        events.push({
          type: "GAME_OVER",
          payload: {
            winner: winCheck.winner,
            message: winCheck.message,
          },
          timestamp: Date.now(),
        });
      }
      return;
    }

    if (
      state.pendingTurnStartChoice ||
      state.pendingReactions.length > 0 ||
      state.activeChain.length > 0
    ) {
      return;
    }

    if (player.isDead) {
      this.advanceToNextTurn(state, player.id, events);
      return;
    }

    this.runPhase0Step(state, player, events);
  }

  // Execute Phase 0 with pacing continuation
  private static runPhase0Step(
    state: SimulationState,
    player: EnginePlayer,
    events: DomainEvent[]
  ): void {
    state.currentPhase = 0;
    const entriesBeforePhase0 = ArenaChainManager.ensureChain(state).entries.length;
    const jRes = JudgementPhase.executePhase0(state, player, events);

    if (
      jRes.waitingForRescue ||
      state.activeChain.length > 0 ||
      state.pendingReactions.length > 0
    ) {
      return;
    }

    const outcome: PendingPhase0Continuation["outcome"] = jRes.playerDied
      ? "PLAYER_DIED"
      : jRes.turnSkipped
      ? "SKIP_TURN_JAIL"
      : jRes.hasMoreJudgements
      ? "CONTINUE_PHASE_0"
      : "PROCEED_PHASE_1";

    if (
      state.arenaPacingEnabled &&
      ArenaChainManager.ensureChain(state).entries.length > entriesBeforePhase0
    ) {
      state.pendingPhase0Continuation = {
        playerId: player.id,
        outcome,
      };
      return;
    }

    this.completePhase0Continuation(state, { playerId: player.id, outcome }, events);
  }

  // Resume Phase 1 or turn skip once Phase 0 settles
  public static completePhase0Continuation(
    state: SimulationState,
    cont: PendingPhase0Continuation,
    events: DomainEvent[]
  ): void {
    const player = state.players.get(cont.playerId);
    if (!player) return;

    if (cont.outcome === "PLAYER_DIED" || player.isDead) {
      this.advanceToNextTurn(state, player.id, events);
      return;
    }

    if (cont.outcome === "CONTINUE_PHASE_0") {
      this.runPhase0Step(state, player, events);
      return;
    }

    if (cont.outcome === "SKIP_TURN_JAIL") {
      events.push({
        type: "TURN_SKIPPED",
        payload: {
          playerId: player.id,
          playerName: player.name,
          reason: "JAIL",
        },
        timestamp: Date.now(),
      });
      this.advanceToNextTurn(state, player.id, events);
      return;
    }

    this.executePhase1(state, player, events);
  }

  // Execute Phase 1 draw logic
  public static executePhase1(
    state: SimulationState,
    player: EnginePlayer,
    events: DomainEvent[]
  ): void {
    Phase1DrawResolver.executePhase1(state, player, events);
  }

  // Finalize Phase 1 post-draw triggers
  public static finalizePhase1(
    state: SimulationState,
    player: EnginePlayer,
    drawnCards: EngineCard[],
    events: DomainEvent[],
    options?: {
      skipBlackJack?: boolean;
      ranchDone?: boolean;
      deckDrawnCount?: number;
      secondCardFromDeck?: boolean;
    }
  ): void {
    finalizePhase1(state, player, drawnCards, events, options);
  }

  // Resolve interactive Phase 1 choice
  public static resolvePhase1Choice(
    state: SimulationState,
    command: PlayerCommand,
    events: DomainEvent[]
  ): CommandResult {
    return Phase1DrawResolver.resolvePhase1Choice(state, command, events);
  }

  // Advance to next eligible turn
  public static advanceToNextTurn(
    state: SimulationState,
    currentPlayerId: string,
    events: DomainEvent[]
  ): void {
    if (state.gameOver) return;

    const winCheck = WinConditionEvaluator.evaluate(state);
    if (winCheck.gameOver) {
      state.gameOver = {
        winner: winCheck.winner,
        message: winCheck.message || "",
      };
      state.matchPhase = "FINISHED";
      if (!events.some((e) => e.type === "GAME_OVER")) {
        events.push({
          type: "GAME_OVER",
          payload: {
            winner: winCheck.winner,
            message: winCheck.message,
          },
          timestamp: Date.now(),
        });
      }
      return;
    }

    state.vendettaExtraTurnUsed = false;

    const nextPlayer = SeatManager.getNextTurnPlayer(state, currentPlayerId);
    if (!nextPlayer) return;

    const sheriffPlayer = state.players.get(state.sheriffId);
    const sheriffEligible = Boolean(
      sheriffPlayer &&
        (!sheriffPlayer.isDead ||
          EventRuleRegistry.isDeadPlayerTurnEligible(state, sheriffPlayer))
    );

    let forceAdvanceRoundEvent = false;
    if (nextPlayer.id === state.sheriffId) {
      state.roundNumber += 1;
    } else if (
      sheriffPlayer &&
      !sheriffEligible &&
      this.didCrossSeat(state, currentPlayerId, nextPlayer.id, state.sheriffId)
    ) {
      state.roundNumber += 1;
      forceAdvanceRoundEvent = true;
    }

    this.startTurn(state, nextPlayer, events, forceAdvanceRoundEvent);
  }

  // Shared Phase 3 excess discard helper
  public static discardExcessPhase3Cards(
    state: SimulationState,
    player: EnginePlayer,
    targetIds: string[],
    events: DomainEvent[],
    options?: { requireExactToLimit?: boolean }
  ): CommandResult {
    return Phase3DiscardService.discardExcessPhase3Cards(
      state,
      player,
      targetIds,
      events,
      options
    );
  }

  // End turn or Phase 3
  public static endTurn(
    state: SimulationState,
    commandOrPlayer: PlayerCommand | EnginePlayer,
    events: DomainEvent[] = []
  ): CommandResult {
    const prep = Phase3DiscardService.validateAndPrepareTurnEnd(
      state,
      commandOrPlayer,
      events
    );
    if (!prep.readyToEnd) {
      return prep.result;
    }

    const { player } = prep;
    events.push({
      type: "TURN_ENDED",
      payload: { playerId: player.id, playerName: player.name },
      timestamp: Date.now(),
    });

    const endRes = EventEngine.onTurnEnd(state, player, events);
    if (endRes.pendingInteraction) {
      return { success: true, events };
    }
    if (endRes.extraTurnGranted) {
      this.startTurn(state, player, events);
    } else {
      this.advanceToNextTurn(state, player.id, events);
    }

    return { success: true, events };
  }
}
