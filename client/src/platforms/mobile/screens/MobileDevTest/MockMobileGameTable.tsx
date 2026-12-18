import React, { useMemo } from "react";
import type {
  Character,
  GameOverInfo,
  GeneralStoreInfo,
  PendingReactionInfo,
} from "@core/domain/types";
import type { DevForcedModalType } from "@core/table/modals/types";
import type { TableSessionController } from "@core/table/types/tableSession";
import { useMockTableSimulation } from "@core/table/hooks/useMockTableSimulation";
import { useTableUi } from "@core/table/hooks/useTableUi";
import {
  initialMockState,
  mockCandidateCharacters,
  type MockPlayerCount,
} from "@data/mock/mockGameTable";
import { MobileGameTable } from "../MobileGameTable/MobileGameTable";

export interface MockMobileGameTableProps {
  onBackToLobby?: () => void;
  externalCharacters?: Character[];
  candidateCharactersOverride?: Character[];
  forcedModal?: DevForcedModalType;
  onCloseForcedModal?: () => void;
  mockScenarioReaction?: PendingReactionInfo | null;
  mockScenarioGeneralStore?: GeneralStoreInfo | null;
  mockScenarioGameOver?: GameOverInfo | null;
  playerCount?: MockPlayerCount;
}

export const MockMobileGameTable: React.FC<MockMobileGameTableProps> = ({
  onBackToLobby,
  externalCharacters,
  candidateCharactersOverride,
  forcedModal = null,
  onCloseForcedModal,
  mockScenarioReaction,
  mockScenarioGeneralStore,
  mockScenarioGameOver,
  playerCount = 8,
}) => {
  const ui = useTableUi();
  const mockSession = useMockTableSimulation({
    externalCharacters,
    playerCount,
    showError: ui.showError,
  });

  // Draft order follows real seat order starting from the local player
  const mockPlayers = mockSession.state.players;
  const myPlayerId = mockSession.state.myPlayerId;
  const generalStore = useMemo<GeneralStoreInfo | null>(() => {
    if (!mockScenarioGeneralStore) return null;
    const seated = [...mockPlayers].sort(
      (a, b) => a.seatIndex - b.seatIndex
    );
    const meIdx = Math.max(
      0,
      seated.findIndex((p) => p.id === myPlayerId)
    );
    const draftOrder = [
      ...seated.slice(meIdx),
      ...seated.slice(0, meIdx),
    ].map((p) => p.id);
    return { ...mockScenarioGeneralStore, draftOrder };
  }, [mockScenarioGeneralStore, mockPlayers, myPlayerId]);

  const session = useMemo<TableSessionController>(
    () => ({
      isMock: true,
      isWsConnected: true,
      state: mockSession.state,
      myHand: mockSession.myHand,
      myCharacters: mockSession.myCharacters,
      myHp: mockSession.myHp,
      myMaxHp: mockSession.myMaxHp,
      myEquipments: mockSession.myEquipments,
      myGreenCards: mockSession.myGreenCards,
      myJudgements: mockSession.myJudgements,
      candidateCharactersFallback:
        candidateCharactersOverride || mockCandidateCharacters,
      topDiscardFallback: initialMockState.topDiscard,
      mockActions: mockSession,
    }),
    [candidateCharactersOverride, mockSession]
  );

  return (
    <MobileGameTable
      session={session}
      ui={ui}
      onBackToLobby={onBackToLobby}
      forcedModal={forcedModal}
      onCloseForcedModal={onCloseForcedModal}
      mockScenarioReaction={mockScenarioReaction}
      mockScenarioGeneralStore={generalStore}
      mockScenarioGameOver={mockScenarioGameOver}
    />
  );
};
