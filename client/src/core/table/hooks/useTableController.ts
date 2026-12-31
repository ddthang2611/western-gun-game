import { useCallback, useEffect, useMemo, useState } from "react";
import type { Character, Player } from "@core/domain/types";
import { useI18n } from "@core/i18n";
import type { GameTableViewProps } from "../types/tableSession";
import { computeActionHint } from "../utils/actionHints";
import {
  dispatchGameEventChoreography,
  type GameEventMessage,
} from "../utils/gameEventChoreography";
import { computeTableViewModel } from "../selectors/tableViewModel";
import { useTableActions } from "./useTableActions";
import { useTableAnimations } from "./useTableAnimations";
import { useTableSelection } from "./useTableSelection";

const EMPTY_CANDIDATES: Character[] = [];

// Coordinate table animations, selection, actions, and modal gates
export function useTableController({
  session,
  ui,
  forcedModal = null,
  bindHandReconcile,
  bindNewHandCards,
  bindGameEvent,
  bindMatchReset,
}: GameTableViewProps) {
  const { t } = useI18n();
  const {
    isMock,
    isWsConnected,
    state,
    myHand,
    myCharacters,
    myHp,
    myMaxHp,
    myEquipments,
    myGreenCards,
    myJudgements,
    sendLiveCommand,
    sendDeleteMatch,
    getMyPlayerId,
    getPlayers,
    mockActions,
  } = session;

  const [dismissedEventKey, setDismissedEventKey] = useState<string | null>(null);

  const animations = useTableAnimations(
    state.myPlayerId,
    state.arenaChain,
    state.players
  );

  const vm = useMemo(
    () =>
      computeTableViewModel({
        state,
        isMock,
        isWsConnected,
        myHand,
        myCharacters,
        myHp,
        myMaxHp,
        myEquipments,
        myGreenCards,
        myJudgements,
        selectedHandCardId: null,
        selectedGreenCardId: null,
        selectedTargetId: null,
        discardCostIds: [],
        phase3DiscardIds: [],
        skillMode: null,
        skillDiscardIds: [],
        visibleArenaCards: animations.visibleArenaCards,
        isArenaBlockingActions: animations.isArenaBlockingActions,
        isArenaExiting: animations.isArenaExiting,
        isStepAnimating: animations.isStepAnimating,
        concealedInPlayCardIds: animations.concealedInPlayCardIds,
        displayedHpByPlayerId: animations.displayedHpByPlayerId,
        displayedDeadByPlayerId: animations.displayedDeadByPlayerId,
        t,
      }),
    [
      animations.concealedInPlayCardIds,
      animations.displayedDeadByPlayerId,
      animations.displayedHpByPlayerId,
      animations.isArenaBlockingActions,
      animations.isArenaExiting,
      animations.isStepAnimating,
      animations.visibleArenaCards,
      isMock,
      isWsConnected,
      myCharacters,
      myEquipments,
      myGreenCards,
      myHand,
      myHp,
      myJudgements,
      myMaxHp,
      state,
      t,
    ]
  );

  const selection = useTableSelection({
    isMock,
    isMyTurn: vm.isMyTurn,
    isTurnLocked: vm.isTurnLocked,
    isArenaLocked: vm.isArenaLocked,
    isActionLocked: vm.isActionLocked,
    hasBlockingPrompt: vm.hasBlockingPrompt,
    isWsConnected,
    currentPhase: state.currentPhase,
    activeHand: vm.activeHand,
    activeHp: vm.activeHp,
    activeMaxHp: vm.activeMaxHp,
    effectiveSkillCharacters: vm.effectiveSkillCharacters,
    cardRulesCatalog: state.cardRulesCatalog,
    myCapabilities: state.myCapabilities,
    isSniperActive: vm.isSniperActive,
    showError: ui.showError,
  });

  const liveVm = useMemo(
    () =>
      computeTableViewModel({
        state,
        isMock,
        isWsConnected,
        myHand,
        myCharacters,
        myHp,
        myMaxHp,
        myEquipments,
        myGreenCards,
        myJudgements,
        selectedHandCardId: selection.selectedHandCardId,
        selectedGreenCardId: selection.selectedGreenCardId,
        selectedTargetId: selection.selectedTargetId,
        discardCostIds: selection.discardCostIds,
        phase3DiscardIds: selection.phase3DiscardIds,
        skillMode: selection.skillMode,
        skillDiscardIds: selection.skillDiscardIds,
        visibleArenaCards: animations.visibleArenaCards,
        isArenaBlockingActions: animations.isArenaBlockingActions,
        isArenaExiting: animations.isArenaExiting,
        isStepAnimating: animations.isStepAnimating,
        concealedInPlayCardIds: animations.concealedInPlayCardIds,
        displayedHpByPlayerId: animations.displayedHpByPlayerId,
        displayedDeadByPlayerId: animations.displayedDeadByPlayerId,
        t,
      }),
    [
      animations.concealedInPlayCardIds,
      animations.displayedDeadByPlayerId,
      animations.displayedHpByPlayerId,
      animations.isArenaBlockingActions,
      animations.isArenaExiting,
      animations.isStepAnimating,
      animations.visibleArenaCards,
      isMock,
      isWsConnected,
      myCharacters,
      myEquipments,
      myGreenCards,
      myHand,
      myHp,
      myJudgements,
      myMaxHp,
      selection.discardCostIds,
      selection.phase3DiscardIds,
      selection.selectedGreenCardId,
      selection.selectedHandCardId,
      selection.selectedTargetId,
      selection.skillDiscardIds,
      selection.skillMode,
      state,
      t,
    ]
  );

  const actions = useTableActions({
    isMock,
    isWsConnected,
    state,
    vm: liveVm,
    selectedTargetId: selection.selectedTargetId,
    setSelectedTargetId: selection.setSelectedTargetId,
    discardCostIds: selection.discardCostIds,
    phase3DiscardIds: selection.phase3DiscardIds,
    skillMode: selection.skillMode,
    skillDiscardIds: selection.skillDiscardIds,
    sendLiveCommand,
    confirmMockSkill: mockActions?.confirmMockSkill,
    playMockGreenCard: mockActions?.playMockGreenCard,
    playMockHandCard: mockActions?.playMockHandCard,
    endMockTurn: mockActions?.endMockTurn,
    handleCancelSelection: selection.handleCancelSelection,
    clearSkillState: selection.clearSkillState,
    setCardPickerConfig: ui.setCardPickerConfig,
    triggerVfx: animations.triggerVfx,
    showError: ui.showError,
  });

  useEffect(() => {
    bindHandReconcile?.(selection.reconcileHandSelection);
  }, [bindHandReconcile, selection.reconcileHandSelection]);

  useEffect(() => {
    bindNewHandCards?.(animations.concealHandCards);
  }, [animations.concealHandCards, bindNewHandCards]);

  const { resetAnimations } = animations;
  const { handleCancelSelection } = selection;
  const { resetUi } = ui;

  useEffect(() => {
    bindMatchReset?.(() => {
      setDismissedEventKey(null);
      resetAnimations();
      handleCancelSelection();
      resetUi();
    });
  }, [
    bindMatchReset,
    handleCancelSelection,
    resetAnimations,
    resetUi,
  ]);

  const handleGameEvent = useCallback(
    (ev: GameEventMessage) => {
      dispatchGameEventChoreography(ev, {
        getMyPlayerId: getMyPlayerId || (() => state.myPlayerId),
        getPlayers: getPlayers || (() => state.players),
        triggerVfx: animations.triggerVfx,
        enqueueFlight: animations.enqueueFlight,
        scheduleTimeout: animations.scheduleTimeout,
      });
    },
    [
      animations.enqueueFlight,
      animations.scheduleTimeout,
      animations.triggerVfx,
      getMyPlayerId,
      getPlayers,
      state.myPlayerId,
      state.players,
    ]
  );

  useEffect(() => {
    bindGameEvent?.(handleGameEvent);
  }, [bindGameEvent, handleGameEvent]);

  const isMatchEnded =
    !isMock && (Boolean(state.gameOver) || state.matchPhase === "FINISHED");

  const activeEventKey = state.activeEvent
    ? `${state.roundNumber}:${state.activeEvent.id}:${state.activeEvent.name}`
    : null;
  const showEventToast = Boolean(
    !isMock &&
      !isMatchEnded &&
      state.activeEvent &&
      activeEventKey &&
      dismissedEventKey !== activeEventKey &&
      !liveVm.hasBlockingPrompt
  );

  useEffect(() => {
    if (!showEventToast || !activeEventKey) return;
    const timer = window.setTimeout(() => {
      setDismissedEventKey(activeEventKey);
    }, 5200);
    return () => window.clearTimeout(timer);
  }, [activeEventKey, showEventToast]);

  const actionHint = useMemo(
    () =>
      computeActionHint({
        skillMode: selection.skillMode,
        skillDiscardIds: selection.skillDiscardIds,
        selectedGreenCard: liveVm.selectedGreenCard,
        selectedTargetId: selection.selectedTargetId,
        selectedCard: liveVm.selectedCard,
        currentPhase: state.currentPhase,
        requiresExtraDiscard: liveVm.requiresExtraDiscard,
        activeHandLength: liveVm.activeHand.length,
        discardCostIds: selection.discardCostIds,
        isSniperBangSelected: liveVm.isSniperBangSelected,
        canRicochetEquip: liveVm.canRicochetEquip,
        blockedCardErrorKey: liveVm.blockedCardErrorKey,
        forcedPlayCardName: liveVm.forcedPlayCard?.name,
        cardRulesCatalog: state.cardRulesCatalog,
        t,
      }),
    [
      liveVm.activeHand.length,
      liveVm.blockedCardErrorKey,
      liveVm.canRicochetEquip,
      liveVm.forcedPlayCard?.name,
      liveVm.isSniperBangSelected,
      liveVm.requiresExtraDiscard,
      liveVm.selectedCard,
      liveVm.selectedGreenCard,
      selection.discardCostIds,
      selection.selectedTargetId,
      selection.skillDiscardIds,
      selection.skillMode,
      state.cardRulesCatalog,
      state.currentPhase,
      t,
    ]
  );

  const isArenaSettling = state.arenaChain?.status === "SETTLING";
  const isNearDeath =
    !isMock &&
    !liveVm.myIsGhost &&
    Boolean(
      liveVm.myPlayer &&
        !liveVm.myPlayer.isDead &&
        (state.myPendingReaction?.type === "NEAR_DEATH_RESCUE" ||
          liveVm.activeHp <= 0)
    );

  const myCharSelect = state.pendingCharacterSelect;
  const isLiveCharSelectOpen =
    !isMock &&
    state.matchPhase === "CHARACTER_SELECT" &&
    Boolean(myCharSelect) &&
    !myCharSelect?.selectedCharacterIds?.length &&
    (myCharSelect?.candidates?.length ?? 0) > 0;
  const isCharSelectOpen =
    isLiveCharSelectOpen ||
    (isMock && (ui.showCharSelectModal || forcedModal === "char_select"));

  const isCardPickerOpen =
    (ui.cardPickerConfig.isOpen && Boolean(ui.cardPickerConfig.targetPlayer)) ||
    (isMock && forcedModal === "card_picker" && Boolean(liveVm.opponents[0]));

  const brawlPick = !isMock ? state.pendingBrawlPick : null;
  const brawlTargetPlayer =
    brawlPick && brawlPick.actorPlayerId === state.myPlayerId
      ? state.players.find((p) => p.id === brawlPick.currentTargetId)
      : undefined;
  const isBrawlPickerOpen =
    !isMatchEnded &&
    Boolean(brawlTargetPlayer) &&
    !isCardPickerOpen &&
    !isArenaSettling &&
    !liveVm.isStepAnimating;

  const luckyDukePick = !isMock ? state.pendingLuckyDukePick : null;
  const isLuckyDukeOpen =
    !isMatchEnded &&
    Boolean(luckyDukePick && luckyDukePick.playerId === state.myPlayerId) &&
    !isCardPickerOpen &&
    !isBrawlPickerOpen &&
    !isArenaSettling &&
    !liveVm.isStepAnimating;

  const elGringoPick = !isMock ? state.pendingElGringoPick : null;
  const elGringoAttacker =
    elGringoPick && elGringoPick.victimId === state.myPlayerId
      ? state.players.find((p) => p.id === elGringoPick.attackerId)
      : undefined;
  const isElGringoPickerOpen =
    !isMatchEnded &&
    Boolean(elGringoAttacker) &&
    !isCardPickerOpen &&
    !isBrawlPickerOpen &&
    !isLuckyDukeOpen &&
    !isArenaSettling &&
    !liveVm.isStepAnimating;

  const vultureSamSplit = !isMock ? state.pendingVultureSamSplit : null;
  const vultureSamTargetPlayer = useMemo<Player | undefined>(() => {
    if (!vultureSamSplit || vultureSamSplit.currentPickerId !== state.myPlayerId) {
      return undefined;
    }
    const baseVictim = state.players.find((p) => p.id === vultureSamSplit.victimId);
    const equipmentCards = vultureSamSplit.tableCards
      .filter((entry) => entry.area === "EQUIPMENT")
      .map((entry) => entry.card);
    const greenCards = vultureSamSplit.tableCards
      .filter((entry) => entry.area === "GREEN")
      .map((entry) => ({
        id: entry.card.id,
        card: entry.card,
        isDelay: false,
      }));
    const judgements = vultureSamSplit.tableCards
      .filter((entry) => entry.area === "JUDGEMENT")
      .map((entry) => ({
        id: entry.card.id,
        type:
          entry.judgementType ||
          (entry.card.name.toUpperCase().includes("DYNAMITE")
            ? ("DYNAMITE" as const)
            : ("JAIL" as const)),
        card: entry.card,
      }));
    return {
      id: vultureSamSplit.victimId,
      name: vultureSamSplit.victimName || baseVictim?.name || "Unknown",
      seatIndex: baseVictim?.seatIndex ?? 0,
      isHost: false,
      isReady: true,
      isOnline: true,
      isDead: true,
      hp: 0,
      maxHp: baseVictim?.maxHp ?? 0,
      isSheriff: Boolean(baseVictim?.isSheriff),
      characters: baseVictim?.characters || [],
      handCount: vultureSamSplit.handCount,
      equipments: { extras: equipmentCards },
      greenCards,
      judgements,
      hasJail: judgements.some((j) => j.type === "JAIL"),
      hasDynamite: judgements.some((j) => j.type === "DYNAMITE"),
    };
  }, [state.myPlayerId, state.players, vultureSamSplit]);
  const isVultureSamPickerOpen =
    !isMatchEnded &&
    Boolean(vultureSamTargetPlayer) &&
    !isCardPickerOpen &&
    !isBrawlPickerOpen &&
    !isLuckyDukeOpen &&
    !isElGringoPickerOpen &&
    !isArenaSettling &&
    !liveVm.isStepAnimating;

  const isDefenseOpen = !isMock
    ? !isMatchEnded &&
      Boolean(state.myPendingReaction) &&
      !state.pendingBrawlPick &&
      !state.pendingLuckyDukePick &&
      !state.pendingElGringoPick &&
      !state.pendingVultureSamSplit &&
      !isArenaSettling &&
      !liveVm.isStepAnimating
    : forcedModal === "defense";

  const isGeneralStoreOpen = !isMock
    ? !isMatchEnded &&
      Boolean(state.generalStore && state.generalStore.pool.length > 0) &&
      !isArenaSettling &&
      (!liveVm.isStepAnimating || (state.generalStore?.currentPickerIndex ?? 0) > 0)
    : forcedModal === "general_store";

  const isGameOverOpen = !isMock
    ? Boolean(state.gameOver) && !liveVm.isArenaLocked
    : forcedModal === "game_over";

  const isCombatLogOpen =
    ui.isCombatLogModalOpen || (isMock && forcedModal === "combat_log");

  const confirmDeleteMatch = useCallback(() => {
    ui.setIsDeleteMatchConfirmOpen(false);
    sendDeleteMatch?.();
  }, [sendDeleteMatch, ui]);

  const dismissEventToast = useCallback(() => {
    if (activeEventKey) {
      setDismissedEventKey(activeEventKey);
    }
  }, [activeEventKey]);

  return {
    vm: liveVm,
    animations,
    selection,
    actions,
    actionHint,
    isNearDeath,
    activeEventKey,
    showEventToast,
    dismissEventToast,
    showConnectionLostBanner: !isMock && !isWsConnected,
    showPausedBanner: !isMock && isWsConnected && Boolean(state.matchPaused),
    showMyTurnBanner:
      !isMock &&
      isWsConnected &&
      !state.matchPaused &&
      state.matchPhase !== "CHARACTER_SELECT" &&
      liveVm.isMyTurn,
    effectiveCandidatePool:
      session.candidateCharactersFallback || EMPTY_CANDIDATES,
    modalGates: {
      isLiveCharSelectOpen,
      isCharSelectOpen,
      isDefenseOpen,
      isCardPickerOpen,
      isBrawlPickerOpen,
      brawlTargetPlayer,
      brawlPick,
      isLuckyDukeOpen,
      luckyDukePick,
      isElGringoPickerOpen,
      elGringoAttacker,
      elGringoPick,
      isVultureSamPickerOpen,
      vultureSamTargetPlayer,
      vultureSamSplit,
      isGeneralStoreOpen,
      isGameOverOpen,
      isCombatLogOpen,
      isDeleteMatchConfirmOpen: !isMock && ui.isDeleteMatchConfirmOpen,
    },
    confirmDeleteMatch,
  };
}
