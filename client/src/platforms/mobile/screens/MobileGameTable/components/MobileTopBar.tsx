import React, { useEffect, useRef, useState } from "react";
import { useI18n } from "@core/i18n";
import { LanguageSwitcher } from "@shared-ui/primitives";
import "./MobileTopBar.scss";

export interface MobileTopBarProps {
  roomId: string;
  roundNumber: number;
  currentPhase: number;
  isMock?: boolean;
  isHost?: boolean;
  isMyTurn?: boolean;
  activePlayerName?: string;
  onOpenCharSelect: () => void;
  onDeleteMatch?: () => void;
  onBackToLobby?: () => void;
}

export const MobileTopBar: React.FC<MobileTopBarProps> = ({
  roomId,
  roundNumber,
  currentPhase,
  isMock = false,
  isHost = false,
  onOpenCharSelect,
  onDeleteMatch,
  onBackToLobby,
}) => {
  const { t } = useI18n();
  const [optionsOpen, setOptionsOpen] = useState(false);
  const optionsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!optionsOpen) return;
    const onDown = (e: PointerEvent) => {
      if (optionsRef.current && !optionsRef.current.contains(e.target as Node)) {
        setOptionsOpen(false);
      }
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [optionsOpen]);

  const phaseLabel = t(
    `phases.${currentPhase}`,
    undefined,
    String(currentPhase)
  );

  return (
    <header className="m-topbar">
      <div className="m-topbar__left">
        <img
          src="/favicon.svg"
          alt="Western Gun"
          width={20}
          height={20}
          className="m-topbar__logo"
        />
        <span className="m-topbar__brand" title={roomId}>
          WESTERN GUN
        </span>
        <span className="m-topbar__meta">
          R{roundNumber} · {phaseLabel}
        </span>
      </div>

      <div className="m-topbar__right">
        <div ref={optionsRef} className="m-topbar__options">
          <button
            type="button"
            className="m-topbar__opt-btn"
            aria-expanded={optionsOpen}
            aria-label={t("common.options")}
            onClick={() => setOptionsOpen((prev) => !prev)}
          >
            <img
              src="/favicon.svg"
              alt=""
              width={18}
              height={18}
              className="m-topbar__opt-img"
            />
          </button>
          {optionsOpen && (
            <div className="m-topbar__opt-menu">
              <LanguageSwitcher compact />
            </div>
          )}
        </div>

        {isMock && (
          <button
            type="button"
            onClick={onOpenCharSelect}
            className="m-topbar__btn m-topbar__btn--gold"
          >
            {t("table.resetMock")}
          </button>
        )}

        {!isMock && isHost && onDeleteMatch && (
          <button
            type="button"
            onClick={onDeleteMatch}
            className="m-topbar__btn m-topbar__btn--danger"
          >
            {t("table.deleteMatch")}
          </button>
        )}

        <button
          type="button"
          onClick={onBackToLobby}
          className="m-topbar__btn m-topbar__btn--lobby"
        >
          {isMock ? t("common.back") : t("table.lobby")}
        </button>
      </div>
    </header>
  );
};
