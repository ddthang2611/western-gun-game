import React, { Suspense, lazy, useEffect } from "react";
import { I18nProvider, useI18n } from "@core/i18n";
import { GameSocketProvider } from "@core/network/useGameSocket";
import { PlatformProvider, usePlatform } from "@core/platform/PlatformContext";
import { useVisualViewport } from "@core/platform/useVisualViewport";
import { SessionHostProvider } from "@core/session/SessionHostContext";
import "./App.scss";

const DesktopApp =
  __FORCE_PLATFORM__ === "mobile"
    ? null
    : lazy(() => import("@desktop/DesktopApp"));

const MobileApp =
  __FORCE_PLATFORM__ === "desktop"
    ? null
    : lazy(() => import("@mobile/MobileApp"));

const PlatformViewportShell: React.FC = () => {
  const { t } = useI18n();
  const { platform } = usePlatform();
  useVisualViewport();

  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      window.location.pathname.replace(/\/+$/, "") !== "/dev-test" &&
      window.location.hash
    ) {
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search
      );
    }
  }, []);

  const ActivePlatformApp =
    platform === "mobile"
      ? MobileApp ?? DesktopApp
      : DesktopApp ?? MobileApp;

  return (
    <div className="app-shell">
      <Suspense fallback={<div className="app-loading">{t("app.loading")}</div>}>
        {ActivePlatformApp ? <ActivePlatformApp /> : null}
      </Suspense>
    </div>
  );
};

function App() {
  return (
    <I18nProvider>
      <GameSocketProvider>
        <PlatformProvider>
          <SessionHostProvider>
            <PlatformViewportShell />
          </SessionHostProvider>
        </PlatformProvider>
      </GameSocketProvider>
    </I18nProvider>
  );
}

export default App;
