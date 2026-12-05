import { WebSocket, RawData } from "ws";
import { SessionRepository } from "../db/session_repository";
import { RateLimiter } from "../api/rate_limiter";
import { extractSessionToken } from "../api/cookie_utils";
import { ClientMessage, LobbyState } from "./protocol";
import { GameSessionManager } from "./game_handler";
import type { RoomTransport } from "./room_transport";
import { SocketConnectionRegistry } from "./socket_registry";
import { getExpansionCatalog } from "../engine/events/expansion_config";
import { ExpansionManifestRegistry } from "../engine/expansions/expansion_manifest";
import { isValidClientMessage, sendSocketJson, SocketRateLimiter } from "./ws_utils";
import { PlayerCommand } from "../engine/types/actions";

class LobbyCommandError extends Error {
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

function clampTargetPlayers(raw: unknown, min = 3, max = 8): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 5;
  return Math.max(min, Math.min(max, Math.trunc(num)));
}

export class LobbyManager implements RoomTransport {
  private static instance: LobbyManager;
  private sockets = new SocketConnectionRegistry();
  private kickedPlayerIds: Set<string> = new Set();
  private wsRateLimiter = new SocketRateLimiter(30, 2000, 20);
  private playerNames: Map<string, string> = new Map();

  private getDefaultSettings(): LobbyState["settings"] {
    return {
      dualCharacterEnabled: false,
      dualCharacterHpRule: "strict",
      expansions: ExpansionManifestRegistry.getDefaultRoomExpansions(),
      targetPlayers: 5,
      autoFillBots: true,
    };
  }

  private state: LobbyState = {
    roomExists: false,
    roomId: "western_main_room",
    roomName: "Saloon Table #1",
    hostId: "",
    status: "waiting",
    players: [],
    settings: this.getDefaultSettings(),
    expansionCatalog: getExpansionCatalog(),
    minPlayers: Number(process.env.MIN_PLAYERS || 3),
    maxPlayers: 5,
  };

  public static getInstance(): LobbyManager {
    if (!LobbyManager.instance) {
      LobbyManager.instance = new LobbyManager();
    }
    return LobbyManager.instance;
  }

