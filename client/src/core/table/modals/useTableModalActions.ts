import { useCallback } from "react";
import type {
  Character,
  GameActionPayload,
  GameOverInfo,
  GeneralStoreInfo,
  PendingReactionInfo,
  Player,
} from "@core/domain/types";
import { useI18n } from "@core/i18n";
import type { useTableController } from "@core/table/hooks/useTableController";
import type {
  DevForcedModalType,
  SelectedTargetCard,
} from "@core/table/modals/types";
import type {
  MockModalHandlers,
  TableSessionController,
  TableUiController,
} from "@core/table/types/tableSession";

export interface UseTableModalActionsParams {
  session: TableSessionController;
  ui: TableUiController;
  controller: ReturnType<typeof useTableController>;
  forcedModal?: DevForcedModalType;
  onCloseForcedModal?: () => void;
  mockScenarioReaction?: PendingReactionInfo | null;
  mockScenarioGeneralStore?: GeneralStoreInfo | null;
  mockScenarioGameOver?: GameOverInfo | null;
}

const NOOP_SEND = () => false;
const NOOP_VOID = () => undefined;

export function mapRegionToTargetArea(
  region: string
): "HAND" | "EQUIPMENT" | "GREEN" | "JUDGEMENT" {
  if (region === "equipment") return "EQUIPMENT";
  if (region === "green") return "GREEN";
  if (region === "judgement") return "JUDGEMENT";
  return "HAND";
}

