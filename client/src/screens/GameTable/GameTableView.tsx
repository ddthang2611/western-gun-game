import React, { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "../../i18n";
import type { ActiveEventInfo, Character } from "../../types/game";
import { InFlightChain } from "../../components/game";
import { EventRevealToast } from "./components/EventRevealToast";
import { TableTopBar } from "./components/TableTopBar";
import { OpponentRing } from "./components/OpponentRing";
import { TableSidebar } from "./components/TableSidebar";
import { TableActionBar } from "./components/TableActionBar";
import { PlayerConsole } from "./components/PlayerConsole/PlayerConsole";
import { CardFlightLayer } from "./components/CardFlightLayer";
import { TargetingArrow } from "./components/TargetingArrow";
import { VfxLayer } from "./components/VfxLayer";
import { TableModals } from "./components/TableModals";
import { useTableAnimations } from "./hooks/useTableAnimations";
import { useTableSelection } from "./hooks/useTableSelection";
import { useTableActions } from "./hooks/useTableActions";
import { useVisualViewport } from "./hooks/useVisualViewport";
import { dispatchGameEventChoreography } from "./utils/gameEventChoreography";
import {
  computeTableViewModel,
  deriveBaseTableContext,
} from "./utils/tableSelectors";
import type { GameTableViewProps } from "./types/tableSession";
import "./GameTableScreen.scss";

const EMPTY_CANDIDATES: Character[] = [];
const NOOP_SEND = () => false;
const NOOP_VOID = () => undefined;

// Render live or sandbox game table layout
export const GameTableView: React.FC<GameTableViewProps> = ({
  session,
  ui,
  onBackToLobby,
  forcedModal = null,
  onCloseForcedModal,
  mockScenarioReaction,
  mockScenarioGeneralStore,
  mockScenarioGameOver,
  bindHandReconcile,
  bindNewHandCards,
  bindGameEvent,
  bindMatchReset,
}) => {
  const { t } = useI18n();
  const tableRootRef = useRef<HTMLDivElement | null>(null);
  const [isRotateHintDismissed, setIsRotateHintDismissed] = useState(false);
  const [dismissedEventKey, setDismissedEventKey] = useState<string | null>(null);
  useVisualViewport(tableRootRef);

  useEffect(() => {
    const syncOrientationReset = () => {
      if (window.matchMedia?.("(orientation: portrait)").matches) {
        setIsRotateHintDismissed(false);
      }
    };
    window.addEventListener("orientationchange", syncOrientationReset);
    window.addEventListener("resize", syncOrientationReset);
    return () => {
      window.removeEventListener("orientationchange", syncOrientationReset);
      window.removeEventListener("resize", syncOrientationReset);
    };
  }, []);

  const { state, isMock, isWsConnected } = session;
  const animations = useTableAnimations(state.myPlayerId, state.arenaChain);

  const activeEventKey = state.activeEvent
    ? `${state.activeEvent.id}:${state.roundNumber ?? 0}`
    : null;
  const revealedEventToast: ActiveEventInfo | null =
    state.activeEvent && activeEventKey && activeEventKey !== dismissedEventKey
      ? state.activeEvent
      : null;

  useEffect(() => {
    if (!activeEventKey) return;
    const timerId = window.setTimeout(() => {
      setDismissedEventKey(activeEventKey);
    }, 2000);
    return () => window.clearTimeout(timerId);
  }, [activeEventKey]);

  useEffect(() => {
    bindNewHandCards?.(animations.concealHandCards);
  }, [animations.concealHandCards, bindNewHandCards]);

  useEffect(() => {
    if (!bindGameEvent || !session.getMyPlayerId || !session.getPlayers) return;
    const getMyPlayerId = session.getMyPlayerId;
    const getPlayers = session.getPlayers;
    bindGameEvent((event) => {
      dispatchGameEventChoreography(event, {
        getMyPlayerId,
        getPlayers,
        triggerVfx: animations.triggerVfx,
        enqueueFlight: animations.enqueueFlight,
        scheduleTimeout: animations.scheduleTimeout,
      });
    });
  }, [animations, bindGameEvent, session.getMyPlayerId, session.getPlayers]);

  const baseCtx = useMemo(
    () =>
      deriveBaseTableContext({
        state,
        isMock,
        isWsConnected,
        myHand: session.myHand,
        myCharacters: session.myCharacters,
        myHp: session.myHp,
        isArenaBlockingActions: animations.isArenaBlockingActions,
      }),
    [
      animations.isArenaBlockingActions,
      isMock,
      isWsConnected,
      session.myHand,
      session.myCharacters,
      session.myHp,
      state,
    ]
  );

  const selection = useTableSelection({
    isMock,
    isMyTurn: baseCtx.isMyTurn,
    isTurnLocked: baseCtx.isTurnLocked,
    isArenaLocked: baseCtx.isArenaLocked,
    isActionLocked: baseCtx.isActionLocked,
    hasBlockingPrompt: baseCtx.hasBlockingPrompt,
    isWsConnected,
    currentPhase: state.currentPhase,
    activeHand: baseCtx.activeHand,
    activeHp: baseCtx.activeHp,
    activeMaxHp: isMock ? session.myMaxHp : baseCtx.myPlayer?.maxHp ?? session.myMaxHp,
    effectiveSkillCharacters: baseCtx.effectiveSkillCharacters,
    cardRulesCatalog: state.cardRulesCatalog,
    myCapabilities: state.myCapabilities,
    isSniperActive: state.activeEvent?.effectCode === "EVENT_FOC_SNIPER",
    showError: ui.showError,
  });

  useEffect(() => {
    bindHandReconcile?.(selection.reconcileHandSelection);
  }, [bindHandReconcile, selection.reconcileHandSelection]);

  const { resetAnimations } = animations;
  const { handleCancelSelection } = selection;
  const { resetUi } = ui;

  useEffect(() => {
    bindMatchReset?.(() => {
      resetAnimations();
      handleCancelSelection();
      resetUi();
    });
  }, [bindMatchReset, resetAnimations, handleCancelSelection, resetUi]);

  const vm = useMemo(
    () =>
      computeTableViewModel({
        state,
        isMock,
        isWsConnected,
        myHand: session.myHand,
        myCharacters: session.myCharacters,
        myHp: session.myHp,
        myMaxHp: session.myMaxHp,
        myEquipments: session.myEquipments,
        myGreenCards: session.myGreenCards,
        myJudgements: session.myJudgements,
        selectedHandCardId: selection.selectedHandCardId,
        selectedGreenCardId: selection.selectedGreenCardId,
        selectedTargetId: selection.selectedTargetId,
        discardCostIds: selection.discardCostIds,
        phase3DiscardIds: selection.phase3DiscardIds,
        skillMode: selection.skillMode,
        skillDiscardIds: selection.skillDiscardIds,
        visibleArenaCards: animations.visibleArenaCards,
        isArenaBlockingActions: animations.isArenaBlockingActions,
        isStepAnimating: animations.isStepAnimating,
        concealedInPlayCardIds: animations.concealedInPlayCardIds,
        t,
      }),
    [
      animations.concealedInPlayCardIds,
      animations.isArenaBlockingActions,
      animations.isStepAnimating,
      animations.visibleArenaCards,
      isMock,
      isWsConnected,
      selection,
      session,
      state,
      t,
    ]
  );

  const actions = useTableActions({
    isMock,
    isWsConnected,
    state,
    vm,
    selectedTargetId: selection.selectedTargetId,
    setSelectedTargetId: selection.setSelectedTargetId,
    discardCostIds: selection.discardCostIds,
    phase3DiscardIds: selection.phase3DiscardIds,
    skillMode: selection.skillMode,
    skillDiscardIds: selection.skillDiscardIds,
    sendLiveCommand: session.sendLiveCommand,
    confirmMockSkill: session.mockActions?.confirmMockSkill,
    playMockGreenCard: session.mockActions?.playMockGreenCard,
    playMockHandCard: session.mockActions?.playMockHandCard,
    endMockTurn: session.mockActions?.endMockTurn,
    handleCancelSelection: selection.handleCancelSelection,
    clearSkillState: selection.clearSkillState,
    setCardPickerConfig: ui.setCardPickerConfig,
    triggerVfx: animations.triggerVfx,
    showError: ui.showError,
  });

  const myCharSelect = state.pendingCharacterSelect;
  const isWaitingOtherCharSelect =
    !isMock &&
    state.matchPhase === "CHARACTER_SELECT" &&
    Boolean(
      myCharSelect?.selectedCharacterIds?.length ||
        !(myCharSelect?.candidates?.length ?? 0)
    );
  const otherBrawlPick =
    !isMock &&
    state.pendingBrawlPick &&
    state.pendingBrawlPick.actorPlayerId !== state.myPlayerId
      ? state.pendingBrawlPick
      : null;
  const otherLuckyDukePick =
    !isMock &&
    state.pendingLuckyDukePick &&
    state.pendingLuckyDukePick.playerId !== state.myPlayerId
      ? state.pendingLuckyDukePick
      : null;
  const otherElGringoPick =
    !isMock &&
    state.pendingElGringoPick &&
    state.pendingElGringoPick.victimId !== state.myPlayerId
      ? state.pendingElGringoPick
      : null;

  return (
    <div ref={tableRootRef} className="game-table">
      {!isRotateHintDismissed && (
        <div
          className="game-table__rotate-hint"
          role="dialog"
          aria-modal="false"
          aria-label={t("table.rotatePortraitTitle")}
        >
          <div className="game-table__rotate-hint-card">
            <div className="game-table__rotate-hint-title">
              {t("table.rotatePortraitTitle")}
            </div>
            <p className="game-table__rotate-hint-desc">
              {t("table.rotatePortraitDesc")}
            </p>
            <button
              type="button"
              onClick={() => setIsRotateHintDismissed(true)}
              className="game-table__btn game-table__btn--secondary game-table__rotate-hint-btn"
            >
              {t("table.rotatePortraitDismiss")}
            </button>
          </div>
        </div>
      )}

      {ui.errorNotice && (
        <div className="game-table__error-toast" role="alert">
          {ui.errorNotice}
        </div>
      )}

      <EventRevealToast event={revealedEventToast} />

      {!isMock &&
        (!isWsConnected ||
          state.matchPaused ||
          isWaitingOtherCharSelect ||
          Boolean(otherBrawlPick) ||
          Boolean(otherLuckyDukePick) ||
          Boolean(otherElGringoPick)) && (
          <div className="game-table__status-banner" role="status">
            {!isWsConnected
              ? t("table.reconnectingBanner")
              : state.matchPaused
              ? t("table.pausedBanner")
              : isWaitingOtherCharSelect
              ? t("table.waitingCharsBanner", {
                  submitted: myCharSelect?.submittedPlayerIds?.length ?? 0,
                  total: myCharSelect?.totalPlayers ?? state.players.length,
                })
              : otherLuckyDukePick
              ? t("table.waitingLuckyDukeBanner", {
                  actor:
                    otherLuckyDukePick.playerName ||
                    state.players.find((p) => p.id === otherLuckyDukePick.playerId)
                      ?.name ||
                    t("common.unknown"),
                  reason: t(
                    `modals.luckyDuke.reason.${otherLuckyDukePick.reason}`,
                    undefined,
                    otherLuckyDukePick.reason
                  ),
                })
              : otherElGringoPick
              ? t("table.waitingElGringoBanner", {
                  victim:
                    otherElGringoPick.victimName ||
                    state.players.find((p) => p.id === otherElGringoPick.victimId)
                      ?.name ||
                    t("common.unknown"),
                  attacker:
                    otherElGringoPick.attackerName ||
                    state.players.find((p) => p.id === otherElGringoPick.attackerId)
                      ?.name ||
                    t("common.unknown"),
                })
              : t("table.waitingBrawlBanner", {
                  actor:
                    otherBrawlPick?.actorPlayerName ||
                    state.players.find((p) => p.id === otherBrawlPick?.actorPlayerId)
                      ?.name ||
                    t("common.unknown"),
                  target:
                    otherBrawlPick?.currentTargetName ||
                    state.players.find((p) => p.id === otherBrawlPick?.currentTargetId)
                      ?.name ||
                    t("common.unknown"),
                  remaining: otherBrawlPick?.remainingCount ?? 1,
                })}
          </div>
        )}

      <VfxLayer beams={animations.vfxBeams} />
      <TargetingArrow
        sourcePlayerId={state.myPlayerId}
        targetPlayerId={selection.selectedTargetId}
        myPlayerId={state.myPlayerId}
        hasSourceSelection={Boolean(vm.selectedCard || vm.selectedGreenCard)}
        isSkillOrigin={selection.skillMode === "DOC_HOLYDAY_BANG"}
      />
      <CardFlightLayer flights={animations.flyingCards} />

      <TableTopBar
        roomId={state.roomId}
        hostInfo={state.hostInfo}
        hostName={state.hostName}
        currentPhase={state.currentPhase}
        isMock={isMock}
        isHost={Boolean(state.isHost)}
        roundNumber={state.roundNumber}
        isMyTurn={vm.isMyTurn}
        activePlayerName={vm.activePlayerName}
        activeEvent={state.activeEvent}
        eventDeckCount={state.eventDeckCount}
        direction={state.direction}
        skillsSuppressed={vm.eventCaps.suppressesSkills}
        equipmentNegated={vm.eventCaps.negatesEquipment}
        onOpenCharSelect={() => ui.setShowCharSelectModal(true)}
        onDeleteMatch={() => ui.setIsDeleteMatchConfirmOpen(true)}
        onBackToLobby={() => onBackToLobby?.()}
      />

      <main className="game-table__main">
        <div className="game-table__arena">
          <OpponentRing
            opponents={vm.opponents}
            direction={state.direction}
            activePlayerId={state.activePlayerId}
            selectedCard={vm.selectedCard}
            selectedGreenCard={vm.selectedGreenCard}
            forcedTargetMode={vm.forcedTargetMode}
            ricochetActive={vm.isRicochetActive}
            selectedTargetId={selection.selectedTargetId}
            weaponRange={vm.activeEquipments.weapon?.range || 1}
            myEquipments={vm.activeEquipments}
            cardRulesCatalog={state.cardRulesCatalog}
            equipmentNegated={vm.eventCaps.negatesEquipment}
            nearDeathPlayerIds={(state.pendingReactions || [])
              .filter((r) => r.type === "NEAR_DEATH_RESCUE")
              .map((r) => r.targetPlayerId)}
            canTarget={
              !vm.isActionLocked &&
              (!vm.requiresExtraDiscard || selection.discardCostIds.length >= 1)
            }
            disabled={vm.isTurnLocked || vm.isArenaLocked}
            concealedInPlayCardIds={animations.concealedInPlayCardIds}
            onSelectTarget={actions.handleSelectTarget}
            centerNode={
              <InFlightChain
                cards={vm.displayInFlightCards}
                isExiting={animations.isArenaExiting}
              />
            }
          />
        </div>
        <TableSidebar
          myRole={state.myRole}
          roleCounts={state.roleCounts}
          combatLog={state.combatLog}
          structuredCombatLog={state.structuredCombatLog}
          playerNames={state.players.map((p) => p.name)}
          deckCount={state.deckCount}
          discardCount={state.discardCount}
          topDiscard={state.topDiscard || session.topDiscardFallback}
          activeEvent={state.activeEvent}
          eventDeckCount={state.eventDeckCount}
          direction={state.direction}
          drawsFromDiscardPile={vm.eventCaps.drawsFromDiscardPile}
          onOpenCombatLog={() => ui.setIsCombatLogModalOpen(true)}
        />
      </main>

      <TableActionBar
        myJudgements={vm.activeJudgements}
        characters={vm.effectiveSkillCharacters}
        myCapabilities={state.myCapabilities}
        myHp={vm.activeHp}
        myMaxHp={vm.activeMaxHp}
        selectedCard={vm.selectedCard}
        selectedGreenCard={vm.selectedGreenCard}
        selectedTargetId={selection.selectedTargetId}
        isMock={isMock}
        currentPhase={state.currentPhase}
        isMyTurn={vm.isMyTurn}
        isLocked={vm.isTurnLocked}
        isArenaLocked={vm.isArenaLocked}
        skillsSuppressed={vm.eventCaps.suppressesSkills}
        hasBlockingPrompt={vm.hasBlockingPrompt}
        excessCardsCount={vm.excessCardsCount}
        phase3DiscardCount={selection.phase3DiscardIds.length}
        activeSkillHint={vm.activeSkillHint}
        canConfirmSelection={vm.canConfirmAction}
        isSkillMode={vm.isSkillMode}
        canConfirmSkill={vm.canConfirmSkill}
        canRicochetEquip={vm.canRicochetEquip}
        turnTimer={state.turnTimer}
        stateSeq={state.stateSeq}
        onPlayCard={actions.handlePlayCard}
        onRicochetEquip={actions.handleOpenRicochetEquip}
        onConfirmSkill={actions.handleConfirmSkill}
        onCancel={selection.handleCancelSelection}
        onEndTurn={actions.handleEndTurn}
        onTriggerSkill={selection.handleTriggerSkill}
      />

      <PlayerConsole
        equipments={vm.activeEquipments}
        hand={vm.activeHand}
        greenCards={vm.activeGreenCards}
        characters={vm.activeCharacters}
        myHp={vm.activeHp}
        myMaxHp={vm.activeMaxHp}
        selectedCardId={selection.selectedHandCardId}
        selectedCardIds={
          !isMock && state.currentPhase === 3 && !vm.isSkillMode
            ? selection.phase3DiscardIds
            : selection.skillDiscardIds
        }
        discardCardIds={selection.discardCostIds}
        concealedCardIds={animations.concealedHandCardIds}
        concealedInPlayCardIds={animations.concealedInPlayCardIds}
        selectedGreenCardId={selection.selectedGreenCardId}
        forcedPlayCardId={vm.forcedPlayCard?.id ?? null}
        isCurrentTurn={vm.isMyTurn && state.matchPhase !== "CHARACTER_SELECT"}
        isGhost={vm.myIsGhost}
        equipmentNegated={vm.eventCaps.negatesEquipment}
        isNearDeath={
          !isMock &&
          !vm.myIsGhost &&
          Boolean(
            vm.myPlayer &&
              !vm.myPlayer.isDead &&
              (state.myPendingReaction?.type === "NEAR_DEATH_RESCUE" ||
                vm.activeHp <= 0)
          )
        }
        isLocked={vm.isTurnLocked || vm.isArenaLocked}
        onSelectCard={selection.handleSelectHandCard}
        onTriggerGreenCard={selection.handleTriggerGreenCard}
      />

      <TableModals
        state={state}
        vm={vm}
        isMock={isMock}
        isWsConnected={isWsConnected}
        discardCostIds={selection.discardCostIds}
        effectiveCandidatePool={session.candidateCharactersFallback || EMPTY_CANDIDATES}
        showCharSelectModal={ui.showCharSelectModal}
        setShowCharSelectModal={ui.setShowCharSelectModal}
        isCombatLogModalOpen={ui.isCombatLogModalOpen}
        setIsCombatLogModalOpen={ui.setIsCombatLogModalOpen}
        isDeleteMatchConfirmOpen={ui.isDeleteMatchConfirmOpen}
        onCancelDeleteMatch={() => ui.setIsDeleteMatchConfirmOpen(false)}
        onConfirmDeleteMatch={() => {
          ui.setIsDeleteMatchConfirmOpen(false);
          session.sendDeleteMatch?.();
        }}
        cardPickerConfig={ui.cardPickerConfig}
        setCardPickerConfig={ui.setCardPickerConfig}
        forcedModal={forcedModal}
        onCloseForcedModal={onCloseForcedModal}
        mockScenarioReaction={mockScenarioReaction}
        mockScenarioGeneralStore={mockScenarioGeneralStore}
        mockScenarioGameOver={mockScenarioGameOver}
        onSendLiveCommand={session.sendLiveCommand || NOOP_SEND}
        onSendLobbyReset={session.sendLobbyReset || NOOP_VOID}
        onCancelSelection={selection.handleCancelSelection}
        onShowError={ui.showError}
        mockHandlers={session.mockActions}
      />
    </div>
  );
};
