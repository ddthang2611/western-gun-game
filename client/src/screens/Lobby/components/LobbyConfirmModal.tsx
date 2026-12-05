import React from "react";
import { useI18n } from "../../../i18n";
import { Button, Modal } from "../../../components/ui";
import type { HostConfirmAction } from "../hooks/useLobbySession";

export interface LobbyConfirmModalProps {
  confirmAction: HostConfirmAction;
  onCancel: () => void;
  onConfirm: () => void;
}

// Confirm destructive host room actions
export const LobbyConfirmModal: React.FC<LobbyConfirmModalProps> = ({
  confirmAction,
  onCancel,
  onConfirm,
}) => {
  const { t } = useI18n();
  if (confirmAction === null) return null;

  const isDeleteMatch = confirmAction === "delete_match";

  return (
    <Modal isOpen={true} size="medium" onClose={onCancel}>
      <Modal.Header
        title={
          isDeleteMatch ? t("lobby.deleteMatchTitle") : t("lobby.deleteRoomTitle")
        }
        subtitle={t("lobby.hostManagement")}
      />
      <Modal.Body>
        <p>{isDeleteMatch ? t("lobby.deleteMatchDesc") : t("lobby.deleteRoomDesc")}</p>
      </Modal.Body>
      <Modal.Footer>
        <Button variant="secondary" onClick={onCancel}>
          {t("common.cancel")}
        </Button>
        <Button variant="danger" onClick={onConfirm}>
          {isDeleteMatch ? t("lobby.deleteMatch") : t("lobby.deleteRoom")}
        </Button>
      </Modal.Footer>
    </Modal>
  );
};
