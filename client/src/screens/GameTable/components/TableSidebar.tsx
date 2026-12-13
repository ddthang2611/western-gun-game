import React from "react";
import type {
  ActiveEventInfo,
  Card,
  RoleType,
  StructuredLogEntry,
  Suit,
} from "../../../types/game";
import {
  CardTooltipContent,
  splitPlainLogByPlayers,
  useI18n,
} from "../../../i18n";
import { DebouncedPopover } from "../../../components/ui";
import { resolveCardTacticalTag } from "../../../utils/cardTags";
import { formatSimpleLog } from "../../../utils/formatters";
import { CombatLogEntryText } from "./CombatLogEntryText";
import "./TableSidebar.scss";

export interface TableSidebarProps {
  myRole?: RoleType;
  roleCounts: { police: number; outlaw: number; renegade: number };
  combatLog: string[];
  structuredCombatLog?: StructuredLogEntry[];
  playerNames?: string[];
  deckCount?: number;
  discardCount?: number;
  topDiscard?: Card;
  activeEvent?: ActiveEventInfo | null;
  eventDeckCount?: number;
  direction?: 1 | -1;
  drawsFromDiscardPile?: boolean;
  onOpenCombatLog?: () => void;
}

const SUIT_SYMBOLS: Record<Suit, string> = {
  spades: "\u2660",
  hearts: "\u2665",
  diamonds: "\u2666",
  clubs: "\u2663",
};

