import { CONFIG } from "../../config";
import { SessionRepository } from "../../db/session_repository";
import { getExpansionCatalog, ExpansionManifestRegistry } from "../../engine/rules/expansions/expansion_manifest";
import { GameSessionManager } from "../match/game_handler";
import type { LobbyPlayer, LobbyState } from "../../transport/protocol";
import type { RoomTransport } from "../../transport/room_transport";
import type { BotDifficultyMode } from "../../../shared/contracts/ws_protocol";

export class LobbyCommandError extends Error {
  public readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

const BOT_ROSTER: Array<{ id: string; name: string }> = [
  { id: "bot_1", name: "Alexa Bot" },
  { id: "bot_2", name: "Wyatt Bot" },
  { id: "bot_3", name: "Calamity Bot" },
  { id: "bot_4", name: "Django Bot" },
  { id: "bot_5", name: "Annie Bot" },
  { id: "bot_6", name: "Jesse Bot" },
  { id: "bot_7", name: "Butch Bot" },
];

interface PersistedSeatRecord {
  id?: unknown;
  name?: unknown;
  seatIndex?: unknown;
  isHost?: unknown;
  isBot?: unknown;
}

export function clampTargetPlayers(raw: unknown, min = 3, max = 8): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 5;
  return Math.max(min, Math.min(max, Math.trunc(num)));
}

function parseBotDifficulty(raw: unknown): BotDifficultyMode | undefined {
  if (raw === "normal" || raw === "hard" || raw === "mixed") {
    return raw;
  }
  return undefined;
}

// Manage lobby room seats, bots, settings, and persistence
export class LobbyRoomService {
  public readonly kickedPlayerIds: Set<string> = new Set();
  public readonly playerNames: Map<string, string> = new Map();

  private state: LobbyState = {
    roomExists: false,
    roomId: "western_main_room",
    roomName: "Saloon Table #1",
    hostId: "",
    status: "waiting",
    players: [],
    settings: this.getDefaultSettings(),
    expansionCatalog: getExpansionCatalog(),
    minPlayers: CONFIG.MIN_PLAYERS,
    maxPlayers: 5,
  };

  public getDefaultSettings(): LobbyState["settings"] {
    return {
      dualCharacterEnabled: false,
      dualCharacterHpRule: "strict",
      expansions: ExpansionManifestRegistry.getDefaultRoomExpansions(),
      targetPlayers: 5,
      autoFillBots: true,
      botDifficulty: "normal",
    };
  }

  public getState(): LobbyState {
    this.state.expansionCatalog = getExpansionCatalog();
    return this.state;
  }

  public getRoomId(): string {
    return this.state.roomId;
  }

  public getHostId(): string {
    return this.state.hostId;
  }

  public getBotIds(): string[] {
    return this.state.players.filter((p) => p.isBot).map((p) => p.id);
  }

  public isMember(playerId: string): boolean {
    return this.state.players.some((p) => p.id === playerId);
  }

  public isPlayerOnline(playerId: string): boolean {
    const player = this.state.players.find((p) => p.id === playerId);
    if (!player) return false;
    if (player.isBot) return true;
    return player.isOnline;
  }

  public getTargetPlayers(): number {
    return clampTargetPlayers(
      this.state.settings.targetPlayers ?? this.state.maxPlayers,
      this.state.minPlayers,
      8
    );
  }

  public reindexSeats(): void {
    this.state.players.forEach((p, idx) => {
      p.seatIndex = idx;
    });
  }

  public addNextAvailableBot(): boolean {
    const target = this.getTargetPlayers();
    if (this.state.players.length >= target) return false;
    const occupiedIds = new Set(this.state.players.map((p) => p.id));
    const candidate = BOT_ROSTER.find((b) => !occupiedIds.has(b.id));
    if (!candidate) return false;
    this.state.players.push({
      id: candidate.id,
      name: candidate.name,
      seatIndex: this.state.players.length,
      isHost: false,
      isBot: true,
      isReady: true,
      isOnline: true,
    });
    return true;
  }

  public fillBotsToTarget(): number {
    let added = 0;
    while (this.addNextAvailableBot()) {
      added += 1;
    }
    if (added > 0) {
      this.reindexSeats();
    }
    return added;
  }

  public trimBotsToTarget(target: number): void {
    while (this.state.players.length > target) {
      let botIdx = -1;
      for (let i = this.state.players.length - 1; i >= 0; i--) {
        if (this.state.players[i].isBot) {
          botIdx = i;
          break;
        }
      }
      if (botIdx === -1) break;
      this.state.players.splice(botIdx, 1);
    }
    this.reindexSeats();
  }

