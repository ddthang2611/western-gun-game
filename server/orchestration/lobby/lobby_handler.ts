import { RawData, WebSocket } from "ws";
import { SessionRepository } from "../../db/session_repository";
import type { PlayerCommand } from "../../engine/types/actions";
import { GameSessionManager } from "../match/game_handler";
import { LobbyAuthService } from "../../transport/lobby_auth_service";
import { LobbyCommandError, LobbyRoomService } from "./lobby_room_service";
import type { ClientMessage } from "../../transport/protocol";
import type { RoomTransport } from "../../transport/room_transport";
import type { BotDifficultyMode } from "../../../shared/contracts/ws_protocol";
import { SocketConnectionRegistry } from "../../transport/socket_registry";
import {
  isValidClientMessage,
  sendSocketJson,
  SocketRateLimiter,
} from "../../transport/ws_utils";

// Coordinate WS transport, multi-device sockets, and message dispatch
export class LobbyManager implements RoomTransport {
  private static instance: LobbyManager;
  private sockets = new SocketConnectionRegistry();
  private room = new LobbyRoomService();
  private auth = new LobbyAuthService();
  private wsRateLimiter = new SocketRateLimiter(30, 2000, 20);

  public static getInstance(): LobbyManager {
    if (!LobbyManager.instance) {
      LobbyManager.instance = new LobbyManager();
    }
    return LobbyManager.instance;
  }

  public getHostId(): string {
    return this.room.getHostId();
  }

  public getBotIds(): string[] {
    return this.room.getBotIds();
  }

  public getBotDifficulty(): BotDifficultyMode {
    return this.room.getState().settings.botDifficulty ?? "normal";
  }

  public isPlayerOnline(playerId: string): boolean {
    return this.room.isPlayerOnline(playerId);
  }

  private getAuthDeps() {
    return {
      sockets: this.sockets,
      room: this.room,
      transport: this,
      broadcastLobbyState: () => this.broadcastLobbyState(),
    };
  }

