import type { GameEngine } from "../engine/game_engine";
import type { BotRunner } from "./bot_runner";
import type { RoomTransport } from "./room_transport";

export interface TurnTimerSnapshot {
  remainingMs: number;
  durationMs: number;
  isPaused?: boolean;
}

// Coordinate arena settle and inactivity timers per room
export class MatchTimerCoordinator {
  private static readonly BOT_ACTION_TIMEOUT_MS = 20_000;
  private static readonly PLAYER_ACTION_TIMEOUT_MS = 180_000;
  private static readonly CHARACTER_SELECT_TIMEOUT_MS = 60_000;

  private inactivityTimers: Map<string, NodeJS.Timeout> = new Map();
  private inactivityDeadlines: Map<
    string,
    { deadlineAt: number; durationMs: number }
  > = new Map();
  private arenaTimers: Map<string, NodeJS.Timeout> = new Map();

  public hasInactivityTimer(roomId: string): boolean {
    return this.inactivityTimers.has(roomId);
  }

  public clearInactivityTimer(roomId: string): void {
    const existing = this.inactivityTimers.get(roomId);
    if (existing) {
      clearTimeout(existing);
      this.inactivityTimers.delete(roomId);
    }
    this.inactivityDeadlines.delete(roomId);
  }

  public clearArenaTimer(roomId: string): void {
    const existing = this.arenaTimers.get(roomId);
    if (existing) {
      clearTimeout(existing);
      this.arenaTimers.delete(roomId);
    }
  }

  public clearAllTimers(roomId: string): void {
    this.clearInactivityTimer(roomId);
    this.clearArenaTimer(roomId);
  }

  // Schedule arena settling completion timer
  public syncArenaTimer(
    roomId: string,
    engine: GameEngine,
    transport: RoomTransport | undefined,
    isPaused: boolean,
    onSettleElapsed: () => void
  ): void {
    this.clearArenaTimer(roomId);
    if (!transport || !engine.isArenaPacingEnabled()) return;

    const simState = engine.getState();
    const chain = simState.arenaChain;
    if (!chain || chain.status !== "SETTLING") return;
    if (!simState.gameOver && isPaused) return;

    const remainingMs = Math.max(0, (chain.settleUntil || 0) - Date.now());
    const timer = setTimeout(() => {
      this.arenaTimers.delete(roomId);
      onSettleElapsed();
    }, remainingMs);
    timer.unref?.();
    this.arenaTimers.set(roomId, timer);
  }

  // Schedule room inactivity fallback timer
  public refreshInactivityTimer(
    roomId: string,
    engine: GameEngine,
    transport: RoomTransport | undefined,
    botRunner: BotRunner | undefined,
    isPaused: boolean,
    onTimeoutElapsed: () => void
  ): void {
    this.clearInactivityTimer(roomId);
    if (!transport) return;

    const simState = engine.getState();
    if (simState.gameOver || simState.matchPhase === "FINISHED") return;
    if (
      simState.arenaChain?.status === "SETTLING" ||
      simState.pendingPhase0Continuation
    ) {
      return;
    }
    if (isPaused) return;

    const now = Date.now();
    const stepLockMs =
      simState.arenaChain?.status === "ACTIVE_CHAIN" &&
      (simState.arenaChain.stepLockUntil || 0) > now
        ? (simState.arenaChain.stepLockUntil || 0) - now
        : 0;
    const durationMs = this.getInactivityDurationMs(engine, botRunner);
    const totalWaitMs = durationMs + stepLockMs;

    this.inactivityDeadlines.set(roomId, {
      deadlineAt: now + totalWaitMs,
      durationMs,
    });

    const timer = setTimeout(() => {
      this.inactivityTimers.delete(roomId);
      onTimeoutElapsed();
    }, totalWaitMs);
    timer.unref?.();
    this.inactivityTimers.set(roomId, timer);
  }

  // Compute remaining turn timer snapshot for clients
  public getTurnTimerSnapshot(
    roomId: string,
    engine: GameEngine,
    botRunner: BotRunner | undefined,
    isPaused: boolean
  ): TurnTimerSnapshot | null {
    const simState = engine.getState();
    if (simState.gameOver || simState.matchPhase !== "PLAYING") {
      return null;
    }
    const entry = this.inactivityDeadlines.get(roomId);
    if (!entry) {
      const fallbackDurationMs = this.getInactivityDurationMs(engine, botRunner);
      return {
        remainingMs: fallbackDurationMs,
        durationMs: fallbackDurationMs,
        isPaused: isPaused || simState.arenaChain?.status === "SETTLING",
      };
    }
    const remainingMs = Math.max(
      0,
      Math.min(entry.durationMs, entry.deadlineAt - Date.now())
    );
    return {
      remainingMs,
      durationMs: entry.durationMs,
      isPaused: isPaused || simState.arenaChain?.status === "SETTLING",
    };
  }

  // Identify expected actors for timeout sizing
  private getExpectedActorIds(engine: GameEngine): string[] {
    const simState = engine.getState();
    if (simState.gameOver || simState.matchPhase === "FINISHED") return [];

    if (simState.matchPhase === "CHARACTER_SELECT") {
      return Array.from(simState.pendingCharacterSelect.values())
        .filter((entry) => !entry.selectedCharacterIds?.length)
        .map((entry) => entry.playerId);
    }

    const head = simState.activeChain[0];
    if (head) {
      if (head.type === "BRAWL_CARD_PICK") return [head.actorPlayerId];
      if (head.type === "LUCKY_DUKE_PICK") return [head.playerId];
      if (head.type === "EL_GRINGO_PICK") return [head.victimId];
      if ("storePool" in head && Array.isArray(head.storePool)) {
        const pickerId = head.draftOrder?.[head.currentPickerIndex];
        return pickerId ? [pickerId] : [];
      }
    }

    const liveReaction = simState.pendingReactions.find((reaction) => {
      const target = simState.players.get(reaction.targetPlayerId);
      return Boolean(target && !target.isDead);
    });
    if (liveReaction) return [liveReaction.targetPlayerId];

    if (simState.pendingTurnStartChoice) {
      return [simState.pendingTurnStartChoice.playerId];
    }
    if (simState.pendingPhase1Choice) {
      return [simState.pendingPhase1Choice.playerId];
    }
    if (simState.turnPlayerId) return [simState.turnPlayerId];
    return [];
  }

  private getInactivityDurationMs(
    engine: GameEngine,
    botRunner: BotRunner | undefined
  ): number {
    const simState = engine.getState();
    if (simState.matchPhase === "CHARACTER_SELECT") {
      return MatchTimerCoordinator.CHARACTER_SELECT_TIMEOUT_MS;
    }

    if (!botRunner?.hasBots()) {
      return MatchTimerCoordinator.PLAYER_ACTION_TIMEOUT_MS;
    }

    const expectedActors = this.getExpectedActorIds(engine);
    const awaitingBotsOnly =
      expectedActors.length > 0 &&
      expectedActors.every((actorId) => botRunner.isBot(actorId));

    return awaitingBotsOnly
      ? MatchTimerCoordinator.BOT_ACTION_TIMEOUT_MS
      : MatchTimerCoordinator.PLAYER_ACTION_TIMEOUT_MS;
  }
}
