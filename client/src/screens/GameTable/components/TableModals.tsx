import React from "react";
import type {
  Character,
  GameOverInfo,
  GeneralStoreInfo,
  PendingReactionInfo,
  TableState,
} from "../../../types/game";
import type {
  CardPickerConfig,
  DevForcedModalType,
  TableViewModel,
} from "../utils/tableSelectors";
import type { MockModalHandlers } from "../types/tableSession";
import { TurnFlowModals } from "./modals/TurnFlowModals";
import { CombatInteractionModals } from "./modals/CombatInteractionModals";
import { MatchSystemModals } from "./modals/MatchSystemModals";

export type { MockModalHandlers };

export interface TableModalsProps {
  state: TableState;
  vm: TableViewModel;
  isMock: boolean;
  isWsConnected: boolean;
  discardCostIds: string[];
  effectiveCandidatePool: Character[];
  showCharSelectModal: boolean;
  setShowCharSelectModal: (open: boolean) => void;
  isCombatLogModalOpen: boolean;
  setIsCombatLogModalOpen: (open: boolean) => void;
  isDeleteMatchConfirmOpen?: boolean;
  onCancelDeleteMatch?: () => void;
  onConfirmDeleteMatch?: () => void;
  cardPickerConfig: CardPickerConfig;
  setCardPickerConfig: (cfg: CardPickerConfig) => void;
  forcedModal: DevForcedModalType;
  onCloseForcedModal?: () => void;
  mockScenarioReaction?: PendingReactionInfo | null;
  mockScenarioGeneralStore?: GeneralStoreInfo | null;
  mockScenarioGameOver?: GameOverInfo | null;
  onSendLiveCommand: (type: string, payload?: Record<string, unknown>) => boolean;
  onSendLobbyReset: () => void;
  onCancelSelection: () => void;
  onShowError: (message: string) => void;
  mockHandlers?: MockModalHandlers;
}

// Coordinate all table modal dialogs
export const TableModals: React.FC<TableModalsProps> = ({
  state,
  vm,
  isMock,
  isWsConnected,
  discardCostIds,
  effectiveCandidatePool,
  showCharSelectModal,
  setShowCharSelectModal,
  isCombatLogModalOpen,
  setIsCombatLogModalOpen,
  isDeleteMatchConfirmOpen = false,
  onCancelDeleteMatch,
  onConfirmDeleteMatch,
  cardPickerConfig,
  setCardPickerConfig,
  forcedModal,
  onCloseForcedModal,
  mockScenarioReaction,
  mockScenarioGeneralStore,
  mockScenarioGameOver,
  onSendLiveCommand,
  onSendLobbyReset,
  onCancelSelection,
  onShowError,
  mockHandlers,
}) => {
  return (
    <>
      <TurnFlowModals
        state={state}
        vm={vm}
        isMock={isMock}
        effectiveCandidatePool={effectiveCandidatePool}
        showCharSelectModal={showCharSelectModal}
        setShowCharSelectModal={setShowCharSelectModal}
        cardPickerConfig={cardPickerConfig}
        setCardPickerConfig={setCardPickerConfig}
        forcedModal={forcedModal}
        onCloseForcedModal={onCloseForcedModal}
        mockScenarioGeneralStore={mockScenarioGeneralStore}
        onSendLiveCommand={onSendLiveCommand}
        mockHandlers={mockHandlers}
      />

      <CombatInteractionModals
        state={state}
        vm={vm}
        isMock={isMock}
        isWsConnected={isWsConnected}
        discardCostIds={discardCostIds}
        cardPickerConfig={cardPickerConfig}
        setCardPickerConfig={setCardPickerConfig}
        forcedModal={forcedModal}
        onCloseForcedModal={onCloseForcedModal}
        mockScenarioReaction={mockScenarioReaction}
        onSendLiveCommand={onSendLiveCommand}
        onCancelSelection={onCancelSelection}
        onShowError={onShowError}
        mockHandlers={mockHandlers}
      />

      <MatchSystemModals
        state={state}
        isMock={isMock}
        isArenaLocked={vm.isArenaLocked}
        isCombatLogModalOpen={isCombatLogModalOpen}
        setIsCombatLogModalOpen={setIsCombatLogModalOpen}
        isDeleteMatchConfirmOpen={isDeleteMatchConfirmOpen}
        onCancelDeleteMatch={onCancelDeleteMatch}
        onConfirmDeleteMatch={onConfirmDeleteMatch}
        forcedModal={forcedModal}
        onCloseForcedModal={onCloseForcedModal}
        mockScenarioGameOver={mockScenarioGameOver}
        onSendLobbyReset={onSendLobbyReset}
      />
    </>
  );
};