export const TableSidebar: React.FC<TableSidebarProps> = ({
  myRole,
  roleCounts,
  combatLog,
  structuredCombatLog,
  playerNames = [],
  deckCount = 80,
  discardCount = 0,
  topDiscard,
  activeEvent,
  eventDeckCount,
  direction = 1,
  drawsFromDiscardPile = false,
  onOpenCombatLog,
}) => {
  const { t, tCard, tEvent, tRole, tLogSegments } = useI18n();
  const displayLogs =
    structuredCombatLog && structuredCombatLog.length > 0
      ? structuredCombatLog
          .slice(0, 100)
          .map((entry) => tLogSegments(entry, playerNames))
      : combatLog
          .slice(0, 100)
          .map((log) => splitPlainLogByPlayers(formatSimpleLog(log), playerNames));
  const logCount =
    structuredCombatLog && structuredCombatLog.length > 0
      ? Math.min(structuredCombatLog.length, 100)
      : Math.min(combatLog.length, 100);

  const topCardLoc = topDiscard ? tCard(topDiscard) : null;
  const topDiscardLabel = topDiscard
    ? `${topCardLoc?.primary.name || topDiscard.name} ${topDiscard.rank}${SUIT_SYMBOLS[topDiscard.suit] || ""}`
    : t("common.unknown");

  return (
    <aside className="game-table__sidebar">
      <div className="game-table__sidebar-box">
        <div className="game-table__deck-stats">
          <div className="game-table__deck-pile">
            <div
              className="game-table__pile-card game-table__pile-card--stack"
              data-flight-anchor="draw-pile"
              title={t("table.deckLabel", { count: deckCount })}
            >
              <img
                src="/assets/images/ui/card_back.png"
                alt={t("table.deckShort")}
                className="game-table__pile-img"
              />
              <span className="game-table__pile-count">{deckCount}</span>
            </div>
            <span className="game-table__deck-stat-label">{t("table.deckShort")}</span>
          </div>

          <div className="game-table__deck-pile">
            {topDiscard && topCardLoc ? (
              <DebouncedPopover
                content={
                  <CardTooltipContent
                    tacticalTag={resolveCardTacticalTag(topDiscard)}
                    primaryDesc={topCardLoc.primary.desc || topDiscard.desc}
                    secondaryDesc={topCardLoc.secondary?.desc}
                  />
                }
                delayMs={200}
                touchMode="tap"
              >
                <div
                  className="game-table__pile-card game-table__pile-card--discard"
                  data-flight-anchor="discard-pile"
                >
                  {topDiscard.image ? (
                    <img
                      src={topDiscard.image}
                      alt={topDiscardLabel}
                      className="game-table__pile-img"
                    />
                  ) : (
                    <span className="game-table__pile-fallback">{topDiscardLabel}</span>
                  )}
                  <span className="game-table__pile-count">{discardCount}</span>
                </div>
              </DebouncedPopover>
            ) : (
              <div
                className="game-table__pile-card game-table__pile-card--empty"
                data-flight-anchor="discard-pile"
              >
                <span className="game-table__pile-count">{discardCount}</span>
              </div>
            )}
            <span className="game-table__deck-stat-label">{t("table.discardShort")}</span>
          </div>
        </div>
        {drawsFromDiscardPile && (
          <div className="game-table__mine-note">
            {t("table.eventAbandonedMineNote")}
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={onOpenCombatLog}
        className="game-table__sidebar-box game-table__sidebar-box--log"
      >
        <div className="game-table__log-header">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="game-table__log-icon"
          >
            <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
          </svg>
          <div className="game-table__box-title game-table__box-title--inline">
            {t("table.logTitle")}
          </div>
          <span className="game-table__log-expand">({logCount})</span>
        </div>
        <div className="game-table__log-list">
          {displayLogs.map((segments, idx) => (
            <div key={idx} className="game-table__log-entry">
              <CombatLogEntryText segments={segments} />
            </div>
          ))}
          {logCount === 0 && <div className="game-table__log-empty">—</div>}
        </div>
      </button>

      <div className="game-table__sidebar-box game-table__sidebar-box--secret-role">
        <div className="game-table__roles-grid">
          <span className="game-table__role-count--police">
            {t("roles.counter.law")} {roleCounts.police}
          </span>
          <span className="game-table__role-count--outlaw">
            {t("roles.counter.outlaw")} {roleCounts.outlaw}
          </span>
          <span className="game-table__role-count--renegade">
            {t("roles.counter.renegade")} {roleCounts.renegade}
          </span>
        </div>
        <div className="game-table__role-caption">{t("table.roleCaption")}</div>
        <div
          className={`game-table__role-name ${
            myRole ? "" : "game-table__role-name--pending"
          }`.trim()}
        >
          {myRole ? tRole(myRole).toUpperCase() : t("table.assigningRole")}
        </div>
        {(activeEvent || direction === -1) && (
          <div className="game-table__sidebar-event-row">
            {activeEvent && (() => {
              const evLoc = tEvent(activeEvent);
              const evTitle = evLoc.primary.name || activeEvent.name;
              const packLabel =
                activeEvent.pack === "fistful" || activeEvent.pack === "fistful_of_cards"
                  ? "Fistful of Cards"
                  : "High Noon";
              return (
                <DebouncedPopover
                  title={`${packLabel}: ${evTitle}`}
                  content={
                    <CardTooltipContent
                      typeLabel={t("popover.type.event")}
                      primaryDesc={evLoc.primary.desc || activeEvent.desc}
                      secondaryTitle={evLoc.secondary?.name}
                      secondaryDesc={evLoc.secondary?.desc}
                    />
                  }
                  delayMs={200}
                  touchMode="tap"
                >
                  <span
                    className={`game-table__sidebar-event-chip${
                      activeEvent.isFinalCard ? " game-table__sidebar-event-chip--final" : ""
                    }`}
                  >
                    <span className="game-table__sidebar-event-name">{evTitle}</span>
                    {typeof eventDeckCount === "number" && (
                      <span className="game-table__sidebar-event-count">
                        ({eventDeckCount})
                      </span>
                    )}
                  </span>
                </DebouncedPopover>
              );
            })()}
            {direction === -1 && (
              <span className="game-table__sidebar-dir-chip">
                {t("table.directionReverse")}
              </span>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
