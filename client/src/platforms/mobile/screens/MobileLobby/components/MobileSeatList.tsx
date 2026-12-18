import React from "react";
import type { LobbyPlayer } from "@core/domain/types";
import { useI18n } from "@core/i18n";

export interface MobileSeatListProps {
  seatedPlayers: LobbyPlayer[];
  myPlayerId: string;
  isHost: boolean;
  roomStatus: string;
  isAtCapacity: boolean;
  emptySeatCount: number;
  autoFillBots: boolean;
  onAddBot: () => void;
  onFillBots: () => void;
  onRemoveBot: (playerId: string) => void;
  onKickPlayer: (playerId: string) => void;
}

export const MobileSeatList: React.FC<MobileSeatListProps> = ({
  seatedPlayers,
  myPlayerId,
  isHost,
  roomStatus,
  isAtCapacity,
  emptySeatCount,
  autoFillBots,
  onAddBot,
  onFillBots,
  onRemoveBot,
  onKickPlayer,
}) => {
  const { t } = useI18n();

  return (
    <div className="mobile-lobby__panel">
      {isHost && roomStatus === "waiting" && !autoFillBots && (
        <div className="mobile-lobby__bot-actions">
          <button
            type="button"
            disabled={isAtCapacity}
            onClick={onAddBot}
            className="mobile-lobby__bot-btn"
          >
            {t("lobby.addBot")}
          </button>
          <button
            type="button"
            disabled={isAtCapacity}
            onClick={onFillBots}
            className="mobile-lobby__bot-btn"
          >
            {t("lobby.fillBots")}
          </button>
        </div>
      )}

      <div className="mobile-lobby__player-list">
        {seatedPlayers.map((p) => {
          const isCurrent = p.id === myPlayerId;
          const isBot = Boolean(p.isBot);
          return (
            <div
              key={p.id}
              className={`mobile-lobby__player-item${
                isCurrent ? " mobile-lobby__player-item--me" : ""
              }`}
            >
              <div className="mobile-lobby__player-meta">
                <span className="mobile-lobby__player-name">{p.name}</span>
                {p.isHost && (
                  <span className="mobile-lobby__badge mobile-lobby__badge--host">
                    {t("lobby.hostBadge")}
                  </span>
                )}
                {isBot && (
                  <span className="mobile-lobby__badge mobile-lobby__badge--bot">
                    {t("lobby.botBadge")}
                  </span>
                )}
                {isCurrent && (
                  <span className="mobile-lobby__badge mobile-lobby__badge--me">
                    {t("lobby.youBadge")}
                  </span>
                )}
                {!isBot && !p.isOnline && (
                  <span className="mobile-lobby__badge mobile-lobby__badge--offline">
                    {t("lobby.offlineBadge")}
                  </span>
                )}
              </div>

              <div className="mobile-lobby__player-actions">
                {!p.isHost && (isBot || p.isReady) && (
                  <span className="mobile-lobby__ready-text">
                    {t("lobby.ready")}
                  </span>
                )}
                {isHost && !p.isHost && roomStatus === "waiting" && (
                  <button
                    type="button"
                    onClick={() =>
                      isBot ? onRemoveBot(p.id) : onKickPlayer(p.id)
                    }
                    className="mobile-lobby__kick-btn"
                  >
                    {isBot ? t("lobby.removeBot") : t("lobby.kick")}
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {Array.from({ length: emptySeatCount }).map((_, idx) => {
          const seat = seatedPlayers.length + idx + 1;
          return (
            <div key={seat} className="mobile-lobby__empty-seat">
              <span>
                {autoFillBots
                  ? t("lobby.emptySeatAuto", { seat })
                  : t("lobby.emptySeatOpen", { seat })}
              </span>
              {autoFillBots && (
                <span className="mobile-lobby__auto-tag">
                  {t("lobby.autoTag")}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
