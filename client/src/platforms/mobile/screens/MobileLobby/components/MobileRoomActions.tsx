import React from "react";
import type { LobbyPlayer } from "@core/domain/types";
import { useI18n } from "@core/i18n";

export interface MobileRoomActionsProps {
  roomStatus: string;
  me: LobbyPlayer;
  isHost: boolean;
  isConnected: boolean;
  isDbLocked: boolean;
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
  onConfirmAction: (action: "delete_match" | "delete_room") => void;
}

export const MobileRoomActions: React.FC<MobileRoomActionsProps> = ({
  roomStatus,
  me,
  isHost,
  isConnected,
  isDbLocked,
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
  onConfirmAction,
}) => {
  const { t } = useI18n();

  return (
    <footer className="mobile-lobby__footer">
      {roomStatus === "in_game" ? (
        <div className="mobile-lobby__footer-stack">
          <button
            type="button"
            onClick={onJoinTable}
            className="mobile-lobby__start-btn"
          >
            {t("lobby.joinTable")}
          </button>
          {isHost && (
            <div className="mobile-lobby__footer-row">
              <button
                type="button"
                disabled={!isConnected}
                onClick={() => onConfirmAction("delete_match")}
                className="mobile-lobby__danger-btn"
              >
                {t("lobby.deleteMatch")}
              </button>
              <button
                type="button"
                disabled={!isConnected}
                onClick={() => onConfirmAction("delete_room")}
                className="mobile-lobby__danger-outline-btn"
              >
                {t("lobby.deleteRoom")}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="mobile-lobby__footer-stack">
          {isHost && unreadyNames.length > 0 && (
            <div className="mobile-lobby__start-hint">
              {t("lobby.waitingForReady", {
                names: unreadyNames.join(", "),
              })}
            </div>
          )}
          {!isHost ? (
            <button
              type="button"
              disabled={!isConnected}
              onClick={onToggleReady}
              className={
                me.isReady
                  ? "mobile-lobby__unready-btn"
                  : "mobile-lobby__primary-btn"
              }
            >
              {me.isReady ? t("lobby.cancelReady") : t("lobby.toggleReady")}
            </button>
          ) : (
            <button
              type="button"
              onClick={onStartGame}
              disabled={
                !isConnected ||
                isDbLocked ||
                effectiveCount < minPlayers ||
                !allReady
              }
              className="mobile-lobby__start-btn"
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
          )}

          <div className="mobile-lobby__footer-row">
            {(!isHost || humanCount <= 1) && (
              <button
                type="button"
                disabled={!isConnected}
                onClick={onLeaveRoom}
                className="mobile-lobby__secondary-btn"
              >
                {t("lobby.leaveRoom")}
              </button>
            )}
            {isHost && (
              <button
                type="button"
                disabled={!isConnected}
                onClick={() => onConfirmAction("delete_room")}
                className="mobile-lobby__danger-outline-btn"
              >
                {t("lobby.deleteRoom")}
              </button>
            )}
          </div>
        </div>
      )}
    </footer>
  );
};
