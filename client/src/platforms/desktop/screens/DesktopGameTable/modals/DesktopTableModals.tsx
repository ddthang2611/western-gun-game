import React from "react";
import { useI18n } from "@core/i18n";
import {
  useTableModalActions,
  type UseTableModalActionsParams,
} from "@core/table/modals/useTableModalActions";
import { Button } from "@shared-ui/primitives";
import { DesktopDialog } from "../../../components/DesktopDialog/DesktopDialog";
import { DesktopCardPickerModal } from "./DesktopCardPickerModal";
import { DesktopCharacterSelectModal } from "./DesktopCharacterSelectModal";
import { DesktopCombatLogModal } from "./DesktopCombatLogModal";
import { DesktopDefenseModal } from "./DesktopDefenseModal";
import { DesktopGameOverModal } from "./DesktopGameOverModal";
import { DesktopGeneralStoreModal } from "./DesktopGeneralStoreModal";
import { DesktopLuckyDukeModal } from "./DesktopLuckyDukeModal";
import { DesktopTurnPromptModal } from "./DesktopTurnPromptModal";

export type DesktopTableModalsProps = UseTableModalActionsParams;

export const DesktopTableModals: React.FC<DesktopTableModalsProps> = (props) => {
  const { ui, onCloseForcedModal } = props;
  const { t } = useI18n();
  const m = useTableModalActions(props);
  const generalStorePlayers = m.state.players.some(
    (p) => p.id === m.state.myPlayerId
  )
    ? m.state.players
    : [
        ...m.state.players,
        ...(m.vm.myPlayer ? [m.vm.myPlayer] : []),
      ];

  return (
    <>
      {m.modalGates.isCharSelectOpen && (
        <DesktopCharacterSelectModal
          candidates={m.charCandidates}
          dualMode={m.charSelectDualMode}
          hpRule={m.charSelectHpRule}
          isSheriff={m.charSelectIsSheriff}
          myRole={m.state.myRole}
          onCancel={m.handleCancelCharSelect}
          onConfirm={m.handleConfirmCharSelect}
        />
      )}

      {!m.isMock && !m.vm.isArenaLocked && (
        <DesktopTurnPromptModal
          turnStartChoice={m.state.pendingTurnStartChoice}
          phase1Choice={m.state.pendingPhase1Choice}
          players={m.state.players}
          myHand={m.vm.activeHand}
          myPlayerId={m.state.myPlayerId}
          topDiscard={m.state.topDiscard}
          disabled={m.vm.isTurnLocked || m.vm.isArenaLocked}
          isPickerOpen={ui.cardPickerConfig.isOpen}
          onResolveTurnStart={m.handleResolveTurnStart}
          onResolvePhase1={m.handleResolvePhase1}
          onOpenStealPicker={m.handleOpenStealPicker}
        />
      )}

      {m.modalGates.isGeneralStoreOpen && m.effectiveGeneralStore && (
        <DesktopGeneralStoreModal
          store={m.effectiveGeneralStore}
          myPlayerId={m.state.myPlayerId}
          players={generalStorePlayers}
          disabled={m.vm.isTurnLocked}
          onPickCard={m.handleGeneralStorePick}
          onClosePreview={m.isMock ? onCloseForcedModal : undefined}
        />
      )}

      {m.modalGates.isDefenseOpen && m.effectiveDefenseReaction && (
        <DesktopDefenseModal
          reaction={m.effectiveDefenseReaction}
          myHand={m.vm.activeHand}
          characters={m.vm.effectiveSkillCharacters}
          myGreenCards={m.vm.activeGreenCards}
          myBlueCardsInPlay={m.vm.myBlueCardsInPlay}
          myHp={m.vm.activeHp}
          cardRulesCatalog={m.state.cardRulesCatalog}
          myCapabilities={m.state.myCapabilities}
          disabled={m.vm.isTurnLocked}
          onDrawCheck={m.handleDefenseDrawCheck}
          onPlayCard={m.handleDefensePlayCard}
          onUseGreenDefense={m.handleDefenseUseGreen}
          onDiscardBlueEquip={m.handleDefenseDiscardBlue}
          onSidRescue={m.handleDefenseSidRescue}
          onTakeDamage={m.handleDefenseTakeDamage}
        />
      )}

      {m.modalGates.isCardPickerOpen && (
        <DesktopCardPickerModal
          targetPlayer={(ui.cardPickerConfig.targetPlayer || m.vm.opponents[0])!}
          action={ui.cardPickerConfig.action}
          cardName={ui.cardPickerConfig.cardName}
          allowHand={ui.cardPickerConfig.allowHand ?? true}
          allowInPlay={ui.cardPickerConfig.allowInPlay ?? true}
          onCancel={m.handleCancelCardPicker}
          onConfirm={m.handleConfirmCardPicker}
        />
      )}

      {m.modalGates.isBrawlPickerOpen &&
        m.modalGates.brawlTargetPlayer &&
        m.modalGates.brawlPick && (
          <DesktopCardPickerModal
            key={`brawl-${m.modalGates.brawlTargetPlayer.id}-${m.modalGates.brawlPick.remainingCount}`}
            targetPlayer={m.modalGates.brawlTargetPlayer}
            action="destroy"
            cardName={m.modalGates.brawlPick.sourceCard?.name || "BRAWL"}
            allowHand={true}
            allowInPlay={true}
            onConfirm={m.handleConfirmBrawlPick}
          />
        )}

      {m.modalGates.isLuckyDukeOpen && m.modalGates.luckyDukePick && (
        <DesktopLuckyDukeModal
          pick={m.modalGates.luckyDukePick}
          disabled={m.vm.isTurnLocked}
          onPickCard={m.handleLuckyDukePick}
        />
      )}

      {m.modalGates.isElGringoPickerOpen &&
        m.modalGates.elGringoAttacker &&
        m.modalGates.elGringoPick && (
          <DesktopCardPickerModal
            key={`el-gringo-${m.modalGates.elGringoAttacker.id}-${m.modalGates.elGringoPick.remainingSteals}`}
            targetPlayer={m.modalGates.elGringoAttacker}
            action="steal"
            cardName="EL GRINGO"
            allowHand={true}
            allowInPlay={false}
            onConfirm={m.handleConfirmElGringoPick}
          />
        )}

      {m.modalGates.isVultureSamPickerOpen &&
        m.modalGates.vultureSamTargetPlayer &&
        m.modalGates.vultureSamSplit && (
          <DesktopCardPickerModal
            key={`vulture-sam-${m.modalGates.vultureSamSplit.victimId}-${m.modalGates.vultureSamSplit.remainingCount}`}
            targetPlayer={m.modalGates.vultureSamTargetPlayer}
            action="steal"
            cardName="VULTURE SAM"
            allowHand={m.modalGates.vultureSamSplit.handCount > 0}
            allowInPlay={m.modalGates.vultureSamSplit.tableCards.length > 0}
            onConfirm={m.handleConfirmVultureSamSplit}
          />
        )}

      {m.modalGates.isGameOverOpen && m.effectiveGameOver && (
        <DesktopGameOverModal
          gameOver={m.effectiveGameOver}
          players={m.state.players}
          myRole={m.state.myRole}
          onReturnToLobby={m.handleReturnToLobby}
        />
      )}

      <DesktopCombatLogModal
        isOpen={m.isCombatLogVisible}
        combatLog={m.state.combatLog}
        structuredCombatLog={m.state.structuredCombatLog}
        playerNames={m.state.players.map((p) => p.name)}
        onClose={m.handleCloseCombatLog}
      />

      {m.modalGates.isDeleteMatchConfirmOpen && (
        <DesktopDialog
          isOpen={true}
          size="medium"
          onClose={() => ui.setIsDeleteMatchConfirmOpen(false)}
        >
          <DesktopDialog.Header
            title={t("lobby.deleteMatchTitle")}
            subtitle={t("table.hostMatchManagement")}
          />
          <DesktopDialog.Body>
            <p>{t("table.deleteMatchConfirmBody")}</p>
          </DesktopDialog.Body>
          <DesktopDialog.Footer>
            <Button
              variant="secondary"
              onClick={() => ui.setIsDeleteMatchConfirmOpen(false)}
            >
              {t("common.cancel")}
            </Button>
            <Button variant="danger" onClick={m.confirmDeleteMatch}>
              {t("table.deleteMatch")}
            </Button>
          </DesktopDialog.Footer>
        </DesktopDialog>
      )}
    </>
  );
};
