import React, { useState } from "react";
import type { ActiveEventInfo, Card, InFlightCard, RoleType } from "@core/domain/types";
import { resolveCardTacticalTag } from "@core/domain/cardTags";
import { useI18n } from "@core/i18n";
import { CardTooltipContent, InFlightChain } from "@shared-ui/primitives";
import { MobileCardPopover } from "../../../components/MobilePopover/MobileCardPopover";
import "./MobileArenaStrip.scss";

export interface MobileArenaStripProps {
  cards: InFlightCard[];
  isExiting?: boolean;
  deckCount: number;
  discardCount: number;
  topDiscard?: Card;
  myRole?: RoleType;
  roleCounts: { police: number; outlaw: number; renegade: number };
  logCount: number;
  activeEvent?: ActiveEventInfo | null;
  direction?: 1 | -1;
  onOpenCombatLog: () => void;
}

export const MobileArenaStrip: React.FC<MobileArenaStripProps> = ({
  cards,
  isExiting = false,
  deckCount,
  discardCount,
  topDiscard,
  myRole,
  roleCounts,
  logCount,
  activeEvent,
  direction = 1,
  onOpenCombatLog,
}) => {
  const { t, tCard, tEvent, tRole } = useI18n();
  const [roleRevealed, setRoleRevealed] = useState(false);
  const topLoc = topDiscard ? tCard(topDiscard) : null;
  const eventLoc = activeEvent ? tEvent(activeEvent) : null;

  return (
    <section className="m-arena" aria-label="Arena & Piles">
      <div className="m-arena__chain">
        <InFlightChain cards={cards} isExiting={isExiting} />
      </div>

      <div className="m-arena__strip">
        <div
          className="m-arena__pile m-arena__pile--deck"
          data-flight-anchor="draw-pile"
          title={t("table.deckLabel", { count: deckCount })}
        >
          <span className="m-arena__pile-title">{t("table.deckShort")}</span>
          <strong className="m-arena__pile-val">{deckCount}</strong>
        </div>

        {topDiscard && topLoc ? (
          <MobileCardPopover
            touchMode="tap"
            content={
              <CardTooltipContent
                tacticalTag={resolveCardTacticalTag(topDiscard)}
                primaryDesc={topLoc.primary.desc || topDiscard.desc}
                secondaryDesc={topLoc.secondary?.desc}
              />
            }
          >
            <div
              className="m-arena__pile m-arena__pile--discard"
              data-flight-anchor="discard-pile"
            >
              <span className="m-arena__pile-title">
                {t("table.discardShort")}
              </span>
              <strong className="m-arena__pile-val">{discardCount}</strong>
            </div>
          </MobileCardPopover>
        ) : (
          <div
            className="m-arena__pile m-arena__pile--discard"
            data-flight-anchor="discard-pile"
          >
            <span className="m-arena__pile-title">
              {t("table.discardShort")}
            </span>
            <strong className="m-arena__pile-val">{discardCount}</strong>
          </div>
        )}

        <button
          type="button"
          className="m-arena__pill m-arena__pill--role"
          onClick={() => setRoleRevealed((prev) => !prev)}
        >
          <span>
            {roleRevealed
              ? myRole
                ? tRole(myRole)
                : t("table.assigningRole")
              : `${roleCounts.police}L/${roleCounts.outlaw}O/${roleCounts.renegade}R`}
          </span>
        </button>

        {activeEvent && eventLoc && (
          <MobileCardPopover
            touchMode="tap"
            title={eventLoc.primary.name || activeEvent.name}
            content={
              <CardTooltipContent
                typeLabel={t("popover.type.event")}
                primaryDesc={eventLoc.primary.desc || activeEvent.desc}
                secondaryDesc={eventLoc.secondary?.desc}
              />
            }
          >
            <span className="m-arena__pill m-arena__pill--event">
              {eventLoc.primary.name || activeEvent.name}
            </span>
          </MobileCardPopover>
        )}

        <span className="m-arena__pill m-arena__pill--dir">
          {direction === -1 ? "CCW" : "CW"}
        </span>

        <button
          type="button"
          className="m-arena__log-btn"
          onClick={onOpenCombatLog}
        >
          {t("table.logTitle")} ({logCount})
        </button>
      </div>
    </section>
  );
};
