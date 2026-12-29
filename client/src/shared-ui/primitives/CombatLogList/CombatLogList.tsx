import React from "react";
import type { StructuredLogEntry } from "@core/domain/types";
import { formatSimpleLog } from "@core/domain/formatters";
import { resolveCombatLogEntries, useI18n } from "@core/i18n";
import { CombatLogEntryText } from "../CombatLogEntryText/CombatLogEntryText";

export interface CombatLogListProps {
  combatLog: string[];
  structuredCombatLog?: StructuredLogEntry[];
  playerNames?: string[];
  limit?: number;
  listClassName: string;
  entryClassName: string;
  emptyClassName: string;
  emptyContent: React.ReactNode;
  emptyPosition?: "replace" | "after";
}

// Render localized combat log entry list
export const CombatLogList: React.FC<CombatLogListProps> = ({
  combatLog,
  structuredCombatLog,
  playerNames = [],
  limit = 100,
  listClassName,
  entryClassName,
  emptyClassName,
  emptyContent,
  emptyPosition = "replace",
}) => {
  const { tLogSegments } = useI18n();
  const entries = resolveCombatLogEntries(
    combatLog,
    structuredCombatLog,
    playerNames,
    tLogSegments,
    formatSimpleLog,
    limit
  );

  return (
    <div className={listClassName}>
      {entries.length === 0 && emptyPosition === "replace" ? (
        <div className={emptyClassName}>{emptyContent}</div>
      ) : (
        entries.map((segments, idx) => (
          <div key={idx} className={entryClassName}>
            <CombatLogEntryText segments={segments} />
          </div>
        ))
      )}
      {entries.length === 0 && emptyPosition === "after" && (
        <div className={emptyClassName}>{emptyContent}</div>
      )}
    </div>
  );
};
