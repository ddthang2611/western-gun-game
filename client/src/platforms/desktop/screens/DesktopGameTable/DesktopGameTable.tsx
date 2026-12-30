import React from "react";
import { useI18n } from "@core/i18n";
import { useTableController } from "@core/table/hooks/useTableController";
import type { GameTableViewProps } from "@core/table/types/tableSession";
import {
  CardFlightLayer,
  EventRevealToast,
  InFlightChain,
  TargetingArrow,
  VfxLayer,
} from "@shared-ui/primitives";
import { DesktopOpponentRing } from "./components/DesktopOpponentRing";
import { DesktopPlayerConsole } from "./components/DesktopPlayerConsole/DesktopPlayerConsole";
import { DesktopTableActionBar } from "./components/DesktopTableActionBar";
import { DesktopTableSidebar } from "./components/DesktopTableSidebar";
import { DesktopTopBar } from "./components/DesktopTopBar";
import { DesktopTableModals } from "./modals/DesktopTableModals";
import "./DesktopGameTable.scss";

export const DesktopGameTable: React.FC<GameTableViewProps> = (props) => {
  const { session, ui, onBackToLobby, forcedModal = null, onCloseForcedModal } =
    props;
  const {
    mockScenarioReaction,
    mockScenarioGeneralStore,
    mockScenarioGameOver,
  } = props;
  const { t } = useI18n();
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

  const weaponRange = vm.eventCaps.negatesEquipment
    ? 1
    : vm.activeEquipments.weapon?.range || 1;
  const nearDeathPlayerIds = (state.pendingReactions || [])
    .filter((r) => r.type === "NEAR_DEATH_RESCUE" && r.targetPlayerId)
    .map((r) => r.targetPlayerId as string);

  const spotlightState = vm.spotlightState;

  return (
    <div className="game-table">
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
        <div role="status" className="game-table__status-banner">
          {t("table.errors.reconnecting")}
        </div>
      )}
      {showPausedBanner && (
        <div role="status" className="game-table__status-banner">
          {t("table.matchPausedLock")}
        </div>
      )}

      {ui.errorNotice && (
        <div role="alert" className="game-table__error-toast">
          {ui.errorNotice}
        </div>
      )}

      {showEventToast && (
        <EventRevealToast event={state.activeEvent ?? null} />
      )}

      <DesktopTopBar
        roomId={state.roomId}
        hostInfo={state.hostInfo}
        hostName={state.hostName}
        currentPhase={state.currentPhase}
        isMock={isMock}
        isHost={state.isHost}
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
        onBackToLobby={onBackToLobby}
      />

      <main className="game-table__main">
        <div className="game-table__arena">
          <DesktopOpponentRing
            opponents={vm.opponents}
            activePlayerId={state.activePlayerId}
            selectedCard={vm.selectedCard}
            selectedGreenCard={vm.selectedGreenCard}
            forcedTargetMode={vm.forcedTargetMode}
            ricochetActive={vm.isRicochetActive}
            selectedTargetId={selection.selectedTargetId}
            weaponRange={weaponRange}
            myEquipments={vm.activeEquipments}
            cardRulesCatalog={state.cardRulesCatalog}
            nearDeathPlayerIds={nearDeathPlayerIds}
            equipmentNegated={vm.eventCaps.negatesEquipment}
            canTarget={vm.canSelectTarget}
            disabled={vm.isTurnLocked || vm.isArenaLocked}
            concealedInPlayCardIds={animations.concealedInPlayCardIds}
            spotlightActive={spotlightState.active}
            spotlightPlayerIds={spotlightState.playerIds}
            spotlightResponderId={spotlightState.responderId}
            onSelectTarget={actions.handleSelectTarget}
            onOutOfRangeTap={actions.handleInvalidTargetTap}
            centerNode={
              <InFlightChain
                cards={vm.displayInFlightCards}
                expectedCount={
                  state.arenaChain?.entries.length || vm.displayInFlightCards.length
                }
                isExiting={animations.isArenaExiting}
              />
            }
          />
        </div>

        <DesktopTableSidebar
          myRole={state.myRole}
          roleCounts={state.roleCounts}
          combatLog={state.combatLog}
          structuredCombatLog={state.structuredCombatLog}
          playerNames={state.players.map((p) => p.name)}
          deckCount={state.deckCount}
          discardCount={state.discardCount}
          topDiscard={state.topDiscard || topDiscardFallback}
          drawsFromDiscardPile={vm.eventCaps.drawsFromDiscardPile}
          onOpenCombatLog={() => ui.setIsCombatLogModalOpen(true)}
        />
      </main>

      <DesktopTableActionBar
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
        onTriggerSkill={selection.handleTriggerSkill}
      />

      <DesktopPlayerConsole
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
        unplayableCardIds={vm.unplayableHandCardIds}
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

      <DesktopTableModals
        session={session}
        ui={ui}
        controller={controller}
        forcedModal={forcedModal}
        onCloseForcedModal={onCloseForcedModal}
        mockScenarioReaction={mockScenarioReaction}
        mockScenarioGeneralStore={mockScenarioGeneralStore}
        mockScenarioGameOver={mockScenarioGameOver}
      />
    </div>
  );
};
