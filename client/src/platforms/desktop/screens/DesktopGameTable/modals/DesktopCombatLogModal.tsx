import React from "react";
import type { StructuredLogEntry } from "@core/domain/types";
import { useI18n } from "@core/i18n";
import { Button, CombatLogList } from "@shared-ui/primitives";
import { DesktopDialog } from "../../../components/DesktopDialog/DesktopDialog";
import "./DesktopCombatLogModal.scss";

export interface DesktopCombatLogModalProps {
  isOpen: boolean;
  combatLog: string[];
  structuredCombatLog?: StructuredLogEntry[];
  playerNames?: string[];
  onClose: () => void;
}

export const DesktopCombatLogModal: React.FC<DesktopCombatLogModalProps> = ({
  isOpen,
  combatLog,
  structuredCombatLog,
  playerNames = [],
  onClose,
}) => {
  const { t } = useI18n();

  return (
    <DesktopDialog isOpen={isOpen} size="large" onClose={onClose}>
      <DesktopDialog.Header title={t("modals.combatLog.title")} />
      <DesktopDialog.Body>
        <CombatLogList
          combatLog={combatLog}
          structuredCombatLog={structuredCombatLog}
          playerNames={playerNames}
          listClassName="combat-log-modal__list"
          entryClassName="combat-log-modal__entry"
          emptyClassName="combat-log-modal__empty"
          emptyContent={t("modals.combatLog.empty")}
        />
      </DesktopDialog.Body>
      <DesktopDialog.Footer>
        <Button variant="secondary" onClick={onClose}>
          {t("common.close")}
        </Button>
      </DesktopDialog.Footer>
    </DesktopDialog>
  );
};
