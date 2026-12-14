import React from "react";
import type { LobbyPlayer } from "@core/domain/types";
import { useI18n } from "@core/i18n";
import type { HostConfirmAction } from "@core/session/useLobbySession";

export interface LobbyActionFooterProps {
  status: "waiting" | "in_game";
  isHost: boolean;
  isConnected: boolean;
  isDbLocked: boolean;
  me: LobbyPlayer;
  humanCount: number;
  activeCount: number;
  effectiveCount: number;
  minPlayers: number;
  allReady: boolean;
  unreadyNames: string[];
  projectedAutoBots: number;
  onJoinTable?: () => void;
  onToggleReady: () => void;
  onStartGame: () => void;
  onLeaveRoom: () => void;
  onRequestConfirm: (action: Exclude<HostConfirmAction, null>) => void;
}

// Render desktop lobby bottom action bar
export const LobbyActionFooter: React.FC<LobbyActionFooterProps> = ({
  status,
  isHost,
  isConnected,
  isDbLocked,
  me,
  humanCount,
  activeCount,
  effectiveCount,
  minPlayers,
  allReady,
  unreadyNames,
  projectedAutoBots,
  onJoinTable,
  onToggleReady,
  onStartGame,
  onLeaveRoom,
  onRequestConfirm,
}) => {
  const { t } = useI18n();

  return (
    <div className="lobby-screen__action-bar">
      {status === "in_game" ? (
        <>
          <div className="lobby-screen__start-group">
            <button
              type="button"
              onClick={onJoinTable}
              className="lobby-screen__btn lobby-screen__btn--start"
            >
              {t("lobby.joinTable")}
            </button>
          </div>
          {isHost && (
            <div className="lobby-screen__secondary-actions">
              <button
                type="button"
                disabled={!isConnected}
                onClick={() => onRequestConfirm("delete_match")}
                className="lobby-screen__btn lobby-screen__btn--danger"
              >
                {t("lobby.deleteMatch")}
              </button>
              <button
                type="button"
                disabled={!isConnected}
                onClick={() => onRequestConfirm("delete_room")}
                className="lobby-screen__btn lobby-screen__btn--danger-outline"
              >
                {t("lobby.deleteRoom")}
              </button>
            </div>
          )}
        </>
      ) : (
        <>
          {!isHost && (
            <div className="lobby-screen__start-group">
              <button
                type="button"
                disabled={!isConnected}
                onClick={onToggleReady}
                className={`lobby-screen__btn ${
                  me.isReady
                    ? "lobby-screen__btn--unready"
                    : "lobby-screen__btn--ready"
                }`}
              >
                {me.isReady ? t("lobby.cancelReady") : t("lobby.toggleReady")}
              </button>
            </div>
          )}

          {isHost && (
            <div className="lobby-screen__start-group">
              {unreadyNames.length > 0 && (
                <span className="lobby-screen__start-hint">
                  {t("lobby.waitingForReady", {
                    names: unreadyNames.join(", "),
                  })}
                </span>
              )}
              <button
                type="button"
                onClick={onStartGame}
                disabled={
                  !isConnected ||
                  isDbLocked ||
                  effectiveCount < minPlayers ||
                  !allReady
                }
                className="lobby-screen__btn lobby-screen__btn--start"
              >
                {projectedAutoBots > 0
                  ? t("lobby.startMatchWithBots", {
                      count: activeCount,
                      bots: projectedAutoBots,
                    })
                  : effectiveCount >= minPlayers
                  ? t("lobby.startMatchReady", { count: activeCount })
                  : t("lobby.startMatchNeed", {
                      count: activeCount,
                      min: minPlayers,
                    })}
              </button>
            </div>
          )}

          <div className="lobby-screen__secondary-actions">
            {(!isHost || humanCount <= 1) && (
              <button
                type="button"
                disabled={!isConnected}
                onClick={onLeaveRoom}
                className="lobby-screen__btn lobby-screen__btn--leave"
              >
                {t("lobby.leaveRoom")}
              </button>
            )}

            {isHost && (
              <button
                type="button"
                disabled={!isConnected}
                onClick={() => onRequestConfirm("delete_room")}
                className="lobby-screen__btn lobby-screen__btn--danger-outline"
              >
                {t("lobby.deleteRoom")}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
};
