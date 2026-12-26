import React from "react";
import type { ActiveEventInfo } from "@core/domain/types";
import { useI18n } from "@core/i18n";
import "./EventRevealToast.scss";

export interface EventRevealToastProps {
  event: ActiveEventInfo | null;
}

// Show non-blocking round event toast
export const EventRevealToast: React.FC<EventRevealToastProps> = ({
  event,
}) => {
  const { t, tEvent } = useI18n();
  if (!event) return null;

  const eventLoc = tEvent(event);
  const packLabel =
    event.pack === "fistful" || event.pack === "fistful_of_cards"
      ? t("table.eventPackFistful")
      : t("table.eventPackHighNoon");
  const title = eventLoc.primary.name || event.name || t("table.eventTag");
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
