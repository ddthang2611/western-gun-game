import React, { Suspense, lazy } from "react";
import { useI18n } from "@core/i18n";
import { usePlatform } from "@core/platform/PlatformContext";
import { useSessionHost } from "@core/session/SessionHostContext";
import { useDocumentScreenTitle } from "@core/session/useDocumentScreenTitle";
import { CardPopoverProvider } from "@shared-ui/primitives";
import { MobileCardPopover } from "./components/MobilePopover/MobileCardPopover";
import "./MobileApp.scss";

const MobileAuth = lazy(() =>
  import("./screens/MobileAuth/MobileAuth").then((m) => ({
    default: m.MobileAuth,
  }))
);
const MobileLobby = lazy(() =>
  import("./screens/MobileLobby/MobileLobby").then((m) => ({
    default: m.MobileLobby,
  }))
);
const MobileGameTable = lazy(() =>
  import("./screens/MobileGameTable/MobileGameTable").then((m) => ({
    default: m.MobileGameTable,
  }))
);
const MobileDevTest = lazy(() =>
  import("./screens/MobileDevTest/MobileDevTest").then((m) => ({
    default: m.MobileDevTest,
  }))
);

export const MobileApp: React.FC = () => {
  const { t, tCard } = useI18n();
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
      renderPopover={({ card, tooltipNode, children }) => {
        const loc = tCard(card);
        return (
          <MobileCardPopover
            title={loc.primary.name || card.name}
            touchMode="hold"
            content={tooltipNode}
          >
            {children}
          </MobileCardPopover>
        );
      }}
    >
      <div className="platform-mobile" data-density={density}>
        <Suspense fallback={<div className="app-loading">{t("app.loading")}</div>}>
          {currentScreen === "auth" && (
            <MobileAuth
              onAuthenticated={handleAuthenticated}
              noticeMessage={authNotice}
              onClearNotice={clearAuthNotice}
              onOpenDevTest={openDevTest}
            />
          )}

          {currentScreen === "lobby" && (
            <MobileLobby
              currentUser={currentUser}
              session={lobbySession}
              onJoinTable={enterTableFromLobby}
              onLogout={() => void lobbySession.handleLogoutClick()}
              onOpenDevTest={openDevTest}
            />
          )}

          {currentScreen === "table" && (
            <MobileGameTable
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
            <MobileDevTest onExitDevTest={exitDevTest} />
          )}
        </Suspense>
      </div>
    </CardPopoverProvider>
  );
};

export default MobileApp;
