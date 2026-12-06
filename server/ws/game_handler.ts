import crypto from "crypto";
import { WebSocket } from "ws";
import { GameEngine, SerializedEngineState } from "../engine/game_engine";
import { HpRuleType } from "../engine/types/state";
import { PlayerCommand, DomainEvent } from "../engine/types/actions";
import { SessionRepository } from "../db/session_repository";
import { isDatabaseUnlocked } from "../db/database";
import { LobbyPlayer, GameSettings } from "./protocol";
import type { RoomTransport } from "./room_transport";
import { ExpansionManifestRegistry } from "../engine/expansions/expansion_manifest";
import {
  StoredLogEntry,
  formatEventToLog,
  getLogsForPlayer,
  getStructuredLogsForPlayer,
} from "./combat_log_formatter";
import { buildTableState } from "./table_state_presenter";
import { SetupDealer } from "../engine/deck/setup_dealer";
import { BotRunner } from "./bot_runner";
import { InactivityTimeoutService } from "./inactivity_timeout_service";
import { MatchPersistenceService } from "./match_persistence_service";
import { sendSocketJson } from "./ws_utils";

export class GameSessionManager {
  private static instance: GameSessionManager;
  private static readonly BOT_ACTION_TIMEOUT_MS = 20_000;
  private static readonly PLAYER_ACTION_TIMEOUT_MS = 180_000;
  private static readonly CHARACTER_SELECT_TIMEOUT_MS = 60_000;
  private static readonly MAX_RESTORED_EVENTS = 100;

  private engines: Map<string, GameEngine> = new Map();
  private combatLogs: Map<string, StoredLogEntry[]> = new Map();
  private matchEventSeqs: Map<string, number> = new Map();
  private matchIds: Map<string, string> = new Map();
  private inactivityTimers: Map<string, NodeJS.Timeout> = new Map();
  private inactivityDeadlines: Map<string, { deadlineAt: number; durationMs: number }> = new Map();
  private arenaTimers: Map<string, NodeJS.Timeout> = new Map();
  private botRunners: Map<string, BotRunner> = new Map();
  private recentPlayerCharacters: Map<string, string[]> = new Map();
  private roomCharacterShoes: Map<string, string[]> = new Map();

  public static getInstance(): GameSessionManager {
    if (!GameSessionManager.instance) {
      GameSessionManager.instance = new GameSessionManager();
    }
    return GameSessionManager.instance;
  }

  public hasActiveSession(roomId: string): boolean {
    return this.engines.has(roomId);
  }

  public getSession(roomId: string): GameEngine | undefined {
    return this.engines.get(roomId);
  }

  // Clear cached character shoe on expansion change
  public clearRoomCharacterShoe(roomId: string): void {
    this.roomCharacterShoes.delete(roomId);
  }

  // Clear room inactivity timer
  private clearInactivityTimer(roomId: string): void {
    const existing = this.inactivityTimers.get(roomId);
    if (existing) {
      clearTimeout(existing);
      this.inactivityTimers.delete(roomId);
    }
    this.inactivityDeadlines.delete(roomId);
  }

  // Track dealt character candidates per player
  private recordRecentPlayerCharacters(
    playerId: string,
    dealtIds: string[],
    poolSize: number
  ): void {
    if (dealtIds.length === 0) return;
    const prev = this.recentPlayerCharacters.get(playerId) || [];
    const seen = new Set(prev);
    const merged = [...prev];
    for (const id of dealtIds) {
      if (!seen.has(id)) {
        seen.add(id);
        merged.push(id);
      }
    }

    const maxHistory = Math.max(
      dealtIds.length,
      Math.min(poolSize - dealtIds.length, dealtIds.length * 2)
    );
    this.recentPlayerCharacters.set(playerId, merged.slice(-maxHistory));
  }

