import React from "react";
import type { StructuredLogEntry } from "@core/domain/types";
import { useI18n } from "@core/i18n";
import { Button, CombatLogList } from "@shared-ui/primitives";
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
  const { t } = useI18n();

  return (
    <MobileBottomSheet isOpen={isOpen} variant="center" onClose={onClose}>
      <MobileBottomSheet.Header title={t("modals.combatLog.title")} />
      <MobileBottomSheet.Body>
        <CombatLogList
          combatLog={combatLog}
          structuredCombatLog={structuredCombatLog}
          playerNames={playerNames}
          listClassName="m-sheet__log-list"
          entryClassName="m-sheet__log-entry"
          emptyClassName="m-sheet__empty"
          emptyContent={t("modals.combatLog.empty")}
        />
      </MobileBottomSheet.Body>
      <MobileBottomSheet.Footer>
        <Button variant="secondary" onClick={onClose}>
          {t("common.close")}
        </Button>
      </MobileBottomSheet.Footer>
    </MobileBottomSheet>
  );
};
