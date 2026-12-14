import React, { useEffect, useRef, useState } from "react";
import type { ActiveEventInfo } from "@core/domain/types";
import { useI18n } from "@core/i18n";
import { CardTooltipContent, LanguageSwitcher } from "@shared-ui/primitives";
import { DesktopPopover } from "../../../components/DesktopPopover/DesktopPopover";
import "./DesktopTopBar.scss";

export interface DesktopTopBarProps {
  roomId: string;
  hostInfo: string;
  hostName?: string;
  currentPhase: number;
  isMock?: boolean;
  isHost?: boolean;
  roundNumber?: number;
  isMyTurn?: boolean;
  activePlayerName?: string;
  activeEvent?: ActiveEventInfo | null;
  eventDeckCount?: number;
  direction?: 1 | -1;
  skillsSuppressed?: boolean;
  equipmentNegated?: boolean;
  onOpenCharSelect: () => void;
  onDeleteMatch?: () => void;
  onBackToLobby?: () => void;
}

export const DesktopTopBar: React.FC<DesktopTopBarProps> = ({
  roomId,
  hostInfo,
  hostName,
  currentPhase,
  isMock = true,
  isHost = false,
  roundNumber = 1,
  isMyTurn = false,
  activePlayerName,
  activeEvent,
  eventDeckCount,
  direction = 1,
  skillsSuppressed = false,
  equipmentNegated = false,
  onOpenCharSelect,
  onDeleteMatch,
  onBackToLobby,
}) => {
  const { t, tEvent, locale } = useI18n();
  const [isOptionsOpen, setIsOptionsOpen] = useState(false);
  const optionsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOptionsOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (optionsRef.current && !optionsRef.current.contains(e.target as Node)) {
        setIsOptionsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsOptionsOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isOptionsOpen]);

  const phaseLabel = t(
    `phases.${currentPhase}`,
    undefined,
    String(currentPhase)
  );
  const hostDisplay = hostName || hostInfo.replace(/^Host:\s*/i, "");
  const eventLoc = activeEvent ? tEvent(activeEvent) : null;
  const eventPackName =
    activeEvent?.pack === "fistful" ||
    activeEvent?.pack === "fistful_of_cards"
      ? "Fistful of Cards"
      : "High Noon";
  const eventDisplayName = eventLoc?.primary.name || activeEvent?.name || "";

  return (
    <header className="game-table__header">
      <div className="game-table__brand-group">
        <img
          src="/favicon.svg"
          alt="Sheriff Star"
          className="game-table__brand-icon"
          width={22}
          height={22}
        />
        <span className="game-table__brand">WESTERN-GUN</span>
        <span
          className="game-table__meta-tag game-table__meta-tag--room"
          title={roomId}
        >
          {t("table.roomLabel")} <strong>{roomId}</strong>
        </span>
        <span
          className="game-table__meta-tag game-table__meta-tag--host"
          title={hostDisplay}
        >
          {t("table.hostLabel")} <strong>{hostDisplay}</strong>
        </span>
        <span className="game-table__meta-tag game-table__meta-tag--round">
          {t("table.roundLabel")} <strong>{roundNumber}</strong>
        </span>
        <span className="game-table__meta-tag game-table__meta-tag--phase">
          {t("table.stageLabel")} <strong>{phaseLabel}</strong>
        </span>
        {activeEvent && eventLoc && (
          <DesktopPopover
            title={`${eventPackName}: ${eventDisplayName}`}
            content={
              <CardTooltipContent
                typeLabel={t("popover.type.event")}
                primaryDesc={eventLoc.primary.desc}
                secondaryTitle={eventLoc.secondary?.name}
                secondaryDesc={eventLoc.secondary?.desc}
              />
            }
            delayMs={200}
          >
            <span className="game-table__meta-tag game-table__meta-tag--event">
              {t("table.eventLabel")} <strong>{eventDisplayName}</strong>
              {typeof eventDeckCount === "number" && (
                <span className="game-table__event-count">
                  ({eventDeckCount})
                </span>
              )}
            </span>
          </DesktopPopover>
        )}
        {!isMock && direction === -1 && (
          <span className="game-table__meta-tag game-table__meta-tag--flag">
            {t("table.directionReverse")}
          </span>
        )}
        {!isMock && skillsSuppressed && (
          <span className="game-table__meta-tag game-table__meta-tag--flag">
            {t("table.eventHangoverTag")}
          </span>
        )}
        {!isMock && equipmentNegated && (
          <span className="game-table__meta-tag game-table__meta-tag--flag">
            {t("table.eventLassoTag")}
          </span>
        )}
        {!isMock && (
          <span
            className="game-table__meta-tag game-table__meta-tag--turn"
            title={isMyTurn ? t("table.yourTurn") : activePlayerName || "..."}
          >
            {t("table.turnLabel")}{" "}
            <strong
              className={
                isMyTurn
                  ? "game-table__turn-label--mine"
                  : "game-table__turn-label--other"
              }
            >
              {isMyTurn ? t("table.yourTurn") : activePlayerName || "..."}
            </strong>
          </span>
        )}
      </div>

      <div className="game-table__header-right">
        <div ref={optionsRef} className="game-table__options">
          <button
            type="button"
            className={`game-table__options-btn${
              isOptionsOpen ? " game-table__options-btn--open" : ""
            }`}
            onClick={() => setIsOptionsOpen((prev) => !prev)}
            aria-expanded={isOptionsOpen}
            aria-haspopup="menu"
            aria-label={t("common.options")}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              width="13"
              height="13"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.08a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
            <span>{locale.toUpperCase()}</span>
          </button>

          {isOptionsOpen && (
            <div className="game-table__options-menu" role="menu">
              <LanguageSwitcher />
            </div>
          )}
        </div>

        <div className="game-table__header-actions">
          {isMock && (
            <button
              type="button"
              onClick={onOpenCharSelect}
              className="game-table__btn game-table__btn--primary"
            >
              {t("table.resetMock")}
            </button>
          )}
          {!isMock && isHost && onDeleteMatch && (
            <button
              type="button"
              onClick={onDeleteMatch}
              className="game-table__btn game-table__btn--danger"
            >
              {t("table.deleteMatch")}
            </button>
          )}
          <button
            type="button"
            onClick={onBackToLobby}
            className="game-table__btn game-table__btn--secondary"
          >
            {isMock ? t("common.back") : t("table.lobby")}
          </button>
        </div>
      </div>
    </header>
  );
};
