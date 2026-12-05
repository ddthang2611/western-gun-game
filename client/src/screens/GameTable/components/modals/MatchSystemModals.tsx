import React from "react";
import { useI18n } from "../../../../i18n";
import type { GameOverInfo, TableState } from "../../../../types/game";
import { GameOverModal } from "../../../../components/game";
import { Button, Modal } from "../../../../components/ui";
import type { DevForcedModalType } from "../../utils/tableSelectors";
import { CombatLogModal } from "../CombatLogModal";

export interface MatchSystemModalsProps {
  state: TableState;
  isMock: boolean;
  isArenaLocked: boolean;
  isCombatLogModalOpen: boolean;
  setIsCombatLogModalOpen: (open: boolean) => void;
  isDeleteMatchConfirmOpen: boolean;
  onCancelDeleteMatch?: () => void;
  onConfirmDeleteMatch?: () => void;
  forcedModal: DevForcedModalType;
  onCloseForcedModal?: () => void;
  mockScenarioGameOver?: GameOverInfo | null;
  onSendLobbyReset: () => void;
}

// Render game over, combat log, and abort modals
export const MatchSystemModals: React.FC<MatchSystemModalsProps> = ({
  state,
  isMock,
  isArenaLocked,
  isCombatLogModalOpen,
  setIsCombatLogModalOpen,
  isDeleteMatchConfirmOpen,
  onCancelDeleteMatch,
  onConfirmDeleteMatch,
  forcedModal,
  onCloseForcedModal,
  mockScenarioGameOver,
  onSendLobbyReset,
}) => {
  const { t } = useI18n();
  const isGameOverOpen = !isMock
    ? Boolean(state.gameOver) && !isArenaLocked
    : forcedModal === "game_over";
  const effectiveGameOver = !isMock ? state.gameOver : mockScenarioGameOver;

  return (
    <>
      {isGameOverOpen && effectiveGameOver && (
        <GameOverModal
          gameOver={effectiveGameOver}
          players={state.players}
          myRole={state.myRole}
          onReturnToLobby={() => {
            if (!isMock) {
              onSendLobbyReset();
            } else {
              onCloseForcedModal?.();
            }
          }}
        />
      )}

      <CombatLogModal
        isOpen={isCombatLogModalOpen || (isMock && forcedModal === "combat_log")}
        combatLog={state.combatLog}
        structuredCombatLog={state.structuredCombatLog}
        playerNames={state.players.map((p) => p.name)}
        onClose={() => {
          setIsCombatLogModalOpen(false);
          onCloseForcedModal?.();
        }}
      />

      {!isMock && isDeleteMatchConfirmOpen && (
        <Modal isOpen={true} size="medium" onClose={onCancelDeleteMatch}>
          <Modal.Header
            title={t("lobby.deleteMatchTitle")}
            subtitle={t("table.hostMatchManagement")}
          />
          <Modal.Body>
            <p>{t("table.deleteMatchConfirmBody")}</p>
          </Modal.Body>
          <Modal.Footer>
            <Button variant="secondary" onClick={onCancelDeleteMatch}>
              {t("common.cancel")}
            </Button>
            <Button variant="danger" onClick={onConfirmDeleteMatch}>
              {t("table.deleteMatch")}
            </Button>
          </Modal.Footer>
        </Modal>
      )}
    </>
  );
};