  // Validate requested expansions against manifest permissions
  public validateAndResolveExpansions(rawExpansions: unknown): string[] {
    if (!Array.isArray(rawExpansions)) {
      return ExpansionManifestRegistry.getDefaultRoomExpansions();
    }
    const requested = rawExpansions.map((entry) => String(entry || "").trim());
    const disallowed =
      ExpansionManifestRegistry.findDisallowedExpansions(requested);
    if (disallowed.length > 0) {
      throw new LobbyCommandError(
        "EXPANSION_LOCKED",
        `Expansion pack is locked or unavailable: ${disallowed.join(", ")}.`
      );
    }
    return ExpansionManifestRegistry.sanitizeRoomExpansions(requested);
  }

  public resetRoomToEmptyState(): void {
    const gameManager = GameSessionManager.getInstance();
    gameManager.endSession(this.state.roomId);
    gameManager.clearRoomCharacterShoe(this.state.roomId);
    this.kickedPlayerIds.clear();
    this.state.roomExists = false;
    this.state.hostId = "";
    this.state.roomName = "Saloon Table #1";
    this.state.status = "waiting";
    this.state.players = [];
    this.state.settings = this.getDefaultSettings();
    this.state.expansionCatalog = getExpansionCatalog();
    this.state.maxPlayers = this.state.settings.targetPlayers;
    this.persistLobbyState();
  }

  public createRoom(
    playerId: string,
    currentToken: string,
    rawPayload: Record<string, unknown>
  ): void {
    if (this.state.roomExists) {
      throw new LobbyCommandError(
        "ROOM_ALREADY_EXISTS",
        "A room already exists. Please join the active room."
      );
    }

    const rawName =
      typeof rawPayload.roomName === "string" ? rawPayload.roomName.trim() : "";
    const targetPlayers = clampTargetPlayers(
      rawPayload.targetPlayers,
      this.state.minPlayers,
      8
    );
    const autoFillBots =
      typeof rawPayload.autoFillBots === "boolean"
        ? rawPayload.autoFillBots
        : true;
    const botDifficulty = parseBotDifficulty(rawPayload.botDifficulty) ?? "normal";
    const expansions = this.validateAndResolveExpansions(rawPayload.expansions);
    const playerName =
      this.playerNames.get(playerId) ||
      SessionRepository.getInstance().getPlayerByToken(currentToken)
        ?.player_name ||
      "Host";

    const gameManager = GameSessionManager.getInstance();
    gameManager.endSession(this.state.roomId);
    gameManager.clearRoomCharacterShoe(this.state.roomId);
    this.kickedPlayerIds.clear();
    this.state.roomExists = true;
    this.state.roomId = "western_main_room";
    this.state.roomName = rawName ? rawName.slice(0, 32) : "Saloon Table #1";
    this.state.hostId = playerId;
    this.state.status = "waiting";
    this.state.maxPlayers = targetPlayers;
    this.state.expansionCatalog = getExpansionCatalog();
    this.state.settings = {
      ...this.getDefaultSettings(),
      expansions,
      targetPlayers,
      autoFillBots,
      botDifficulty,
    };
    this.state.players = [
      {
        id: playerId,
        name: playerName,
        seatIndex: 0,
        isHost: true,
        isReady: true,
        isOnline: true,
      },
    ];
    this.persistLobbyState();
  }

  public joinRoom(playerId: string, currentToken: string): { existingMember: boolean } {
    if (!this.state.roomExists) {
      throw new Error("No active room yet. Create a room first.");
    }
    if (this.kickedPlayerIds.has(playerId)) {
      throw new Error("You were removed from the room by the Host.");
    }

    const existingMember = this.isMember(playerId);
    if (this.state.status === "in_game" && !existingMember) {
      throw new Error("Match already in progress.");
    }

    const playerName =
      this.playerNames.get(playerId) ||
      SessionRepository.getInstance().getPlayerByToken(currentToken)
        ?.player_name ||
      "Player";

    this.addOrRestorePlayer(playerId, playerName);
    this.persistLobbyState();
    return { existingMember };
  }

