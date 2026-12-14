import crypto from "crypto";
import { WebSocket } from "ws";
import { BotDecisionTrace, BotDifficulty } from "../engine/bot/index";
import { ExpansionManifestRegistry } from "../engine/expansions/expansion_manifest";
import { GameEngine } from "../engine/game_engine";
import { DomainEvent, PlayerCommand } from "../engine/types/actions";
import { HpRuleType } from "../engine/types/state";
import { BotRunner } from "../ws/bot_runner";
import {
  formatEventToLog,
  getLogsForPlayer,
  getStructuredLogsForPlayer,
  StoredLogEntry,
} from "../ws/combat_log_formatter";
import { MatchPersistenceService } from "../ws/match_persistence_service";
import { buildTableState, TableStatePayload } from "../ws/table_state_presenter";
import { sendSocketJson } from "../ws/ws_utils";

export type ArenaBotMode = "normal" | "hard" | "mixed";

export type ArenaBreakpoint =
  | "CHARACTER_SELECT"
  | "PLAYING"
  | "REACTION"
  | "NEAR_DEATH"
  | "TURN_PROMPT"
  | "GENERAL_STORE"
  | "EVENT_REVEALED"
  | "GAME_OVER";

export interface ArenaStartOptions {
  botMode?: ArenaBotMode;
  seatCount?: number;
  expansions?: string[];
  dualCharacterEnabled?: boolean;
  dualCharacterHpRule?: HpRuleType;
  thinkDelayMs?: number;
  povPlayerId?: string;
  autoPause?: boolean;
}

const ARENA_BOT_SEATS: Array<{ id: string; name: string }> = [
  { id: "bot_1", name: "Alexa Bot" },
  { id: "bot_2", name: "Wyatt Bot" },
  { id: "bot_3", name: "Calamity Bot" },
  { id: "bot_4", name: "Django Bot" },
  { id: "bot_5", name: "Annie Bot" },
  { id: "bot_6", name: "Jesse Bot" },
  { id: "bot_7", name: "Butch Bot" },
  { id: "bot_8", name: "Rose Bot" },
];

const DEFAULT_DELAY_MS = 900;
const MAX_TRACE_HISTORY = 80;
const MAX_LOG_HISTORY = 100;

export class AllBotArenaService {
  private static instance: AllBotArenaService;
  public static readonly ROOM_ID = "bot_arena_1";

  private engine: GameEngine | null = null;
  private botRunner: BotRunner | null = null;
  private matchId = "";
  private botMode: ArenaBotMode = "mixed";
  private seatDifficulties: Record<string, BotDifficulty> = {};
  private povPlayerId = "bot_1";
  private paused = true;
  private stepCount = 0;
  private combatLogs: StoredLogEntry[] = [];
  private traceHistory: BotDecisionTrace[] = [];
  private subscribers = new Set<WebSocket>();

  public static getInstance(): AllBotArenaService {
    if (!AllBotArenaService.instance) {
      AllBotArenaService.instance = new AllBotArenaService();
    }
    return AllBotArenaService.instance;
  }

  public addSubscriber(ws: WebSocket): void {
    this.subscribers.add(ws);
    ws.on("close", () => {
      this.subscribers.delete(ws);
    });
    sendSocketJson(ws, "ARENA_META", this.getMetaSnapshot());
    const tableState = this.getTableState();
    if (tableState) {
      sendSocketJson(ws, "TABLE_STATE", tableState);
    }
  }