// Share modal command handlers across desktop and mobile
export function useTableModalActions({
  session,
  ui,
  controller,
  forcedModal = null,
  onCloseForcedModal,
  mockScenarioReaction,
  mockScenarioGeneralStore,
  mockScenarioGameOver,
}: UseTableModalActionsParams) {
  const { t } = useI18n();
  const { state, isMock, isWsConnected } = session;
  const { vm, selection, modalGates, confirmDeleteMatch, effectiveCandidatePool } =
    controller;
  const onSendLiveCommand = session.sendLiveCommand || NOOP_SEND;
  const onSendLobbyReset = session.sendLobbyReset || NOOP_VOID;
  const mockHandlers: MockModalHandlers | undefined = session.mockActions;

  const effectiveDefenseReaction = !isMock
    ? state.myPendingReaction
    : mockScenarioReaction;
  const effectiveGeneralStore = !isMock
    ? state.generalStore
    : mockScenarioGeneralStore;
  const effectiveGameOver = !isMock ? state.gameOver : mockScenarioGameOver;
  const myCharSelect = state.pendingCharacterSelect;
  const charCandidates: Character[] = modalGates.isLiveCharSelectOpen
    ? myCharSelect!.candidates
    : effectiveCandidatePool;
  const charSelectDualMode = modalGates.isLiveCharSelectOpen
    ? (myCharSelect!.requiredCount || 1) === 2
    : Boolean(state.dualCharacterMode);
  const charSelectHpRule = modalGates.isLiveCharSelectOpen
    ? state.hpRule || "strict"
    : "strict";
  const charSelectIsSheriff = modalGates.isLiveCharSelectOpen
    ? Boolean(vm.myPlayer?.isSheriff)
    : false;

  const showLockedNotice = useCallback(() => {
    ui.showError(
      isWsConnected ? t("table.errors.paused") : t("table.errors.reconnecting")
    );
  }, [isWsConnected, t, ui]);

  const handleCancelCharSelect = modalGates.isLiveCharSelectOpen
    ? undefined
    : () => {
        ui.setShowCharSelectModal(false);
        onCloseForcedModal?.();
      };

  const handleConfirmCharSelect = useCallback(
    (selectedCharacters: Character[]) => {
      if (modalGates.isLiveCharSelectOpen) {
        if (selectedCharacters.length > 0) {
          onSendLiveCommand("SELECT_CHARACTERS", {
            characterIds: selectedCharacters.map((c) => c.id),
          });
        }
        return;
      }
      mockHandlers?.resetMockWithCharacters(selectedCharacters);
      ui.setShowCharSelectModal(false);
      onCloseForcedModal?.();
    },
    [
      mockHandlers,
      modalGates.isLiveCharSelectOpen,
      onCloseForcedModal,
      onSendLiveCommand,
      ui,
    ]
  );

  const handleResolveTurnStart = useCallback(
    (payload: GameActionPayload) => {
      if (!vm.isTurnLocked && !vm.isArenaLocked) {
        onSendLiveCommand("RESOLVE_TURN_START", payload);
      }
    },
    [onSendLiveCommand, vm.isArenaLocked, vm.isTurnLocked]
  );

  const handleResolvePhase1 = useCallback(
    (payload: GameActionPayload) => {
      if (!vm.isTurnLocked && !vm.isArenaLocked) {
        onSendLiveCommand("RESOLVE_PHASE_1", payload);
      }
    },
    [onSendLiveCommand, vm.isArenaLocked, vm.isTurnLocked]
  );

  const handleOpenStealPicker = useCallback(
    (mode: "JESSE_STEAL_AND_DECK" | "PAT_BRENNAN_STEAL", targetPlayer: Player) => {
      ui.setCardPickerConfig({
        isOpen: true,
        targetPlayer,
        action: "steal",
        cardName: mode === "JESSE_STEAL_AND_DECK" ? "JESSE JONES" : "PAT BRENNAN",
        allowHand: mode === "JESSE_STEAL_AND_DECK",
        allowInPlay: mode === "PAT_BRENNAN_STEAL",
        stealContext: { mode },
      });
    },
    [ui]
  );

  const handleGeneralStorePick = useCallback(
    (cardId: string) => {
      if (!effectiveGeneralStore) return;
      if (!isMock) {
        if (vm.isTurnLocked) return;
        onSendLiveCommand("SELECT_STOLEN_CARD", { cardId });
      } else {
        mockHandlers?.pickMockGeneralStoreCard(cardId, effectiveGeneralStore);
        onCloseForcedModal?.();
      }
    },
    [
      effectiveGeneralStore,
      isMock,
      mockHandlers,
      onCloseForcedModal,
      onSendLiveCommand,
      vm.isTurnLocked,
    ]
  );

  const handleDefenseDrawCheck = useCallback(
    (source: "BARREL" | "JOURDONNAIS") => {
      if (!isMock) {
        if (vm.isTurnLocked) return;
        onSendLiveCommand("RESOLVE_REACTION", {
          checkSource: source,
          payload: { action: "BARREL_CHECK", checkSource: source },
        });
      } else {
        mockHandlers?.resolveMockDrawCheck(source);
        onCloseForcedModal?.();
      }
    },
    [isMock, mockHandlers, onCloseForcedModal, onSendLiveCommand, vm.isTurnLocked]
  );

  const handleDefensePlayCard = useCallback(
    (cardId: string) => {
      if (!isMock) {
        if (vm.isTurnLocked) return;
        onSendLiveCommand("RESOLVE_REACTION", { cardId });
      } else {
        mockHandlers?.resolveMockDefensePlayCard(cardId);
        onCloseForcedModal?.();
      }
    },
    [isMock, mockHandlers, onCloseForcedModal, onSendLiveCommand, vm.isTurnLocked]
  );

  const handleDefenseUseGreen = useCallback(
    (greenId: string) => {
      if (!isMock) {
        if (vm.isTurnLocked) return;
        onSendLiveCommand("RESOLVE_REACTION", {
          cardId: greenId,
          greenCardId: greenId,
          payload: { action: "USE_GREEN_DEFENSE", greenCardId: greenId },
        });
      } else {
        mockHandlers?.resolveMockDefenseGreen(greenId);
        onCloseForcedModal?.();
      }
    },
    [isMock, mockHandlers, onCloseForcedModal, onSendLiveCommand, vm.isTurnLocked]
  );

  const handleDefenseDiscardBlue = useCallback(
    (cardId: string) => {
      if (!isMock && !vm.isTurnLocked) {
        onSendLiveCommand("RESOLVE_REACTION", { targetCardId: cardId });
      }
    },
    [isMock, onSendLiveCommand, vm.isTurnLocked]
  );

  const handleDefenseSidRescue = useCallback(
    (discardIds: string[]) => {
      if (!isMock && !vm.isTurnLocked) {
        onSendLiveCommand("RESOLVE_REACTION", { discardCardIds: discardIds });
      }
    },
    [isMock, onSendLiveCommand, vm.isTurnLocked]
  );

  const handleDefenseTakeDamage = useCallback(() => {
    if (!isMock) {
      if (vm.isTurnLocked) return;
      onSendLiveCommand("RESOLVE_REACTION", {
        payload: { action: "TAKE_DAMAGE" },
      });
    } else {
      mockHandlers?.resolveMockDefenseTakeDamage();
      onCloseForcedModal?.();
    }
  }, [isMock, mockHandlers, onCloseForcedModal, onSendLiveCommand, vm.isTurnLocked]);

  const handleCancelCardPicker = useCallback(() => {
    if (!ui.cardPickerConfig.stealContext) {
      selection.handleCancelSelection();
    }
    ui.setCardPickerConfig({ isOpen: false, action: "destroy" });
    onCloseForcedModal?.();
  }, [onCloseForcedModal, selection, ui]);

  const handleConfirmCardPicker = useCallback(
    (chosen: SelectedTargetCard) => {
      if (!isMock && vm.isTurnLocked) {
        showLockedNotice();
        return;
      }
      const target = (ui.cardPickerConfig.targetPlayer || vm.opponents[0])!;
      const stealCtx = ui.cardPickerConfig.stealContext;
      if (stealCtx) {
        if (stealCtx.mode === "JESSE_STEAL_AND_DECK") {
          onSendLiveCommand("RESOLVE_PHASE_1", {
            targetPlayerId: target.id,
            payload: {
              choice: "JESSE_STEAL_AND_DECK",
              targetPlayerId: target.id,
            },
          });
        } else {
          const targetArea =
            chosen.region === "green"
              ? "GREEN"
              : chosen.region === "judgement"
              ? "JUDGEMENT"
              : "EQUIPMENT";
          const targetCardId = chosen.cardId;
          onSendLiveCommand("RESOLVE_PHASE_1", {
            targetPlayerId: target.id,
            targetArea,
            targetCardId,
            payload: {
              choice: "PAT_BRENNAN_STEAL",
              targetPlayerId: target.id,
              targetArea,
              targetCardId,
            },
          });
        }
        ui.setCardPickerConfig({ isOpen: false, action: "destroy" });
        return;
      }

      const activeCard = vm.selectedCard || vm.selectedGreenCard?.card;
      if (!isMock && activeCard) {
        const targetArea = mapRegionToTargetArea(chosen.region);
        onSendLiveCommand(
          ui.cardPickerConfig.sourceGreenCardId ? "ACTIVATE_GREEN_CARD" : "PLAY_CARD",
          {
            cardId: activeCard.id,
            greenCardId: ui.cardPickerConfig.sourceGreenCardId,
            targetPlayerId: target.id,
            targetArea,
            targetCardId: chosen.cardId,
            discardCardIds:
              selection.discardCostIds.length > 0
                ? selection.discardCostIds
                : undefined,
          }
        );
      } else if (isMock) {
        const isSteal = ui.cardPickerConfig.action === "steal";
        mockHandlers?.confirmMockManipulationPicker(
          target.id,
          chosen,
          isSteal,
          ui.cardPickerConfig.cardName || (isSteal ? "PANIC!" : "CAT BALOU"),
          vm.selectedCard?.id,
          selection.discardCostIds,
          ui.cardPickerConfig.sourceGreenCardId
        );
      }
      selection.handleCancelSelection();
      ui.setCardPickerConfig({ isOpen: false, action: "destroy" });
      onCloseForcedModal?.();
    },
    [
      isMock,
      mockHandlers,
      onCloseForcedModal,
      onSendLiveCommand,
      selection,
      showLockedNotice,
      ui,
      vm.isTurnLocked,
      vm.opponents,
      vm.selectedCard,
      vm.selectedGreenCard?.card,
    ]
  );

  const handleConfirmBrawlPick = useCallback(
    (chosen: SelectedTargetCard) => {
      if (vm.isTurnLocked) {
        showLockedNotice();
        return;
      }
      if (!modalGates.brawlTargetPlayer) return;
      onSendLiveCommand("SELECT_STOLEN_CARD", {
        targetPlayerId: modalGates.brawlTargetPlayer.id,
        targetArea: mapRegionToTargetArea(chosen.region),
        targetCardId: chosen.cardId,
      });
    },
    [modalGates.brawlTargetPlayer, onSendLiveCommand, showLockedNotice, vm.isTurnLocked]
  );

  const handleLuckyDukePick = useCallback(
    (cardId: string) => {
      if (vm.isTurnLocked) {
        showLockedNotice();
        return;
      }
      onSendLiveCommand("SELECT_STOLEN_CARD", { cardId });
    },
    [onSendLiveCommand, showLockedNotice, vm.isTurnLocked]
  );

  const handleConfirmElGringoPick = useCallback(() => {
    if (vm.isTurnLocked) {
      showLockedNotice();
      return;
    }
    if (!modalGates.elGringoAttacker) return;
    onSendLiveCommand("SELECT_STOLEN_CARD", {
      targetPlayerId: modalGates.elGringoAttacker.id,
      targetArea: "HAND",
    });
  }, [modalGates.elGringoAttacker, onSendLiveCommand, showLockedNotice, vm.isTurnLocked]);

  const handleConfirmVultureSamSplit = useCallback(
    (chosen: SelectedTargetCard) => {
      if (vm.isTurnLocked) {
        showLockedNotice();
        return;
      }
      if (!modalGates.vultureSamSplit) return;
      onSendLiveCommand("SELECT_STOLEN_CARD", {
        targetPlayerId: modalGates.vultureSamSplit.victimId,
        targetArea: mapRegionToTargetArea(chosen.region),
        targetCardId: chosen.cardId,
      });
    },
    [modalGates.vultureSamSplit, onSendLiveCommand, showLockedNotice, vm.isTurnLocked]
  );

  const handleReturnToLobby = useCallback(() => {
    if (!isMock) {
      onSendLobbyReset();
    } else {
      onCloseForcedModal?.();
    }
  }, [isMock, onCloseForcedModal, onSendLobbyReset]);

  const handleCloseCombatLog = useCallback(() => {
    ui.setIsCombatLogModalOpen(false);
    onCloseForcedModal?.();
  }, [onCloseForcedModal, ui]);

  return {
    state,
    isMock,
    vm,
    modalGates,
    confirmDeleteMatch,
    effectiveDefenseReaction,
    effectiveGeneralStore,
    effectiveGameOver,
    charCandidates,
    charSelectDualMode,
    charSelectHpRule,
    charSelectIsSheriff,
    isCombatLogVisible: modalGates.isCombatLogOpen || forcedModal === "combat_log",
    handleCancelCharSelect,
    handleConfirmCharSelect,
    handleResolveTurnStart,
    handleResolvePhase1,
    handleOpenStealPicker,
    handleGeneralStorePick,
    handleDefenseDrawCheck,
    handleDefensePlayCard,
    handleDefenseUseGreen,
    handleDefenseDiscardBlue,
    handleDefenseSidRescue,
    handleDefenseTakeDamage,
    handleCancelCardPicker,
    handleConfirmCardPicker,
    handleConfirmBrawlPick,
    handleLuckyDukePick,
    handleConfirmElGringoPick,
    handleConfirmVultureSamSplit,
    handleReturnToLobby,
    handleCloseCombatLog,
  };
}