  public leaveRoom(playerId: string): boolean {
    if (!this.state.roomExists) return false;
    if (this.state.status !== "waiting") {
      throw new Error("Cannot leave room while a match is in progress.");
    }

    const idx = this.state.players.findIndex((p) => p.id === playerId);
    if (idx === -1) return false;

    const humanPlayers = this.state.players.filter((p) => !p.isBot);
    if (playerId === this.state.hostId && humanPlayers.length > 1) {
      throw new Error("Host cannot leave while other players are waiting.");
    }

    this.state.players.splice(idx, 1);
    this.reindexSeats();

    const remainingHumans = this.state.players.filter((p) => !p.isBot).length;
    if (remainingHumans === 0) {
      this.resetRoomToEmptyState();
    } else {
      this.persistLobbyState();
    }
    return true;
  }

  public setReady(playerId: string, isReady: boolean): void {
    const player = this.state.players.find((p) => p.id === playerId);
    if (!player) {
      throw new Error("Join the room before toggling ready state.");
    }
    player.isOnline = true;
    player.isReady = player.isHost ? true : isReady;
  }

  public updateSettings(
    playerId: string,
    rawPayload: Record<string, unknown>
  ): void {
    if (!this.state.roomExists) {
      throw new LobbyCommandError("NO_ACTIVE_ROOM", "No active room exists.");
    }
    if (playerId !== this.state.hostId) {
      throw new LobbyCommandError(
        "HOST_ONLY_SETTINGS",
        "Only the room Host can modify room and expansion settings."
      );
    }
    if (this.state.status !== "waiting") {
      throw new LobbyCommandError(
        "MATCH_IN_PROGRESS",
        "Room and expansion settings cannot be changed during an active match."
      );
    }

    const sanitized: Partial<LobbyState["settings"]> = {};
    if (typeof rawPayload.dualCharacterEnabled === "boolean") {
      sanitized.dualCharacterEnabled = rawPayload.dualCharacterEnabled;
    }
    if (
      rawPayload.dualCharacterHpRule === "strict" ||
      rawPayload.dualCharacterHpRule === "balanced" ||
      rawPayload.dualCharacterHpRule === "juggernaut"
    ) {
      sanitized.dualCharacterHpRule = rawPayload.dualCharacterHpRule;
    }
    if (rawPayload.expansions !== undefined) {
      if (!Array.isArray(rawPayload.expansions)) {
        throw new LobbyCommandError(
          "INVALID_EXPANSIONS",
          "Expansions list must be an array."
        );
      }
      const nextExpansions = this.validateAndResolveExpansions(
        rawPayload.expansions
      );
      const prevKey = [...this.state.settings.expansions].sort().join(",");
      const nextKey = [...nextExpansions].sort().join(",");
      sanitized.expansions = nextExpansions;
      if (prevKey !== nextKey) {
        GameSessionManager.getInstance().clearRoomCharacterShoe(
          this.state.roomId
        );
      }
    }
    if (rawPayload.targetPlayers !== undefined) {
      const requested = clampTargetPlayers(
        rawPayload.targetPlayers,
        this.state.minPlayers,
        8
      );
      const humanCount = this.state.players.filter((p) => !p.isBot).length;
      if (requested < humanCount) {
        throw new Error(
          `Cannot shrink table below ${humanCount} seated human players.`
        );
      }
      sanitized.targetPlayers = requested;
      this.state.maxPlayers = requested;
      this.trimBotsToTarget(requested);
    }
    if (typeof rawPayload.autoFillBots === "boolean") {
      sanitized.autoFillBots = rawPayload.autoFillBots;
    }
    const parsedBotDifficulty = parseBotDifficulty(rawPayload.botDifficulty);
    if (parsedBotDifficulty) {
      sanitized.botDifficulty = parsedBotDifficulty;
    }

    this.state.settings = { ...this.state.settings, ...sanitized };
    this.persistLobbyState();
  }

  public addBot(requesterId: string): void {
    this.assertHostWaiting(requesterId, "Only the Host can add bots.", "Cannot add bots while a match is in progress.");
    if (!this.addNextAvailableBot()) {
      throw new Error("Room is already at target player capacity.");
    }
    this.persistLobbyState();
  }

  public removeBot(requesterId: string, rawTargetId: unknown): void {
    this.assertHostWaiting(requesterId, "Only the Host can remove bots.", "Cannot remove bots while a match is in progress.");
    const targetId = typeof rawTargetId === "string" ? rawTargetId : "";
    let removeIdx = -1;
    if (targetId) {
      removeIdx = this.state.players.findIndex(
        (p) => p.id === targetId && Boolean(p.isBot)
      );
    } else {
      for (let i = this.state.players.length - 1; i >= 0; i--) {
        if (this.state.players[i].isBot) {
          removeIdx = i;
          break;
        }
      }
    }
    if (removeIdx === -1) {
      throw new Error("Bot player not found in room.");
    }
    this.state.players.splice(removeIdx, 1);
    this.reindexSeats();
    this.persistLobbyState();
  }