  // Start isolated in-memory 8-bot match
  public startMatch(options: ArenaStartOptions = {}): {
    success: boolean;
    message?: string;
    state?: ReturnType<AllBotArenaService["getFullState"]>;
  } {
    const bundle = MatchPersistenceService.loadCatalogData();
    if (!bundle) {
      return {
        success: false,
        message: "Catalog database is locked or empty.",
      };
    }

    this.stopRunner();

    const seatCount = Math.max(3, Math.min(8, Math.trunc(options.seatCount ?? 8)));
    const seats = ARENA_BOT_SEATS.slice(0, seatCount);
    const botMode: ArenaBotMode =
      options.botMode === "normal" || options.botMode === "hard" || options.botMode === "mixed"
        ? options.botMode
        : "mixed";
    this.botMode = botMode;

    const expansions = ExpansionManifestRegistry.sanitizeRoomExpansions(
      options.expansions ?? ExpansionManifestRegistry.getDefaultRoomExpansions()
    );
    const dualChar = Boolean(options.dualCharacterEnabled);
    const hpRule: HpRuleType =
      options.dualCharacterHpRule === "balanced" || options.dualCharacterHpRule === "juggernaut"
        ? options.dualCharacterHpRule
        : "strict";

    const engine = new GameEngine(
      AllBotArenaService.ROOM_ID,
      bundle.engineCards,
      bundle.engineEvents,
      {
        defaultEnableCharacterSelect: true,
        defaultEnable3PlayerVariant: seatCount === 3,
        expansions,
        enableArenaPacing: false,
      }
    );

    const activeChars = bundle.allCharacters.filter(
      (c) => !c.pack || expansions.includes(c.pack)
    );
    const res = engine.startMatch(seats, activeChars, dualChar, hpRule, {
      enableCharacterSelect: true,
      expansions,
      enable3PlayerVariant: seatCount === 3,
      shuffleSeats: true,
    });

    if (!res.success) {
      return { success: false, message: res.message || "Failed to initialize match." };
    }

    const diffMap = new Map<string, BotDifficulty>();
    const seatDiffRecord: Record<string, BotDifficulty> = {};
    const orderedSeats = Array.from(engine.getState().players.values()).sort(
      (a, b) => a.seatIndex - b.seatIndex
    );

    orderedSeats.forEach((p, idx) => {
      const diff: BotDifficulty =
        botMode === "mixed" ? (idx % 2 === 0 ? "hard" : "normal") : botMode;
      diffMap.set(p.id, diff);
      seatDiffRecord[p.id] = diff;
    });

    const thinkDelayMs =
      typeof options.thinkDelayMs === "number" ? options.thinkDelayMs : DEFAULT_DELAY_MS;
    const runner = new BotRunner(
      seats.map((s) => s.id),
      {
        difficulty: diffMap,
        thinkDelayMs,
        onTrace: (trace) => this.recordTrace(trace),
      }
    );

    this.engine = engine;
    this.botRunner = runner;
    this.matchId = crypto.randomUUID();
    this.seatDifficulties = seatDiffRecord;
    this.povPlayerId =
      options.povPlayerId && seats.some((s) => s.id === options.povPlayerId)
        ? options.povPlayerId
        : seats[0].id;
    this.paused = Boolean(options.autoPause);
    this.stepCount = 0;
    this.combatLogs = [
      { publicText: "---------- Bot Arena sandbox initialized. ----------" },
    ];
    this.traceHistory = [];

    if (res.events && res.events.length > 0) {
      this.handleEngineEvents(res.events);
    }

    this.broadcastArenaState();
    this.scheduleIfRunning();

    return { success: true, state: this.getFullState() };
  }

  public pause(): ReturnType<AllBotArenaService["getMetaSnapshot"]> {
    this.paused = true;
    this.botRunner?.stop();
    this.broadcastMeta();
    return this.getMetaSnapshot();
  }

  public resume(): ReturnType<AllBotArenaService["getMetaSnapshot"]> {
    this.paused = false;
    this.broadcastMeta();
    this.scheduleIfRunning();
    return this.getMetaSnapshot();
  }

  public setPov(povPlayerId: string): { success: boolean; message?: string } {
    if (!this.engine || !this.engine.getState().players.has(povPlayerId)) {
      return { success: false, message: "Unknown player POV." };
    }
    this.povPlayerId = povPlayerId;
    this.broadcastArenaState();
    return { success: true };
  }

