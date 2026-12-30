import React, { useMemo, useState } from "react";
import { useI18n } from "@core/i18n";
import { usePlatform } from "@core/platform/PlatformContext";
import { useTableController } from "@core/table/hooks/useTableController";
import type { GameTableViewProps } from "@core/table/types/tableSession";
import {
  CardFlightLayer,
  EventRevealToast,
  InFlightChain,
  TargetingArrow,
  VfxLayer,
} from "@shared-ui/primitives";
import { MobileActionBar } from "./components/MobileActionBar";
import { MobileArenaStrip } from "./components/MobileArenaStrip";
import { MobileHandDock } from "./components/MobileHandDock";
import { MobileOpponentGrid } from "./components/MobileOpponentGrid";
import { MobileTopBar } from "./components/MobileTopBar";
import { MobilePlayerInspectorSheet } from "./sheets/MobilePlayerInspectorSheet";
import { MobileTableModals } from "./sheets/MobileTableModals";
import "./MobileGameTable.scss";

export const MobileGameTable: React.FC<GameTableViewProps> = (props) => {
  const { session, ui, onBackToLobby, forcedModal = null, onCloseForcedModal } =
    props;
  const {
    mockScenarioReaction,
    mockScenarioGeneralStore,
    mockScenarioGameOver,
  } = props;
  const { t } = useI18n();
  const { density } = usePlatform();
  const controller = useTableController(props);
  const {
    vm,
    animations,
    selection,
    actions,
    actionHint,
    isNearDeath,
    showEventToast,
    showConnectionLostBanner,
    showPausedBanner,
  } = controller;
  const { state, isMock, topDiscardFallback } = session;

  const [inspectedPlayerId, setInspectedPlayerId] = useState<string | null>(
    null
  );
  const [pileModal, setPileModal] = useState<"deck" | "discard" | null>(null);

  const inspectedPlayer = useMemo(
    () => state.players.find((p) => p.id === inspectedPlayerId) || null,
    [inspectedPlayerId, state.players]
  );

  const weaponRange = vm.eventCaps.negatesEquipment
    ? 1
    : vm.activeEquipments.weapon?.range || 1;
  const nearDeathPlayerIds = (state.pendingReactions || [])
    .filter((r) => r.type === "NEAR_DEATH_RESCUE" && r.targetPlayerId)
    .map((r) => r.targetPlayerId as string);

  const activeResponderId = vm.activeResponderId;

  const hasPendingCheckSource = useMemo(() => {
    const entries = state.arenaChain?.entries || [];
    if (entries.length === 0) return false;
    const isCheckKind = (kind?: string) =>
      kind === "CHECK_SOURCE" || kind === "CHECK_RESULT";
    let start = entries.length;
    while (start > 0 && isCheckKind(entries[start - 1].kind)) {
      start -= 1;
    }
    if (start === entries.length) return false;
    return entries.slice(start).some((e) => e.kind === "CHECK_SOURCE");
  }, [state.arenaChain?.entries]);

  const spotlightState = vm.spotlightState;

  const isSelfSpotlight = Boolean(
    spotlightState.active &&
      state.myPlayerId &&
      (spotlightState.playerIds.has(state.myPlayerId) ||
        Boolean(state.myPendingReaction))
  );

  const timerActorId = activeResponderId ?? state.activePlayerId;
  const showBarTimer =
    isMock || vm.isMyTurn || Boolean(state.myPendingReaction);

  const topDiscard = state.topDiscard || topDiscardFallback;
  const isPhase3Discard = !isMock && vm.isMyTurn && state.currentPhase === 3;
  const floatingHint = vm.isTurnLocked
    ? { text: t("table.matchPausedLock"), tone: "warn" as const }
    : actionHint
    ? { text: actionHint, tone: "skill" as const }
    : isPhase3Discard && vm.excessCardsCount > 0
    ? {
        text: t("table.excessDiscardHint", { count: vm.excessCardsCount }),
        tone: "warn" as const,
      }
    : null;

  return (
    <div
      className={`m-table${spotlightState.active ? " m-table--spotlight" : ""}${
        isSelfSpotlight ? " m-table--spotlight-self" : ""
      }`}
      data-density={density}
    >
      <CardFlightLayer flights={animations.flyingCards} />
      <VfxLayer beams={animations.vfxBeams} hpPopups={animations.hpPopups} />
      <TargetingArrow
        sourcePlayerId={state.myPlayerId}
        targetPlayerId={selection.selectedTargetId}
        myPlayerId={state.myPlayerId}
        hasSourceSelection={Boolean(
          vm.selectedCard || vm.selectedGreenCard || vm.forcedTargetMode
        )}
        isSkillOrigin={vm.isSkillMode}
      />

      {showConnectionLostBanner && (
        <div role="status" className="m-table__banner">
          {t("table.errors.reconnecting")}
        </div>
      )}
      {showPausedBanner && (
        <div role="status" className="m-table__banner">
          {t("table.matchPausedLock")}
        </div>
      )}

      {ui.errorNotice && (
        <div role="alert" className="m-table__error-toast">
          {ui.errorNotice}
        </div>
      )}

      {showEventToast && (
        <EventRevealToast event={state.activeEvent ?? null} />
      )}

      <MobileTopBar
        roomId={state.roomId}
        roundNumber={state.roundNumber}
        currentPhase={state.currentPhase}
        isMock={isMock}
        isHost={state.isHost}
        isMyTurn={vm.isMyTurn}
        activePlayerName={vm.activePlayerName}
        onOpenCharSelect={() => ui.setShowCharSelectModal(true)}
        onDeleteMatch={() => ui.setIsDeleteMatchConfirmOpen(true)}
        onBackToLobby={onBackToLobby}
      />

      <MobileOpponentGrid
        opponents={vm.opponents}
        activePlayerId={state.activePlayerId}
        selectedCard={vm.selectedCard}
        selectedGreenCard={vm.selectedGreenCard}
        forcedTargetMode={vm.forcedTargetMode}
        ricochetActive={vm.isRicochetActive}
        selectedTargetId={selection.selectedTargetId}
        weaponRange={weaponRange}
        cardRulesCatalog={state.cardRulesCatalog}
        nearDeathPlayerIds={nearDeathPlayerIds}
        equipmentNegated={vm.eventCaps.negatesEquipment}
        canTarget={vm.canSelectTarget}
        disabled={vm.isTurnLocked || vm.isArenaLocked}
        concealedInPlayCardIds={animations.concealedInPlayCardIds}
        spotlightActive={spotlightState.active}
        spotlightPlayerIds={spotlightState.playerIds}
        spotlightResponderId={spotlightState.responderId}
        timerActorId={timerActorId}
        turnTimer={state.turnTimer}
        stateSeq={state.stateSeq}
        timerFrozen={vm.isTurnLocked || vm.isArenaLocked}
        onSelectTarget={actions.handleSelectTarget}
        onOutOfRangeTap={actions.handleInvalidTargetTap}
        onInspectPlayer={(player) => setInspectedPlayerId(player.id)}
        centerNode={
          <InFlightChain
            cards={vm.displayInFlightCards}
            isExiting={animations.isArenaExiting}
            mobileSplitCheck={true}
            hasPendingCheckSource={hasPendingCheckSource}
          />
        }
        bottomHintNode={
          floatingHint ? (
            <div className="m-opp-ring__hint-overlay" role="status">
              <span
                className={`m-opp-ring__hint-pill m-opp-ring__hint-pill--${floatingHint.tone}`}
              >
                {floatingHint.text}
              </span>
            </div>
          ) : null
        }
      />

      <MobileArenaStrip
        deckCount={state.deckCount}
        discardCount={state.discardCount}
        topDiscard={topDiscard}
        myRole={state.myRole}
        roleCounts={state.roleCounts}
        logCount={state.combatLog.length}
        onOpenCombatLog={() => ui.setIsCombatLogModalOpen(true)}
        onOpenDeckModal={() => setPileModal("deck")}
        onOpenDiscardModal={() => setPileModal("discard")}
      />

      <MobileActionBar
        characters={vm.effectiveSkillCharacters}
        myCapabilities={state.myCapabilities}
        myHp={vm.activeHp}
        myMaxHp={vm.activeMaxHp}
        skillsSuppressed={vm.eventCaps.suppressesSkills}
        hasBlockingPrompt={vm.hasBlockingPrompt}
        selectedCard={vm.selectedCard}
        selectedGreenCard={vm.selectedGreenCard}
        selectedTargetId={selection.selectedTargetId}
        isMock={isMock}
        currentPhase={state.currentPhase}
        isMyTurn={vm.isMyTurn}
        isLocked={vm.isTurnLocked}
        isArenaLocked={vm.isArenaLocked}
        excessCardsCount={vm.excessCardsCount}
        phase3DiscardCount={selection.phase3DiscardIds.length}
        activeSkillHint={actionHint}
        canConfirmSelection={vm.canConfirmAction}
        isSkillMode={vm.isSkillMode}
        canConfirmSkill={vm.canConfirmSkill}
        canRicochetEquip={vm.canRicochetEquip}
        turnTimer={state.turnTimer}
        stateSeq={state.stateSeq}
        showTimer={showBarTimer}
        onPlayCard={actions.handlePlayCard}
        onRicochetEquip={actions.handleOpenRicochetEquip}
        onTriggerSkill={selection.handleTriggerSkill}
        onConfirmSkill={actions.handleConfirmSkill}
        onCancel={selection.handleCancelSelection}
        onEndTurn={actions.handleEndTurn}
      />

      <MobileHandDock
        hand={vm.activeHand}
        equipments={vm.activeEquipments}
        greenCards={vm.activeGreenCards}
        characters={vm.activeCharacters}
        myHp={vm.activeHp}
        myMaxHp={vm.activeMaxHp}
        myJudgements={vm.activeJudgements}
        selectedCardId={selection.selectedHandCardId}
        selectedCardIds={
          !isMock && state.currentPhase === 3 && !vm.isSkillMode
            ? selection.phase3DiscardIds
            : selection.skillDiscardIds
        }
        discardCardIds={selection.discardCostIds}
        unplayableCardIds={vm.unplayableHandCardIds}
        concealedCardIds={animations.concealedHandCardIds}
        concealedInPlayCardIds={animations.concealedInPlayCardIds}
        selectedGreenCardId={selection.selectedGreenCardId}
        forcedPlayCardId={vm.forcedPlayCard?.id ?? null}
        isCurrentTurn={vm.isMyTurn && state.matchPhase !== "CHARACTER_SELECT"}
        isNearDeath={isNearDeath}
        isGhost={vm.myIsGhost}
        equipmentNegated={vm.eventCaps.negatesEquipment}
        isLocked={vm.isTurnLocked || vm.isArenaLocked}
        canSelectSelf={vm.canSelectSelfTarget}
        onSelectSelf={() => selection.setSelectedTargetId(null)}
        onSelectCard={selection.handleSelectHandCard}
        onTriggerGreenCard={selection.handleTriggerGreenCard}
      />

      <MobileTableModals
        session={session}
        ui={ui}
        controller={controller}
        forcedModal={forcedModal}
        onCloseForcedModal={onCloseForcedModal}
        mockScenarioReaction={mockScenarioReaction}
        mockScenarioGeneralStore={mockScenarioGeneralStore}
        mockScenarioGameOver={mockScenarioGameOver}
        pileModal={pileModal}
        onClosePileModal={() => setPileModal(null)}
        deckCount={state.deckCount}
        topDiscard={topDiscard}
      />

      <MobilePlayerInspectorSheet
        player={inspectedPlayer}
        equipmentNegated={vm.eventCaps.negatesEquipment}
        onClose={() => setInspectedPlayerId(null)}
      />
    </div>
  );
};
