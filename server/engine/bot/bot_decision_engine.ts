import { DomainEvent, PlayerCommand } from "../types/actions";
import { SanitizedGameState, SanitizedPlayerState } from "../state/fog_of_war";
import { BotBeliefTracker } from "./bot_belief_tracker";
import { solvePhase3Discard } from "./bot_forced_fallback";
import { planNormalPhase2Action } from "./bot_normal_planner";
import {
  solveCharacterSelect,
  solvePhase1Choice,
  solveTurnStartChoice,
} from "./bot_phase1_turn_solver";
import { solveActiveChain, solveReaction } from "./bot_reaction_solver";
import { planHardPhase2Sequence } from "./bot_sequence_planner";
import {
  buildCommandSignature,
  getAlivePlayers,
  getPlayerById,
} from "./bot_state_utils";
import {
  BotDecisionContext,
  BotDecisionTrace,
  BotDifficulty,
  BotSequenceTrace,
  BotTurnMemory,
} from "./bot_types";

export interface BotCommandWithTrace {
  command: PlayerCommand | null;
  trace: BotDecisionTrace | null;
}

export class BotDecisionEngine {
  public readonly botId: string;
  public readonly difficulty: BotDifficulty;
  private readonly beliefTracker: BotBeliefTracker;
  private readonly turnMemory: BotTurnMemory;
  private lastTrace: BotDecisionTrace | null = null;

