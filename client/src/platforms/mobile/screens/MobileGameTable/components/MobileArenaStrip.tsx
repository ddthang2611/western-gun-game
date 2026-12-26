import React, { useState } from "react";
import type { ActiveEventInfo, Card, RoleType } from "@core/domain/types";
import { useI18n } from "@core/i18n";
import "./MobileArenaStrip.scss";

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

const ChevronIcon: React.FC<{ direction: "up" | "down" }> = ({ direction }) => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 16 16"
    fill="none"
    aria-hidden="true"
  >
    <path
      d={direction === "down" ? "M4 6l4 4 4-4" : "M4 10l4-4 4 4"}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const MobileArenaStrip: React.FC<MobileArenaStripProps> = ({
  deckCount,
  discardCount,
  topDiscard,
  myRole,
  roleCounts,
  onOpenCombatLog,
  onOpenDeckModal,
  onOpenDiscardModal,
}) => {
  const { t, tRole } = useI18n();
  const [isCollapsed, setIsCollapsed] = useState(false);

  return (
    <section
      className={`m-arena${isCollapsed ? " m-arena--collapsed" : ""}`}
      aria-label="Piles & Role Bar"
    >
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

        <div className="m-arena__center-col">
          <button
            type="button"
            className="m-arena__toggle"
            onClick={() => setIsCollapsed((prev) => !prev)}
            aria-expanded={!isCollapsed}
            aria-label={isCollapsed ? "Show info bar" : "Hide info bar"}
          >
            <ChevronIcon direction={isCollapsed ? "up" : "down"} />
          </button>

          <div className="m-arena__pill m-arena__pill--role">
            <strong className="m-arena__role-self">
              {myRole ? tRole(myRole) : t("table.assigningRole")}
            </strong>
            <span className="m-arena__role-sep" aria-hidden="true">
              ·
            </span>
            <span className="m-arena__role-counts">
              L: {roleCounts.police} O: {roleCounts.outlaw} R:{" "}
              {roleCounts.renegade}
            </span>
          </div>
        </div>

        <button
          type="button"
          className="m-arena__log-btn"
          onClick={onOpenCombatLog}
        >
          {t("table.logTitle")}
        </button>
      </div>
    </section>
  );
};