  public stepOnce(): {
    stepped: boolean;
    lastEvents: DomainEvent[];
    trace: BotDecisionTrace | null;
  } {
    if (!this.engine || !this.botRunner) {
      return { stepped: false, lastEvents: [], trace: null };
    }
    this.paused = true;
    this.botRunner.stop();

    const capturedEvents: DomainEvent[] = [];
    const res = this.botRunner.executeImmediateStep(this.engine, (botId, cmd) =>
      this.applyBotCommand(botId, cmd, capturedEvents)
    );

    this.broadcastArenaState();
    return {
      stepped: res.ok,
      lastEvents: capturedEvents,
      trace: res.trace,
    };
  }

  public fastForward(
    breakpoint?: ArenaBreakpoint,
    maxSteps: number = 300
  ): {
    stepsExecuted: number;
    hitBreakpoint: boolean;
    breakpointReached?: string;
    gameOver: boolean;
  } {
    if (!this.engine || !this.botRunner) {
      return { stepsExecuted: 0, hitBreakpoint: false, gameOver: false };
    }

    this.paused = true;
    this.botRunner.stop();

    const limit = Math.max(1, Math.min(600, Math.trunc(maxSteps)));
    let executed = 0;
    let hitBreakpoint = false;

    for (let i = 0; i < limit; i++) {
      const sim = this.engine.getState();
      if (sim.gameOver || sim.matchPhase === "FINISHED") {
        hitBreakpoint = breakpoint === "GAME_OVER";
        break;
      }

      const stepEvents: DomainEvent[] = [];
      const res = this.botRunner.executeImmediateStep(this.engine, (botId, cmd) =>
        this.applyBotCommand(botId, cmd, stepEvents)
      );
      if (!res.ok) break;
      executed += 1;

      if (breakpoint && this.matchesBreakpoint(breakpoint, stepEvents)) {
        hitBreakpoint = true;
        break;
      }
    }

    this.broadcastArenaState();
    const sim = this.engine.getState();
    return {
      stepsExecuted: executed,
      hitBreakpoint,
      ...(hitBreakpoint && breakpoint ? { breakpointReached: breakpoint } : {}),
      gameOver: Boolean(sim.gameOver || sim.matchPhase === "FINISHED"),
    };
  }

  public getMetaSnapshot() {
    const sim = this.engine?.getState();
    return {
      active: Boolean(this.engine),
      roomId: AllBotArenaService.ROOM_ID,
      matchId: this.matchId,
      botMode: this.botMode,
      paused: this.paused,
      stepCount: this.stepCount,
      povPlayerId: this.povPlayerId,
      seatDifficulties: this.seatDifficulties,
      matchPhase: sim?.matchPhase ?? "IDLE",
      roundNumber: sim?.roundNumber ?? 0,
      turnPlayerId: sim?.turnPlayerId ?? "",
      stateSeq: sim?.stateSeq ?? 0,
      gameOver: Boolean(sim?.gameOver),
    };
  }

  public getTableState(): TableStatePayload | null {
    if (!this.engine) return null;
    const sim = this.engine.getState();
    const povId = sim.players.has(this.povPlayerId)
      ? this.povPlayerId
      : sim.players.keys().next().value;
    if (!povId) return null;

    const snap = this.engine.getFilteredSnapshot(povId);
    return buildTableState(
      snap,
      povId,
      this.engine,
      getLogsForPlayer(this.combatLogs, povId, MAX_LOG_HISTORY),
      this.paused,
      () => true,
      this.matchId,
      povId,
      getStructuredLogsForPlayer(this.combatLogs, povId, MAX_LOG_HISTORY),
      (id) => Boolean(this.botRunner?.isBot(id)),
      null
    );
  }

