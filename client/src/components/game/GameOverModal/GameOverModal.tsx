import React from "react";
import type { GameOverInfo, Player, RoleType } from "../../../types/game";
import { useI18n } from "../../../i18n";
import {
  Modal,
  ModalPlayerName,
  renderWithPlayerHighlights,
} from "../../ui/Modal/Modal";
import { Panel } from "../../ui/Panel/Panel";
import { Button } from "../../ui/Button/Button";
import "./GameOverModal.scss";

export interface GameOverModalProps {
  gameOver: GameOverInfo;
  players: Player[];
  myRole?: RoleType;
  onReturnToLobby: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({
  gameOver,
  players,
  myRole,
  onReturnToLobby,
}) => {
  const { t, tRole } = useI18n();
  const headline = gameOver.winner
    ? t(`modals.gameOver.winner.${gameOver.winner}`, undefined, t("modals.gameOver.title"))
    : t("modals.gameOver.title");

  const localizedParams = gameOver.outcomeParams
    ? {
        ...gameOver.outcomeParams,
        killerRole: gameOver.outcomeParams.killerRole
          ? tRole(String(gameOver.outcomeParams.killerRole))
          : undefined,
        victimRole: gameOver.outcomeParams.victimRole
          ? tRole(String(gameOver.outcomeParams.victimRole))
          : undefined,
        survivorRole: gameOver.outcomeParams.survivorRole
          ? tRole(String(gameOver.outcomeParams.survivorRole))
          : undefined,
      }
    : undefined;

  const KILLER_MARKER = "__WG_KILLER_NAME__";
  const SURVIVOR_MARKER = "__WG_SURVIVOR_NAME__";
  const outcomeParamsWithMarkers = localizedParams
    ? {
        ...localizedParams,
        ...(gameOver.outcomeParams?.killerName
          ? { killerName: KILLER_MARKER }
          : {}),
        ...(gameOver.outcomeParams?.survivorName
          ? { survivorName: SURVIVOR_MARKER }
          : {}),
      }
    : undefined;

  const outcomeTemplate = gameOver.outcomeCode
    ? t(
        `modals.gameOver.outcome.${gameOver.outcomeCode}`,
        outcomeParamsWithMarkers,
        gameOver.message
      )
    : gameOver.message;

  const outcomeHighlights: Array<{ marker: string; node: React.ReactNode }> = [];
  if (gameOver.outcomeParams?.killerName) {
    outcomeHighlights.push({
      marker: KILLER_MARKER,
      node: <ModalPlayerName name={String(gameOver.outcomeParams.killerName)} />,
    });
  }
  if (gameOver.outcomeParams?.survivorName) {
    outcomeHighlights.push({
      marker: SURVIVOR_MARKER,
      node: <ModalPlayerName name={String(gameOver.outcomeParams.survivorName)} />,
    });
  }
  const outcomeMessage =
    outcomeHighlights.length > 0
      ? renderWithPlayerHighlights(outcomeTemplate, outcomeHighlights)
      : outcomeTemplate;

  return (
    <Modal isOpen={true} size="medium">
      <Modal.Header
        title={headline}
        subtitle={t("modals.gameOver.roleSubtitle", {
          role: tRole(myRole).toUpperCase(),
        })}
      />

      <Modal.Body>
        <Panel>
          <div className="game-over-modal__outcome">{outcomeMessage}</div>
        </Panel>

        <Panel>
          <div className="game-over-modal__players">
            {players.map((p) => (
              <div key={p.id} className="game-over-modal__player-row">
                <span>
                  <ModalPlayerName name={p.name} />{" "}
                  {p.hp <= 0 ? t("modals.gameOver.eliminated") : `(${p.hp}/${p.maxHp} HP)`}
                </span>
                <span className="game-over-modal__player-role">
                  {p.role ? tRole(p.role) : t("roles.unknown")}
                </span>
              </div>
            ))}
          </div>
        </Panel>
      </Modal.Body>

      <Modal.Footer>
        <Button variant="primary" onClick={onReturnToLobby}>
          {t("modals.gameOver.returnLobby")}
        </Button>
      </Modal.Footer>
    </Modal>
  );
};