  // Stop and remove room bot runner
  private clearBotRunner(roomId: string): void {
    const existing = this.botRunners.get(roomId);
    if (existing) {
      existing.stop();
      this.botRunners.delete(roomId);
    }
  }

  // Synchronize bot scheduler with current state
  private syncBotRunner(
    roomId: string,
    engine: GameEngine,
    transport?: RoomTransport,
    forceReschedule = true
  ): void {
    const runner = this.botRunners.get(roomId);
    if (!runner || !runner.hasBots() || !transport) return;

    const simState = engine.getState();
    if (
      simState.gameOver ||
      simState.matchPhase === "FINISHED" ||
      this.isMatchPaused(engine, transport)
    ) {
      runner.stop();
      return;
    }

    if (!forceReschedule && runner.isScheduled()) {
      return;
    }

    runner.scheduleNextStep(
      engine,
      () => this.isMatchPaused(engine, transport),
      (botId, cmd) => this.handleBotCommand(roomId, botId, cmd, transport)
    );
  }

  // Execute bot command through session pipeline
  private handleBotCommand(
    roomId: string,
    botId: string,
    command: PlayerCommand,
    transport: RoomTransport
  ): boolean {
    const engine = this.engines.get(roomId);
    if (!engine) return false;
    if (this.isMatchPaused(engine, transport)) return false;

    const normalizedCommand: PlayerCommand = {
      ...command,
      playerId: botId,
      commandId: command.commandId || crypto.randomUUID(),
    };
    const result = engine.handleCommand(normalizedCommand);
    if (!result.success) return false;

    this.clearInactivityTimer(roomId);
    const events = result.events || [];
    this.persistEventsAndState(roomId, events, engine);
    if (events.length > 0) {
      this.emitDomainEvents(roomId, events, engine, transport);
    }
    this.broadcastGameSnapshot(roomId, engine, transport);
    return true;
  }

  // Clear room arena settle timer
  private clearArenaTimer(roomId: string): void {
    const existing = this.arenaTimers.get(roomId);
    if (existing) {
      clearTimeout(existing);
      this.arenaTimers.delete(roomId);
    }
  }

  // Synchronize arena settle timer
  private syncArenaTimer(
    roomId: string,
    engine: GameEngine,
    transport?: RoomTransport
  ): void {
    this.clearArenaTimer(roomId);
    if (!transport || !engine.isArenaPacingEnabled()) return;

    const simState = engine.getState();
    const chain = simState.arenaChain;
    if (!chain || chain.status !== "SETTLING") {
      return;
    }

    if (!simState.gameOver && this.isMatchPaused(engine, transport)) {
      return;
    }

    const remainingMs = Math.max(0, (chain.settleUntil || 0) - Date.now());
    const timer = setTimeout(() => {
      this.arenaTimers.delete(roomId);
      if (this.engines.get(roomId) !== engine) return;
      const currentState = engine.getState();
      if (!currentState.gameOver && this.isMatchPaused(engine, transport)) {
        return;
      }
      const cleared = engine.completeArenaSettling();
      if (cleared.changed) {
        const events = cleared.events || [];
        this.persistEventsAndState(roomId, events, engine);
        if (events.length > 0) {
          this.emitDomainEvents(roomId, events, engine, transport);
        }
        this.broadcastGameSnapshot(roomId, engine, transport);
      }
    }, remainingMs);
    timer.unref?.();
    this.arenaTimers.set(roomId, timer);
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

    if (simState.pendingTurnStartChoice) return [simState.pendingTurnStartChoice.playerId];
    if (simState.pendingPhase1Choice) return [simState.pendingPhase1Choice.playerId];
    if (simState.turnPlayerId) return [simState.turnPlayerId];
    return [];
  }