  public getFullState() {
    return {
      meta: this.getMetaSnapshot(),
      tableState: this.getTableState(),
      latestTraces: this.botRunner?.getAllLastTraces() ?? [],
    };
  }

  public getTraces() {
    return {
      latestByBot: this.botRunner?.getAllLastTraces() ?? [],
      history: this.traceHistory,
    };
  }

  private stopRunner(): void {
    if (this.botRunner) {
      this.botRunner.stop();
    }
  }

  private scheduleIfRunning(): void {
    if (!this.engine || !this.botRunner || this.paused) return;
    this.botRunner.scheduleNextStep(
      this.engine,
      () => this.paused,
      (botId, cmd) => {
        const ok = this.applyBotCommand(botId, cmd);
        if (ok) {
          this.broadcastArenaState();
          this.scheduleIfRunning();
        }
        return ok;
      }
    );
  }

  private applyBotCommand(
    botId: string,
    cmd: PlayerCommand,
    outEvents?: DomainEvent[]
  ): boolean {
    if (!this.engine) return false;
    const result = this.engine.handleCommand({ ...cmd, playerId: botId });
    if (!result.success) return false;
    this.stepCount += 1;
    const events = result.events || [];
    if (outEvents) outEvents.push(...events);
    if (events.length > 0) {
      this.handleEngineEvents(events);
    }
    return true;
  }

  private handleEngineEvents(events: DomainEvent[]): void {
    if (!this.engine) return;
    this.botRunner?.observeEvents(events, this.engine);
    const players = this.engine.getState().players;

    for (const ev of events) {
      const logEntry = formatEventToLog(ev, players);
      if (logEntry) {
        this.combatLogs.unshift(logEntry);
      }
      const filtered = this.engine.filterEventForPlayer(ev, this.povPlayerId);
      if (filtered) {
        this.broadcastJson("GAME_EVENT", filtered);
      }
    }

    if (this.combatLogs.length > MAX_LOG_HISTORY) {
      this.combatLogs.length = MAX_LOG_HISTORY;
    }
  }

  private recordTrace(trace: BotDecisionTrace): void {
    this.traceHistory.unshift(trace);
    if (this.traceHistory.length > MAX_TRACE_HISTORY) {
      this.traceHistory.length = MAX_TRACE_HISTORY;
    }
    this.broadcastJson("BOT_TRACE", trace);
  }

  private broadcastMeta(): void {
    this.broadcastJson("ARENA_META", this.getMetaSnapshot());
  }

  private broadcastArenaState(): void {
    this.broadcastMeta();
    const state = this.getTableState();
    if (state) {
      this.broadcastJson("TABLE_STATE", state);
    }
  }

  private broadcastJson(type: string, payload: unknown): void {
    for (const client of this.subscribers) {
      if (client.readyState === WebSocket.OPEN) {
        sendSocketJson(client, type, payload);
      }
    }
  }

  private matchesBreakpoint(bp: ArenaBreakpoint, stepEvents: DomainEvent[]): boolean {
    if (!this.engine) return false;
    const sim = this.engine.getState();
    switch (bp) {
      case "GAME_OVER":
        return Boolean(sim.gameOver || sim.matchPhase === "FINISHED");
      case "CHARACTER_SELECT":
        return sim.matchPhase === "CHARACTER_SELECT";
      case "PLAYING":
        return sim.matchPhase === "PLAYING";
      case "REACTION":
        return sim.pendingReactions.length > 0;
      case "NEAR_DEATH":
        return sim.pendingReactions.some((r) => r.type === "NEAR_DEATH_RESCUE");
      case "TURN_PROMPT":
        return Boolean(sim.pendingTurnStartChoice || sim.pendingPhase1Choice);
      case "GENERAL_STORE":
        return Boolean(sim.generalStore);
      case "EVENT_REVEALED":
        return stepEvents.some((ev) => ev.type === "EVENT_REVEALED");
      default:
        return false;
    }
  }
}
