import React from "react";
import { useI18n } from "@core/i18n";
import { LanguageSwitcher } from "@shared-ui/primitives";

export interface MobileLobbyHeaderProps {
  isConnected: boolean;
  onOpenDevTest?: () => void;
  onLogout: () => void;
}

export const MobileLobbyHeader: React.FC<MobileLobbyHeaderProps> = ({
  isConnected,
  onOpenDevTest,
  onLogout,
}) => {
  const { t } = useI18n();

  return (
    <header className="mobile-lobby__header">
      <div className="mobile-lobby__brand">
        <img
          src="/favicon.svg"
          alt="Sheriff Star"
          width={22}
          height={22}
          className="mobile-lobby__logo"
        />
        <span
          className={`mobile-lobby__ws-dot ${
            isConnected
              ? "mobile-lobby__ws-dot--on"
              : "mobile-lobby__ws-dot--off"
          }`}
          aria-label={
            isConnected ? t("lobby.connected") : t("lobby.reconnecting")
          }
        />
        <h1 className="mobile-lobby__title">{t("lobby.title")}</h1>
      </div>

      <div className="mobile-lobby__header-actions">
        <LanguageSwitcher compact showBilingualToggle={false} />
        {onOpenDevTest && (
          <button
            type="button"
            onClick={onOpenDevTest}
            className="mobile-lobby__icon-btn"
          >
            {t("lobby.devSandbox")}
          </button>
        )}
        <button
          type="button"
          onClick={onLogout}
          className="mobile-lobby__logout-btn"
        >
          {t("lobby.logout")}
        </button>
      </div>
    </header>
  );
};