  // Clear match and room state cleanly
  private resetRoomToEmptyState(): void {
    GameSessionManager.getInstance().endSession(this.state.roomId);
    GameSessionManager.getInstance().clearRoomCharacterShoe(this.state.roomId);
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

  public getHostId(): string {
    return this.state.hostId;
  }

  public getBotIds(): string[] {
    return this.state.players.filter((p) => p.isBot).map((p) => p.id);
  }

  private getTargetPlayers(): number {
    return clampTargetPlayers(
      this.state.settings.targetPlayers ?? this.state.maxPlayers,
      this.state.minPlayers,
      8
    );
  }

  private reindexSeats(): void {
    this.state.players.forEach((p, idx) => {
      p.seatIndex = idx;
    });
  }

  private addNextAvailableBot(): boolean {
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

  private fillBotsToTarget(): number {
    let added = 0;
    while (this.addNextAvailableBot()) {
      added += 1;
    }
    if (added > 0) {
      this.reindexSeats();
    }
    return added;
  }

  private trimBotsToTarget(target: number): void {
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
  private validateAndResolveExpansions(rawExpansions: unknown): string[] {
    if (!Array.isArray(rawExpansions)) {
      return ExpansionManifestRegistry.getDefaultRoomExpansions();
    }
    const requested = rawExpansions.map((entry) => String(entry || "").trim());
    const disallowed = ExpansionManifestRegistry.findDisallowedExpansions(requested);
    if (disallowed.length > 0) {
      throw new LobbyCommandError(
        "EXPANSION_LOCKED",
        `Expansion pack is locked or unavailable: ${disallowed.join(", ")}.`
      );
    }
    return ExpansionManifestRegistry.sanitizeRoomExpansions(requested);
  }

  public handleConnection(ws: WebSocket, ip: string, cookieToken?: string): void {
    let currentToken: string | null = null;
    this.sockets.registerRawSocket(ws);

    // Recover session from HttpOnly cookie
    if (cookieToken) {
      const existingPlayer = SessionRepository.getInstance().getPlayerByToken(cookieToken);
      if (existingPlayer) {
        if (this.kickedPlayerIds.has(existingPlayer.player_id)) {
          this.send(ws, "PLAYER_KICKED", {
            playerId: existingPlayer.player_id,
            reason: "You were removed from the room by the Host.",
          });
          ws.close(4003, "Kicked by Host");
          return;
        }

        currentToken = cookieToken;
        this.playerNames.set(existingPlayer.player_id, existingPlayer.player_name);
        this.sockets.bindSocket(ws, currentToken, existingPlayer.player_id);
        if (
          this.state.roomExists &&
          this.state.players.some((p) => p.id === existingPlayer.player_id)
        ) {
          this.addOrRestorePlayer(existingPlayer.player_id, existingPlayer.player_name);
          this.persistLobbyState();
        }
        this.send(ws, "AUTH_SUCCESS", {
          playerId: existingPlayer.player_id,
          name: existingPlayer.player_name,
        });
        this.broadcastLobbyState();

        // Sync active match snapshot
        const gameManager = GameSessionManager.getInstance();
        const activeEngine = gameManager.getSession(this.state.roomId);
        if (
          activeEngine &&
          this.state.players.some((p) => p.id === existingPlayer.player_id)
        ) {
          gameManager.sendPlayerSnapshot(
            activeEngine,
            existingPlayer.player_id,
            this.state.roomId,
            this
          );
        }
      } else {
        this.send(ws, "AUTH_REQUIRED", {
          reason: "Session expired or invalid. Please sign in again.",
        });
      }
    }

    let messageQueue: Promise<void> = Promise.resolve();
    ws.on("message", (data: RawData) => {
      messageQueue = messageQueue
        .then(async () => {
          if (ws.readyState !== WebSocket.OPEN) return;

          let parsed: unknown;
          try {
            parsed = JSON.parse(data.toString());
          } catch {
            this.send(ws, "ERROR", {
              code: "INVALID_MESSAGE_FORMAT",
              message: "Invalid message format",
            });
            return;
          }

          if (!isValidClientMessage(parsed)) {
            this.send(ws, "ERROR", {
              code: "INVALID_MESSAGE_FORMAT",
              message: "Invalid message format",
            });
            return;
          }

          if (!this.wsRateLimiter.allow(ws, parsed.type)) {
            this.send(ws, "ERROR", {
              code: "RATE_LIMIT_EXCEEDED",
              message: "Rate limit exceeded. Slow down.",
            });
            return;
          }

          currentToken = await this.handleMessage(ws, parsed, ip, currentToken, cookieToken);
        })
        .catch((err: unknown) => {
          const code = err instanceof LobbyCommandError ? err.code : undefined;
          const message =
            err instanceof Error && err.message ? err.message : "Invalid message format";
          this.send(ws, "ERROR", code ? { code, message } : { message });
        });
    });

    ws.on("error", () => {
      this.handleDisconnect(ws);
    });

    ws.on("close", () => {
      this.handleDisconnect(ws);
    });
  }

  private async handleMessage(
    ws: WebSocket,
    msg: ClientMessage,
    ip: string,
    currentToken: string | null,
    cookieToken?: string
  ): Promise<string | null> {
    const rawPayload: Record<string, unknown> =
      msg.payload && typeof msg.payload === "object"
        ? (msg.payload as Record<string, unknown>)
        : {};

    switch (msg.type) {
      case "AUTH_JOIN": {
        const rateLimiter = RateLimiter.getInstance();
        if (rateLimiter.isRateLimited("pin_auth", ip)) {
          const remaining = rateLimiter.getRemainingLockSeconds("pin_auth", ip);
          throw new Error(`Too many failed PIN attempts. Locked for ${remaining} seconds.`);
        }

        const { name, pin, sessionToken } = rawPayload;
        if (typeof name !== "string" || typeof pin !== "string") {
          throw new Error("Player name and PIN are required.");
        }

        const cleanName = name.trim();
        const cleanPin = pin.trim();
        if (cleanName.length < 1 || cleanName.length > 24) {
          throw new Error("Player name must be 1-24 characters.");
        }
        if (cleanPin.length < 1 || cleanPin.length > 16) {
          throw new Error("PIN must be 1-16 characters.");
        }

        const effectiveToken = extractSessionToken(sessionToken) || cookieToken;
        let session;
        try {
          session = await SessionRepository.getInstance().authenticatePlayer(
            cleanName,
            cleanPin,
            effectiveToken,
            ip
          );
          rateLimiter.resetFailedAttempt("pin_auth", ip);
        } catch (err) {
          rateLimiter.recordFailedAttempt("pin_auth", ip, 5, 15 * 60 * 1000);
          throw err;
        }

        if (ws.readyState !== WebSocket.OPEN) {
          if (!this.sockets.hasOpenSocket(session.playerId)) {
            try {
              SessionRepository.getInstance().setPlayerOffline(session.playerId);
            } catch {
              // Ignore DB cleanup error
            }
          }
          return currentToken;
        }

        currentToken = session.sessionToken;
        this.kickedPlayerIds.delete(session.playerId);
        this.playerNames.set(session.playerId, session.name);
        this.sockets.bindSocket(ws, currentToken, session.playerId);

        if (
          this.state.roomExists &&
          this.state.players.some((p) => p.id === session.playerId)
        ) {
          this.addOrRestorePlayer(session.playerId, session.name);
          this.persistLobbyState();
        }

        this.send(ws, "AUTH_SUCCESS", {
          playerId: session.playerId,
          name: session.name,
        });
        this.broadcastLobbyState();

        // Broadcast snapshot on member reconnect
        const gameManager = GameSessionManager.getInstance();
        const activeEngine = gameManager.getSession(this.state.roomId);
        if (activeEngine) {
          if (this.state.players.some((p) => p.id === session.playerId)) {
            gameManager.broadcastGameSnapshot(this.state.roomId, activeEngine, this);
          } else {
            gameManager.sendPlayerSnapshot(
              activeEngine,
              session.playerId,
              this.state.roomId,
              this
            );
          }
        }

        return currentToken;
      }

      case "RESTORE_SESSION": {
        const payloadToken = extractSessionToken(rawPayload.sessionToken);
        const token = payloadToken || cookieToken || currentToken;
        if (!token) {
          if (!currentToken) {
            this.send(ws, "AUTH_REQUIRED", {
              reason: "Session expired or invalid. Please sign in again.",
            });
          }
          return currentToken;
        }

        const player = SessionRepository.getInstance().getPlayerByToken(token);
        if (!player) {
          if (!currentToken) {
            this.send(ws, "AUTH_REQUIRED", {
              reason: "Session expired or invalid. Please sign in again.",
            });
          }
          return currentToken;
        }

        if (this.kickedPlayerIds.has(player.player_id)) {
          this.send(ws, "PLAYER_KICKED", {
            playerId: player.player_id,
            reason: "You were removed from the room by the Host.",
          });
          ws.close(4003, "Kicked by Host");
          return null;
        }

        currentToken = token;
        this.playerNames.set(player.player_id, player.player_name);
        this.sockets.bindSocket(ws, token, player.player_id);
        if (
          this.state.roomExists &&
          this.state.players.some((p) => p.id === player.player_id)
        ) {
          this.addOrRestorePlayer(player.player_id, player.player_name);
          this.persistLobbyState();
        }
        this.send(ws, "AUTH_SUCCESS", {
          playerId: player.player_id,
          name: player.player_name,
        });
        this.broadcastLobbyState();

        // Broadcast snapshot to all participants
        const gameManager = GameSessionManager.getInstance();
        const activeEngine = gameManager.getSession(this.state.roomId);
        if (
          activeEngine &&
          this.state.players.some((p) => p.id === player.player_id)
        ) {
          gameManager.broadcastGameSnapshot(this.state.roomId, activeEngine, this);
        }
        return currentToken;
      }

      case "CREATE_ROOM": {
        const playerId = this.sockets.resolvePlayerId(ws, currentToken);
        if (!currentToken || !playerId) {
          throw new LobbyCommandError(
            "UNAUTHENTICATED_SESSION",
            "Authenticate before creating a room."
          );
        }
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
          typeof rawPayload.autoFillBots === "boolean" ? rawPayload.autoFillBots : true;
        const expansions = this.validateAndResolveExpansions(rawPayload.expansions);
        const playerName =
          this.playerNames.get(playerId) ||
          SessionRepository.getInstance().getPlayerByToken(currentToken)?.player_name ||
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
        this.broadcastLobbyState();
        return currentToken;
      }

      case "JOIN_ROOM": {
        const playerId = this.sockets.resolvePlayerId(ws, currentToken);
        if (!currentToken || !playerId) {
          throw new Error("Authenticate before joining a room.");
        }
        if (!this.state.roomExists) {
          throw new Error("No active room yet. Create a room first.");
        }
        if (this.kickedPlayerIds.has(playerId)) {
          throw new Error("You were removed from the room by the Host.");
        }

        const existingMember = this.state.players.some((p) => p.id === playerId);
        if (this.state.status === "in_game" && !existingMember) {
          throw new Error("Match already in progress.");
        }

        const playerName =
          this.playerNames.get(playerId) ||
          SessionRepository.getInstance().getPlayerByToken(currentToken)?.player_name ||
          "Player";

        this.addOrRestorePlayer(playerId, playerName);
        this.persistLobbyState();
        this.broadcastLobbyState();

        const gameManager = GameSessionManager.getInstance();
        const activeEngine = gameManager.getSession(this.state.roomId);
        if (activeEngine && existingMember) {
          gameManager.broadcastGameSnapshot(this.state.roomId, activeEngine, this);
        }
        return currentToken;
      }

      case "LEAVE_ROOM": {
        const playerId = this.sockets.resolvePlayerId(ws, currentToken);
        if (!playerId || !this.state.roomExists) return currentToken;
        if (this.state.status !== "waiting") {
          throw new Error("Cannot leave room while a match is in progress.");
        }

        const idx = this.state.players.findIndex((p) => p.id === playerId);
        if (idx === -1) return currentToken;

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
        this.broadcastLobbyState();
        return currentToken;
      }

      case "SET_READY": {
        const playerId = this.sockets.resolvePlayerId(ws, currentToken);
        if (!playerId) {
          throw new Error("Session not authenticated. Please reconnect or sign in again.");
        }
        const player = this.state.players.find((p) => p.id === playerId);
        if (!player) {
          throw new Error("Join the room before toggling ready state.");
        }
        player.isOnline = true;
        player.isReady = player.isHost ? true : Boolean(rawPayload.isReady);
        this.broadcastLobbyState();
        return currentToken;
      }

      case "UPDATE_SETTINGS": {
        const playerId = this.sockets.resolvePlayerId(ws, currentToken);
        if (!playerId) {
          throw new LobbyCommandError(
            "UNAUTHENTICATED_SESSION",
            "Session not authenticated."
          );
        }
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
          const nextExpansions = this.validateAndResolveExpansions(rawPayload.expansions);
          const prevKey = [...this.state.settings.expansions].sort().join(",");
          const nextKey = [...nextExpansions].sort().join(",");
          sanitized.expansions = nextExpansions;
          if (prevKey !== nextKey) {
            GameSessionManager.getInstance().clearRoomCharacterShoe(this.state.roomId);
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

        this.state.settings = { ...this.state.settings, ...sanitized };
        this.persistLobbyState();
        this.broadcastLobbyState();
        return currentToken;
      }

      case "ADD_BOT": {
        const requesterId = this.sockets.resolvePlayerId(ws, currentToken);
        if (!requesterId) throw new Error("Session not authenticated.");
        if (!this.state.roomExists) throw new Error("No active room exists.");
        if (requesterId !== this.state.hostId) throw new Error("Only the Host can add bots.");
        if (this.state.status !== "waiting") {
          throw new Error("Cannot add bots while a match is in progress.");
        }
        if (!this.addNextAvailableBot()) {
          throw new Error("Room is already at target player capacity.");
        }
        this.persistLobbyState();
        this.broadcastLobbyState();
        return currentToken;
      }

      case "REMOVE_BOT": {
        const requesterId = this.sockets.resolvePlayerId(ws, currentToken);
        if (!requesterId) throw new Error("Session not authenticated.");
        if (!this.state.roomExists) throw new Error("No active room exists.");
        if (requesterId !== this.state.hostId) {
          throw new Error("Only the Host can remove bots.");
        }
        if (this.state.status !== "waiting") {
          throw new Error("Cannot remove bots while a match is in progress.");
        }
        const targetId =
          typeof rawPayload.playerId === "string" ? rawPayload.playerId : "";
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
        this.broadcastLobbyState();
        return currentToken;
      }

      case "FILL_BOTS": {
        const requesterId = this.sockets.resolvePlayerId(ws, currentToken);
        if (!requesterId) throw new Error("Session not authenticated.");
        if (!this.state.roomExists) throw new Error("No active room exists.");
        if (requesterId !== this.state.hostId) {
          throw new Error("Only the Host can fill bots.");
        }
        if (this.state.status !== "waiting") {
          throw new Error("Cannot add bots while a match is in progress.");
        }
        this.fillBotsToTarget();
        this.persistLobbyState();
        this.broadcastLobbyState();
        return currentToken;
      }

      case "KICK_PLAYER": {
        const requesterId = this.sockets.resolvePlayerId(ws, currentToken);
        if (!requesterId) {
          throw new Error("Session not authenticated.");
        }
        if (requesterId !== this.state.hostId) {
          throw new Error("Only the Host can kick players.");
        }
        if (this.state.status !== "waiting") {
          throw new Error("Cannot kick players during an active match.");
        }

        const targetPlayerId = rawPayload.playerId;
        if (!targetPlayerId || typeof targetPlayerId !== "string") {
          throw new Error("Target player ID is required.");
        }
        if (targetPlayerId === this.state.hostId) {
          throw new Error("Host cannot kick themselves.");
        }

        const targetIdx = this.state.players.findIndex((p) => p.id === targetPlayerId);
        if (targetIdx === -1) {
          throw new Error("Target player not found in room.");
        }

        const targetPlayer = this.state.players[targetIdx];
        this.state.players.splice(targetIdx, 1);
        this.reindexSeats();

        if (!targetPlayer.isBot) {
          this.kickedPlayerIds.add(targetPlayerId);
          try {
            SessionRepository.getInstance().setPlayerOffline(targetPlayerId);
          } catch {
            // Ignore DB error on kick
          }

          this.sockets.removePlayerSockets(
            targetPlayerId,
            4003,
            "You were removed from the room by the Host.",
            true
          );
        }

        this.persistLobbyState();
        this.broadcastLobbyState();
        return currentToken;
      }

      case "START_GAME": {
        const playerId = this.sockets.resolvePlayerId(ws, currentToken);
        if (!playerId) {
          throw new Error("Session not authenticated. Please sign in again.");
        }
        if (!this.state.roomExists) {
          throw new Error("No active room exists.");
        }
        if (this.state.status !== "waiting") {
          throw new Error("Game has already started.");
        }
        if (playerId !== this.state.hostId) {
          throw new Error("Only the Host can start the game.");
        }

        const onlineHumans = this.state.players.filter((p) => !p.isBot && p.isOnline);
        if (onlineHumans.length === 0) {
          throw new Error("At least one online human player is required.");
        }
        const notReady = onlineHumans.filter((p) => !p.isHost && !p.isReady);
        if (notReady.length > 0) {
          throw new Error("All players must be Ready.");
        }

        this.state.settings.expansions = ExpansionManifestRegistry.sanitizeRoomExpansions(
          this.state.settings.expansions
        );

        if (this.state.settings.autoFillBots) {
          this.fillBotsToTarget();
        }

        const onlinePlayers = this.state.players.filter(
          (p) => Boolean(p.isBot) || p.isOnline
        );
        if (onlinePlayers.length < this.state.minPlayers) {
          throw new Error(`Minimum ${this.state.minPlayers} players required to start.`);
        }

        // Initialize and start GameEngine
        const startResult = GameSessionManager.getInstance().startGame(
          this.state.roomId,
          onlinePlayers,
          this.state.settings,
          this
        );

        if (!startResult.success) {
          throw new Error(startResult.message || "Failed to initialize GameEngine.");
        }

        this.state.status = "in_game";
        this.persistLobbyState();
        this.broadcastLobbyState();
        return currentToken;
      }

      case "RESET_LOBBY":
      case "RESET_ROOM":
      case "RETURN_TO_LOBBY": {
        const requesterId = this.sockets.resolvePlayerId(ws, currentToken);
        if (!requesterId) {
          throw new Error("Session not authenticated.");
        }
        if (!this.state.roomExists) {
          this.state.expansionCatalog = getExpansionCatalog();
          this.send(ws, "LOBBY_STATE", this.state);
          return currentToken;
        }
        const activeEngine = GameSessionManager.getInstance().getSession(this.state.roomId);
        if (this.state.status === "waiting" && !activeEngine) {
          this.state.expansionCatalog = getExpansionCatalog();
          this.send(ws, "LOBBY_STATE", this.state);
          return currentToken;
        }
        const isFinished = Boolean(activeEngine?.getState().gameOver);
        const isMember = this.state.players.some((p) => p.id === requesterId);

        if (requesterId !== this.state.hostId && !(isFinished && isMember)) {
          throw new Error("Only the Host can reset an active match.");
        }

        GameSessionManager.getInstance().endSession(this.state.roomId);
        this.kickedPlayerIds.clear();
        this.state.status = "waiting";
        this.state.players.forEach((p) => {
          p.isReady = Boolean(p.isBot || p.isHost);
        });
        this.persistLobbyState();
        this.broadcastLobbyState();
        return currentToken;
      }

      case "DELETE_MATCH":
      case "ABORT_MATCH": {
        const requesterId = this.sockets.resolvePlayerId(ws, currentToken);
        if (!requesterId) {
          throw new Error("Session not authenticated.");
        }
        if (!this.state.roomExists) {
          throw new Error("No active room exists.");
        }
        if (requesterId !== this.state.hostId) {
          throw new Error("Only the Host can delete the current match.");
        }

        GameSessionManager.getInstance().endSession(this.state.roomId);
        this.kickedPlayerIds.clear();
        this.state.status = "waiting";
        this.state.players.forEach((p) => {
          p.isReady = Boolean(p.isBot || p.isHost);
        });
        this.persistLobbyState();
        this.broadcastLobbyState();
        return currentToken;
      }

      case "DELETE_ROOM":
      case "CLOSE_ROOM": {
        const requesterId = this.sockets.resolvePlayerId(ws, currentToken);
        if (!requesterId) {
          throw new Error("Session not authenticated.");
        }
        if (!this.state.roomExists) {
          this.state.expansionCatalog = getExpansionCatalog();
          this.send(ws, "LOBBY_STATE", this.state);
          return currentToken;
        }
        if (requesterId !== this.state.hostId) {
          throw new Error("Only the Host can delete this room.");
        }

        this.resetRoomToEmptyState();
        this.broadcastLobbyState();
        return currentToken;
      }

      // In-game action commands
      case "GAME_COMMAND":
      case "SELECT_CHARACTERS":
      case "RESOLVE_TURN_START":
      case "RESOLVE_PHASE_1":
      case "PLAY_CARD":
      case "ACTIVATE_GREEN_CARD":
      case "DISCARD_CARD":
      case "RESOLVE_REACTION":
      case "END_TURN":
      case "USE_ACTIVE_SKILL":
      case "SELECT_STOLEN_CARD": {
        const playerId = this.sockets.resolvePlayerId(ws, currentToken);
        if (!playerId) {
          this.send(ws, "ERROR", {
            code: "UNAUTHENTICATED_SESSION",
            message: "Unauthenticated session.",
          });
          return currentToken;
        }

        const command: PlayerCommand =
          msg.type === "GAME_COMMAND"
            ? ({
                ...(rawPayload as Partial<PlayerCommand>),
                playerId,
                type: (rawPayload.type ?? "PLAY_CARD") as PlayerCommand["type"],
              } as PlayerCommand)
            : ({
                ...(rawPayload as Partial<PlayerCommand>),
                playerId,
                type: msg.type,
              } as PlayerCommand);

        GameSessionManager.getInstance().handlePlayerCommand(
          playerId,
          command,
          this.state.roomId,
          ws,
          this
        );
        return currentToken;
      }

      case "SYNC_LOBBY": {
        if (!this.sockets.resolvePlayerId(ws, currentToken)) {
          this.send(ws, "AUTH_REQUIRED", {
            reason: "Session expired or invalid. Please sign in again.",
          });
          return currentToken;
        }
        this.state.expansionCatalog = getExpansionCatalog();
        this.send(ws, "LOBBY_STATE", this.state);
        return currentToken;
      }

      case "PING": {
        this.send(ws, "PONG", { timestamp: Date.now() });
        return currentToken;
      }

      default:
        return currentToken;
    }
  }

  // Revoke and close all active player sockets
  public disconnectPlayerSockets(playerId: string, reason?: string): void {
    this.sockets.removePlayerSockets(
      playerId,
      4001,
      reason || "Session ended.",
      false
    );

    const player = this.state.players.find((p) => p.id === playerId);
    if (player) {
      player.isOnline = false;
      player.isReady = player.isHost;

      try {
        this.persistLobbyState();
      } catch {
        // Ignore DB error during disconnect
      }
      this.broadcastLobbyState();

      const gameManager = GameSessionManager.getInstance();
      const activeEngine = gameManager.getSession(this.state.roomId);
      if (activeEngine) {
        gameManager.broadcastGameSnapshot(this.state.roomId, activeEngine, this);
      }
    }
  }

  private addOrRestorePlayer(playerId: string, name: string): void {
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

  private handleDisconnect(ws: WebSocket): void {
    const { playerId } = this.sockets.unbindSocket(ws);
    if (!playerId) return;

    if (this.sockets.hasOpenSocket(playerId)) {
      return;
    }

    this.sockets.scheduleDisconnectTimer(playerId, 1000, () => {
      try {
        SessionRepository.getInstance().setPlayerOffline(playerId);
      } catch {
        // Ignore DB failure on disconnect
      }

      const player = this.state.players.find((p) => p.id === playerId);
      if (player) {
        player.isOnline = false;
        player.isReady = player.isHost;

        try {
          this.persistLobbyState();
        } catch {
          // Ignore DB failure on disconnect
        }
        this.broadcastLobbyState();

        const gameManager = GameSessionManager.getInstance();
        const activeEngine = gameManager.getSession(this.state.roomId);
        if (activeEngine) {
          gameManager.broadcastGameSnapshot(this.state.roomId, activeEngine, this);
        }
      }
    });
  }

  public isPlayerOnline(playerId: string): boolean {
    const player = this.state.players.find((p) => p.id === playerId);
    if (!player) return false;
    if (player.isBot) return true;
    return player.isOnline;
  }

  private persistLobbyState(): void {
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

  // Restore room and active match state
  public restoreFromPersistence(): void {
    try {
      const repo = SessionRepository.getInstance();
      const row = repo.getRoomState(this.state.roomId);
      if (!row) return;

      const parsed = JSON.parse(row.settings_json || "{}") as Record<string, unknown>;
      const meta =
        parsed._roomMeta && typeof parsed._roomMeta === "object"
          ? (parsed._roomMeta as { roomName?: unknown; players?: unknown })
          : undefined;
      const savedPlayers = Array.isArray(meta?.players)
        ? (meta.players as PersistedSeatRecord[])
        : [];
      if (savedPlayers.length === 0 || !row.host_id) {
        repo.deleteRoomState(this.state.roomId);
        return;
      }

      const targetPlayers = clampTargetPlayers(
        parsed.targetPlayers,
        this.state.minPlayers,
        8
      );
      const autoFillBots =
        typeof parsed.autoFillBots === "boolean" ? parsed.autoFillBots : true;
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
          isOnline: isBot ? true : this.sockets.hasOpenSocket(playerId),
        };
      });

      if (row.status === "in_game") {
        const restoredEngine = GameSessionManager.getInstance().restoreSessionFromDb(
          this.state.roomId,
          this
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

      this.broadcastLobbyState();
    } catch {
      // Ignore corrupt persisted room state
    }
  }

  public broadcastLobbyState(): void {
    this.state.expansionCatalog = getExpansionCatalog();
    this.sockets.broadcastMessage("LOBBY_STATE", this.state);
  }

  public broadcastMessage(type: string, payload: unknown): void {
    this.sockets.broadcastMessage(type, payload);
  }

  public sendToPlayer(playerId: string, type: string, payload: unknown): void {
    this.sockets.sendToPlayer(playerId, type, payload);
  }

  public sendToPlayers(
    playerIds: Iterable<string>,
    type: string,
    payload: unknown
  ): void {
    this.sockets.sendToPlayers(playerIds, type, payload);
  }

  public getConnectedPlayerIds(): string[] {
    return this.sockets.getConnectedPlayerIds();
  }

  public getPlayerIdByToken(token: string): string | undefined {
    return this.sockets.getPlayerIdByToken(token);
  }

  private send(ws: WebSocket, type: string, payload: unknown): void {
    sendSocketJson(ws, type, payload);
  }
}
