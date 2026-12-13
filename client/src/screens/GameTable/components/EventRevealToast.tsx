import React from "react";
import type { ActiveEventInfo } from "../../../types/game";
import { useI18n } from "../../../i18n";
import "./EventRevealToast.scss";

export interface EventRevealToastProps {
  event: ActiveEventInfo | null;
}

// Show brief non-blocking toast when a round event card flips
export const EventRevealToast: React.FC<EventRevealToastProps> = ({ event }) => {
  const { t, tEvent } = useI18n();
  if (!event) return null;

  const eventLoc = tEvent(event);
  const packLabel =
    event.pack === "fistful" || event.pack === "fistful_of_cards"
      ? "Fistful of Cards"
      : "High Noon";
  const title = eventLoc.primary.name || event.name;
  const desc = eventLoc.primary.desc || event.desc;

  return (
    <div
      className={`game-table__event-toast${
        event.isFinalCard ? " game-table__event-toast--final" : ""
      }`}
      role="status"
      aria-live="polite"
    >
      <div className="game-table__event-toast-meta">
        <span>{packLabel}</span>
        {event.isFinalCard && (
          <span className="game-table__event-toast-final-tag">
            {t("table.eventFinalTag")}
          </span>
        )}
      </div>
      <div className="game-table__event-toast-title">{title}</div>
      {desc && <div className="game-table__event-toast-desc">{desc}</div>}
    </div>
  );
};
