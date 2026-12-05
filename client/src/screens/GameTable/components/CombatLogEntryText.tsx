import React from "react";
import type { LogTextSegment } from "../../../i18n";

export interface CombatLogEntryTextProps {
  segments: LogTextSegment[];
}

// Render log entry with bold player names
export const CombatLogEntryText: React.FC<CombatLogEntryTextProps> = ({
  segments,
}) => (
  <>
    {segments.map((segment, idx) =>
      segment.isPlayer ? (
        <strong key={idx} className="combat-log__player-name">
          {segment.text}
        </strong>
      ) : (
        <React.Fragment key={idx}>{segment.text}</React.Fragment>
      )
    )}
  </>
);
