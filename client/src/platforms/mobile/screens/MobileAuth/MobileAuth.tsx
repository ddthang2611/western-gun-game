import React from "react";
import { useI18n } from "@core/i18n";
import { useAuthSession, type AuthUser } from "@core/network/useAuthSession";
import { LanguageSwitcher } from "@shared-ui/primitives";
import "./MobileAuth.scss";

export interface MobileAuthProps {
  onAuthenticated: (user: AuthUser) => void;
  noticeMessage?: string | null;
  onClearNotice?: () => void;
  onOpenDevTest?: () => void;
}

export const MobileAuth: React.FC<MobileAuthProps> = ({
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

  const activeAlert = errorMessage || (noticeMessage ? tError(noticeMessage) : "");

  return (
    <div className="mobile-auth">
      <div className="mobile-auth__card">
        <div className="mobile-auth__header">
          <img
            src="/favicon.svg"
            alt="Western Gun"
            className="mobile-auth__logo"
            width={64}
            height={64}
          />
          <h1 className="mobile-auth__title">WESTERN GUN</h1>
          <div className="mobile-auth__subtitle">
            {isDbLocked ? t("auth.checkingDb") : t("auth.subtitle")}
          </div>
          {lanIps.length > 0 && (
            <div className="mobile-auth__lan">LAN: {lanIps.join(" · ")}</div>
          )}
          <div className="mobile-auth__lang">
            <LanguageSwitcher />
          </div>
        </div>

        {isDbLocked && (
          <form onSubmit={handleUnlockDatabase} className="mobile-auth__lock-box">
            <div className="mobile-auth__lock-title">
              {t("auth.dbUnlockTitle")}
            </div>
            <div className="mobile-auth__lock-desc">
              {t("auth.dbUnlockDesc")}
            </div>
            <div className="mobile-auth__field">
              <label htmlFor="m-auth-db-key" className="mobile-auth__label">
                {t("auth.dbKeyLabel")}
              </label>
              <div className="mobile-auth__input-wrap">
                <input
                  id="m-auth-db-key"
                  type={showDbKey ? "text" : "password"}
                  value={dbSecretKey}
                  onChange={(e) => setDbSecretKey(e.target.value)}
                  placeholder={t("auth.dbKeyPlaceholder")}
                  className="mobile-auth__input"
                />
                <button
                  type="button"
                  onClick={() => setShowDbKey((prev) => !prev)}
                  className="mobile-auth__toggle-btn"
                >
                  {showDbKey ? t("auth.hideKey") : t("auth.showKey")}
                </button>
              </div>
            </div>
            {unlockMessage && (
              <div role="status" className="mobile-auth__unlock-message">
                {unlockMessage}
              </div>
            )}
            <button
              type="submit"
              disabled={unlockLoading || !dbSecretKey.trim()}
              className="mobile-auth__submit mobile-auth__submit--unlock"
            >
              {unlockLoading ? t("auth.unlocking") : t("auth.unlockBtn")}
            </button>
          </form>
        )}

        <form onSubmit={handleJoinLobby} className="mobile-auth__form">
          <div className="mobile-auth__field">
            <label htmlFor="m-auth-name" className="mobile-auth__label">
              {t("auth.playerNameLabel")}
            </label>
            <input
              id="m-auth-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("auth.playerNamePlaceholder")}
              maxLength={20}
              className="mobile-auth__input"
              autoComplete="username"
            />
          </div>

          <div className="mobile-auth__field">
            <label htmlFor="m-auth-pin" className="mobile-auth__label">
              {t("auth.pinLabel")}
            </label>
            <div className="mobile-auth__input-wrap">
              <input
                id="m-auth-pin"
                type={showPin ? "text" : "password"}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder={t("auth.pinPlaceholder")}
                maxLength={4}
                inputMode="numeric"
                className="mobile-auth__input mobile-auth__input--pin"
                autoComplete="current-password"
              />
              <button
                type="button"
                onClick={() => setShowPin((prev) => !prev)}
                className="mobile-auth__toggle-btn"
              >
                {showPin ? t("auth.hideKey") : t("auth.showKey")}
              </button>
            </div>
          </div>

          <div className="mobile-auth__alert-slot" aria-live="polite">
            {activeAlert && (
              <div role="alert" className="mobile-auth__error">
                {activeAlert}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={loading || isDbLocked}
            className="mobile-auth__submit"
          >
            {loading ? t("auth.signingIn") : t("auth.enterSaloon")}
          </button>
        </form>

        <div className="mobile-auth__footer">
          {onOpenDevTest ? (
            <button
              type="button"
              onClick={onOpenDevTest}
              className="mobile-auth__dev-link"
            >
              {t("auth.devLink")}
            </button>
          ) : (
            <a href="/dev-test" className="mobile-auth__dev-link">
              {t("auth.devLink")}
            </a>
          )}
        </div>
      </div>
    </div>
  );
};
