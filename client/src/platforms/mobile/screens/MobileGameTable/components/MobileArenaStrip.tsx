import React from "react";
import type { ActiveEventInfo, Card, RoleType } from "@core/domain/types";
import { useI18n } from "@core/i18n";
import {
  CardTooltipContent,
  DeputyBadgeIcon,
  OutlawSkullIcon,
  RenegadeDaggerIcon,
  SheriffBadgeIcon,
} from "@shared-ui/primitives";
import { MobileCardPopover } from "../../../components/MobilePopover/MobileCardPopover";
import "./MobileArenaStrip.scss";

const ROLE_ICONS: Record<RoleType, React.FC<{ size?: number; className?: string }>> = {
  sheriff: SheriffBadgeIcon,
  deputy: DeputyBadgeIcon,
  outlaw: OutlawSkullIcon,
  renegade: RenegadeDaggerIcon,
};

export interface MobileArenaStripProps {
  deckCount: number;
  discardCount: number;
  topDiscard?: Card;
  myRole?: RoleType;
  roleCounts: { police: number; outlaw: number; renegade: number };
  logCount: number;
  activeEvent?: ActiveEventInfo | null;
  direction?: 1 | -1;
  onOpenCombatLog: () => void;
  onOpenDeckModal: () => void;
  onOpenDiscardModal: () => void;
}

export const MobileArenaStrip: React.FC<MobileArenaStripProps> = ({
  deckCount,
  discardCount,
  topDiscard,
  myRole,
  roleCounts,
  logCount,
  activeEvent,
  direction = 1,
  onOpenCombatLog,
  onOpenDeckModal,
  onOpenDiscardModal,
}) => {
  const { t, tEvent, tRole } = useI18n();
  const MyRoleIcon = myRole ? ROLE_ICONS[myRole] : null;
  const eventLoc = activeEvent ? tEvent(activeEvent) : null;

  return (
    <section className="m-arena" aria-label="Piles & Role Bar">
      <div className="m-arena__strip">
        <button
          type="button"
          className="m-arena__pile m-arena__pile--deck"
          data-flight-anchor="draw-pile"
          onClick={onOpenDeckModal}
          aria-label={t("table.deckLabel", { count: deckCount })}
        >
          <img
            src="/assets/images/ui/card_back.png"
            alt={t("table.deckShort")}
            className="m-arena__pile-img"
            draggable={false}
          />
          <strong className="m-arena__pile-count">{deckCount}</strong>
        </button>

        <button
          type="button"
          className="m-arena__pile m-arena__pile--discard"
          data-flight-anchor="discard-pile"
          onClick={onOpenDiscardModal}
          aria-label={t("table.discardLabel", { count: discardCount })}
        >
          <img
            src={topDiscard?.image || "/assets/images/ui/card_back.png"}
            alt={t("table.discardShort")}
            className={`m-arena__pile-img${
              topDiscard?.image ? "" : " m-arena__pile-img--empty"
            }`}
            draggable={false}
          />
          <strong className="m-arena__pile-count">{discardCount}</strong>
        </button>

        <div className="m-arena__pill m-arena__pill--role">
          <span className={`m-arena__my-role m-arena__my-role--${myRole || "none"}`}>
            {MyRoleIcon && <MyRoleIcon size={16} className="m-arena__role-icon" />}
            <span className="m-arena__role-text">
              {myRole ? tRole(myRole) : t("table.assigningRole")}
            </span>
          </span>
          <span
            className="m-arena__role-counts"
            role="img"
            aria-label={t("mobile.roleCountsLabel", {
              law: roleCounts.police,
              outlaw: roleCounts.outlaw,
              renegade: roleCounts.renegade,
            })}
          >
            <span className="m-arena__role-count m-arena__role-count--law">
              <SheriffBadgeIcon size={13} />
              {roleCounts.police}
            </span>
            <span className="m-arena__role-count m-arena__role-count--outlaw">
              <OutlawSkullIcon size={13} />
              {roleCounts.outlaw}
            </span>
            <span className="m-arena__role-count m-arena__role-count--renegade">
              <RenegadeDaggerIcon size={13} />
              {roleCounts.renegade}
            </span>
          </span>
        </div>

        {activeEvent && eventLoc && (
          <MobileCardPopover
            touchMode="hold"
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
