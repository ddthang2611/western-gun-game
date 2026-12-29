import React, { Suspense, lazy } from "react";
import { useI18n } from "@core/i18n";
import { usePlatform } from "@core/platform/PlatformContext";
import { useSessionHost } from "@core/session/SessionHostContext";
import { useDocumentScreenTitle } from "@core/session/useDocumentScreenTitle";
import { CardPopoverProvider } from "@shared-ui/primitives";
import { DesktopPopover } from "./components/DesktopPopover/DesktopPopover";
import "./DesktopApp.scss";

const DesktopAuth = lazy(() =>
  import("./screens/DesktopAuth/DesktopAuth").then((m) => ({
    default: m.DesktopAuth,
  }))
);
const DesktopLobby = lazy(() =>
  import("./screens/DesktopLobby/DesktopLobby").then((m) => ({
    default: m.DesktopLobby,
  }))
);
const DesktopGameTable = lazy(() =>
  import("./screens/DesktopGameTable/DesktopGameTable").then((m) => ({
    default: m.DesktopGameTable,
  }))
);
const DesktopDevTest = lazy(() =>
  import("./screens/DesktopDevTest/DesktopDevTest").then((m) => ({
    default: m.DesktopDevTest,
  }))
);

export const DesktopApp: React.FC = () => {
  const { t } = useI18n();
  const { density } = usePlatform();
  const {
    currentScreen,
    currentUser,
    authNotice,
    clearAuthNotice,
    lobbySession,
    tableSession,
    tableUi,
    handleAuthenticated,
    openDevTest,
    exitDevTest,
    enterTableFromLobby,
    returnToLobbyFromTable,
    bindHandReconcile,
    bindNewHandCards,
    bindGameEvent,
    bindMatchReset,
  } = useSessionHost();

  useDocumentScreenTitle(currentScreen);

  return (
    <CardPopoverProvider
      renderPopover={({ tooltipNode, children }) => (
        <DesktopPopover content={tooltipNode} delayMs={300}>
          {children}
        </DesktopPopover>
      )}
    >
      <div className="platform-desktop" data-density={density}>
        <Suspense fallback={<div className="app-loading">{t("app.loading")}</div>}>
          {currentScreen === "auth" && (
            <DesktopAuth
              onAuthenticated={handleAuthenticated}
              noticeMessage={authNotice}
              onClearNotice={clearAuthNotice}
              onOpenDevTest={openDevTest}
            />
          )}

          {currentScreen === "lobby" && (
            <DesktopLobby
              currentUser={currentUser}
              session={lobbySession}
              onJoinTable={enterTableFromLobby}
              onLogout={() => void lobbySession.handleLogoutClick()}
              onOpenDevTest={openDevTest}
            />
          )}

          {currentScreen === "table" && (
            <DesktopGameTable
              session={tableSession}
              ui={tableUi}
              onBackToLobby={returnToLobbyFromTable}
              bindHandReconcile={bindHandReconcile}
              bindNewHandCards={bindNewHandCards}
              bindGameEvent={bindGameEvent}
              bindMatchReset={bindMatchReset}
            />
          )}

          {currentScreen === "dev-test" && (
            <DesktopDevTest onExitDevTest={exitDevTest} />
          )}
        </Suspense>
      </div>
    </CardPopoverProvider>
  );
};

export default DesktopApp;
