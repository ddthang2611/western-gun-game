import React from "react";
import type {
  Card,
  RoleType,
  StructuredLogEntry,
  Suit,
} from "@core/domain/types";
import { resolveCardTacticalTag } from "@core/domain/cardTags";
import { formatSimpleLog } from "@core/domain/formatters";
import { splitPlainLogByPlayers, useI18n } from "@core/i18n";
import { CardTooltipContent, CombatLogEntryText } from "@shared-ui/primitives";
import { DesktopPopover } from "../../../components/DesktopPopover/DesktopPopover";
import "./DesktopTableSidebar.scss";

export interface DesktopTableSidebarProps {
  myRole?: RoleType;
  roleCounts: { police: number; outlaw: number; renegade: number };
  combatLog: string[];
  structuredCombatLog?: StructuredLogEntry[];
  playerNames?: string[];
  deckCount?: number;
  discardCount?: number;
  topDiscard?: Card;
  drawsFromDiscardPile?: boolean;
  onOpenCombatLog?: () => void;
}

const SUIT_SYMBOLS: Record<Suit, string> = {
  spades: "\u2660",
  hearts: "\u2665",
  diamonds: "\u2666",
  clubs: "\u2663",
};

export const DesktopTableSidebar: React.FC<DesktopTableSidebarProps> = ({
  myRole,
  roleCounts,
  combatLog,
  structuredCombatLog,
  playerNames = [],
  deckCount = 80,
  discardCount = 0,
  topDiscard,
  drawsFromDiscardPile = false,
  onOpenCombatLog,
}) => {
  const { t, tCard, tRole, tLogSegments } = useI18n();
  const displayLogs =
    structuredCombatLog && structuredCombatLog.length > 0
      ? structuredCombatLog
          .slice(0, 100)
          .map((entry) => tLogSegments(entry, playerNames))
      : combatLog
          .slice(0, 100)
          .map((log) =>
            splitPlainLogByPlayers(formatSimpleLog(log), playerNames)
          );
  const logCount =
    structuredCombatLog && structuredCombatLog.length > 0
      ? Math.min(structuredCombatLog.length, 100)
      : Math.min(combatLog.length, 100);

  const topCardLoc = topDiscard ? tCard(topDiscard) : null;
  const topDiscardLabel = topDiscard
    ? `${topCardLoc?.primary.name || topDiscard.name} ${topDiscard.rank}${
        SUIT_SYMBOLS[topDiscard.suit] || ""
      }`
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
            <span className="game-table__deck-stat-label">
              {t("table.deckShort")}
            </span>
          </div>

          <div className="game-table__deck-pile">
            {topDiscard && topCardLoc ? (
              <DesktopPopover
                content={
                  <CardTooltipContent
                    tacticalTag={resolveCardTacticalTag(topDiscard)}
                    primaryDesc={topCardLoc.primary.desc || topDiscard.desc}
                    secondaryDesc={topCardLoc.secondary?.desc}
                  />
                }
                delayMs={150}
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
                    <span className="game-table__pile-fallback">
                      {topDiscardLabel}
                    </span>
                  )}
                  <span className="game-table__pile-count">
                    {discardCount}
                  </span>
                </div>
              </DesktopPopover>
            ) : (
              <div
                className="game-table__pile-card game-table__pile-card--empty"
                data-flight-anchor="discard-pile"
              >
                <span className="game-table__pile-count">{discardCount}</span>
              </div>
            )}
            <span className="game-table__deck-stat-label">
              {t("table.discardShort")}
            </span>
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
        <div className="game-table__role-caption">
          {t("table.roleCaption")}
        </div>
        <div
          className={`game-table__role-name ${
            myRole ? "" : "game-table__role-name--pending"
          }`.trim()}
        >
          {myRole ? tRole(myRole).toUpperCase() : t("table.assigningRole")}
        </div>
      </div>
    </aside>
  );
};
