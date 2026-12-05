import React from "react";
import type { StructuredLogEntry } from "../../../types/game";
import { splitPlainLogByPlayers, useI18n } from "../../../i18n";
import { Modal } from "../../../components/ui/Modal/Modal";
import { Button } from "../../../components/ui/Button/Button";
import { formatSimpleLog } from "../../../utils/formatters";
import { CombatLogEntryText } from "./CombatLogEntryText";
import "./CombatLogModal.scss";

export interface CombatLogModalProps {
  isOpen: boolean;
  combatLog: string[];
  structuredCombatLog?: StructuredLogEntry[];
  playerNames?: string[];
  onClose: () => void;
}

export const CombatLogModal: React.FC<CombatLogModalProps> = ({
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
    <Modal isOpen={isOpen} size="large" onClose={onClose}>
      <Modal.Header title={t("modals.combatLog.title")} />
      <Modal.Body>
        <div className="combat-log-modal__list">
          {entries.length === 0 ? (
            <div className="combat-log-modal__empty">{t("modals.combatLog.empty")}</div>
          ) : (
            entries.map((segments, idx) => (
              <div key={idx} className="combat-log-modal__entry">
                <CombatLogEntryText segments={segments} />
              </div>
            ))
          )}
        </div>
      </Modal.Body>
      <Modal.Footer>
        <Button variant="secondary" onClick={onClose}>
          {t("common.close")}
        </Button>
      </Modal.Footer>
    </Modal>
  );
};
