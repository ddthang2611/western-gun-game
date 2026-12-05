import { WebSocket } from "ws";
import { sendSocketJson } from "./ws_utils";

export interface SocketSessionMeta {
  token: string | null;
  playerId: string | null;
}

export class SocketConnectionRegistry {
  private connections: Map<string, WebSocket> = new Map();
  private playerSockets: Map<string, Set<WebSocket>> = new Map();
  private socketMeta: Map<WebSocket, SocketSessionMeta> = new Map();
  private tokenToPlayerId: Map<string, string> = new Map();
  private disconnectTimers: Map<string, NodeJS.Timeout> = new Map();

  // Initialize untracked socket entry
  public registerRawSocket(ws: WebSocket): void {
    this.socketMeta.set(ws, { token: null, playerId: null });
  }

  // Cancel pending offline grace timer
  public clearDisconnectTimer(playerId: string): void {
    const timer = this.disconnectTimers.get(playerId);
    if (timer) {
      clearTimeout(timer);
      this.disconnectTimers.delete(playerId);
    }
  }

  // Schedule delayed disconnect callback
  public scheduleDisconnectTimer(
    playerId: string,
    delayMs: number,
    onConfirmedOffline: () => void
  ): void {
    this.clearDisconnectTimer(playerId);
    const timer = setTimeout(() => {
      this.disconnectTimers.delete(playerId);
      if (this.hasOpenSocket(playerId)) return;
      onConfirmedOffline();
    }, delayMs);
    timer.unref?.();
    this.disconnectTimers.set(playerId, timer);
  }

  // Check if player holds open socket
  public hasOpenSocket(playerId: string): boolean {
    const set = this.playerSockets.get(playerId);
    if (!set) return false;
    for (const sock of set) {
      if (sock.readyState === WebSocket.OPEN) {
        return true;
      }
    }
    return false;
  }

  // Bind socket to authenticated player
  public bindSocket(ws: WebSocket, token: string, playerId: string): void {
    this.clearDisconnectTimer(playerId);
    const prev = this.socketMeta.get(ws);
    if (prev?.token && prev.token !== token) {
      this.releaseTokenMapping(ws, prev.token);
    }
    if (prev?.playerId && prev.playerId !== playerId) {
      const prevSet = this.playerSockets.get(prev.playerId);
      if (prevSet) {
        prevSet.delete(ws);
        if (prevSet.size === 0) {
          this.playerSockets.delete(prev.playerId);
        }
      }
    }

    this.socketMeta.set(ws, { token, playerId });
    this.tokenToPlayerId.set(token, playerId);
    this.connections.set(token, ws);

    let set = this.playerSockets.get(playerId);
    if (!set) {
      set = new Set();
      this.playerSockets.set(playerId, set);
    }
    set.add(ws);
  }

  // Detach socket from session maps
  public unbindSocket(ws: WebSocket): SocketSessionMeta {
    const meta = this.socketMeta.get(ws) || { token: null, playerId: null };
    this.socketMeta.delete(ws);

    if (meta.token) {
      this.releaseTokenMapping(ws, meta.token);
    }

    if (meta.playerId) {
      const set = this.playerSockets.get(meta.playerId);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          this.playerSockets.delete(meta.playerId);
        }
      }
    }

    return meta;
  }

  // Resolve player ID for socket
  public resolvePlayerId(ws: WebSocket, currentToken: string | null): string | undefined {
    const boundId = this.socketMeta.get(ws)?.playerId;
    if (boundId) return boundId;
    if (currentToken) return this.tokenToPlayerId.get(currentToken);
    return undefined;
  }

  public getConnectedPlayerIds(): string[] {
    return Array.from(new Set(this.tokenToPlayerId.values()));
  }

  public getPlayerIdByToken(token: string): string | undefined {
    return this.tokenToPlayerId.get(token);
  }

  // Remove and close player sockets
  public removePlayerSockets(
    playerId: string,
    closeCode: number,
    reason: string,
    notifyKicked: boolean
  ): void {
    this.clearDisconnectTimer(playerId);
    const socketsToClose = this.collectPlayerSockets(playerId);

    for (const [tok, pId] of Array.from(this.tokenToPlayerId.entries())) {
      if (pId === playerId) {
        this.connections.delete(tok);
        this.tokenToPlayerId.delete(tok);
      }
    }

    for (const targetWs of socketsToClose) {
      if (notifyKicked) {
        sendSocketJson(targetWs, "PLAYER_KICKED", { playerId, reason });
      }
      this.unbindSocket(targetWs);
      if (
        targetWs.readyState === WebSocket.OPEN ||
        targetWs.readyState === WebSocket.CONNECTING
      ) {
        try {
          targetWs.close(closeCode, reason);
        } catch {
          targetWs.terminate();
        }
      }
    }
    this.playerSockets.delete(playerId);
  }

  // Broadcast frame to all connected sockets
  public broadcastMessage(type: string, payload: unknown): void {
    const str = JSON.stringify({ type, payload });
    const recipients = new Set<WebSocket>();
    for (const set of this.playerSockets.values()) {
      for (const ws of set) recipients.add(ws);
    }
    for (const ws of this.connections.values()) {
      recipients.add(ws);
    }
    this.sendSerialized(recipients, str);
  }

  // Send frame to single player
  public sendToPlayer(playerId: string, type: string, payload: unknown): void {
    const str = JSON.stringify({ type, payload });
    this.sendSerialized(this.collectPlayerSockets(playerId), str);
  }

  // Send frame to multiple players
  public sendToPlayers(
    playerIds: Iterable<string>,
    type: string,
    payload: unknown
  ): void {
    const str = JSON.stringify({ type, payload });
    const recipients = new Set<WebSocket>();
    for (const playerId of playerIds) {
      for (const ws of this.collectPlayerSockets(playerId)) {
        recipients.add(ws);
      }
    }
    this.sendSerialized(recipients, str);
  }

  private releaseTokenMapping(ws: WebSocket, token: string): void {
    if (this.connections.get(token) !== ws) return;
    let replacement: WebSocket | null = null;
    for (const [otherWs, otherMeta] of this.socketMeta.entries()) {
      if (
        otherWs !== ws &&
        otherMeta.token === token &&
        otherWs.readyState === WebSocket.OPEN
      ) {
        replacement = otherWs;
        break;
      }
    }
    if (replacement) {
      this.connections.set(token, replacement);
    } else {
      this.connections.delete(token);
      this.tokenToPlayerId.delete(token);
    }
  }

  private collectPlayerSockets(playerId: string): Set<WebSocket> {
    const recipients = new Set<WebSocket>(this.playerSockets.get(playerId) || []);
    for (const [token, pId] of this.tokenToPlayerId.entries()) {
      if (pId === playerId) {
        const sock = this.connections.get(token);
        if (sock) recipients.add(sock);
      }
    }
    for (const [sock, meta] of this.socketMeta.entries()) {
      if (meta.playerId === playerId) {
        recipients.add(sock);
      }
    }
    return recipients;
  }

  private sendSerialized(recipients: Iterable<WebSocket>, str: string): void {
    for (const ws of recipients) {
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(str);
        } catch {
          // Ignore send failure on closing socket
        }
      }
    }
  }
}
