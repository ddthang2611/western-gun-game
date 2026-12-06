import React, { useMemo } from "react";
import type {
  Character,
  GameOverInfo,
  GeneralStoreInfo,
  PendingReactionInfo,
} from "../../types/game";
import {
  initialMockState,
  mockCandidateCharacters,
} from "@data/mock/mockGameTable";
import { GameTableView } from "../GameTable/GameTableView";
import { useTableUi } from "../GameTable/hooks/useTableUi";
import { useMockTableSimulation } from "../GameTable/hooks/useMockTableSimulation";
import type { DevForcedModalType } from "../GameTable/utils/tableSelectors";
import type { TableSessionController } from "../GameTable/types/tableSession";

export interface MockGameTableScreenProps {
  onBackToLobby?: () => void;
  externalCharacters?: Character[];
  candidateCharactersOverride?: Character[];
  forcedModal?: DevForcedModalType;
  onCloseForcedModal?: () => void;
  mockScenarioReaction?: PendingReactionInfo | null;
  mockScenarioGeneralStore?: GeneralStoreInfo | null;
  mockScenarioGameOver?: GameOverInfo | null;
}

// Isolated mock game table for dev sandbox
export const MockGameTableScreen: React.FC<MockGameTableScreenProps> = ({
  onBackToLobby,
  externalCharacters,
  candidateCharactersOverride,
  forcedModal = null,
  onCloseForcedModal,
  mockScenarioReaction,
  mockScenarioGeneralStore,
  mockScenarioGameOver,
}) => {
  const ui = useTableUi();
  const mockSession = useMockTableSimulation({
    externalCharacters,
    showError: ui.showError,
  });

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
    <GameTableView
      session={session}
      ui={ui}
      onBackToLobby={onBackToLobby}
      forcedModal={forcedModal}
      onCloseForcedModal={onCloseForcedModal}
      mockScenarioReaction={mockScenarioReaction}
      mockScenarioGeneralStore={mockScenarioGeneralStore}
      mockScenarioGameOver={mockScenarioGameOver}
    />
  );
};
