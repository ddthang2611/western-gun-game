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
import { MobileCountdown } from "../../components/MobileCountdown/MobileCountdown";
import "./MobileGameTable.scss";

const SPOTLIGHT_AOE_CARDS = new Set(["GATLING", "INDIANS!", "HOWITZER"]);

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

  const spotlightState = useMemo(() => {
    const cards = vm.displayInFlightCards;
    if (cards.length === 0) {
      return { active: false, playerIds: new Set<string>() };
    }
    const entries = state.arenaChain?.entries || [];
    const hasCheck =
      cards.some(
        (c) =>
          c.meta?.kind === "CHECK_SOURCE" || c.meta?.kind === "CHECK_RESULT"
      ) ||
      entries.some(
        (e) => e.kind === "CHECK_SOURCE" || e.kind === "CHECK_RESULT"
      );
    const hasAoe = cards.some((c) => SPOTLIGHT_AOE_CARDS.has(c.card.name));
    if (!hasCheck && !hasAoe) {
      return { active: false, playerIds: new Set<string>() };
    }
    const ids = new Set<string>();
    entries.forEach((e) => {
      if (e.actorPlayerId) ids.add(e.actorPlayerId);
      if (e.targetPlayerId) ids.add(e.targetPlayerId);
    });
    cards.forEach((c) => {
      if (c.meta?.actor) {
        const match = state.players.find((p) => p.name === c.meta?.actor);
        if (match) ids.add(match.id);
      }
      if (c.meta?.target) {
        const match = state.players.find((p) => p.name === c.meta?.target);
        if (match) ids.add(match.id);
      }
    });
    return { active: true, playerIds: ids };
  }, [state.arenaChain?.entries, state.players, vm.displayInFlightCards]);

  const topDiscard = state.topDiscard || topDiscardFallback;
  const isEliminated = Boolean(vm.myPlayer?.isDead) && !vm.myIsGhost;
  // Bar timer only when the countdown belongs to this player
  const isMyCountdown =
    isMock || Boolean(state.myPendingReaction) || (vm.isMyTurn && !isEliminated);
  // Otherwise the countdown sits on the seat that must act
  const timerPlayerId = isMyCountdown
    ? null
    : state.pendingReactions?.find((r) => r.targetPlayerId)?.targetPlayerId ??
      state.activePlayerId ??
      null;

  return (
    <div
      className={`m-table${spotlightState.active ? " m-table--spotlight" : ""}`}
      data-density={density}
    >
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
        spotlightActive={spotlightState.active}
        spotlightPlayerIds={spotlightState.playerIds}
        timerPlayerId={timerPlayerId}
        timerNode={
          <MobileCountdown
            turnTimer={state.turnTimer}
            stateSeq={state.stateSeq}
            isPaused={vm.isTurnLocked}
            size="seat"
          />
        }
        hideDistance={isEliminated}
        onSelectTarget={actions.handleSelectTarget}
        onOutOfRangeTap={(opp) =>
          ui.showError(
            t(
              "table.errors.outOfRange",
              { target: opp.name },
              `${opp.name} is out of range.`
            )
          )
        }
        onInspectPlayer={(player) => setInspectedPlayerId(player.id)}
        centerNode={
          <InFlightChain
            cards={vm.displayInFlightCards}
            isExiting={animations.isArenaExiting}
            mobileSplitCheck={true}
          />
        }
      />

      <MobileArenaStrip
        deckCount={state.deckCount}
        discardCount={state.discardCount}
        topDiscard={topDiscard}
        myRole={state.myRole}
        roleCounts={state.roleCounts}
        logCount={state.combatLog.length}
        activeEvent={state.activeEvent}
        direction={state.direction}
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
        showTimer={isMyCountdown}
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
        isEliminated={isEliminated}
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
