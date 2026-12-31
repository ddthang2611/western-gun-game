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
import type { MockEventPreviewEntry } from "@core/mock/mockDevScenarios";
import {
  initialMockState,
  mockCandidateCharacters,
  type MockPlayerCount,
} from "@core/mock/mockGameTable";
import { DesktopGameTable } from "../DesktopGameTable/DesktopGameTable";

export interface MockDesktopGameTableProps {
  onBackToLobby?: () => void;
  externalCharacters?: Character[];
  playerCount?: MockPlayerCount;
  candidateCharactersOverride?: Character[];
  forcedModal?: DevForcedModalType;
  onCloseForcedModal?: () => void;
  mockScenarioReaction?: PendingReactionInfo | null;
  mockScenarioGeneralStore?: GeneralStoreInfo | null;
  mockScenarioGameOver?: GameOverInfo | null;
  activeEventPreview?: MockEventPreviewEntry | null;
}

export const MockDesktopGameTable: React.FC<MockDesktopGameTableProps> = ({
  onBackToLobby,
  externalCharacters,
  playerCount = 4,
  candidateCharactersOverride,
  forcedModal = null,
  onCloseForcedModal,
  mockScenarioReaction,
  mockScenarioGeneralStore,
  mockScenarioGameOver,
  activeEventPreview = null,
}) => {
  const ui = useTableUi();
  const mockSession = useMockTableSimulation({
    externalCharacters,
    playerCount,
    showError: ui.showError,
  });

  const session = useMemo<TableSessionController>(
    () => ({
      isMock: true,
      isWsConnected: true,
      state: {
        ...mockSession.state,
        activeEvent: activeEventPreview
          ? activeEventPreview.event
          : mockSession.state.activeEvent,
        eventCapabilities: activeEventPreview
          ? activeEventPreview.eventCapabilities
          : mockSession.state.eventCapabilities,
      },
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
    [activeEventPreview, candidateCharactersOverride, mockSession]
  );

  return (
    <DesktopGameTable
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