  public fillBots(requesterId: string): void {
    this.assertHostWaiting(requesterId, "Only the Host can fill bots.", "Cannot add bots while a match is in progress.");
    this.fillBotsToTarget();
    this.persistLobbyState();
  }

  public kickPlayer(
    requesterId: string,
    rawTargetPlayerId: unknown
  ): { targetPlayerId: string; isBot: boolean } {
    if (requesterId !== this.state.hostId) {
      throw new Error("Only the Host can kick players.");
    }
    if (this.state.status !== "waiting") {
      throw new Error("Cannot kick players during an active match.");
    }
    if (!rawTargetPlayerId || typeof rawTargetPlayerId !== "string") {
      throw new Error("Target player ID is required.");
    }
    if (rawTargetPlayerId === this.state.hostId) {
      throw new Error("Host cannot kick themselves.");
    }
    const targetIdx = this.state.players.findIndex(
      (p) => p.id === rawTargetPlayerId
    );
    if (targetIdx === -1) {
      throw new Error("Target player not found in room.");
    }

    const targetPlayer = this.state.players[targetIdx];
    this.state.players.splice(targetIdx, 1);
    this.reindexSeats();

    const isBot = Boolean(targetPlayer.isBot);
    if (!isBot) {
      this.kickedPlayerIds.add(rawTargetPlayerId);
    }
    this.persistLobbyState();
    return { targetPlayerId: rawTargetPlayerId, isBot };
  }

  public prepareStartGame(playerId: string): LobbyPlayer[] {
    if (!this.state.roomExists) {
      throw new Error("No active room exists.");
    }
    if (this.state.status !== "waiting") {
      throw new Error("Game has already started.");
    }
    if (playerId !== this.state.hostId) {
      throw new Error("Only the Host can start the game.");
    }

    const onlineHumans = this.state.players.filter(
      (p) => !p.isBot && p.isOnline
    );
    if (onlineHumans.length === 0) {
      throw new Error("At least one online human player is required.");
    }
    const notReady = onlineHumans.filter((p) => !p.isHost && !p.isReady);
    if (notReady.length > 0) {
      throw new Error("All players must be Ready.");
    }

    this.state.settings.expansions =
      ExpansionManifestRegistry.sanitizeRoomExpansions(
        this.state.settings.expansions
      );

    if (this.state.settings.autoFillBots) {
      this.fillBotsToTarget();
    }

    const onlinePlayers = this.state.players.filter(
      (p) => Boolean(p.isBot) || p.isOnline
    );
    if (onlinePlayers.length < this.state.minPlayers) {
      throw new Error(
        `Minimum ${this.state.minPlayers} players required to start.`
      );
    }
    return onlinePlayers;
  }

  public markInGame(): void {
    this.state.status = "in_game";
    this.persistLobbyState();
  }

  public resetMatchToWaiting(): void {
    GameSessionManager.getInstance().endSession(this.state.roomId);
    this.kickedPlayerIds.clear();
    this.state.status = "waiting";
    this.state.players.forEach((p) => {
      p.isReady = Boolean(p.isBot || p.isHost);
    });
    this.persistLobbyState();
  }

  public addOrRestorePlayer(playerId: string, name: string): void {
    const existing = this.state.players.find((p) => p.id === playerId);
    if (existing) {
      existing.isOnline = true;
      existing.name = name;
      if (playerId === this.state.hostId) {
        existing.isHost = true;
        existing.isReady = true;
      }
      return;
    }

    const limit = this.getTargetPlayers();
    this.state.maxPlayers = limit;
    if (this.state.players.length >= limit) {
      let replaceBotIdx = -1;
      for (let i = this.state.players.length - 1; i >= 0; i--) {
        if (this.state.players[i].isBot) {
          replaceBotIdx = i;
          break;
        }
      }
      if (replaceBotIdx === -1) {
        throw new Error(`Room is full (max ${limit} players).`);
      }
      this.state.players.splice(replaceBotIdx, 1);
    }

    const isHost = playerId === this.state.hostId;
    this.state.players.push({
      id: playerId,
      name,
      seatIndex: this.state.players.length,
      isHost,
      isReady: isHost,
      isOnline: true,
    });
    this.reindexSeats();
  }

  public markPlayerOffline(playerId: string): boolean {
    const player = this.state.players.find((p) => p.id === playerId);
    if (!player) return false;
    player.isOnline = false;
    player.isReady = player.isHost;
    try {
      this.persistLobbyState();
    } catch {
      // Ignore DB failure on disconnect
    }
    return true;
  }

