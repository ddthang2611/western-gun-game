import React from "react";
import { useI18n } from "@core/i18n";
import {
  useTableModalActions,
  type UseTableModalActionsParams,
} from "@core/table/modals/useTableModalActions";
import { Button } from "@shared-ui/primitives";
import { MobileBottomSheet } from "../../../components/MobileBottomSheet/MobileBottomSheet";
import { MobileCardPickerSheet } from "./MobileCardPickerSheet";
import { MobileCharacterSelectSheet } from "./MobileCharacterSelectSheet";
import { MobileCombatLogSheet } from "./MobileCombatLogSheet";
import { MobileDefenseSheet } from "./MobileDefenseSheet";
import { MobileGameOverSheet } from "./MobileGameOverSheet";
import { MobileGeneralStoreSheet } from "./MobileGeneralStoreSheet";
import { MobileLuckyDukeSheet } from "./MobileLuckyDukeSheet";
import { MobileTurnPromptSheet } from "./MobileTurnPromptSheet";

export type MobileTableModalsProps = UseTableModalActionsParams;

export const MobileTableModals: React.FC<MobileTableModalsProps> = (props) => {
  const { ui } = props;
  const { t } = useI18n();
  const m = useTableModalActions(props);

  return (
    <>
      {m.modalGates.isCharSelectOpen && (
        <MobileCharacterSelectSheet
          candidates={m.charCandidates}
          dualMode={m.charSelectDualMode}
          hpRule={m.charSelectHpRule}
          isSheriff={m.charSelectIsSheriff}
          onCancel={m.handleCancelCharSelect}
          onConfirm={m.handleConfirmCharSelect}
        />
      )}

      {!m.isMock && !m.vm.isArenaLocked && (
        <MobileTurnPromptSheet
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
        <MobileGeneralStoreSheet
          store={m.effectiveGeneralStore}
          myPlayerId={m.state.myPlayerId}
          players={m.state.players}
          disabled={m.vm.isTurnLocked}
          onPickCard={m.handleGeneralStorePick}
        />
      )}

      {m.modalGates.isDefenseOpen && m.effectiveDefenseReaction && (
        <MobileDefenseSheet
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
        <MobileCardPickerSheet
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
          <MobileCardPickerSheet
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
        <MobileLuckyDukeSheet
          pick={m.modalGates.luckyDukePick}
          disabled={m.vm.isTurnLocked}
          onPickCard={m.handleLuckyDukePick}
        />
      )}

      {m.modalGates.isElGringoPickerOpen &&
        m.modalGates.elGringoAttacker &&
        m.modalGates.elGringoPick && (
          <MobileCardPickerSheet
            key={`el-gringo-${m.modalGates.elGringoAttacker.id}-${m.modalGates.elGringoPick.remainingSteals}`}
            targetPlayer={m.modalGates.elGringoAttacker}
            action="steal"
            cardName="EL GRINGO"
            allowHand={true}
            allowInPlay={false}
            onConfirm={m.handleConfirmElGringoPick}
          />
        )}

      {m.modalGates.isGameOverOpen && m.effectiveGameOver && (
        <MobileGameOverSheet
          gameOver={m.effectiveGameOver}
          players={m.state.players}
          myRole={m.state.myRole}
          onReturnToLobby={m.handleReturnToLobby}
        />
      )}

      <MobileCombatLogSheet
        isOpen={m.isCombatLogVisible}
        combatLog={m.state.combatLog}
        structuredCombatLog={m.state.structuredCombatLog}
        playerNames={m.state.players.map((p) => p.name)}
        onClose={m.handleCloseCombatLog}
      />

      {m.modalGates.isDeleteMatchConfirmOpen && (
        <MobileBottomSheet
          isOpen={true}
          onClose={() => ui.setIsDeleteMatchConfirmOpen(false)}
        >
          <MobileBottomSheet.Header
            title={t("lobby.deleteMatchTitle")}
            subtitle={t("table.hostMatchManagement")}
          />
          <MobileBottomSheet.Body>
            <p>{t("table.deleteMatchConfirmBody")}</p>
          </MobileBottomSheet.Body>
          <MobileBottomSheet.Footer>
            <Button
              variant="secondary"
              onClick={() => ui.setIsDeleteMatchConfirmOpen(false)}
            >
              {t("common.cancel")}
            </Button>
            <Button variant="danger" onClick={m.confirmDeleteMatch}>
              {t("table.deleteMatch")}
            </Button>
          </MobileBottomSheet.Footer>
        </MobileBottomSheet>
      )}
    </>
  );
};
