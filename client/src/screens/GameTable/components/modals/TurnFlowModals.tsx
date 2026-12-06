import React from "react";
import type {
  Character,
  GeneralStoreInfo,
  TableState,
} from "../../../../types/game";
import {
  CharacterSelectModal,
  GeneralStoreModal,
  TurnPromptModal,
} from "../../../../components/game";
import type {
  CardPickerConfig,
  DevForcedModalType,
  TableViewModel,
} from "../../utils/tableSelectors";
import type { MockModalHandlers } from "../../types/tableSession";

export interface TurnFlowModalsProps {
  state: TableState;
  vm: TableViewModel;
  isMock: boolean;
  effectiveCandidatePool: Character[];
  showCharSelectModal: boolean;
  setShowCharSelectModal: (open: boolean) => void;
  cardPickerConfig: CardPickerConfig;
  setCardPickerConfig: (cfg: CardPickerConfig) => void;
  forcedModal: DevForcedModalType;
  onCloseForcedModal?: () => void;
  mockScenarioGeneralStore?: GeneralStoreInfo | null;
  onSendLiveCommand: (type: string, payload?: Record<string, unknown>) => boolean;
  mockHandlers?: MockModalHandlers;
}

// Render character select, turn prompt, and store modals
export const TurnFlowModals: React.FC<TurnFlowModalsProps> = ({
  state,
  vm,
  isMock,
  effectiveCandidatePool,
  showCharSelectModal,
  setShowCharSelectModal,
  cardPickerConfig,
  setCardPickerConfig,
  forcedModal,
  onCloseForcedModal,
  mockScenarioGeneralStore,
  onSendLiveCommand,
  mockHandlers,
}) => {
  const { isTurnLocked, isArenaLocked, isStepAnimating, myPlayer, activeHand } = vm;
  const myCharSelect = state.pendingCharacterSelect;
  const isLiveCharSelectOpen =
    !isMock &&
    state.matchPhase === "CHARACTER_SELECT" &&
    Boolean(myCharSelect) &&
    !myCharSelect?.selectedCharacterIds?.length &&
    (myCharSelect?.candidates?.length ?? 0) > 0;
  const isCharSelectOpen =
    isLiveCharSelectOpen ||
    (isMock && (showCharSelectModal || forcedModal === "char_select"));

  const isArenaSettling = state.arenaChain?.status === "SETTLING";
  const isGeneralStoreOpen = !isMock
    ? Boolean(state.generalStore && state.generalStore.pool.length > 0) &&
      !isArenaSettling &&
      (!isStepAnimating || (state.generalStore?.currentPickerIndex ?? 0) > 0)
    : forcedModal === "general_store" && Boolean(mockScenarioGeneralStore);
  const effectiveGeneralStore = !isMock
    ? state.generalStore
    : mockScenarioGeneralStore;

  return (
    <>
      {isCharSelectOpen && (
        <CharacterSelectModal
          candidates={
            isLiveCharSelectOpen ? myCharSelect!.candidates : effectiveCandidatePool
          }
          dualMode={
            isLiveCharSelectOpen
              ? (myCharSelect!.requiredCount || 1) === 2
              : Boolean(state.dualCharacterMode)
          }
          hpRule={isLiveCharSelectOpen ? state.hpRule || "strict" : "strict"}
          isSheriff={isLiveCharSelectOpen ? Boolean(myPlayer?.isSheriff) : false}
          onCancel={
            isLiveCharSelectOpen
              ? undefined
              : () => {
                  setShowCharSelectModal(false);
                  onCloseForcedModal?.();
                }
          }
          onConfirm={(selectedCharacters) => {
            if (isLiveCharSelectOpen) {
              if (selectedCharacters.length > 0) {
                onSendLiveCommand("SELECT_CHARACTERS", {
                  characterIds: selectedCharacters.map((c) => c.id),
                });
              }
              return;
            }
            mockHandlers?.resetMockWithCharacters(selectedCharacters);
            setShowCharSelectModal(false);
            onCloseForcedModal?.();
          }}
        />
      )}

      {!isMock && !isArenaLocked && (
        <TurnPromptModal
          turnStartChoice={state.pendingTurnStartChoice}
          phase1Choice={state.pendingPhase1Choice}
          players={state.players}
          myHand={activeHand}
          myPlayerId={state.myPlayerId}
          topDiscard={state.topDiscard}
          disabled={isTurnLocked || isArenaLocked}
          isPickerOpen={cardPickerConfig.isOpen}
          onResolveTurnStart={(payload) => {
            if (!isTurnLocked && !isArenaLocked) {
              onSendLiveCommand("RESOLVE_TURN_START", payload);
            }
          }}
          onResolvePhase1={(payload) => {
            if (!isTurnLocked && !isArenaLocked) {
              onSendLiveCommand("RESOLVE_PHASE_1", payload);
            }
          }}
          onOpenStealPicker={(mode, targetPlayer) => {
            setCardPickerConfig({
              isOpen: true,
              targetPlayer,
              action: "steal",
              cardName:
                mode === "JESSE_STEAL_AND_DECK" ? "JESSE JONES" : "PAT BRENNAN",
              allowHand: mode === "JESSE_STEAL_AND_DECK",
              allowInPlay: mode === "PAT_BRENNAN_STEAL",
              stealContext: { mode },
            });
          }}
        />
      )}

      {isGeneralStoreOpen && effectiveGeneralStore && (
        <GeneralStoreModal
          store={effectiveGeneralStore}
          myPlayerId={state.myPlayerId}
          players={state.players}
          disabled={isTurnLocked}
          onPickCard={(cardId) => {
            if (!isMock) {
              if (isTurnLocked) return;
              onSendLiveCommand("SELECT_STOLEN_CARD", { cardId });
            } else {
              mockHandlers?.pickMockGeneralStoreCard(cardId, effectiveGeneralStore);
              onCloseForcedModal?.();
            }
          }}
        />
      )}
    </>
  );
};
