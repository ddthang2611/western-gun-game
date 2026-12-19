import React from "react";
import type { StructuredLogEntry } from "@core/domain/types";
import { formatSimpleLog } from "@core/domain/formatters";
import { splitPlainLogByPlayers, useI18n } from "@core/i18n";
import { Button, CombatLogEntryText } from "@shared-ui/primitives";
import { MobileBottomSheet } from "../../../components/MobileBottomSheet/MobileBottomSheet";
import "./MobileSheets.scss";

export interface MobileCombatLogSheetProps {
  isOpen: boolean;
  combatLog: string[];
  structuredCombatLog?: StructuredLogEntry[];
  playerNames?: string[];
  onClose: () => void;
}

export const MobileCombatLogSheet: React.FC<MobileCombatLogSheetProps> = ({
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
    <MobileBottomSheet isOpen={isOpen} variant="center" onClose={onClose}>
      <MobileBottomSheet.Header title={t("modals.combatLog.title")} />
      <MobileBottomSheet.Body>
        <div className="m-sheet__log-list">
          {entries.length === 0 ? (
            <div className="m-sheet__empty">{t("modals.combatLog.empty")}</div>
          ) : (
            entries.map((segments, idx) => (
              <div key={idx} className="m-sheet__log-entry">
                <CombatLogEntryText segments={segments} />
              </div>
            ))
          )}
        </div>
      </MobileBottomSheet.Body>
      <MobileBottomSheet.Footer>
        <Button variant="secondary" onClick={onClose}>
          {t("common.close")}
        </Button>
      </MobileBottomSheet.Footer>
    </MobileBottomSheet>
  );
};
