import { useCallback } from "react";
import type { Card, GreenCard, Player, TableState } from "@core/domain/types";
import { useI18n } from "@core/i18n";
import {
  countInPlayCards,
  countInspectableCards,
  getManipulationAction,
  isAnyTargetHealCard,
  isBangCardForCapabilities,
  isManipulationCard,
  isTargetedSingleCard,
} from "../utils/cardRules";
import type {
  CardPickerConfig,
  SkillModeType,
  TableViewModel,
} from "../selectors/tableViewModel";
import type { VfxBeam } from "./useTableAnimations";

export interface UseTableActionsParams {
  isMock: boolean;
  isWsConnected: boolean;
  state: TableState;
  vm: TableViewModel;
  selectedTargetId: string | null;
  setSelectedTargetId: React.Dispatch<React.SetStateAction<string | null>>;
  discardCostIds: string[];
  phase3DiscardIds: string[];
  skillMode: SkillModeType;
  skillDiscardIds: string[];
  sendLiveCommand?: (type: string, payload?: Record<string, unknown>) => boolean;
  confirmMockSkill?: (
    skillMode: SkillModeType,
    skillDiscardIds: string[],
    selectedTargetId: string | null
  ) => boolean;
  playMockGreenCard?: (
    selectedGreenCard: GreenCard,
    selectedTargetId: string | null
  ) => void;
  playMockHandCard?: (
    selectedCard: Card,
    discardCostIds: string[],
    selectedTargetId: string | null
  ) => boolean;
  endMockTurn?: () => void;
  handleCancelSelection: () => void;
  clearSkillState: (clearTarget?: boolean, clearHandCard?: boolean) => void;
  setCardPickerConfig: (cfg: CardPickerConfig) => void;
  triggerVfx: (
    type: VfxBeam["type"],
    targetId?: string,
    aoeHeal?: boolean,
    sourceId?: string
  ) => void;
  showError: (message: string) => void;
}

const NOOP_FALSE = () => false;
const NOOP_VOID = () => undefined;

