import React, { useCallback, useMemo, useRef } from "react";
import type { Card } from "../../types/game";
import { GameTableView } from "./GameTableView";
import { useTableUi } from "./hooks/useTableUi";
import { useLiveTableSession } from "./hooks/useLiveTableSession";
import type { GameEventMessage } from "./utils/gameEventChoreography";
import type { DevForcedModalType } from "./utils/tableSelectors";
import type { TableSessionController } from "./types/tableSession";

export type { DevForcedModalType };

export interface GameTableScreenProps {
  onBackToLobby?: () => void;
  onKicked?: (reason: string) => void;
  isMock?: boolean;
}

// Live multiplayer table screen
export const GameTableScreen: React.FC<GameTableScreenProps> = ({
  onBackToLobby,
  onKicked,
}) => {
  const ui = useTableUi();
  const reconcileHandRef = useRef<(hand: Card[]) => void>(() => undefined);
  const newHandCardsRef = useRef<(cardIds: string[]) => void>(() => undefined);
  const gameEventRef = useRef<(event: GameEventMessage) => void>(() => undefined);
  const matchResetRef = useRef<() => void>(() => undefined);

  const handleHandReconcile = useCallback((hand: Card[]) => {
    reconcileHandRef.current(hand);
  }, []);

  const handleNewHandCards = useCallback((cardIds: string[]) => {
    newHandCardsRef.current(cardIds);
  }, []);

  const handleGameEvent = useCallback((event: GameEventMessage) => {
    gameEventRef.current(event);
  }, []);

  const handleMatchReset = useCallback(() => {
    matchResetRef.current();
  }, []);

  const liveSession = useLiveTableSession({
    enabled: true,
    onHandReconcile: handleHandReconcile,
    onNewHandCards: handleNewHandCards,
    onGameEvent: handleGameEvent,
    onMatchReset: handleMatchReset,
    onBackToLobby,
    onKicked,
    showError: ui.showError,
  });

  const bindHandReconcile = useCallback((fn: (hand: Card[]) => void) => {
    reconcileHandRef.current = fn;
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

  const session = useMemo<TableSessionController>(
    () => ({
      isMock: false,
      isWsConnected: liveSession.isWsConnected,
      state: liveSession.state,
      myHand: liveSession.myHand,
      myCharacters: liveSession.myCharacters,
      myHp: liveSession.myHp,
      myMaxHp: liveSession.myMaxHp,
      myEquipments: liveSession.myEquipments,
      myGreenCards: liveSession.myGreenCards,
      myJudgements: liveSession.myJudgements,
      sendLiveCommand: liveSession.sendLiveCommand,
      sendLobbyReset: liveSession.sendLobbyReset,
      sendDeleteMatch: liveSession.sendDeleteMatch,
      getMyPlayerId: liveSession.getMyPlayerId,
      getPlayers: liveSession.getPlayers,
    }),
    [liveSession]
  );

  return (
    <GameTableView
      session={session}
      ui={ui}
      onBackToLobby={onBackToLobby}
      bindHandReconcile={bindHandReconcile}
      bindNewHandCards={bindNewHandCards}
      bindGameEvent={bindGameEvent}
      bindMatchReset={bindMatchReset}
    />
  );
};