  // Select bot vs player timeout duration
  private getInactivityDurationMs(roomId: string, engine: GameEngine): number {
    const simState = engine.getState();
    if (simState.matchPhase === "CHARACTER_SELECT") {
      return GameSessionManager.CHARACTER_SELECT_TIMEOUT_MS;
    }

    const botRunner = this.botRunners.get(roomId);
    if (!botRunner?.hasBots()) {
      return GameSessionManager.PLAYER_ACTION_TIMEOUT_MS;
    }

    const expectedActors = this.getExpectedActorIds(engine);
    const awaitingBotsOnly =
      expectedActors.length > 0 &&
      expectedActors.every((actorId) => botRunner.isBot(actorId));

    return awaitingBotsOnly
      ? GameSessionManager.BOT_ACTION_TIMEOUT_MS
      : GameSessionManager.PLAYER_ACTION_TIMEOUT_MS;
  }

  // Schedule room inactivity timer when active
  private refreshInactivityTimer(
    roomId: string,
    engine: GameEngine,
    transport?: RoomTransport
  ): void {
    this.clearInactivityTimer(roomId);
    if (!transport) return;

    const simState = engine.getState();
    if (simState.gameOver || simState.matchPhase === "FINISHED") {
      return;
    }
    if (simState.arenaChain?.status === "SETTLING" || simState.pendingPhase0Continuation) {
      return;
    }
    if (this.isMatchPaused(engine, transport)) {
      return;
    }

    const now = Date.now();
    const stepLockMs =
      simState.arenaChain?.status === "ACTIVE_CHAIN" &&
      (simState.arenaChain.stepLockUntil || 0) > now
        ? (simState.arenaChain.stepLockUntil || 0) - now
        : 0;
    const durationMs = this.getInactivityDurationMs(roomId, engine);
    const totalWaitMs = durationMs + stepLockMs;

    this.inactivityDeadlines.set(roomId, {
      deadlineAt: now + totalWaitMs,
      durationMs,
    });

    const timer = setTimeout(() => {
      this.handleInactivityTimeout(roomId, engine, transport);
    }, totalWaitMs);
    timer.unref?.();
    this.inactivityTimers.set(roomId, timer);
  }

  // Compute remaining turn timer for client
  private getTurnTimerSnapshot(
    roomId: string,
    engine: GameEngine,
    transport: RoomTransport
  ): { remainingMs: number; durationMs: number; isPaused?: boolean } | null {
    const simState = engine.getState();
    if (simState.gameOver || simState.matchPhase !== "PLAYING") {
      return null;
    }
    const paused = this.isMatchPaused(engine, transport);
    const entry = this.inactivityDeadlines.get(roomId);
    if (!entry) {
      const fallbackDurationMs = this.getInactivityDurationMs(roomId, engine);
      return {
        remainingMs: fallbackDurationMs,
        durationMs: fallbackDurationMs,
        isPaused: paused || simState.arenaChain?.status === "SETTLING",
      };
    }
    const remainingMs = Math.max(
      0,
      Math.min(entry.durationMs, entry.deadlineAt - Date.now())
    );
    return {
      remainingMs,
      durationMs: entry.durationMs,
      isPaused: paused || simState.arenaChain?.status === "SETTLING",
    };
  }

  // Auto-resolve idle prompt on timeout
  private handleInactivityTimeout(
    roomId: string,
    engine: GameEngine,
    transport: RoomTransport
  ): void {
    this.inactivityTimers.delete(roomId);
    if (this.engines.get(roomId) !== engine) return;

    const simState = engine.getState();
    if (simState.gameOver || simState.matchPhase === "FINISHED") return;
    if (this.isMatchPaused(engine, transport)) return;
    if (simState.arenaChain?.status === "SETTLING") {
      this.syncArenaTimer(roomId, engine, transport);
      return;
    }

    const { mutated, events } = InactivityTimeoutService.executeFallbackStep(engine);
    if (mutated) {
      this.persistEventsAndState(roomId, events, engine);
      if (events.length > 0) {
        this.emitDomainEvents(roomId, events, engine, transport);
      }
      this.broadcastGameSnapshot(roomId, engine, transport);
    }
  }

