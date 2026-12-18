import React, { useMemo, useState } from "react";
import {
  formatActiveExpansionsSummary,
  resolveExpansionCatalog,
} from "@core/domain/expansions";
import type { AuthUser } from "@core/network/useAuthSession";
import type { useLobbySession } from "@core/session/useLobbySession";
import { MobileLobbyHeader } from "./components/MobileLobbyHeader";
import { MobileCreateRoomCard } from "./components/MobileCreateRoomCard";
import { MobileSeatList } from "./components/MobileSeatList";
import { MobileSettingsSheet } from "./components/MobileSettingsSheet";
import { MobileRoomActions } from "./components/MobileRoomActions";
import { MobileConfirmSheet } from "./components/MobileConfirmSheet";
import "./MobileLobby.scss";

export interface MobileLobbyProps {
  currentUser: AuthUser | null;
  session: ReturnType<typeof useLobbySession>;
  onJoinTable?: () => void;
  onLogout?: () => void;
  onOpenDevTest?: () => void;
}

export const MobileLobby: React.FC<MobileLobbyProps> = ({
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

  const [activeTab, setActiveTab] = useState<"players" | "settings">("players");
  const catalog = useMemo(
    () => resolveExpansionCatalog(expansionOptions),
    [expansionOptions]
  );

  if (!currentUser || isSessionLocked) {
    return (
      <div className="mobile-lobby">
        <div className="mobile-lobby__card">
          <h2 className="mobile-lobby__card-title">
            {isSessionLocked ? t("lobby.sessionLocked") : t("lobby.authRequired")}
          </h2>
          <p className="mobile-lobby__subtitle">
            {errorMessage || t("lobby.signInHint")}
          </p>
          {onLogout && (
            <button
              type="button"
              onClick={() => void handleLogoutClick()}
              className="mobile-lobby__primary-btn"
            >
              {t("lobby.returnSignIn")}
            </button>
          )}
        </div>
      </div>
    );
  }

  const isInRoom = Boolean(lobbyState?.roomExists && me);
  const canEditSettings =
    Boolean(lobbyState?.status === "waiting") && isHost;
  const emptySeatCount =
    lobbyState?.status === "waiting"
      ? Math.max(0, targetPlayers - seatedPlayers.length)
      : 0;
  const isAtCapacity = seatedPlayers.length >= targetPlayers;

  return (
    <div className={`mobile-lobby${isInRoom ? " mobile-lobby--in-room" : ""}`}>
      <MobileLobbyHeader
        isConnected={isConnected}
        onOpenDevTest={onOpenDevTest}
        onLogout={() => void handleLogoutClick()}
      />

      <div className="mobile-lobby__scroll">
        {isDbLocked && (
          <div role="status" className="mobile-lobby__notice">
            {t("lobby.dbLockedNotice")}
          </div>
        )}
        {errorMessage && (
          <div role="alert" className="mobile-lobby__error">
            {errorMessage}
          </div>
        )}

        {!lobbyState ? (
          <div className="mobile-lobby__card">
            <h2 className="mobile-lobby__card-title">
              {t("lobby.connecting")}
            </h2>
            <p className="mobile-lobby__subtitle">{t("lobby.syncing")}</p>
            <button
              type="button"
              onClick={retrySync}
              className="mobile-lobby__primary-btn"
            >
              {t("lobby.retrySync")}
            </button>
          </div>
        ) : !lobbyState.roomExists ? (
          <MobileCreateRoomCard
            isConnected={isConnected}
            expansionOptions={expansionOptions}
            onCreateRoom={handleCreateRoom}
          />
        ) : !me ? (
          <div className="mobile-lobby__card">
            <h2 className="mobile-lobby__card-title">
              {lobbyState.roomName || t("lobby.roomNamePlaceholder")}
            </h2>
            <p className="mobile-lobby__subtitle">
              {t("common.host", {
                name:
                  lobbyState.players.find((p) => p.id === lobbyState.hostId)
                    ?.name || t("common.unknown"),
              })}{" "}
              ·{" "}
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
            <p className="mobile-lobby__subtitle">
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
              className="mobile-lobby__primary-btn"
            >
              {lobbyState.status === "in_game"
                ? t("lobby.matchInProgressBtn")
                : t("lobby.joinRoom")}
            </button>
            {showReplaceBotHint && (
              <p className="mobile-lobby__note">{t("lobby.joinReplacesBot")}</p>
            )}
          </div>
        ) : (
          <div className="mobile-lobby__room">
            {lobbyState.roomName && (
              <h2 className="mobile-lobby__room-name">{lobbyState.roomName}</h2>
            )}
            <div className="mobile-lobby__tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "players"}
                onClick={() => setActiveTab("players")}
                className={`mobile-lobby__tab${
                  activeTab === "players" ? " mobile-lobby__tab--active" : ""
                }`}
              >
                {t("lobby.playersTitle", {
                  count: seatedPlayers.length,
                  max: targetPlayers,
                })}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "settings"}
                onClick={() => setActiveTab("settings")}
                className={`mobile-lobby__tab${
                  activeTab === "settings" ? " mobile-lobby__tab--active" : ""
                }`}
              >
                {t("lobby.settingsTitle")}
              </button>
            </div>

            {activeTab === "players" ? (
              <MobileSeatList
                seatedPlayers={seatedPlayers}
                myPlayerId={myPlayerId}
                isHost={isHost}
                roomStatus={lobbyState.status}
                isAtCapacity={isAtCapacity}
                emptySeatCount={emptySeatCount}
                autoFillBots={autoFillBots}
                onAddBot={handleAddBot}
                onFillBots={handleFillBots}
                onRemoveBot={handleRemoveBot}
                onKickPlayer={handleKickPlayer}
              />
            ) : (
              <MobileSettingsSheet
                roomStatus={lobbyState.status}
                isHost={isHost}
                canEditSettings={canEditSettings}
                targetPlayers={targetPlayers}
                humanCount={humanCount}
                autoFillBots={autoFillBots}
                catalog={catalog}
                selectedExpansions={lobbyState.settings?.expansions || []}
                tunnelUrl={tunnelUrl}
                lanUrls={lanUrls}
                copiedUrl={copiedUrl}
                onUpdateSetting={updateSetting}
                onToggleExpansion={toggleExpansion}
                onCopyUrl={(url) => void handleCopyUrl(url)}
              />
            )}
          </div>
        )}
      </div>

      {isInRoom && lobbyState && me && (
        <MobileRoomActions
          roomStatus={lobbyState.status}
          me={me}
          isHost={isHost}
          isConnected={isConnected}
          isDbLocked={isDbLocked}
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
          onConfirmAction={setConfirmAction}
        />
      )}

      <MobileConfirmSheet
        action={confirmAction}
        onCancel={() => setConfirmAction(null)}
        onConfirm={handleConfirmHostAction}
      />
    </div>
  );
};
