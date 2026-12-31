import { WebSocket } from "ws";
import { extractSessionToken } from "../api/cookie_utils";
import { RateLimiter } from "../api/rate_limiter";
import { SessionRepository } from "../db/session_repository";
import { GameSessionManager } from "../orchestration/match/game_handler";
import type { LobbyRoomService } from "../orchestration/lobby/lobby_room_service";
import type { RoomTransport } from "./room_transport";
import type { SocketConnectionRegistry } from "./socket_registry";
import { sendSocketJson } from "./ws_utils";

export interface LobbyAuthDeps {
  sockets: SocketConnectionRegistry;
  room: LobbyRoomService;
  transport: RoomTransport;
  broadcastLobbyState: () => void;
}

// Handle WS auth, session restore, and cross-device sync
export class LobbyAuthService {
  // Recover existing cookie session on socket connect
  public recoverCookieSession(
    ws: WebSocket,
    cookieToken: string,
    deps: LobbyAuthDeps
  ): string | null {
    const existingPlayer =
      SessionRepository.getInstance().getPlayerByToken(cookieToken);
    if (!existingPlayer) {
      sendSocketJson(ws, "AUTH_REQUIRED", {
        reason: "Session expired or invalid. Please sign in again.",
      });
      return null;
    }

    if (deps.room.kickedPlayerIds.has(existingPlayer.player_id)) {
      sendSocketJson(ws, "PLAYER_KICKED", {
        playerId: existingPlayer.player_id,
        reason: "You were removed from the room by the Host.",
      });
      ws.close(4003, "Kicked by Host");
      return null;
    }

    return this.syncAuthenticatedSocket(
      ws,
      cookieToken,
      existingPlayer.player_id,
      existingPlayer.player_name,
      deps
    );
  }

  // Authenticate via PIN and synchronize active match across devices
  public async handleAuthJoin(
    ws: WebSocket,
    rawPayload: Record<string, unknown>,
    ip: string,
    currentToken: string | null,
    cookieToken: string | undefined,
    deps: LobbyAuthDeps
  ): Promise<string | null> {
    const rateLimiter = RateLimiter.getInstance();
    if (rateLimiter.isRateLimited("pin_auth", ip)) {
      const remaining = rateLimiter.getRemainingLockSeconds("pin_auth", ip);
      throw new Error(
        `Too many failed PIN attempts. Locked for ${remaining} seconds.`
      );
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
      if (!deps.sockets.hasOpenSocket(session.playerId)) {
        try {
          SessionRepository.getInstance().setPlayerOffline(session.playerId);
        } catch {
          // Ignore DB cleanup error
        }
      }
      return currentToken;
    }

    deps.room.kickedPlayerIds.delete(session.playerId);
    return this.syncAuthenticatedSocket(
      ws,
      session.sessionToken,
      session.playerId,
      session.name,
      deps
    );
  }

  // Restore session token for secondary or reconnecting device
  public handleRestoreSession(
    ws: WebSocket,
    rawPayload: Record<string, unknown>,
    currentToken: string | null,
    cookieToken: string | undefined,
    deps: LobbyAuthDeps
  ): string | null {
    const payloadToken = extractSessionToken(rawPayload.sessionToken);
    const token = payloadToken || cookieToken || currentToken;
    if (!token) {
      if (!currentToken) {
        sendSocketJson(ws, "AUTH_REQUIRED", {
          reason: "Session expired or invalid. Please sign in again.",
        });
      }
      return currentToken;
    }

    const player = SessionRepository.getInstance().getPlayerByToken(token);
    if (!player) {
      if (!currentToken) {
        sendSocketJson(ws, "AUTH_REQUIRED", {
          reason: "Session expired or invalid. Please sign in again.",
        });
      }
      return currentToken;
    }

    if (deps.room.kickedPlayerIds.has(player.player_id)) {
      sendSocketJson(ws, "PLAYER_KICKED", {
        playerId: player.player_id,
        reason: "You were removed from the room by the Host.",
      });
      ws.close(4003, "Kicked by Host");
      return null;
    }

    return this.syncAuthenticatedSocket(
      ws,
      token,
      player.player_id,
      player.player_name,
      deps
    );
  }

  // Bind socket and broadcast room/match state across devices
  private syncAuthenticatedSocket(
    ws: WebSocket,
    token: string,
    playerId: string,
    playerName: string,
    deps: LobbyAuthDeps
  ): string {
    deps.room.playerNames.set(playerId, playerName);
    deps.sockets.bindSocket(ws, token, playerId);

    const state = deps.room.getState();
    const isRoomMember = state.roomExists && deps.room.isMember(playerId);
    const wasOnline = isRoomMember && deps.room.isPlayerOnline(playerId);
    if (isRoomMember) {
      deps.room.addOrRestorePlayer(playerId, playerName);
      deps.room.persistLobbyState();
    }

    sendSocketJson(ws, "AUTH_SUCCESS", { playerId, name: playerName });
    deps.broadcastLobbyState();

    const gameManager = GameSessionManager.getInstance();
    const activeEngine = gameManager.getSession(deps.room.getRoomId());
    if (activeEngine) {
      if (isRoomMember && !wasOnline) {
        gameManager.broadcastGameSnapshot(
          deps.room.getRoomId(),
          activeEngine,
          deps.transport
        );
      } else {
        gameManager.sendPlayerSnapshot(
          activeEngine,
          playerId,
          deps.room.getRoomId(),
          deps.transport
        );
      }
    }

    return token;
  }
}