  public endSession(roomId: string): void {
    this.clearInactivityTimer(roomId);
    this.clearArenaTimer(roomId);
    this.clearBotRunner(roomId);
    this.engines.delete(roomId);
    this.combatLogs.delete(roomId);
    this.matchEventSeqs.delete(roomId);
    this.matchIds.delete(roomId);
    try {
      SessionRepository.getInstance().deleteMatchData(roomId);
    } catch (err) {
      console.error("[GameSessionManager] Failed to clean up session:", err);
    }
  }

  // Restore saved match from runtime DB
  public restoreSessionFromDb(
    roomId: string,
    transport?: RoomTransport
  ): GameEngine | null {
    if (!isDatabaseUnlocked()) return null;
    if (this.engines.has(roomId)) {
      const existing = this.engines.get(roomId) || null;
      if (existing && transport) {
        this.syncArenaTimer(roomId, existing, transport);
        this.refreshInactivityTimer(roomId, existing, transport);
        this.syncBotRunner(roomId, existing, transport, false);
      }
      return existing;
    }

    const repo = SessionRepository.getInstance();
    const saved = repo.getGameState(roomId) as SerializedEngineState | null;
    if (!saved || !saved.roomId) return null;

    const catalogData = MatchPersistenceService.loadCatalogData();
    if (!catalogData) return null;

    const engine = GameEngine.restoreState(
      saved,
      catalogData.engineCards,
      catalogData.engineEvents,
      {
        defaultEnableCharacterSelect: true,
        defaultEnable3PlayerVariant: saved.is3PlayerVariant,
        expansions: saved.expansions,
        enableArenaPacing: true,
      }
    );

    this.engines.set(roomId, engine);
    if (!this.matchIds.has(roomId)) {
      this.matchIds.set(roomId, crypto.randomUUID());
    }

    const recentEvents = MatchPersistenceService.loadRecentMatchEvents(
      roomId,
      GameSessionManager.MAX_RESTORED_EVENTS
    );
    const { maxSeq, restoredLogs, restoredEvents } =
      MatchPersistenceService.hydrateRestoredEvents(
        recentEvents,
        engine.getState().players,
        GameSessionManager.MAX_RESTORED_EVENTS
      );

    this.matchEventSeqs.set(roomId, maxSeq);
    this.combatLogs.set(roomId, restoredLogs);

    if (transport) {
      this.clearBotRunner(roomId);
      const botIds = transport
        .getBotIds()
        .filter((id) => engine.getState().players.has(id));
      if (botIds.length > 0) {
        const runner = new BotRunner(botIds);
        this.botRunners.set(roomId, runner);
        runner.observeEvents(restoredEvents, engine);
      }
      this.syncArenaTimer(roomId, engine, transport);
      this.refreshInactivityTimer(roomId, engine, transport);
      this.syncBotRunner(roomId, engine, transport);
    }

    return engine;
  }

  // Check if any living player offline
  public isMatchPaused(engine: GameEngine, transport?: RoomTransport): boolean {
    if (!transport) return false;
    const simState = engine.getState();
    if (simState.gameOver || simState.matchPhase === "FINISHED") {
      return false;
    }
    for (const player of simState.players.values()) {
      if (
        (!player.isDead || player.isGhost) &&
        !transport.isPlayerOnline(player.id)
      ) {
        return true;
      }
    }
    return false;
  }

  // Persist event batch and snapshot atomically
  private persistEventsAndState(
    roomId: string,
    events: DomainEvent[],
    engine: GameEngine
  ): void {
    const startSeq = this.matchEventSeqs.get(roomId) || 0;
    const nextSeq = MatchPersistenceService.persistEventsAndState(
      roomId,
      startSeq,
      events,
      engine
    );
    this.matchEventSeqs.set(roomId, nextSeq);
  }