  constructor(botId: string, difficulty: BotDifficulty = "hard") {
    this.botId = botId;
    this.difficulty = difficulty;
    this.beliefTracker = new BotBeliefTracker();
    this.turnMemory = {
      turnKey: "",
      lastStateSeq: -1,
      actionsTaken: 0,
      docHolydayUsed: 0,
      joseDelgadoUsed: 0,
      rejectedSignatures: new Set<string>(),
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
    this.lastTrace = null;
  }

  // Feed public events filtered for this bot
  public observe(events: DomainEvent[], snapshot: SanitizedGameState): void {
    this.syncTurnMemory(snapshot);
    this.beliefTracker.syncWithSnapshot(snapshot, this.botId);

    for (const ev of events) {
      if (ev.type === "ACTIVE_SKILL_USED" && ev.payload?.playerId === this.botId) {
        const skill = String(ev.payload?.skill || "");
        if (skill === "DOC_HOLYDAY_BANG" || skill === "Doc Holyday") {
          this.turnMemory.docHolydayUsed += 1;
        }
        if (skill === "JOSE_DELGADO_DRAW" || skill === "Jose Delgado") {
          this.turnMemory.joseDelgadoUsed += 1;
        }
      }
      if (ev.type === "DOC_HOLYDAY_BANG" && ev.payload?.playerId === this.botId) {
        this.turnMemory.docHolydayUsed += 1;
      }
    }

    if (events.length > 0) {
      this.beliefTracker.observeEvents(events, snapshot, this.botId);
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
  public getBeliefSnapshot(): Map<string, { deputy: number; outlaw: number; renegade: number }> {
    return new Map(this.beliefTracker.getBeliefMap());
  }

  // Expose latest decision trace
  public getLastTrace(): BotDecisionTrace | null {
    return this.lastTrace;
  }

  // Decide command and emit structured trace
  public decideNextCommandWithTrace(snapshot: SanitizedGameState): BotCommandWithTrace {
    if (snapshot.gameOver || snapshot.matchPhase === "FINISHED") {
      return { command: null, trace: null };
    }

    const t0 = performance.now();
    this.syncTurnMemory(snapshot);
    this.beliefTracker.syncWithSnapshot(snapshot, this.botId);

    if (snapshot.matchPhase === "CHARACTER_SELECT") {
      const cmd = solveCharacterSelect(snapshot, this.botId);
      if (!cmd) return { command: null, trace: null };
      return this.wrapTrace(snapshot, "CHARACTER_SELECT", cmd, "character_select", t0, 0);
    }

    const me = getPlayerById(snapshot, this.botId);
    if (!me || me.isDead) return { command: null, trace: null };

    const ctx = this.buildContext(snapshot, me);

    const hasAnyActiveChain = Boolean(
      snapshot.pendingLuckyDukePick ||
        snapshot.pendingElGringoPick ||
        snapshot.pendingBrawlPick ||
        snapshot.generalStore
    );
    if (hasAnyActiveChain) {
      const cmd = solveActiveChain(ctx);
      if (!cmd) return { command: null, trace: null };
      return this.wrapTrace(snapshot, "ACTIVE_CHAIN", cmd, "active_chain", t0, 0);
    }

    if (snapshot.pendingReactionTargets.length > 0 || snapshot.myPendingReaction) {
      const cmd = solveReaction(ctx);
      if (!cmd) return { command: null, trace: null };
      return this.wrapTrace(snapshot, "REACTION", cmd, "reaction", t0, 0);
    }

    if (snapshot.pendingTurnStartChoice) {
      const cmd = solveTurnStartChoice(ctx);
      if (!cmd) return { command: null, trace: null };
      return this.wrapTrace(snapshot, "TURN_START", cmd, "turn_start_choice", t0, 0);
    }

    if (snapshot.pendingPhase1Choice) {
      const cmd = solvePhase1Choice(ctx);
      if (!cmd) return { command: null, trace: null };
      return this.wrapTrace(snapshot, "PHASE_1", cmd, "phase1_choice", t0, 0);
    }

    if (snapshot.turnPlayerId !== this.botId) {
      return { command: null, trace: null };
    }

    if (snapshot.currentPhase === 3) {
      const cmd = solvePhase3Discard(ctx);
      return this.wrapTrace(snapshot, "PHASE_3", cmd, "phase3_discard", t0, 0);
    }

    if (snapshot.currentPhase === 2) {
      if (this.difficulty === "normal") {
        const res = planNormalPhase2Action(ctx);
        if (res.command.type !== "END_TURN") {
          this.turnMemory.actionsTaken += 1;
        }
        const normalTop: BotSequenceTrace[] = res.candidates.slice(0, 5).map((c) => ({
          steps: [{ command: c.command, label: c.reason, stepScore: c.score }],
          stepScoreSum: c.score,
          terminalDelta: 0,
          totalScore: c.score,
        }));
        return this.wrapTrace(snapshot, "PHASE_2_NORMAL", res.command, res.reason, t0, 0, normalTop);
      }

      const res = planHardPhase2Sequence(ctx);
      if (res.command.type !== "END_TURN") {
        this.turnMemory.actionsTaken += 1;
      }
      return this.wrapTrace(
        snapshot,
        "PHASE_2_HARD",
        res.command,
        res.reason,
        t0,
        res.baselineEndTurnScore,
        res.topSequences
      );
    }

    return { command: null, trace: null };
  }

  // Produce next legal command for this bot or null if idle
  public decideNextCommand(snapshot: SanitizedGameState): PlayerCommand | null {
    return this.decideNextCommandWithTrace(snapshot).command;
  }

  // Identify player IDs currently expected to act
  public static getExpectedActorIds(snapshot: SanitizedGameState): string[] {
    if (snapshot.gameOver || snapshot.matchPhase === "FINISHED") return [];

    if (snapshot.matchPhase === "CHARACTER_SELECT") {
      const submitted = new Set(snapshot.pendingCharacterSelect?.submittedPlayerIds || []);
      return snapshot.players
        .filter((p) => !submitted.has(p.id))
        .map((p) => p.id);
    }

    if (snapshot.pendingLuckyDukePick) return [snapshot.pendingLuckyDukePick.playerId];
    if (snapshot.pendingElGringoPick) return [snapshot.pendingElGringoPick.victimId];
    if (snapshot.pendingBrawlPick) return [snapshot.pendingBrawlPick.actorPlayerId];
    if (snapshot.generalStore?.currentPickerId) return [snapshot.generalStore.currentPickerId];

    if (snapshot.pendingReactionTargets.length > 0) {
      return [snapshot.pendingReactionTargets[0].targetPlayerId];
    }

    if (snapshot.pendingTurnStartChoice) return [snapshot.pendingTurnStartChoice.playerId];
    if (snapshot.pendingPhase1Choice) return [snapshot.pendingPhase1Choice.playerId];

    if (snapshot.turnPlayerId) return [snapshot.turnPlayerId];
    return [];
  }

  private wrapTrace(
    snapshot: SanitizedGameState,
    phase: string,
    command: PlayerCommand,
    reason: string,
    t0: number,
    baselineEndTurnScore: number,
    topSequences: BotSequenceTrace[] = []
  ): BotCommandWithTrace {
    const trace: BotDecisionTrace = {
      botId: this.botId,
      difficulty: this.difficulty,
      stateSeq: snapshot.stateSeq,
      phase,
      computeTimeMs: Math.max(0, performance.now() - t0),
      baselineEndTurnScore,
      chosenCommand: command,
      reason,
      beliefs: this.beliefTracker.getBeliefRecord(),
      topSequences,
    };
    this.lastTrace = trace;
    return { command, trace };
  }

  private syncTurnMemory(snapshot: SanitizedGameState): void {
    const key = `${snapshot.roundNumber}:${snapshot.turnPlayerId}`;
    if (this.turnMemory.turnKey !== key) {
      this.turnMemory.turnKey = key;
      this.turnMemory.actionsTaken = 0;
      this.turnMemory.docHolydayUsed = 0;
      this.turnMemory.joseDelgadoUsed = 0;
      this.turnMemory.rejectedSignatures.clear();
    }
    if (this.turnMemory.lastStateSeq !== snapshot.stateSeq) {
      this.turnMemory.lastStateSeq = snapshot.stateSeq;
      this.turnMemory.rejectedSignatures.clear();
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
      myRole: snapshot.myState?.role ?? (me.role !== "UNKNOWN" ? me.role : "outlaw"),
      hand: snapshot.myState?.handCards ?? me.handCards ?? [],
      alivePlayers: getAlivePlayers(snapshot, true),
      beliefs: this.beliefTracker.getBeliefMap(),
      swingScores: this.beliefTracker.getSwingScores(),
      turnMemory: this.turnMemory,
      preferredPeyoteColor: this.beliefTracker.getPreferredPeyoteColor(snapshot),
      heartProbability: this.beliefTracker.getHeartProbability(snapshot),
    };
  }
}
