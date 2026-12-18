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
  isMyTurn = false,
  activePlayerName,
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
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOptionsOpen(false);
    };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey);
    };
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
        <span className="m-topbar__room" title={roomId}>
          {roomId}
        </span>
        <span className="m-topbar__meta">
          R{roundNumber} · {phaseLabel}
        </span>
        {!isMock && (
          <span
            className={`m-topbar__turn ${
              isMyTurn ? "m-topbar__turn--mine" : ""
            }`}
          >
            {isMyTurn ? t("table.yourTurn") : activePlayerName || "..."}
          </span>
        )}
      </div>

      <div className="m-topbar__right">
        <div ref={optionsRef} className="m-topbar__options">
          <button
            type="button"
            className="m-topbar__btn m-topbar__btn--menu"
            aria-haspopup="menu"
            aria-expanded={optionsOpen}
            onClick={() => setOptionsOpen((prev) => !prev)}
          >
            <span className="m-topbar__btn-face">
              {t("mobile.optionsMenu")}
              <span className="m-topbar__caret" aria-hidden="true" />
            </span>
          </button>
          {optionsOpen && (
            <div className="m-topbar__opt-menu" role="menu">
              <LanguageSwitcher />
            </div>
          )}
        </div>

        {isMock && (
          <button
            type="button"
            onClick={onOpenCharSelect}
            className="m-topbar__btn m-topbar__btn--gold"
          >
            <span className="m-topbar__btn-face">{t("table.resetMock")}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onBackToLobby}
          className="m-topbar__btn"
        >
          <span className="m-topbar__btn-face">
            {isMock ? t("common.back") : t("table.lobby")}
          </span>
        </button>

        {!isMock && isHost && onDeleteMatch && (
          <button
            type="button"
            onClick={onDeleteMatch}
            className="m-topbar__btn m-topbar__btn--danger m-topbar__btn--isolated"
          >
            <span className="m-topbar__btn-face">{t("mobile.endMatch")}</span>
          </button>
        )}
      </div>
    </header>
  );
};
