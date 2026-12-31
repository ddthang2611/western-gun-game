import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BotDifficultyMode, ExpansionOptionInfo, LobbyState } from "@core/domain/types";
import {
  isExpansionHostToggleable,
  resolveExpansionCatalog,
} from "@core/domain/expansions";
import { useI18n } from "@core/i18n";
import { useGameSocket } from "@core/network/useGameSocket";

export interface CreateRoomPayload {
  roomName: string;
  targetPlayers: number;
  expansions: string[];
  autoFillBots: boolean;
  botDifficulty?: BotDifficultyMode;
}

export type HostConfirmAction = "delete_match" | "delete_room" | null;

export interface UseLobbySessionParams {
  currentUser?: { playerId: string; name: string };
  autoJoinInGame: boolean;
  isTableActive?: boolean;
  onStartGame?: () => void;
  onLogout?: () => void;
  onKicked?: (reason: string) => void;
}

type LobbyErrorState =
  | { kind: "none" }
  | { kind: "ui"; key: string; params?: Record<string, string | number> }
  | {
      kind: "error";
      code?: string;
      message?: string;
      params?: Record<string, string | number>;
    };

// Manage lobby state, status polling, and commands
export function useLobbySession({
  currentUser,
  autoJoinInGame,
  isTableActive = false,
  onStartGame,
  onLogout,
  onKicked,
}: UseLobbySessionParams) {
  const { t, tError } = useI18n();
  const { isConnected, sendMessage, subscribe, connectSocket, disconnectSocket } = useGameSocket();

  const [socketPlayerId, setSocketPlayerId] = useState("");
  const myPlayerId = currentUser ? socketPlayerId || currentUser.playerId : "";
  const [errorState, setErrorState] = useState<LobbyErrorState>({ kind: "none" });
  const errorMessage = useMemo(() => {
    if (errorState.kind === "none") return "";
    if (errorState.kind === "ui") return t(errorState.key, errorState.params);
    return tError({
      code: errorState.code,
      message: errorState.message,
      params: errorState.params,
    });
  }, [errorState, t, tError]);
  const [isDbLocked, setIsDbLocked] = useState(false);
  const [isSessionLocked, setIsSessionLocked] = useState(false);
  const [lobbyState, setLobbyState] = useState<LobbyState | null>(null);
  const [statusExpansions, setStatusExpansions] = useState<ExpansionOptionInfo[]>([]);
  const [lanUrls, setLanUrls] = useState<string[]>([]);
  const [tunnelUrl, setTunnelUrl] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<HostConfirmAction>(null);

  const prevStatusRef = useRef<string | null>(null);
  const hasAutoLaunchedRef = useRef(false);
  const autoJoinInGameRef = useRef(autoJoinInGame);
  const isTableActiveRef = useRef(isTableActive);
  const onStartGameRef = useRef(onStartGame);
  const onLogoutRef = useRef(onLogout);
  const onKickedRef = useRef(onKicked);
  const initialPlayerIdRef = useRef(currentUser?.playerId || "");
  const myPlayerIdRef = useRef(currentUser?.playerId || "");
  const tRef = useRef(t);
  const tErrorRef = useRef(tError);

  useEffect(() => {
    autoJoinInGameRef.current = autoJoinInGame;
    isTableActiveRef.current = isTableActive;
    onStartGameRef.current = onStartGame;
    onLogoutRef.current = onLogout;
    onKickedRef.current = onKicked;
    tRef.current = t;
    tErrorRef.current = tError;
  }, [autoJoinInGame, isTableActive, onStartGame, onLogout, onKicked, t, tError]);

  const clearError = useCallback(() => {
    setErrorState({ kind: "none" });
  }, []);

  const resetLobbySession = useCallback(() => {
    setLobbyState(null);
    setErrorState({ kind: "none" });
    setIsSessionLocked(false);
    setConfirmAction(null);
    setSocketPlayerId("");
    initialPlayerIdRef.current = "";
    myPlayerIdRef.current = "";
    prevStatusRef.current = null;
    hasAutoLaunchedRef.current = false;
  }, []);

  // Bind socket lifecycle strictly to authenticated user
  useEffect(() => {
    if (!currentUser) {
      disconnectSocket();
      initialPlayerIdRef.current = "";
      myPlayerIdRef.current = "";
      prevStatusRef.current = null;
      hasAutoLaunchedRef.current = false;
      return;
    }

    myPlayerIdRef.current = myPlayerId;
    if (!initialPlayerIdRef.current) {
      initialPlayerIdRef.current = currentUser.playerId;
    }

    if (!isSessionLocked) {
      connectSocket();
    }
  }, [currentUser, myPlayerId, isSessionLocked, connectSocket, disconnectSocket]);

  const refreshStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/status");
      if (!res.ok) return;
      const data = await res.json();
      if (!data) return;

      const locked = data.status === "locked" || data.requiresUnlock === true;
      setIsDbLocked(locked);

      if (Array.isArray(data.lanIps)) {
        const port = data.port || window.location.port;
        setLanUrls(data.lanIps.map((ip: string) => (port ? `http://${ip}:${port}` : `http://${ip}`)));
      }
      if (Array.isArray(data.expansionCatalog)) {
        setStatusExpansions(data.expansionCatalog);
      }
      setTunnelUrl(
        typeof data.tunnelUrl === "string" && data.tunnelUrl ? data.tunnelUrl : null
      );
    } catch {
      // Ignore status fetch failure
    }
  }, []);

  useEffect(() => {
    if (!currentUser || isTableActive) return;
    const initialTimer = window.setTimeout(() => {
      void refreshStatus();
    }, 0);
    const pollTimer = window.setInterval(() => {
      void refreshStatus();
    }, 4000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(pollTimer);
    };
  }, [currentUser, isTableActive, refreshStatus]);

  useEffect(() => {
    if (isConnected && currentUser && !isSessionLocked) {
      sendMessage("SYNC_LOBBY");
    }
  }, [isConnected, currentUser, isSessionLocked, sendMessage]);

  useEffect(() => {
    const unsubscribe = subscribe((msg) => {
      switch (msg.type) {
        case "AUTH_SUCCESS": {
          const incomingId =
            typeof msg.payload?.playerId === "string" ? msg.payload.playerId : "";
          const incomingName =
            typeof msg.payload?.name === "string"
              ? msg.payload.name
              : tRef.current("lobby.errors.anotherPlayer");

          if (
            initialPlayerIdRef.current &&
            incomingId &&
            initialPlayerIdRef.current !== incomingId
          ) {
            const lockReason = tRef.current("lobby.errors.sessionSwitched", {
              name: incomingName,
            });
            setIsSessionLocked(true);
            setErrorState({
              kind: "ui",
              key: "lobby.errors.sessionSwitched",
              params: { name: incomingName },
            });
            disconnectSocket();
            onKickedRef.current?.(lockReason);
            return;
          }

          if (!initialPlayerIdRef.current && incomingId) {
            initialPlayerIdRef.current = incomingId;
            myPlayerIdRef.current = incomingId;
            setSocketPlayerId(incomingId);
          }
          break;
        }

        case "AUTH_REQUIRED": {
          const reason =
            typeof msg.payload?.reason === "string"
              ? msg.payload.reason
              : tErrorRef.current({ code: "SESSION_EXPIRED" });
          disconnectSocket();
          setLobbyState(null);
          if (onKickedRef.current) {
            onKickedRef.current(reason);
          } else if (onLogoutRef.current) {
            onLogoutRef.current();
          } else {
            setErrorState({ kind: "error", message: reason });
          }
          break;
        }

        case "DATABASE_UNLOCKED": {
          setIsDbLocked(false);
          setErrorState({ kind: "none" });
          void refreshStatus();
          sendMessage("SYNC_LOBBY");
          break;
        }

        case "LOBBY_STATE": {
          const nextState = msg.payload as unknown as LobbyState;
          if (!nextState) break;
          const prevStatus = prevStatusRef.current;
          const newStatus = nextState.status;
          prevStatusRef.current = newStatus;
          setLobbyState(nextState);

          if (!nextState.roomExists || newStatus === "waiting") {
            hasAutoLaunchedRef.current = false;
            setConfirmAction(null);
          }
          if (!nextState.roomExists || (prevStatus && prevStatus !== newStatus)) {
            setErrorState({ kind: "none" });
          }

          const activeId = myPlayerIdRef.current;
          const isParticipant =
            Boolean(activeId) &&
            Array.isArray(nextState.players) &&
            nextState.players.some((p) => p.id === activeId);
          const shouldAutoTransition =
            newStatus === "in_game" &&
            isParticipant &&
            (prevStatus === "waiting" || autoJoinInGameRef.current);

          if (shouldAutoTransition && !hasAutoLaunchedRef.current) {
            hasAutoLaunchedRef.current = true;
            onStartGameRef.current?.();
          }
          break;
        }

        case "PLAYER_KICKED": {
          const reason =
            typeof msg.payload?.reason === "string"
              ? msg.payload.reason
              : tErrorRef.current({ code: "KICKED_FROM_ROOM" });
          disconnectSocket();
          fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
          if (onKickedRef.current) {
            onKickedRef.current(reason);
          } else {
            setErrorState({ kind: "error", message: reason });
          }
          break;
        }

        case "ERROR": {
          const scope =
            typeof msg.payload?.scope === "string"
              ? msg.payload.scope
              : undefined;
          if (scope === "game" || (isTableActiveRef.current && scope !== "lobby")) {
            break;
          }
          setErrorState({
            kind: "error",
            code: typeof msg.payload?.code === "string" ? msg.payload.code : undefined,
            message:
              typeof msg.payload?.message === "string" ? msg.payload.message : undefined,
            params: (msg.payload?.params as Record<string, string | number>) || undefined,
          });
          break;
        }

        default:
          break;
      }
    });

    return unsubscribe;
  }, [subscribe, disconnectSocket, refreshStatus, sendMessage]);

  const expansionOptions = useMemo(
    () => resolveExpansionCatalog(lobbyState?.expansionCatalog || statusExpansions),
    [lobbyState?.expansionCatalog, statusExpansions]
  );

  const handleLogoutClick = useCallback(async () => {
    disconnectSocket();
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Ignore logout request errors
    }
    setLobbyState(null);
    onLogout?.();
  }, [disconnectSocket, onLogout]);

  const toggleReady = useCallback(() => {
    if (!lobbyState) {
      setErrorState({ kind: "ui", key: "lobby.errors.syncingRoom" });
      sendMessage("SYNC_LOBBY");
      return;
    }
    const player = lobbyState.players.find((p) => p.id === myPlayerId);
    if (!player) {
      setErrorState({ kind: "ui", key: "lobby.errors.joinFirst" });
      return;
    }
    setErrorState({ kind: "none" });
    sendMessage("SET_READY", { isReady: !player.isReady });
  }, [lobbyState, myPlayerId, sendMessage]);

  const updateSetting = useCallback(
    (key: string, value: unknown) => {
      if (!lobbyState) return;
      if (lobbyState.hostId !== myPlayerId) {
        setErrorState({ kind: "error", code: "HOST_ONLY_SETTINGS" });
        return;
      }
      if (lobbyState.status !== "waiting") {
        setErrorState({ kind: "error", code: "MATCH_IN_PROGRESS" });
        return;
      }
      setErrorState({ kind: "none" });
      sendMessage("UPDATE_SETTINGS", { [key]: value });
    },
    [lobbyState, myPlayerId, sendMessage]
  );

  const toggleExpansion = useCallback(
    (expId: string, enabled: boolean) => {
      if (!lobbyState) return;
      if (lobbyState.hostId !== myPlayerId) {
        setErrorState({ kind: "error", code: "HOST_ONLY_SETTINGS" });
        return;
      }
      if (lobbyState.status !== "waiting") {
        setErrorState({ kind: "error", code: "MATCH_IN_PROGRESS" });
        return;
      }
      const option = expansionOptions.find((e) => e.id === expId);
      if (!option || !isExpansionHostToggleable(option)) {
        setErrorState({ kind: "error", code: "EXPANSION_LOCKED" });
        return;
      }
      const current = new Set(lobbyState.settings.expansions || ["base"]);
      current.add("base");
      if (enabled) {
        current.add(expId);
      } else {
        current.delete(expId);
      }
      updateSetting("expansions", Array.from(current));
    },
    [expansionOptions, lobbyState, myPlayerId, updateSetting]
  );

  const handleKickPlayer = useCallback(
    (targetPlayerId: string) => {
      if (!lobbyState || lobbyState.hostId !== myPlayerId) return;
      setErrorState({ kind: "none" });
      sendMessage("KICK_PLAYER", { playerId: targetPlayerId });
    },
    [lobbyState, myPlayerId, sendMessage]
  );

  const handleAddBot = useCallback(() => {
    if (!lobbyState || lobbyState.hostId !== myPlayerId) return;
    setErrorState({ kind: "none" });
    sendMessage("ADD_BOT", {});
  }, [lobbyState, myPlayerId, sendMessage]);

  const handleRemoveBot = useCallback(
    (botId: string) => {
      if (!lobbyState || lobbyState.hostId !== myPlayerId) return;
      setErrorState({ kind: "none" });
      sendMessage("REMOVE_BOT", { playerId: botId });
    },
    [lobbyState, myPlayerId, sendMessage]
  );

  const handleFillBots = useCallback(() => {
    if (!lobbyState || lobbyState.hostId !== myPlayerId) return;
    setErrorState({ kind: "none" });
    sendMessage("FILL_BOTS", {});
  }, [lobbyState, myPlayerId, sendMessage]);

  const handleCopyUrl = useCallback(async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      window.setTimeout(
        () => setCopiedUrl((curr) => (curr === url ? null : curr)),
        2000
      );
    } catch {
      setErrorState({ kind: "ui", key: "lobby.errors.clipboardUnavailable" });
    }
  }, []);

  const handleCreateRoom = useCallback(
    (payload: CreateRoomPayload) => {
      setErrorState({ kind: "none" });
      sendMessage("CREATE_ROOM", {
        roomName: payload.roomName,
        targetPlayers: payload.targetPlayers,
        expansions: payload.expansions,
        autoFillBots: payload.autoFillBots,
        botDifficulty: payload.botDifficulty,
      });
    },
    [sendMessage]
  );

  const handleJoinRoom = useCallback(() => {
    setErrorState({ kind: "none" });
    sendMessage("JOIN_ROOM", {});
  }, [sendMessage]);

  const handleLeaveRoom = useCallback(() => {
    setErrorState({ kind: "none" });
    sendMessage("LEAVE_ROOM", {});
  }, [sendMessage]);

  const handleStartGame = useCallback(() => {
    if (!lobbyState) return;
    setErrorState({ kind: "none" });
    sendMessage("START_GAME", {});
  }, [lobbyState, sendMessage]);

  const handleConfirmHostAction = useCallback(() => {
    if (!confirmAction) return;
    setErrorState({ kind: "none" });
    if (confirmAction === "delete_match") {
      sendMessage("DELETE_MATCH", {});
    } else if (confirmAction === "delete_room") {
      sendMessage("DELETE_ROOM", {});
    }
    setConfirmAction(null);
  }, [confirmAction, sendMessage]);

  // Re-open closed socket before requesting lobby sync
  const retrySync = useCallback(() => {
    if (!currentUser || isSessionLocked) return;
    setErrorState({ kind: "none" });
    if (!isConnected) {
      connectSocket();
    }
    sendMessage("SYNC_LOBBY");
  }, [currentUser, isSessionLocked, isConnected, connectSocket, sendMessage]);

  const me = lobbyState?.players.find((p) => p.id === myPlayerId);
  const isHost = lobbyState?.hostId === myPlayerId;
  const targetPlayers = lobbyState?.settings?.targetPlayers ?? lobbyState?.maxPlayers ?? 5;
  const autoFillBots = lobbyState?.settings?.autoFillBots ?? true;
  const botDifficulty: BotDifficultyMode = lobbyState?.settings?.botDifficulty ?? "normal";
  const seatedPlayers = lobbyState?.players || [];
  const botCount = seatedPlayers.filter((p) => p.isBot).length;
  const humanPlayersList = seatedPlayers.filter((p) => !p.isBot);
  const humanCount = humanPlayersList.length;
  const onlineHumans = humanPlayersList.filter((p) => p.isOnline);
  const onlineBots = seatedPlayers.filter((p) => p.isBot);
  const activeCount = onlineHumans.length + onlineBots.length;
  const minPlayers = lobbyState?.minPlayers ?? 3;
  const allReady =
    onlineHumans.length > 0 && onlineHumans.every((p) => p.isHost || p.isReady);
  const unreadyNames = onlineHumans
    .filter((p) => !p.isHost && !p.isReady)
    .map((p) => p.name);
  const projectedAutoBots = autoFillBots
    ? Math.max(0, targetPlayers - seatedPlayers.length)
    : 0;
  const effectiveCount = activeCount + projectedAutoBots;
  const showReplaceBotHint = Boolean(
    lobbyState?.roomExists &&
      lobbyState.status === "waiting" &&
      humanCount < targetPlayers &&
      seatedPlayers.length >= targetPlayers &&
      botCount > 0
  );

  return {
    t,
    isConnected,
    myPlayerId,
    errorMessage,
    isDbLocked,
    isSessionLocked,
    lobbyState,
    expansionOptions,
    lanUrls,
    tunnelUrl,
    copiedUrl,
    confirmAction,
    setConfirmAction,
    me,
    isHost,
    targetPlayers,
    autoFillBots,
    botDifficulty,
    seatedPlayers,
    botCount,
    humanCount,
    activeCount,
    minPlayers,
    allReady,
    unreadyNames,
    projectedAutoBots,
    effectiveCount,
    showReplaceBotHint,
    clearError,
    resetLobbySession,
    retrySync,
    handleLogoutClick,
    toggleReady,
    updateSetting,
    toggleExpansion,
    handleKickPlayer,
    handleAddBot,
    handleRemoveBot,
    handleFillBots,
    handleCopyUrl,
    handleCreateRoom,
    handleJoinRoom,
    handleLeaveRoom,
    handleStartGame,
    handleConfirmHostAction,
  };
}
