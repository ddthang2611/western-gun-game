import React, { useMemo } from "react";
import type {
  Character,
  GameOverInfo,
  GeneralStoreInfo,
  PendingReactionInfo,
} from "../../types/game";
import { initialMockState, mockCandidateHeroes } from "@data/mock/mockGameTable";
import { GameTableView } from "../GameTable/GameTableView";
import { useTableUi } from "../GameTable/hooks/useTableUi";
import { useMockTableSimulation } from "../GameTable/hooks/useMockTableSimulation";
import type { DevForcedModalType } from "../GameTable/utils/tableSelectors";
import type { TableSessionController } from "../GameTable/types/tableSession";

export interface MockGameTableScreenProps {
  onBackToLobby?: () => void;
  externalHeroes?: Character[];
  candidateHeroesOverride?: Character[];
  forcedModal?: DevForcedModalType;
  onCloseForcedModal?: () => void;
  mockScenarioReaction?: PendingReactionInfo | null;
  mockScenarioGeneralStore?: GeneralStoreInfo | null;
  mockScenarioGameOver?: GameOverInfo | null;
}

// Isolated mock game table for dev sandbox
export const MockGameTableScreen: React.FC<MockGameTableScreenProps> = ({
  onBackToLobby,
  externalHeroes,
  candidateHeroesOverride,
  forcedModal = null,
  onCloseForcedModal,
  mockScenarioReaction,
  mockScenarioGeneralStore,
  mockScenarioGameOver,
}) => {
  const ui = useTableUi();
  const mockSession = useMockTableSimulation({
    externalHeroes,
    showError: ui.showError,
  });

  const session = useMemo<TableSessionController>(
    () => ({
      isMock: true,
      isWsConnected: true,
      state: mockSession.state,
      myHand: mockSession.myHand,
      myHeroes: mockSession.myHeroes,
      myHp: mockSession.myHp,
      myMaxHp: mockSession.myMaxHp,
      myEquipments: mockSession.myEquipments,
      myGreenCards: mockSession.myGreenCards,
      myJudgements: mockSession.myJudgements,
      candidateHeroesFallback: candidateHeroesOverride || mockCandidateHeroes,
      topDiscardFallback: initialMockState.topDiscard,
      mockActions: mockSession,
    }),
    [candidateHeroesOverride, mockSession]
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
