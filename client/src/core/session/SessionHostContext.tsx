import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { Card } from "@core/domain/types";
import type { AuthUser } from "@core/network/useAuthSession";
import { useGameSocket } from "@core/network/useGameSocket";
import type { GameEventMessage } from "@core/table/utils/gameEventChoreography";
import type {
  TableSessionController,
  TableUiController,
} from "@core/table/types/tableSession";
import { useLiveTableSession } from "@core/table/hooks/useLiveTableSession";
import { useTableUi } from "@core/table/hooks/useTableUi";
import { useLobbySession } from "./useLobbySession";

export type ActiveScreen = "auth" | "lobby" | "table" | "dev-test";

export interface SessionHostContextValue {
  currentScreen: ActiveScreen;
  currentUser: AuthUser | null;
  authNotice: string | null;
  clearAuthNotice: () => void;
  returnedFromTable: boolean;
  lobbySession: ReturnType<typeof useLobbySession>;
  tableSession: TableSessionController;
  tableUi: TableUiController;
  handleAuthenticated: (user: AuthUser) => void;
  openDevTest: () => void;
  exitDevTest: () => void;
  enterTableFromLobby: () => void;
  returnToLobbyFromTable: () => void;
  bindHandReconcile: (fn: (hand: Card[]) => void) => void;
  bindNewHandCards: (fn: (cardIds: string[]) => void) => void;
  bindGameEvent: (fn: (event: GameEventMessage) => void) => void;
  bindMatchReset: (fn: () => void) => void;
}

const SessionHostContext = createContext<SessionHostContextValue | null>(null);

const NOOP = () => undefined;

function getInitialScreen(): ActiveScreen {
  if (
    typeof window !== "undefined" &&
    window.location.pathname.replace(/\/+$/, "") === "/dev-test"
  ) {
    return "dev-test";
  }
  return "auth";
}