  public handleConnection(ws: WebSocket, ip: string, cookieToken?: string): void {
    let currentToken: string | null = null;
    this.sockets.registerRawSocket(ws);

    if (cookieToken) {
      currentToken = this.auth.recoverCookieSession(
        ws,
        cookieToken,
        this.getAuthDeps()
      );
      if (ws.readyState !== WebSocket.OPEN) return;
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
              scope: "system",
              code: "INVALID_MESSAGE_FORMAT",
              message: "Invalid message format",
            });
            return;
          }

          if (!isValidClientMessage(parsed)) {
            this.send(ws, "ERROR", {
              scope: "system",
              code: "INVALID_MESSAGE_FORMAT",
              message: "Invalid message format",
            });
            return;
          }

          if (!this.wsRateLimiter.allow(ws, parsed.type)) {
            this.send(ws, "ERROR", {
              scope: "system",
              code: "RATE_LIMIT_EXCEEDED",
              message: "Rate limit exceeded. Slow down.",
            });
            return;
          }

          currentToken = await this.handleMessage(
            ws,
            parsed,
            ip,
            currentToken,
            cookieToken
          );
        })
        .catch((err: unknown) => {
          const code = err instanceof LobbyCommandError ? err.code : undefined;
          const message =
            err instanceof Error && err.message
              ? err.message
              : "Invalid message format";
          this.send(
            ws,
            "ERROR",
            code
              ? { scope: "lobby", code, message }
              : { scope: "lobby", message }
          );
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
      case "AUTH_JOIN":
        return this.auth.handleAuthJoin(
          ws,
          rawPayload,
          ip,
          currentToken,
          cookieToken,
          this.getAuthDeps()
        );

      case "RESTORE_SESSION":
        return this.auth.handleRestoreSession(
          ws,
          rawPayload,
          currentToken,
          cookieToken,
          this.getAuthDeps()
        );

      case "CREATE_ROOM": {
        const playerId = this.sockets.resolvePlayerId(ws, currentToken);
        if (!currentToken || !playerId) {
          throw new LobbyCommandError(
            "UNAUTHENTICATED_SESSION",
            "Authenticate before creating a room."
          );
        }
        this.room.createRoom(playerId, currentToken, rawPayload);
        this.broadcastLobbyState();
        return currentToken;
      }

      case "JOIN_ROOM": {
        const playerId = this.sockets.resolvePlayerId(ws, currentToken);
        if (!currentToken || !playerId) {
          throw new Error("Authenticate before joining a room.");
        }
        const wasOnline = this.room.isPlayerOnline(playerId);
        const { existingMember } = this.room.joinRoom(playerId, currentToken);
        this.broadcastLobbyState();

        const gameManager = GameSessionManager.getInstance();
        const activeEngine = gameManager.getSession(this.room.getRoomId());
        if (activeEngine && existingMember) {
          if (!wasOnline) {
            gameManager.broadcastGameSnapshot(
              this.room.getRoomId(),
              activeEngine,
              this
            );
          } else {
            gameManager.sendPlayerSnapshot(
              activeEngine,
              playerId,
              this.room.getRoomId(),
              this
            );
          }
        }
        return currentToken;
      }

      case "LEAVE_ROOM": {
        const playerId = this.sockets.resolvePlayerId(ws, currentToken);
        if (!playerId) return currentToken;
        if (this.room.leaveRoom(playerId)) {
          this.broadcastLobbyState();
        }
        return currentToken;
      }

      case "SET_READY": {
        const playerId = this.sockets.resolvePlayerId(ws, currentToken);
        if (!playerId) {
          throw new Error(
            "Session not authenticated. Please reconnect or sign in again."
          );
        }
        this.room.setReady(playerId, Boolean(rawPayload.isReady));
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
        this.room.updateSettings(playerId, rawPayload);
        this.broadcastLobbyState();
        return currentToken;
      }

      case "ADD_BOT": {
        const requesterId = this.requirePlayerId(ws, currentToken);
        this.room.addBot(requesterId);
        this.broadcastLobbyState();
        return currentToken;
      }

      case "REMOVE_BOT": {
        const requesterId = this.requirePlayerId(ws, currentToken);
        this.room.removeBot(requesterId, rawPayload.playerId);
        this.broadcastLobbyState();
        return currentToken;
      }

      case "FILL_BOTS": {
        const requesterId = this.requirePlayerId(ws, currentToken);
        this.room.fillBots(requesterId);
        this.broadcastLobbyState();
        return currentToken;
      }

      case "KICK_PLAYER": {
        const requesterId = this.requirePlayerId(ws, currentToken);
        const { targetPlayerId, isBot } = this.room.kickPlayer(
          requesterId,
          rawPayload.playerId
        );
        if (!isBot) {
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
        this.broadcastLobbyState();
        return currentToken;
      }

      case "START_GAME": {
        const playerId = this.sockets.resolvePlayerId(ws, currentToken);
        if (!playerId) {
          throw new Error("Session not authenticated. Please sign in again.");
        }
        const onlinePlayers = this.room.prepareStartGame(playerId);
        const startResult = GameSessionManager.getInstance().startGame(
          this.room.getRoomId(),
          onlinePlayers,
          this.room.getState().settings,
          this
        );
        if (!startResult.success) {
          throw new Error(
            startResult.message || "Failed to initialize GameEngine."
          );
        }
        this.room.markInGame();
        this.broadcastLobbyState();
        return currentToken;
      }

      case "RESET_LOBBY":
      case "RESET_ROOM":
      case "RETURN_TO_LOBBY": {
        const requesterId = this.requirePlayerId(ws, currentToken);
        const state = this.room.getState();
        if (!state.roomExists) {
          this.send(ws, "LOBBY_STATE", state);
          return currentToken;
        }
        const activeEngine = GameSessionManager.getInstance().getSession(
          state.roomId
        );
        if (state.status === "waiting" && !activeEngine) {
          this.send(ws, "LOBBY_STATE", state);
          return currentToken;
        }
        const isFinished = Boolean(activeEngine?.getState().gameOver);
        const isMember = this.room.isMember(requesterId);
        if (requesterId !== state.hostId && !(isFinished && isMember)) {
          throw new Error("Only the Host can reset an active match.");
        }
        this.room.resetMatchToWaiting();
        this.broadcastLobbyState();
        return currentToken;
      }

      case "DELETE_MATCH":
      case "ABORT_MATCH": {
        const requesterId = this.requirePlayerId(ws, currentToken);
        const state = this.room.getState();
        if (!state.roomExists) {
          throw new Error("No active room exists.");
        }
        if (requesterId !== state.hostId) {
          throw new Error("Only the Host can delete the current match.");
        }
        this.room.resetMatchToWaiting();
        this.broadcastLobbyState();
        return currentToken;
      }

      case "DELETE_ROOM":
      case "CLOSE_ROOM": {
        const requesterId = this.requirePlayerId(ws, currentToken);
        const state = this.room.getState();
        if (!state.roomExists) {
          this.send(ws, "LOBBY_STATE", state);
          return currentToken;
        }
        if (requesterId !== state.hostId) {
          throw new Error("Only the Host can delete this room.");
        }
        this.room.resetRoomToEmptyState();
        this.broadcastLobbyState();
        return currentToken;
      }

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
            scope: "game",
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
          this.room.getRoomId(),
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
        this.send(ws, "LOBBY_STATE", this.room.getState());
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

  // Revoke and close all active player sockets across devices
  public disconnectPlayerSockets(playerId: string, reason?: string): void {
    this.sockets.removePlayerSockets(
      playerId,
      4001,
      reason || "Session ended.",
      false
    );

    if (this.room.markPlayerOffline(playerId)) {
      this.broadcastLobbyState();
      const gameManager = GameSessionManager.getInstance();
      const activeEngine = gameManager.getSession(this.room.getRoomId());
      if (activeEngine) {
        gameManager.broadcastGameSnapshot(
          this.room.getRoomId(),
          activeEngine,
          this
        );
      }
    }
  }

  private handleDisconnect(ws: WebSocket): void {
    const { playerId } = this.sockets.unbindSocket(ws);
    if (!playerId) return;

    // Keep player online if another device holds an open socket
    if (this.sockets.hasOpenSocket(playerId)) {
      return;
    }

    this.sockets.scheduleDisconnectTimer(playerId, 1000, () => {
      try {
        SessionRepository.getInstance().setPlayerOffline(playerId);
      } catch {
        // Ignore DB failure on disconnect
      }

      if (this.room.markPlayerOffline(playerId)) {
        this.broadcastLobbyState();
        const gameManager = GameSessionManager.getInstance();
        const activeEngine = gameManager.getSession(this.room.getRoomId());
        if (activeEngine) {
          gameManager.broadcastGameSnapshot(
            this.room.getRoomId(),
            activeEngine,
            this
          );
        }
      }
    });
  }

  public restoreFromPersistence(): void {
    if (
      this.room.restoreFromPersistence(
        (playerId) => this.sockets.hasOpenSocket(playerId),
        this
      )
    ) {
      this.broadcastLobbyState();
    }
  }

  public broadcastLobbyState(): void {
    this.sockets.broadcastMessage("LOBBY_STATE", this.room.getState());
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

  private requirePlayerId(ws: WebSocket, currentToken: string | null): string {
    const playerId = this.sockets.resolvePlayerId(ws, currentToken);
    if (!playerId) {
      throw new Error("Session not authenticated.");
    }
    return playerId;
  }

  private send(ws: WebSocket, type: string, payload: unknown): void {
    sendSocketJson(ws, type, payload);
  }
}
