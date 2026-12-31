import React from "react";
import { formatActiveExpansionsSummary } from "@core/domain/expansions";
import type { AuthUser } from "@core/network/useAuthSession";
import type { useLobbySession } from "@core/session/useLobbySession";
import { LanguageSwitcher } from "@shared-ui/primitives";
import { CreateRoomCard } from "./components/CreateRoomCard";
import { LobbyActionFooter } from "./components/LobbyActionFooter";
import { LobbyConfirmModal } from "./components/LobbyConfirmModal";
import { LobbyPlayerList } from "./components/LobbyPlayerList";
import { LobbySettingsPanel } from "./components/LobbySettingsPanel";
import "./DesktopLobby.scss";

export interface DesktopLobbyProps {
  currentUser: AuthUser | null;
  session: ReturnType<typeof useLobbySession>;
  onJoinTable?: () => void;
  onLogout?: () => void;
  onOpenDevTest?: () => void;
}

export const DesktopLobby: React.FC<DesktopLobbyProps> = ({
  currentUser,
  session,
  onJoinTable,
  onLogout,
  onOpenDevTest,
}) => {
  const {
    t,
    isConnected,
    myPlayerId,
    errorMessage,
    isDbLocked,
    isSessionLocked,
    lobbyState,
    expansionOptions,
    lanUrls,
    tunnelUrl,
    copiedUrl,
    confirmAction,
    setConfirmAction,
    me,
    isHost,
    targetPlayers,
    autoFillBots,
    seatedPlayers,
    botCount,
    humanCount,
    activeCount,
    minPlayers,
    allReady,
    unreadyNames,
    projectedAutoBots,
    effectiveCount,
    showReplaceBotHint,
    retrySync,
    handleLogoutClick,
    toggleReady,
    updateSetting,
    toggleExpansion,
    handleKickPlayer,
    handleAddBot,
    handleRemoveBot,
    handleFillBots,
    handleCopyUrl,
    handleCreateRoom,
    handleJoinRoom,
    handleLeaveRoom,
    handleStartGame,
    handleConfirmHostAction,
  } = session;

  if (!currentUser || isSessionLocked) {
    return (
      <div className="lobby-screen">
        <div className="lobby-screen__container">
          <div className="lobby-screen__auth-card lobby-screen__room-entry">
            <h2 className="lobby-screen__card-header">
              {isSessionLocked
                ? t("lobby.sessionLocked")
                : t("lobby.authRequired")}
            </h2>
            <p className="lobby-screen__subtitle">
              {errorMessage || t("lobby.signInHint")}
            </p>
            {onLogout && (
              <button
                type="button"
                onClick={() => void handleLogoutClick()}
                className="lobby-screen__btn lobby-screen__btn--ready lobby-screen__btn--full"
              >
                {t("lobby.returnSignIn")}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const isInRoom = Boolean(lobbyState?.roomExists && me);

  return (
    <div className={`lobby-screen${isInRoom ? " lobby-screen--in-room" : ""}`}>
      <div
        className={`lobby-screen__container${
          isInRoom ? " lobby-screen__container--in-room" : ""
        }`}
      >
        <header className="lobby-screen__header">
          <div className="lobby-screen__title-group">
            <img
              src="/favicon.svg"
              alt="Sheriff Star"
              className="lobby-screen__badge-icon"
              width={28}
              height={28}
            />
            <h1 className="lobby-screen__title">{t("lobby.title")}</h1>
            <div className="lobby-screen__connection-badge">
              <span
                className={`lobby-screen__status-dot ${
                  isConnected
                    ? "lobby-screen__status-dot--online"
                    : "lobby-screen__status-dot--offline"
                }`}
              />
              <span>
                {isConnected ? t("lobby.connected") : t("lobby.reconnecting")}
              </span>
            </div>
          </div>

          <div className="lobby-screen__header-actions">
            {onOpenDevTest ? (
              <button
                type="button"
                onClick={onOpenDevTest}
                className="lobby-screen__dev-link"
                style={{
                  background: "transparent",
                  border: "none",
                  cursor: "pointer",
                }}
              >
                {t("lobby.devSandbox")}
              </button>
            ) : (
              <a href="/dev-test" className="lobby-screen__dev-link">
                {t("lobby.devSandbox")}
              </a>
            )}
            <button
              type="button"
              onClick={() => void handleLogoutClick()}
              className="lobby-screen__logout-btn"
            >
              {t("lobby.logout")}
            </button>
            <LanguageSwitcher compact showBilingualToggle={false} />
          </div>
        </header>

        {isDbLocked && (
          <div role="status" className="lobby-screen__lock-notice">
            {t("lobby.dbLockedNotice")}
          </div>
        )}

        {errorMessage && (
          <div role="alert" className="lobby-screen__error-alert">
            {errorMessage}
          </div>
        )}

        {!lobbyState ? (
          <div className="lobby-screen__auth-card lobby-screen__room-entry">
            <h2 className="lobby-screen__card-header">{t("lobby.connecting")}</h2>
            <p className="lobby-screen__subtitle">{t("lobby.syncing")}</p>
            <button
              type="button"
              onClick={retrySync}
              className="lobby-screen__btn lobby-screen__btn--ready lobby-screen__btn--full"
            >
              {t("lobby.retrySync")}
            </button>
          </div>
        ) : !lobbyState.roomExists ? (
          <CreateRoomCard
            expansionOptions={expansionOptions}
            isConnected={isConnected}
            onCreateRoom={handleCreateRoom}
          />
        ) : !me ? (
          <div className="lobby-screen__auth-card lobby-screen__room-entry">
            <h2 className="lobby-screen__card-header">
              {lobbyState.roomName || t("lobby.roomNamePlaceholder")}
            </h2>
            <p className="lobby-screen__subtitle">
              {t("common.host", {
                name:
                  lobbyState.players.find((p) => p.id === lobbyState.hostId)
                    ?.name || t("common.unknown"),
              })}{" "}
              |{" "}
              {botCount > 0
                ? t("lobby.roomMetaBots", {
                    count: seatedPlayers.length,
                    max: targetPlayers,
                    bots: botCount,
                    status:
                      lobbyState.status === "in_game"
                        ? t("lobby.matchInProgressStatus")
                        : t("lobby.statusWaiting"),
                  })
                : t("lobby.roomMeta", {
                    count: seatedPlayers.length,
                    max: targetPlayers,
                    status:
                      lobbyState.status === "in_game"
                        ? t("lobby.matchInProgressStatus")
                        : t("lobby.statusWaiting"),
                  })}
            </p>
            <p className="lobby-screen__subtitle">
              {t("lobby.activePacksSummary", {
                packs: formatActiveExpansionsSummary(
                  lobbyState.settings?.expansions,
                  expansionOptions
                ),
              })}
            </p>
            <button
              type="button"
              disabled={
                lobbyState.status === "in_game" || humanCount >= targetPlayers
              }
              onClick={handleJoinRoom}
              className="lobby-screen__btn lobby-screen__btn--ready lobby-screen__btn--full"
            >
              {lobbyState.status === "in_game"
                ? t("lobby.matchInProgressBtn")
                : t("lobby.joinRoom")}
            </button>
            {showReplaceBotHint && (
              <p className="lobby-screen__join-hint">
                {t("lobby.joinReplacesBot")}
              </p>
            )}
          </div>
        ) : (
          <>
            <div className="lobby-screen__grid">
              <LobbyPlayerList
                players={lobbyState.players}
                targetPlayers={targetPlayers}
                autoFillBots={autoFillBots}
                myPlayerId={myPlayerId}
                isHost={isHost}
                status={lobbyState.status}
                onKickPlayer={handleKickPlayer}
                onAddBot={handleAddBot}
                onRemoveBot={handleRemoveBot}
                onFillBots={handleFillBots}
              />

              <LobbySettingsPanel
                settings={lobbyState.settings}
                expansionOptions={expansionOptions}
                isHost={isHost}
                status={lobbyState.status}
                humanCount={humanCount}
                tunnelUrl={tunnelUrl}
                lanUrls={lanUrls}
                copiedUrl={copiedUrl}
                onChangeTargetPlayers={(count) =>
                  updateSetting("targetPlayers", count)
                }
                onToggleAutoFillBots={(enabled) =>
                  updateSetting("autoFillBots", enabled)
                }
                onChangeBotDifficulty={(difficulty) =>
                  updateSetting("botDifficulty", difficulty)
                }
                onToggleExpansion={toggleExpansion}
                onCopyUrl={(url) => void handleCopyUrl(url)}
              />
            </div>

            <LobbyActionFooter
              status={lobbyState.status}
              isHost={isHost}
              isConnected={isConnected}
              isDbLocked={isDbLocked}
              me={me}
              humanCount={humanCount}
              activeCount={activeCount}
              effectiveCount={effectiveCount}
              minPlayers={minPlayers}
              allReady={allReady}
              unreadyNames={unreadyNames}
              projectedAutoBots={projectedAutoBots}
              onJoinTable={onJoinTable}
              onToggleReady={toggleReady}
              onStartGame={handleStartGame}
              onLeaveRoom={handleLeaveRoom}
              onRequestConfirm={setConfirmAction}
            />
          </>
        )}
      </div>

      <LobbyConfirmModal
        confirmAction={confirmAction}
        onCancel={() => setConfirmAction(null)}
        onConfirm={handleConfirmHostAction}
      />
    </div>
  );
};