// Coordinate play, skill, and turn commands
export function useTableActions({
  isMock,
  isWsConnected,
  state,
  vm,
  selectedTargetId,
  setSelectedTargetId,
  discardCostIds,
  phase3DiscardIds,
  skillMode,
  skillDiscardIds,
  sendLiveCommand = NOOP_FALSE,
  confirmMockSkill = NOOP_FALSE,
  playMockGreenCard = NOOP_VOID,
  playMockHandCard = NOOP_FALSE,
  endMockTurn = NOOP_VOID,
  handleCancelSelection,
  clearSkillState,
  setCardPickerConfig,
  triggerVfx,
  showError,
}: UseTableActionsParams) {
  const { t } = useI18n();

  const handleConfirmSkill = useCallback(() => {
    if (vm.isTurnLocked) {
      showError(
        isWsConnected ? t("table.errors.paused") : t("table.errors.reconnecting")
      );
      return;
    }
    if (vm.isArenaLocked) {
      showError(t("table.errors.arenaBusy"));
      return;
    }
    if (vm.isActionLocked && skillMode !== "SID_KETCHUM_HEAL") {
      showError(t("table.errors.phase2SkillsOnly"));
      return;
    }
    if (skillMode === "SID_KETCHUM_HEAL" && vm.hasBlockingPrompt) {
      return;
    }

    if (isMock) {
      if (confirmMockSkill(skillMode, skillDiscardIds, selectedTargetId)) {
        clearSkillState(
          skillMode === "DOC_HOLYDAY_BANG",
          skillMode === "JOSE_DELGADO_DRAW"
        );
      }
      return;
    }

    if (skillMode === "CHUCK_WENGAM_SACRIFICE") {
      sendLiveCommand("USE_ACTIVE_SKILL", {
        payload: { skillType: "CHUCK_WENGAM_SACRIFICE" },
      });
      clearSkillState();
      return;
    }

    if (skillMode === "JOSE_DELGADO_DRAW") {
      const chosenCard = vm.activeHand.find((c) => c.id === skillDiscardIds[0]);
      if (!chosenCard || chosenCard.border !== "blue") {
        showError(t("table.errors.selectBlueJose"));
        return;
      }
      sendLiveCommand("USE_ACTIVE_SKILL", {
        payload: { skillType: "JOSE_DELGADO_DRAW", cardId: chosenCard.id },
      });
      clearSkillState(false, true);
      return;
    }

    if (skillMode === "SID_KETCHUM_HEAL") {
      if (skillDiscardIds.length !== 2) {
        showError(t("table.errors.select2Sid"));
        return;
      }
      sendLiveCommand("USE_ACTIVE_SKILL", {
        payload: {
          skillType: "SID_KETCHUM_HEAL",
          discardCardIds: skillDiscardIds.slice(0, 2),
        },
      });
      clearSkillState();
      return;
    }

    if (skillMode === "DOC_HOLYDAY_BANG") {
      if (skillDiscardIds.length < 2) {
        showError(t("table.errors.select2Doc"));
        return;
      }
      if (!selectedTargetId) {
        showError(t("table.errors.selectTargetShoot"));
        return;
      }
      sendLiveCommand("USE_ACTIVE_SKILL", {
        payload: {
          skillType: "DOC_HOLYDAY_BANG",
          discardCardIds: skillDiscardIds.slice(0, 2),
          targetPlayerId: selectedTargetId,
        },
      });
      clearSkillState(true);
    }
  }, [
    clearSkillState,
    confirmMockSkill,
    isMock,
    isWsConnected,
    selectedTargetId,
    sendLiveCommand,
    showError,
    skillDiscardIds,
    skillMode,
    t,
    vm.activeHand,
    vm.hasBlockingPrompt,
    vm.isActionLocked,
    vm.isArenaLocked,
    vm.isTurnLocked,
  ]);

  const handlePlayCard = useCallback(() => {
    if (vm.isTurnLocked) {
      showError(
        isWsConnected ? t("table.errors.paused") : t("table.errors.reconnecting")
      );
      return;
    }
    if (vm.isArenaLocked) {
      showError(t("table.errors.arenaBusy"));
      return;
    }

    if (vm.selectedGreenCard) {
      if (vm.isActionLocked) {
        showError(t("table.errors.phase2GreenOnly"));
        return;
      }
      if (vm.selectedGreenCard.isDelay) {
        showError(
          t("table.errors.greenPending", { card: vm.selectedGreenCard.card.name })
        );
        return;
      }
      const gName = vm.selectedGreenCard.card.name;
      if (isManipulationCard(gName, state.cardRulesCatalog)) {
        if (!selectedTargetId) {
          showError(t("table.errors.selectTargetCard", { card: gName }));
          return;
        }
        const target = state.players.find((p) => p.id === selectedTargetId);
        if (!target || countInspectableCards(target) === 0) {
          showError(
            t("table.errors.targetNoStealCards", {
              target: target?.name || t("common.unknown"),
            })
          );
          return;
        }
        setCardPickerConfig({
          isOpen: true,
          targetPlayer: target,
          action: getManipulationAction(gName, state.cardRulesCatalog),
          cardName: gName,
          sourceGreenCardId: vm.selectedGreenCard.id,
        });
        return;
      }
      if (isTargetedSingleCard(gName, state.cardRulesCatalog) && !selectedTargetId) {
        showError(t("table.errors.selectTargetCard", { card: gName }));
        return;
      }
      if (!isMock) {
        if (
          sendLiveCommand("ACTIVATE_GREEN_CARD", {
            greenCardId: vm.selectedGreenCard.id,
            cardId: vm.selectedGreenCard.card.id,
            targetPlayerId: selectedTargetId || undefined,
          })
        ) {
          handleCancelSelection();
        }
        return;
      }
      playMockGreenCard(vm.selectedGreenCard, selectedTargetId);
      handleCancelSelection();
      return;
    }

    if (!isMock && state.currentPhase === 3) {
      if (!vm.isMyTurn) return;
      const idsToDiscard =
        phase3DiscardIds.length > 0
          ? phase3DiscardIds
          : vm.selectedCard
          ? [vm.selectedCard.id]
          : [];
      if (idsToDiscard.length === 0) {
        showError(t("table.errors.selectExcessDiscard"));
        return;
      }
      const shouldEndTurn =
        vm.excessCardsCount <= 0 || idsToDiscard.length >= vm.excessCardsCount;
      const sent = shouldEndTurn
        ? sendLiveCommand(
            "END_TURN",
            vm.excessCardsCount > 0 ? { discardCardIds: idsToDiscard } : {}
          )
        : sendLiveCommand("DISCARD_CARD", { discardCardIds: idsToDiscard });
      if (sent) {
        handleCancelSelection();
      }
      return;
    }

    if (!vm.selectedCard) return;

    if (vm.requiresExtraDiscard && discardCostIds.length < 1) {
      showError(t("table.errors.selectExtraCostFirst", { card: vm.selectedCard.name }));
      return;
    }

    if (vm.isActionLocked) {
      showError(t("table.errors.phase2CardsOnly"));
      return;
    }
    if (vm.blockedCardErrorKey) {
      showError(t(vm.blockedCardErrorKey));
      return;
    }
    if (
      !isMock &&
      state.currentPhase === 2 &&
      vm.forcedPlayCard &&
      vm.selectedCard.id !== vm.forcedPlayCard.id
    ) {
      showError(t("table.errors.forcedPlayCard", { card: vm.forcedPlayCard.name }));
      return;
    }
    if (!isMock && vm.selectedCard.border === "green") {
      if (sendLiveCommand("PLAY_CARD", { cardId: vm.selectedCard.id })) {
        handleCancelSelection();
      }
      return;
    }
    if (!isMock && isManipulationCard(vm.selectedCard.name, state.cardRulesCatalog)) {
        if (!selectedTargetId) {
          showError(t("table.errors.selectTargetCard", { card: vm.selectedCard.name }));
          return;
        }
        const target = state.players.find((p) => p.id === selectedTargetId);
        if (!target || countInspectableCards(target) === 0) {
          showError(
            t("table.errors.targetNoCards", {
              target: target?.name || t("common.unknown"),
            })
          );
          return;
        }
        setCardPickerConfig({
          isOpen: true,
          targetPlayer: target,
          action: getManipulationAction(vm.selectedCard.name, state.cardRulesCatalog),
          cardName: vm.selectedCard.name,
        });
        return;
      }
      if (
        !isMock &&
        (isTargetedSingleCard(vm.selectedCard.name, state.cardRulesCatalog) ||
          isBangCardForCapabilities(
            vm.selectedCard,
            state.myCapabilities,
            vm.effectiveSkillCharacters
          )) &&
        !selectedTargetId
      ) {
        showError(t("table.errors.selectTargetCard", { card: vm.selectedCard.name }));
        return;
      }
      if (
        !isMock &&
        isAnyTargetHealCard(vm.selectedCard.name, state.cardRulesCatalog) &&
        !vm.isSelfValidHealTarget &&
        !selectedTargetId
      ) {
        showError(
          t("table.errors.selectInjuredTarget", { card: vm.selectedCard.name })
        );
        return;
      }
      if (!isMock) {
        if (
          sendLiveCommand("PLAY_CARD", {
            cardId: vm.selectedCard.id,
            targetPlayerId: selectedTargetId || undefined,
            discardCardIds: discardCostIds.length > 0 ? discardCostIds : undefined,
          })
        ) {
          handleCancelSelection();
        }
        return;
      }

    if (isManipulationCard(vm.selectedCard.name, state.cardRulesCatalog)) {
      if (!selectedTargetId) {
        showError(t("table.errors.selectTargetCard", { card: vm.selectedCard.name }));
        return;
      }
      const target = state.players.find((p) => p.id === selectedTargetId);
      if (!target || countInspectableCards(target) === 0) {
        showError(
          t("table.errors.targetNoCards", {
            target: target?.name || t("common.unknown"),
          })
        );
        return;
      }
      setCardPickerConfig({
        isOpen: true,
        targetPlayer: target,
        action: getManipulationAction(vm.selectedCard.name, state.cardRulesCatalog),
        cardName: vm.selectedCard.name,
      });
      triggerVfx("bullet", target.id, false, state.myPlayerId);
      return;
    }

    if (playMockHandCard(vm.selectedCard, discardCostIds, selectedTargetId)) {
      handleCancelSelection();
    }
  }, [
    discardCostIds,
    handleCancelSelection,
    isMock,
    isWsConnected,
    phase3DiscardIds,
    playMockGreenCard,
    playMockHandCard,
    selectedTargetId,
    sendLiveCommand,
    setCardPickerConfig,
    showError,
    state.cardRulesCatalog,
    state.currentPhase,
    state.myCapabilities,
    state.myPlayerId,
    state.players,
    t,
    triggerVfx,
    vm.blockedCardErrorKey,
    vm.effectiveSkillCharacters,
    vm.excessCardsCount,
    vm.forcedPlayCard,
    vm.isActionLocked,
    vm.isArenaLocked,
    vm.isMyTurn,
    vm.isSelfValidHealTarget,
    vm.isTurnLocked,
    vm.requiresExtraDiscard,
    vm.selectedCard,
    vm.selectedGreenCard,
  ]);

  const handleEndTurn = useCallback(() => {
    if (vm.isTurnLocked) {
      showError(
        isWsConnected ? t("table.errors.paused") : t("table.errors.reconnecting")
      );
      return;
    }
    if (vm.isArenaLocked) {
      showError(t("table.errors.arenaBusy"));
      return;
    }
    if (!isMock && !vm.isMyTurn) return;
    if (!isMock && state.currentPhase === 2 && vm.forcedPlayCard) {
      showError(t("table.errors.forcedPlayCard", { card: vm.forcedPlayCard.name }));
      return;
    }

    if (!isMock) {
      if (sendLiveCommand("END_TURN", {})) {
        handleCancelSelection();
      }
      return;
    }
    endMockTurn();
    handleCancelSelection();
  }, [
    endMockTurn,
    handleCancelSelection,
    isMock,
    isWsConnected,
    sendLiveCommand,
    showError,
    state.currentPhase,
    t,
    vm.forcedPlayCard,
    vm.isArenaLocked,
    vm.isMyTurn,
    vm.isTurnLocked,
  ]);

  const handleSelectTarget = useCallback(
    (id: string) => {
      if (vm.isActionLocked || vm.isArenaLocked) return;
      if (vm.requiresExtraDiscard && discardCostIds.length < 1) {
        showError(
          t("table.errors.selectExtraCostFirst", {
            card: vm.selectedCard?.name || t("common.unknown"),
          })
        );
        return;
      }
      setSelectedTargetId((prev) => (prev === id ? null : id));
    },
    [
      discardCostIds.length,
      setSelectedTargetId,
      showError,
      t,
      vm.isActionLocked,
      vm.isArenaLocked,
      vm.requiresExtraDiscard,
      vm.selectedCard?.name,
    ]
  );

  const handleOpenRicochetEquip = useCallback(() => {
    if (
      !vm.selectedTargetPlayer ||
      countInPlayCards(vm.selectedTargetPlayer) === 0
    ) {
      return;
    }
    setCardPickerConfig({
      isOpen: true,
      targetPlayer: vm.selectedTargetPlayer,
      action: "destroy",
      cardName: "RICOCHET",
      allowHand: false,
    });
  }, [setCardPickerConfig, vm.selectedTargetPlayer]);

  const handleInvalidTargetTap = useCallback(
    (opp: Player) => {
      const handCardName =
        vm.selectedCard && vm.selectedCard.border !== "green"
          ? vm.selectedCard.name
          : undefined;
      const activeName =
        vm.forcedTargetMode || vm.selectedGreenCard?.card.name || handCardName;
      if (
        isAnyTargetHealCard(activeName, state.cardRulesCatalog) &&
        (opp.isGhost || opp.hp >= opp.maxHp)
      ) {
        showError(t("table.errors.targetFullHp", { target: opp.name }));
        return;
      }
      if (activeName === "JAIL") {
        showError(t("table.errors.invalidTarget", { target: opp.name }));
        return;
      }
      if (
        isManipulationCard(activeName, state.cardRulesCatalog) &&
        countInspectableCards(opp) === 0
      ) {
        showError(t("table.errors.targetNoCards", { target: opp.name }));
        return;
      }
      showError(t("table.errors.outOfRange", { target: opp.name }));
    },
    [
      showError,
      state.cardRulesCatalog,
      t,
      vm.forcedTargetMode,
      vm.selectedCard,
      vm.selectedGreenCard?.card.name,
    ]
  );

  return {
    handleConfirmSkill,
    handlePlayCard,
    handleEndTurn,
    handleSelectTarget,
    handleInvalidTargetTap,
    handleOpenRicochetEquip,
  };
}
