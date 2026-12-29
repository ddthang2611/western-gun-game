import React from "react";
import { useI18n } from "@core/i18n";
import { useAuthSession, type AuthUser } from "@core/network/useAuthSession";
import { LanguageSwitcher } from "@shared-ui/primitives";
import "./DesktopAuth.scss";

export interface DesktopAuthProps {
  onAuthenticated: (user: AuthUser) => void;
  noticeMessage?: string | null;
  onClearNotice?: () => void;
  onOpenDevTest?: () => void;
}

export const DesktopAuth: React.FC<DesktopAuthProps> = ({
  onAuthenticated,
  noticeMessage,
  onClearNotice,
  onOpenDevTest,
}) => {
  const { t, tError } = useI18n();
  const {
    name,
    setName,
    pin,
    setPin,
    showPin,
    setShowPin,
    showDbKey,
    setShowDbKey,
    errorMessage,
    loading,
    isDbLocked,
    dbSecretKey,
    setDbSecretKey,
    unlockMessage,
    unlockLoading,
    lanIps,
    handleUnlockDatabase,
    handleJoinLobby,
  } = useAuthSession({ onAuthenticated, noticeMessage, onClearNotice });

  return (
    <div className="auth-screen">
      <div className="auth-screen__card">
        <div className="auth-screen__header">
          <img
            src="/favicon.svg"
            alt="Western Gun"
            className="auth-screen__logo-img"
            width={56}
            height={56}
          />
          <h1 className="auth-screen__title">WESTERN GUN</h1>
          <div className="auth-screen__subtitle">
            {isDbLocked ? t("auth.checkingDb") : t("auth.subtitle")}
          </div>
          {lanIps.length > 0 && (
            <div className="auth-screen__lan-badge">
              LAN: {lanIps.join(" · ")}
            </div>
          )}
          <div
            style={{ marginTop: 10, display: "flex", justifyContent: "center" }}
          >
            <LanguageSwitcher />
          </div>
        </div>

        {noticeMessage && (
          <div role="alert" className="auth-screen__error">
            {tError(noticeMessage)}
          </div>
        )}

        {isDbLocked && (
          <form onSubmit={handleUnlockDatabase} className="auth-screen__lock-banner">
            <div className="auth-screen__lock-title">{t("auth.dbUnlockTitle")}</div>
            <div className="auth-screen__lock-desc">{t("auth.dbUnlockDesc")}</div>
            <div className="auth-screen__form-group">
              <label htmlFor="auth-db-key" className="auth-screen__label auth-screen__label--lock">
                {t("auth.dbKeyLabel")}
              </label>
              <div className="auth-screen__input-wrap">
                <input
                  id="auth-db-key"
                  type={showDbKey ? "text" : "password"}
                  value={dbSecretKey}
                  onChange={(e) => setDbSecretKey(e.target.value)}
                  placeholder={t("auth.dbKeyPlaceholder")}
                  className="auth-screen__input auth-screen__input--lock"
                />
                <button
                  type="button"
                  onClick={() => setShowDbKey((prev) => !prev)}
                  className="auth-screen__toggle-btn"
                >
                  {showDbKey ? t("auth.hideKey") : t("auth.showKey")}
                </button>
              </div>
            </div>
            {unlockMessage && (
              <div role="status" className="auth-screen__unlock-message">
                {unlockMessage}
              </div>
            )}
            <button
              type="submit"
              disabled={unlockLoading || !dbSecretKey.trim()}
              className="auth-screen__submit-btn auth-screen__submit-btn--unlock"
            >
              {unlockLoading ? t("auth.unlocking") : t("auth.unlockBtn")}
            </button>
          </form>
        )}

        <form onSubmit={handleJoinLobby} className="auth-screen__form">
          <div className="auth-screen__form-group">
            <label htmlFor="auth-player-name" className="auth-screen__label">
              {t("auth.playerNameLabel")}
            </label>
            <input
              id="auth-player-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("auth.playerNamePlaceholder")}
              maxLength={20}
              className="auth-screen__input"
              autoComplete="username"
            />
          </div>

          <div className="auth-screen__form-group">
            <label htmlFor="auth-pin" className="auth-screen__label">
              {t("auth.pinLabel")}
            </label>
            <div className="auth-screen__input-wrap">
              <input
                id="auth-pin"
                type={showPin ? "text" : "password"}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder={t("auth.pinPlaceholder")}
                maxLength={4}
                inputMode="numeric"
                className="auth-screen__input auth-screen__input--pin"
                autoComplete="current-password"
              />
              <button
                type="button"
                onClick={() => setShowPin((prev) => !prev)}
                className="auth-screen__toggle-btn"
              >
                {showPin ? t("auth.hideKey") : t("auth.showKey")}
              </button>
            </div>
          </div>

          {errorMessage && (
            <div role="alert" className="auth-screen__error">
              {errorMessage}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || isDbLocked}
            className="auth-screen__submit-btn"
          >
            {loading ? t("auth.signingIn") : t("auth.enterSaloon")}
          </button>
        </form>

        <div className="auth-screen__footer">
          {onOpenDevTest ? (
            <button
              type="button"
              onClick={onOpenDevTest}
              className="auth-screen__dev-link"
              style={{
                background: "transparent",
                border: "none",
                cursor: "pointer",
              }}
            >
              {t("auth.devLink")}
            </button>
          ) : (
            <a href="/dev-test" className="auth-screen__dev-link">
              {t("auth.devLink")}
            </a>
          )}
        </div>
      </div>
    </div>
  );
};