  // Initialize and start game session
  public startGame(
    roomId: string,
    players: LobbyPlayer[],
    settings: GameSettings,
    transport: RoomTransport
  ): { success: boolean; message?: string } {
    const catalogData = MatchPersistenceService.loadCatalogData();
    if (!catalogData) {
      return {
        success: false,
        message: isDatabaseUnlocked()
          ? "No cards loaded in catalog database."
          : "Catalog database is locked. Please unlock it first.",
      };
    }

    const { engineCards, allCharacters, engineEvents } = catalogData;
    const expansions = ExpansionManifestRegistry.sanitizeRoomExpansions(
      settings.expansions
    );
    const is3PVariant = players.length === 3;
    const playerList = players.map((p) => ({ id: p.id, name: p.name }));
    const filteredChars = SetupDealer.filterByExpansions(allCharacters, expansions);
    const requiredPerPlayer = settings.dualCharacterEnabled ? 2 : 1;
    const activeChars =
      filteredChars.length >= players.length * requiredPerPlayer
        ? filteredChars
        : allCharacters;
    const activeCharIds = new Set(activeChars.map((c) => c.id));
    const currentShoe = (this.roomCharacterShoes.get(roomId) || []).filter((id) =>
      activeCharIds.has(id)
    );
    const remainingIds = new Set(
      currentShoe.length > 0 ? currentShoe : activeChars.map((c) => c.id)
    );
    const recentByPlayer = new Map<string, Set<string>>();
    for (const p of players) {
      const history = this.recentPlayerCharacters.get(p.id);
      if (history?.length) {
        recentByPlayer.set(p.id, new Set(history));
      }
    }

    try {
      const engine = new GameEngine(roomId, engineCards, engineEvents, {
        defaultEnableCharacterSelect: true,
        defaultEnable3PlayerVariant: is3PVariant,
        expansions,
        enableArenaPacing: true,
      });

      const matchResult = engine.startMatch(
        playerList,
        activeChars,
        settings.dualCharacterEnabled,
        settings.dualCharacterHpRule as HpRuleType,
        {
          enableCharacterSelect: true,
          expansions,
          enable3PlayerVariant: is3PVariant,
          shuffleSeats: true,
          recentCharacterIdsByPlayer: recentByPlayer,
          remainingCharacterIds: remainingIds,
        }
      );

      const simState = engine.getState();
      const dealtThisMatch = new Set<string>();
      for (const p of players) {
        const dealt =
          simState.pendingCharacterSelect.get(p.id)?.candidates.map((c) => c.id) ||
          simState.players.get(p.id)?.characters.map((c) => c.id) ||
          [];
        for (const cid of dealt) dealtThisMatch.add(cid);
        this.recordRecentPlayerCharacters(p.id, dealt, activeChars.length);
      }
      let nextShoe = Array.from(remainingIds).filter((id) => !dealtThisMatch.has(id));
      if (nextShoe.length === 0) {
        nextShoe = activeChars
          .map((c) => c.id)
          .filter((id) => !dealtThisMatch.has(id));
      }
      this.roomCharacterShoes.set(roomId, nextShoe);

      this.clearInactivityTimer(roomId);
      this.clearArenaTimer(roomId);
      this.clearBotRunner(roomId);
      const nextMatchId = crypto.randomUUID();
      const initialEvents = matchResult.events || [];
      const seq = MatchPersistenceService.initializeMatchPersistence(
        roomId,
        initialEvents,
        engine
      );

      this.engines.set(roomId, engine);
      const botIds = players.filter((p) => p.isBot).map((p) => p.id);
      if (botIds.length > 0) {
        this.botRunners.set(roomId, new BotRunner(botIds));
      }
      this.matchIds.set(roomId, nextMatchId);
      this.matchEventSeqs.set(roomId, seq);
      this.combatLogs.set(roomId, [
        {
          publicText:
            "---------- Match initialized. Waiting for character selection. ----------",
        },
      ]);

      if (initialEvents.length > 0) {
        this.emitDomainEvents(roomId, initialEvents, engine, transport);
      }
      this.broadcastGameSnapshot(roomId, engine, transport);

      return { success: true };
    } catch (err: unknown) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : "Failed to start match in GameEngine.";
      return {
        success: false,
        message,
      };
    }
  }

  // Handle normalized client game command
  public handlePlayerCommand(
    playerId: string,
    command: PlayerCommand,
    roomId: string,
    ws: WebSocket,
    transport: RoomTransport
  ): void {
    const engine = this.engines.get(roomId);
    if (!engine) {
      sendSocketJson(ws, "ERROR", {
        message: "No active game session found for this room.",
      });
      return;
    }

    if (this.isMatchPaused(engine, transport)) {
      sendSocketJson(ws, "ERROR", {
        message:
          "Match is paused while waiting for a disconnected player to reconnect.",
      });
      return;
    }

    const rawCmd: Partial<PlayerCommand> & Record<string, unknown> =
      command && typeof command === "object"
        ? (command as Partial<PlayerCommand> & Record<string, unknown>)
        : {};
    const nestedPayload: Record<string, unknown> =
      rawCmd.payload && typeof rawCmd.payload === "object"
        ? (rawCmd.payload as Record<string, unknown>)
        : rawCmd;

    const resolvedCardId =
      typeof rawCmd.cardId === "string"
        ? rawCmd.cardId
        : typeof nestedPayload.cardId === "string"
        ? nestedPayload.cardId
        : undefined;
    const resolvedGreenCardId =
      typeof rawCmd.greenCardId === "string"
        ? rawCmd.greenCardId
        : typeof nestedPayload.greenCardId === "string"
        ? nestedPayload.greenCardId
        : rawCmd.type === "ACTIVATE_GREEN_CARD"
        ? resolvedCardId
        : undefined;

    const normalizedCommand: PlayerCommand = {
      ...(nestedPayload as Partial<PlayerCommand>),
      ...(rawCmd as Partial<PlayerCommand>),
      type: (rawCmd.type ?? "PLAY_CARD") as PlayerCommand["type"],
      playerId,
      commandId:
        typeof rawCmd.commandId === "string"
          ? rawCmd.commandId
          : typeof nestedPayload.commandId === "string"
          ? nestedPayload.commandId
          : undefined,
      expectedStateSeq:
        typeof rawCmd.expectedStateSeq === "number"
          ? rawCmd.expectedStateSeq
          : typeof nestedPayload.expectedStateSeq === "number"
          ? nestedPayload.expectedStateSeq
          : undefined,
      greenCardId: resolvedGreenCardId,
      payload: nestedPayload,
    };

    const result = engine.handleCommand(normalizedCommand);

    if (!result.success) {
      sendSocketJson(ws, "ERROR", { message: result.message || "Action failed." });
      if (
        normalizedCommand.expectedStateSeq !== undefined &&
        normalizedCommand.expectedStateSeq !== engine.getState().stateSeq
      ) {
        this.sendPlayerSnapshot(engine, playerId, roomId, transport);
      }
      return;
    }

    this.clearInactivityTimer(roomId);

    sendSocketJson(ws, "GAME_ACTION_SUCCESS", {
      action: normalizedCommand.type,
      stateSeq: engine.getState().stateSeq,
      ...(result.deduplicated ? { deduplicated: true } : {}),
    });

    if (result.deduplicated) {
      this.sendPlayerSnapshot(engine, playerId, roomId, transport);
      return;
    }

    const events = result.events || [];
    this.persistEventsAndState(roomId, events, engine);
    if (events.length > 0) {
      this.emitDomainEvents(roomId, events, engine, transport);
    }
    this.broadcastGameSnapshot(roomId, engine, transport);
  }

  // Emit TABLE_STATE strictly to participant
  private emitPlayerSnapshot(
    engine: GameEngine,
    playerId: string,
    roomId: string,
    transport: RoomTransport
  ): void {
    const botRunner = this.botRunners.get(roomId);
    if (botRunner?.isBot(playerId)) return;
    if (!engine.getState().players.has(playerId)) return;

    const snapshot = engine.getFilteredSnapshot(playerId);
    const roomLogs = this.combatLogs.get(roomId) || [];
    const logs = getLogsForPlayer(roomLogs, playerId, 100);
    const structuredLogs = getStructuredLogsForPlayer(roomLogs, playerId, 100);
    const turnTimer = this.getTurnTimerSnapshot(roomId, engine, transport);
    const tableState = buildTableState(
      snapshot,
      playerId,
      engine,
      logs,
      this.isMatchPaused(engine, transport),
      (pId) => transport.isPlayerOnline(pId),
      this.matchIds.get(roomId),
      transport.getHostId(),
      structuredLogs,
      (pId) => botRunner?.isBot(pId) ?? false,
      turnTimer
    );

    transport.sendToPlayer(playerId, "TABLE_STATE", tableState);
  }

  // Send private snapshot to player
  public sendPlayerSnapshot(
    engine: GameEngine,
    playerId: string,
    roomId: string,
    transport: RoomTransport
  ): void {
    this.syncArenaTimer(roomId, engine, transport);
    if (!this.inactivityTimers.has(roomId)) {
      this.refreshInactivityTimer(roomId, engine, transport);
    }
    this.syncBotRunner(roomId, engine, transport, false);
    this.emitPlayerSnapshot(engine, playerId, roomId, transport);
  }

  // Broadcast snapshots strictly to participants
  public broadcastGameSnapshot(
    roomId: string,
    engine: GameEngine,
    transport: RoomTransport
  ): void {
    this.syncArenaTimer(roomId, engine, transport);
    this.refreshInactivityTimer(roomId, engine, transport);
    this.syncBotRunner(roomId, engine, transport);
    for (const playerId of engine.getState().players.keys()) {
      this.emitPlayerSnapshot(engine, playerId, roomId, transport);
    }
  }

  // Broadcast domain events and logs
  private emitDomainEvents(
    roomId: string,
    events: DomainEvent[],
    engine: GameEngine,
    transport: RoomTransport
  ): void {
    const botRunner = this.botRunners.get(roomId);
    if (botRunner && events.length > 0) {
      botRunner.observeEvents(events, engine);
    }

    const logs = this.combatLogs.get(roomId) || [];
    const players = engine.getState().players;
    const humanParticipantIds = Array.from(players.keys()).filter(
      (id) => !botRunner?.isBot(id)
    );

    for (const ev of events) {
      const logEntry = formatEventToLog(ev, players);
      if (logEntry) {
        logs.unshift(logEntry);
      }

      if (ev.visibleTo && ev.visibleTo.length > 0) {
        for (const pId of humanParticipantIds) {
          transport.sendToPlayer(
            pId,
            "GAME_EVENT",
            engine.filterEventForPlayer(ev, pId)
          );
        }
      } else {
        transport.sendToPlayers(humanParticipantIds, "GAME_EVENT", ev);
      }

      if (ev.type === "GAME_OVER") {
        transport.sendToPlayers(humanParticipantIds, "GAME_OVER", ev.payload);
      }
    }

    if (logs.length > GameSessionManager.MAX_RESTORED_EVENTS) {
      logs.length = GameSessionManager.MAX_RESTORED_EVENTS;
    }
    this.combatLogs.set(roomId, logs);

    if (events.length > 0) {
      for (const pId of humanParticipantIds) {
        transport.sendToPlayer(pId, "COMBAT_LOG_UPDATE", {
          combatLog: getLogsForPlayer(logs, pId, 100),
          structuredCombatLog: getStructuredLogsForPlayer(logs, pId, 100),
        });
      }
    }
  }
}
