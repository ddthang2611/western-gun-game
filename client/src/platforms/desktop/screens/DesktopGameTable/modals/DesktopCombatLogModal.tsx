import React from "react";
import type { StructuredLogEntry } from "@core/domain/types";
import { formatSimpleLog } from "@core/domain/formatters";
import { splitPlainLogByPlayers, useI18n } from "@core/i18n";
import { Button, CombatLogEntryText } from "@shared-ui/primitives";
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
  const { t, tLogSegments } = useI18n();
  const entries =
    structuredCombatLog && structuredCombatLog.length > 0
      ? structuredCombatLog
          .slice(0, 100)
          .map((e) => tLogSegments(e, playerNames))
      : combatLog
          .slice(0, 100)
          .map((l) => splitPlainLogByPlayers(formatSimpleLog(l), playerNames));

  return (
    <DesktopDialog isOpen={isOpen} size="large" onClose={onClose}>
      <DesktopDialog.Header title={t("modals.combatLog.title")} />
      <DesktopDialog.Body>
        <div className="combat-log-modal__list">
          {entries.length === 0 ? (
            <div className="combat-log-modal__empty">
              {t("modals.combatLog.empty")}
            </div>
          ) : (
            entries.map((segments, idx) => (
              <div key={idx} className="combat-log-modal__entry">
                <CombatLogEntryText segments={segments} />
              </div>
            ))
          )}
        </div>
      </DesktopDialog.Body>
      <DesktopDialog.Footer>
        <Button variant="secondary" onClick={onClose}>
          {t("common.close")}
        </Button>
      </DesktopDialog.Footer>
    </DesktopDialog>
  );
};
