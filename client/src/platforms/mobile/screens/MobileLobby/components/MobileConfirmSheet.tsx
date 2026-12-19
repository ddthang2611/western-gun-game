import React from "react";
import { useI18n } from "@core/i18n";
import { Button } from "@shared-ui/primitives";
import { MobileBottomSheet } from "../../../components/MobileBottomSheet/MobileBottomSheet";

export interface MobileConfirmSheetProps {
  action: "delete_match" | "delete_room" | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export const MobileConfirmSheet: React.FC<MobileConfirmSheetProps> = ({
  action,
  onCancel,
  onConfirm,
}) => {
  const { t } = useI18n();
  if (action === null) return null;

  return (
    <MobileBottomSheet isOpen={true} variant="center" onClose={onCancel}>
      <MobileBottomSheet.Header
        title={
          action === "delete_match"
            ? t("lobby.deleteMatchTitle")
            : t("lobby.deleteRoomTitle")
        }
        subtitle={t("lobby.hostManagement")}
      />
      <MobileBottomSheet.Body>
        <p className="mobile-lobby__confirm-body">
          {action === "delete_match"
            ? t("lobby.deleteMatchDesc")
            : t("lobby.deleteRoomDesc")}
        </p>
      </MobileBottomSheet.Body>
      <MobileBottomSheet.Footer>
        <Button variant="secondary" onClick={onCancel}>
          {t("common.cancel")}
        </Button>
        <Button variant="danger" onClick={onConfirm}>
          {action === "delete_match"
            ? t("lobby.deleteMatch")
            : t("lobby.deleteRoom")}
        </Button>
      </MobileBottomSheet.Footer>
    </MobileBottomSheet>
  );
};
