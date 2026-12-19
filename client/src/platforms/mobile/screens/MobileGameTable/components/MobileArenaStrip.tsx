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

export const MobileArenaStrip: React.FC<MobileArenaStripProps> = ({
  deckCount,
  discardCount,
  topDiscard,
  myRole,
  roleCounts,
  logCount,
  onOpenCombatLog,
  onOpenDeckModal,
  onOpenDiscardModal,
}) => {
  const { t, tRole } = useI18n();
  const [roleRevealed, setRoleRevealed] = useState(false);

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

        <button
          type="button"
          className="m-arena__pill m-arena__pill--role"
          onClick={() => setRoleRevealed((prev) => !prev)}
        >
          <span className="m-arena__role-text">
            {roleRevealed
              ? myRole
                ? tRole(myRole)
                : t("table.assigningRole")
              : [
                  `${t("roles.counter.law")} ${roleCounts.police}`,
                  `${t("roles.counter.outlaw")} ${roleCounts.outlaw}`,
                  `${t("roles.counter.renegade")} ${roleCounts.renegade}`,
                ].join(" · ")}
          </span>
        </button>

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
