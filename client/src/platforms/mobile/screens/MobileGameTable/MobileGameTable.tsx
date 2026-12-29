import React, { useMemo, useState } from "react";
import { useI18n } from "@core/i18n";
import { usePlatform } from "@core/platform/PlatformContext";
import { useTableController } from "@core/table/hooks/useTableController";
import { isReactionAoeCard } from "@core/table/utils/cardRules";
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

  const activeResponderId =
    (state.pendingReactions || []).find((r) => r.targetPlayerId)
      ?.targetPlayerId ?? null;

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

  const spotlightState = useMemo(() => {
    const cards = vm.displayInFlightCards;
    if (cards.length === 0) {
      return {
        active: false,
        playerIds: new Set<string>(),
        responderId: null as string | null,
      };
    }
    const entries = state.arenaChain?.entries || [];
    const lastCard = cards[cards.length - 1];
    const lastCardKind = lastCard?.kind ?? lastCard?.meta?.kind;
    const lastEntry = entries[entries.length - 1];
    const isCheckKind = (kind?: string) =>
      kind === "CHECK_SOURCE" || kind === "CHECK_RESULT";
    const hasCheck =
      isCheckKind(lastCardKind) || isCheckKind(lastEntry?.kind);
    const hasAoe = cards.some((c) =>
      isReactionAoeCard(c.card.name, state.cardRulesCatalog)
    );
    if (!hasCheck && !hasAoe) {
      return {
        active: false,
        playerIds: new Set<string>(),
        responderId: null as string | null,
      };
    }
    const ids = new Set<string>();
    let responderId: string | null = null;
    if (hasCheck) {
      let trailingStart = entries.length;
      while (trailingStart > 0 && isCheckKind(entries[trailingStart - 1].kind)) {
        trailingStart -= 1;
      }
      entries.slice(trailingStart).forEach((e) => {
        if (e.actorPlayerId) ids.add(e.actorPlayerId);
        if (e.targetPlayerId) ids.add(e.targetPlayerId);
      });
      if (ids.size === 0 && lastCard?.meta) {
        if (lastCard.meta.actor) {
          const match = state.players.find((p) => p.name === lastCard.meta?.actor);
          if (match) ids.add(match.id);
        }
        if (lastCard.meta.target) {
          const match = state.players.find((p) => p.name === lastCard.meta?.target);
          if (match) ids.add(match.id);
        }
      }
    } else if (hasAoe) {
      const aoeEntry = entries.find((e) =>
        isReactionAoeCard(e.card.name, state.cardRulesCatalog)
      );
      if (aoeEntry?.actorPlayerId) ids.add(aoeEntry.actorPlayerId);
      if (activeResponderId) {
        ids.add(activeResponderId);
        responderId = activeResponderId;
      } else {
        if (lastEntry?.actorPlayerId) ids.add(lastEntry.actorPlayerId);
        if (lastEntry?.targetPlayerId) ids.add(lastEntry.targetPlayerId);
      }
      if (ids.size === 0) {
        const aoeCard = cards.find((c) =>
          isReactionAoeCard(c.card.name, state.cardRulesCatalog)
        );
        if (aoeCard?.meta?.actor) {
          const match = state.players.find((p) => p.name === aoeCard.meta?.actor);
          if (match) ids.add(match.id);
        }
      }
    }
    return { active: true, playerIds: ids, responderId };
  }, [
    activeResponderId,
    state.arenaChain?.entries,
    state.cardRulesCatalog,
    state.players,
    vm.displayInFlightCards,
  ]);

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
        canTarget={!vm.isActionLocked}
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