  public persistLobbyState(): void {
    const repo = SessionRepository.getInstance();
    if (!this.state.roomExists) {
      repo.deleteRoomState(this.state.roomId);
      return;
    }
    repo.saveRoomState(this.state.roomId, this.state.hostId, this.state.status, {
      ...this.state.settings,
      _roomMeta: {
        roomName: this.state.roomName || "Saloon Table #1",
        players: this.state.players.map((p) => ({
          id: p.id,
          name: p.name,
          seatIndex: p.seatIndex,
          isHost: p.isHost,
          isBot: Boolean(p.isBot),
        })),
      },
    });
  }

  // Restore persisted room and match state
  public restoreFromPersistence(
    hasOpenSocket: (playerId: string) => boolean,
    transport: RoomTransport
  ): boolean {
    try {
      const repo = SessionRepository.getInstance();
      const row = repo.getRoomState(this.state.roomId);
      if (!row) return false;

      const parsed = JSON.parse(row.settings_json || "{}") as Record<
        string,
        unknown
      >;
      const meta =
        parsed._roomMeta && typeof parsed._roomMeta === "object"
          ? (parsed._roomMeta as { roomName?: unknown; players?: unknown })
          : undefined;
      const savedPlayers = Array.isArray(meta?.players)
        ? (meta.players as PersistedSeatRecord[])
        : [];
      if (savedPlayers.length === 0 || !row.host_id) {
        repo.deleteRoomState(this.state.roomId);
        return false;
      }

      const targetPlayers = clampTargetPlayers(
        parsed.targetPlayers,
        this.state.minPlayers,
        8
      );
      const autoFillBots =
        typeof parsed.autoFillBots === "boolean" ? parsed.autoFillBots : true;
      const botDifficulty = parseBotDifficulty(parsed.botDifficulty) ?? "normal";
      const dualCharacterHpRule =
        parsed.dualCharacterHpRule === "strict" ||
        parsed.dualCharacterHpRule === "balanced" ||
        parsed.dualCharacterHpRule === "juggernaut"
          ? parsed.dualCharacterHpRule
          : "strict";

      this.state.roomExists = true;
      this.state.hostId = row.host_id;
      this.state.maxPlayers = targetPlayers;
      this.state.expansionCatalog = getExpansionCatalog();
      this.state.roomName =
        typeof meta?.roomName === "string" && meta.roomName.trim()
          ? meta.roomName.trim().slice(0, 32)
          : "Saloon Table #1";
      this.state.settings = {
        dualCharacterEnabled: Boolean(parsed.dualCharacterEnabled),
        dualCharacterHpRule,
        expansions: Array.isArray(parsed.expansions)
          ? ExpansionManifestRegistry.sanitizeRoomExpansions(
              parsed.expansions.map((e: unknown) => String(e))
            )
          : ExpansionManifestRegistry.getDefaultRoomExpansions(),
        targetPlayers,
        autoFillBots,
        botDifficulty,
      };
      this.state.players = savedPlayers.map((p, idx) => {
        const playerId = String(p.id || "");
        const isBot = Boolean(p.isBot);
        const isHost = !isBot && (playerId === row.host_id || Boolean(p.isHost));
        const name = typeof p.name === "string" ? p.name : `Player_${idx + 1}`;
        this.playerNames.set(playerId, name);
        return {
          id: playerId,
          name,
          seatIndex: typeof p.seatIndex === "number" ? p.seatIndex : idx,
          isHost,
          ...(isBot ? { isBot: true } : {}),
          isReady: isBot ? true : isHost,
          isOnline: isBot ? true : hasOpenSocket(playerId),
        };
      });

      if (row.status === "in_game") {
        const restoredEngine = GameSessionManager.getInstance().restoreSessionFromDb(
          this.state.roomId,
          transport
        );
        if (restoredEngine) {
          this.state.status = "in_game";
        } else {
          this.state.status = "waiting";
          this.persistLobbyState();
        }
      } else {
        this.state.status = "waiting";
      }
      return true;
    } catch {
      return false;
    }
  }

  private assertHostWaiting(
    requesterId: string,
    hostError: string,
    inGameError: string
  ): void {
    if (!this.state.roomExists) throw new Error("No active room exists.");
    if (requesterId !== this.state.hostId) throw new Error(hostError);
    if (this.state.status !== "waiting") throw new Error(inGameError);
  }
}
