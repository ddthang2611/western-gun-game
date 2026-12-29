import React from "react";
import { useI18n } from "@core/i18n";
import type { HostConfirmAction } from "@core/session/useLobbySession";
import { Button } from "@shared-ui/primitives";
import { DesktopDialog } from "../../../components/DesktopDialog/DesktopDialog";

export interface LobbyConfirmModalProps {
  confirmAction: HostConfirmAction;
  onCancel: () => void;
  onConfirm: () => void;
}

export const LobbyConfirmModal: React.FC<LobbyConfirmModalProps> = ({
  confirmAction,
  onCancel,
  onConfirm,
}) => {
  const { t } = useI18n();
  if (confirmAction === null) return null;

  const isDeleteMatch = confirmAction === "delete_match";

  return (
    <DesktopDialog isOpen={true} size="medium" onClose={onCancel}>
      <DesktopDialog.Header
        title={
          isDeleteMatch
            ? t("lobby.deleteMatchTitle")
            : t("lobby.deleteRoomTitle")
        }
        subtitle={t("lobby.hostManagement")}
      />
      <DesktopDialog.Body>
        <p>
          {isDeleteMatch
            ? t("lobby.deleteMatchDesc")
            : t("lobby.deleteRoomDesc")}
        </p>
      </DesktopDialog.Body>
      <DesktopDialog.Footer>
        <Button variant="secondary" onClick={onCancel}>
          {t("common.cancel")}
        </Button>
        <Button variant="danger" onClick={onConfirm}>
          {isDeleteMatch ? t("lobby.deleteMatch") : t("lobby.deleteRoom")}
        </Button>
      </DesktopDialog.Footer>
    </DesktopDialog>
  );
};
