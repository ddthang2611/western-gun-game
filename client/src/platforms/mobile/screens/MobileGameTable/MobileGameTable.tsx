import React, { useMemo, useState } from "react";
import { getAllEquipments } from "@core/domain/equipments";
import { useI18n } from "@core/i18n";
import { usePlatform } from "@core/platform/PlatformContext";
import { useTableController } from "@core/table/hooks/useTableController";
import type { GameTableViewProps } from "@core/table/types/tableSession";
import {
  CardFlightLayer,
  EventRevealToast,
  TargetingArrow,
  VfxLayer,
} from "@shared-ui/primitives";
import { MobileActionBar } from "./components/MobileActionBar";
import { MobileArenaStrip } from "./components/MobileArenaStrip";
import {
  MobileHandDock,
  type MobileDockTab,
} from "./components/MobileHandDock";
import { MobileOpponentGrid } from "./components/MobileOpponentGrid";
import { MobileSelfHud } from "./components/MobileSelfHud";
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

  const [dockTab, setDockTab] = useState<MobileDockTab>("hand");
  const [inspectedPlayerId, setInspectedPlayerId] = useState<string | null>(
    null
  );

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
  const boardCount =
    getAllEquipments(vm.activeEquipments).length + vm.activeGreenCards.length;

  return (
    <div className="m-table" data-density={density}>
      <CardFlightLayer flights={animations.flyingCards} />
      <VfxLayer beams={animations.vfxBeams} />
      <TargetingArrow
        sourcePlayerId={state.activePlayerId || state.myPlayerId}
        targetPlayerId={selection.selectedTargetId}
        myPlayerId={state.myPlayerId}
        hasSourceSelection={Boolean(vm.selectedCard || vm.selectedGreenCard)}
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
        canTarget={!vm.isActionLocked}
        disabled={vm.isTurnLocked || vm.isArenaLocked}
        concealedInPlayCardIds={animations.concealedInPlayCardIds}
        onSelectTarget={actions.handleSelectTarget}
        onInspectPlayer={(player) => setInspectedPlayerId(player.id)}
      />

      <MobileArenaStrip
        cards={vm.displayInFlightCards}
        isExiting={animations.isArenaExiting}
        deckCount={state.deckCount}
        discardCount={state.discardCount}
        topDiscard={state.topDiscard || topDiscardFallback}
        myRole={state.myRole}
        roleCounts={state.roleCounts}
        logCount={state.combatLog.length}
        activeEvent={state.activeEvent}
        direction={state.direction}
        onOpenCombatLog={() => ui.setIsCombatLogModalOpen(true)}
      />

      <MobileSelfHud
        characters={vm.activeCharacters}
        myHp={vm.activeHp}
        myMaxHp={vm.activeMaxHp}
        myJudgements={vm.activeJudgements}
        myCapabilities={state.myCapabilities}
        isCurrentTurn={vm.isMyTurn && state.matchPhase !== "CHARACTER_SELECT"}
        isNearDeath={isNearDeath}
        isGhost={vm.myIsGhost}
        isLocked={vm.isTurnLocked}
        isArenaLocked={vm.isArenaLocked}
        skillsSuppressed={vm.eventCaps.suppressesSkills}
        hasBlockingPrompt={vm.hasBlockingPrompt}
        isSkillMode={vm.isSkillMode}
        currentPhase={state.currentPhase}
        isMock={isMock}
        boardCount={boardCount}
        onTriggerSkill={selection.handleTriggerSkill}
        onOpenBoard={() => setDockTab("board")}
      />

      <MobileActionBar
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
        onPlayCard={actions.handlePlayCard}
        onRicochetEquip={actions.handleOpenRicochetEquip}
        onConfirmSkill={actions.handleConfirmSkill}
        onCancel={selection.handleCancelSelection}
        onEndTurn={actions.handleEndTurn}
      />

      <MobileHandDock
        activeTab={dockTab}
        onChangeTab={setDockTab}
        showSimultaneousBoard={density === "tablet-portrait"}
        hand={vm.activeHand}
        equipments={vm.activeEquipments}
        greenCards={vm.activeGreenCards}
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
        equipmentNegated={vm.eventCaps.negatesEquipment}
        isLocked={vm.isTurnLocked || vm.isArenaLocked}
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
      />

      <MobilePlayerInspectorSheet
        player={inspectedPlayer}
        equipmentNegated={vm.eventCaps.negatesEquipment}
        onClose={() => setInspectedPlayerId(null)}
      />
    </div>
  );
};
