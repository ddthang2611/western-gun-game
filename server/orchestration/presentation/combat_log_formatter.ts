import { DomainEvent } from "../../engine/types/actions";
import {
  EventLogCategoryFormatter,
  StoredLogEntry,
  StoredStructuredSpec,
  StructuredLogEntry,
  createLogFormatContext,
} from "./log_formatters/log_formatter_types";
import { formatTurnAndEventLog } from "./log_formatters/turn_event_log_formatter";
import { formatCombatAndDamageLog } from "./log_formatters/combat_damage_log_formatter";
import { formatCardAndSkillLog } from "./log_formatters/card_skill_log_formatter";

export type {
  StructuredLogEntry,
  StoredStructuredSpec,
  StoredLogEntry,
  EventLogCategoryFormatter,
};

const FORMATTER_PIPELINE: EventLogCategoryFormatter[] = [
  formatTurnAndEventLog,
  formatCombatAndDamageLog,
  formatCardAndSkillLog,
];

// Register expansion event log formatter
export function registerLogFormatter(formatter: EventLogCategoryFormatter): void {
  if (!FORMATTER_PIPELINE.includes(formatter)) {
    FORMATTER_PIPELINE.unshift(formatter);
  }
}

// Render player-scoped combat log strings
export function getLogsForPlayer(
  entries: StoredLogEntry[],
  playerId: string,
  limit = 100
): string[] {
  return entries.slice(0, limit).map((entry) =>
    entry.visibleTo &&
    entry.visibleTo.includes(playerId) &&
    entry.privateText
      ? entry.privateText
      : entry.publicText
  );
}

// Render player-scoped structured log payloads
export function getStructuredLogsForPlayer(
  entries: StoredLogEntry[],
  playerId: string,
  limit = 100
): StructuredLogEntry[] {
  return entries.slice(0, limit).map((entry, idx) => {
    const canSeePrivate = Boolean(
      entry.visibleTo && entry.visibleTo.includes(playerId)
    );
    const fallbackText =
      canSeePrivate && entry.privateText ? entry.privateText : entry.publicText;

    if (!entry.structured) {
      return {
        id: `legacy_${idx}`,
        eventType: "RAW_TEXT",
        params: {},
        fallbackText,
      };
    }

    const params =
      canSeePrivate && entry.structured.privateParams
        ? { ...entry.structured.publicParams, ...entry.structured.privateParams }
        : { ...entry.structured.publicParams };

    return {
      id: entry.structured.id,
      eventType: entry.structured.eventType,
      params,
      fallbackText,
    };
  });
}

// Format domain event to player-safe log
export function formatEventToLog(
  ev: DomainEvent,
  players?: Map<string, { name: string }>
): StoredLogEntry | null {
  const ctx = createLogFormatContext(ev, players);
  if (!ctx) return null;

  for (const formatter of FORMATTER_PIPELINE) {
    const formatted = formatter(ctx);
    if (formatted) return formatted;
  }
  return null;
}