// Persist auth, lobby, WS, and table session across platform swaps
export const SessionHostProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [currentScreen, setCurrentScreen] = useState<ActiveScreen>(getInitialScreen);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [returnedFromTable, setReturnedFromTable] = useState(false);

  const { reconnectSocket } = useGameSocket();
  const tableUi = useTableUi();
  const handReconcileRef = useRef<(hand: Card[]) => void>(NOOP);
  const newHandCardsRef = useRef<(cardIds: string[]) => void>(NOOP);
  const gameEventRef = useRef<(event: GameEventMessage) => void>(NOOP);
  const matchResetRef = useRef<() => void>(NOOP);
  const clearLobbyErrorRef = useRef<() => void>(NOOP);
  const resetLobbySessionRef = useRef<() => void>(NOOP);
  const resetTableSessionRef = useRef<() => void>(NOOP);

  const bindHandReconcile = useCallback((fn: (hand: Card[]) => void) => {
    handReconcileRef.current = fn;
  }, []);

  const bindNewHandCards = useCallback((fn: (cardIds: string[]) => void) => {
    newHandCardsRef.current = fn;
  }, []);

  const bindGameEvent = useCallback((fn: (event: GameEventMessage) => void) => {
    gameEventRef.current = fn;
  }, []);

  const bindMatchReset = useCallback((fn: () => void) => {
    matchResetRef.current = fn;
  }, []);

  const clearAuthNotice = useCallback(() => {
    setAuthNotice(null);
  }, []);

  const handleAuthenticated = useCallback(
    (user: AuthUser) => {
      reconnectSocket();
      setAuthNotice(null);
      setCurrentUser(user);
      setCurrentScreen((prev) => (prev === "dev-test" ? prev : "lobby"));
    },
    [reconnectSocket]
  );

  const handleLogout = useCallback(() => {
    setCurrentUser(null);
    setAuthNotice(null);
    setReturnedFromTable(false);
    resetLobbySessionRef.current();
    resetTableSessionRef.current();
    tableUi.resetUi();
    setCurrentScreen("auth");
  }, [tableUi]);

  const handleKicked = useCallback(
    (reason: string) => {
      setCurrentUser(null);
      setAuthNotice(reason);
      setReturnedFromTable(false);
      resetLobbySessionRef.current();
      resetTableSessionRef.current();
      tableUi.resetUi();
      setCurrentScreen("auth");
    },
    [tableUi]
  );

  const handleStartGame = useCallback(() => {
    setReturnedFromTable(false);
    clearLobbyErrorRef.current();
    setCurrentScreen("table");
  }, []);

  const handleBackToLobby = useCallback(() => {
    setReturnedFromTable(true);
    clearLobbyErrorRef.current();
    resetTableSessionRef.current();
    tableUi.resetUi();
    setCurrentScreen("lobby");
  }, [tableUi]);

  const lobbySession = useLobbySession({
    currentUser: currentUser ?? undefined,
    autoJoinInGame:
      currentScreen === "lobby" && Boolean(currentUser) && !returnedFromTable,
    isTableActive: currentScreen === "table",
    onStartGame: handleStartGame,
    onLogout: handleLogout,
    onKicked: handleKicked,
  });

  const liveTable = useLiveTableSession({
    enabled: currentScreen === "table" && Boolean(currentUser),
    onHandReconcile: useCallback((hand: Card[]) => {
      handReconcileRef.current(hand);
    }, []),
    onNewHandCards: useCallback((cardIds: string[]) => {
      newHandCardsRef.current(cardIds);
    }, []),
    onGameEvent: useCallback((event: GameEventMessage) => {
      gameEventRef.current(event);
    }, []),
    onMatchReset: useCallback(() => {
      matchResetRef.current();
    }, []),
    onBackToLobby: handleBackToLobby,
    showError: tableUi.showError,
  });

  useEffect(() => {
    clearLobbyErrorRef.current = lobbySession.clearError;
    resetLobbySessionRef.current = lobbySession.resetLobbySession;
    resetTableSessionRef.current = liveTable.resetTableSession;
  }, [
    lobbySession.clearError,
    lobbySession.resetLobbySession,
    liveTable.resetTableSession,
  ]);

  const tableSession = useMemo<TableSessionController>(
    () => ({
      isMock: false,
      isWsConnected: liveTable.isWsConnected,
      state: liveTable.state,
      myHand: liveTable.myHand,
      myCharacters: liveTable.myCharacters,
      myHp: liveTable.myHp,
      myMaxHp: liveTable.myMaxHp,
      myEquipments: liveTable.myEquipments,
      myGreenCards: liveTable.myGreenCards,
      myJudgements: liveTable.myJudgements,
      sendLiveCommand: liveTable.sendLiveCommand,
      sendLobbyReset: liveTable.sendLobbyReset,
      sendDeleteMatch: liveTable.sendDeleteMatch,
      getMyPlayerId: liveTable.getMyPlayerId,
      getPlayers: liveTable.getPlayers,
    }),
    [liveTable]
  );

  const openDevTest = useCallback(() => {
    if (typeof window !== "undefined") {
      window.history.pushState(null, "", "/dev-test");
    }
    setCurrentScreen("dev-test");
  }, []);

  const exitDevTest = useCallback(() => {
    if (typeof window !== "undefined") {
      window.history.pushState(null, "", "/");
    }
    setCurrentScreen(currentUser ? "lobby" : "auth");
  }, [currentUser]);

  const value = useMemo<SessionHostContextValue>(
    () => ({
      currentScreen,
      currentUser,
      authNotice,
      clearAuthNotice,
      returnedFromTable,
      lobbySession,
      tableSession,
      tableUi,
      handleAuthenticated,
      openDevTest,
      exitDevTest,
      enterTableFromLobby: handleStartGame,
      returnToLobbyFromTable: handleBackToLobby,
      bindHandReconcile,
      bindNewHandCards,
      bindGameEvent,
      bindMatchReset,
    }),
    [
      authNotice,
      bindGameEvent,
      bindHandReconcile,
      bindMatchReset,
      bindNewHandCards,
      clearAuthNotice,
      currentScreen,
      currentUser,
      exitDevTest,
      handleAuthenticated,
      handleBackToLobby,
      handleStartGame,
      lobbySession,
      openDevTest,
      returnedFromTable,
      tableSession,
      tableUi,
    ]
  );

  return (
    <SessionHostContext.Provider value={value}>
      {children}
    </SessionHostContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export function useSessionHost(): SessionHostContextValue {
  const ctx = useContext(SessionHostContext);
  if (!ctx) {
    throw new Error("useSessionHost must be used within SessionHostProvider");
  }
  return ctx;
}
