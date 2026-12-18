import React from "react";
import type { GameOverInfo, Player, RoleType } from "@core/domain/types";
import { useI18n } from "@core/i18n";
import {
  Button,
  Panel,
  renderWithPlayerHighlights,
} from "@shared-ui/primitives";
import {
  MobileBottomSheet,
  SheetPlayerName,
} from "../../../components/MobileBottomSheet/MobileBottomSheet";
import "./MobileSheets.scss";

export interface MobileGameOverSheetProps {
  gameOver: GameOverInfo;
  players: Player[];
  myRole?: RoleType;
  myPlayerId?: string;
  onReturnToLobby: () => void;
}

const WINNING_ROLES: Record<string, RoleType[]> = {
  SHERIFF_AND_DEPUTIES: ["sheriff", "deputy"],
  OUTLAWS: ["outlaw"],
  RENEGADE: ["renegade"],
};

export const MobileGameOverSheet: React.FC<MobileGameOverSheetProps> = ({
  gameOver,
  players,
  myRole,
  myPlayerId,
  onReturnToLobby,
}) => {
  const { t, tRole } = useI18n();
  const me = myPlayerId ? players.find((p) => p.id === myPlayerId) : undefined;
  const resolvedRole = myRole ?? me?.role;
  const winningRoles = gameOver.winner ? WINNING_ROLES[gameOver.winner] : undefined;
  const survivorName = gameOver.outcomeParams?.survivorName;
  const isVictory =
    resolvedRole && winningRoles
      ? winningRoles.includes(resolvedRole) &&
        !(
          resolvedRole === "renegade" &&
          survivorName &&
          me &&
          String(survivorName) !== me.name
        )
      : null;
  const headline = gameOver.winner
    ? t(
        `modals.gameOver.winner.${gameOver.winner}`,
        undefined,
        t("modals.gameOver.title")
      )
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

  const outcomeHighlights: Array<{ marker: string; node: React.ReactNode }> =
    [];
  if (gameOver.outcomeParams?.killerName) {
    outcomeHighlights.push({
      marker: KILLER_MARKER,
      node: <SheetPlayerName name={String(gameOver.outcomeParams.killerName)} />,
    });
  }
  if (gameOver.outcomeParams?.survivorName) {
    outcomeHighlights.push({
      marker: SURVIVOR_MARKER,
      node: (
        <SheetPlayerName name={String(gameOver.outcomeParams.survivorName)} />
      ),
    });
  }
  const outcomeMessage =
    outcomeHighlights.length > 0
      ? renderWithPlayerHighlights(outcomeTemplate, outcomeHighlights)
      : outcomeTemplate;

  return (
    <MobileBottomSheet isOpen={true} variant="center">
      <MobileBottomSheet.Header
        title={headline}
        subtitle={
          resolvedRole
            ? t("modals.gameOver.roleSubtitle", {
                role: tRole(resolvedRole).toUpperCase(),
              })
            : undefined
        }
      />

      <MobileBottomSheet.Body>
        {isVictory !== null && (
          <div
            className={`m-sheet__result m-sheet__result--${
              isVictory ? "victory" : "defeat"
            }`}
          >
            {isVictory ? t("mobile.result.victory") : t("mobile.result.defeat")}
          </div>
        )}
        <Panel>
          <div className="m-sheet__source-meta">{outcomeMessage}</div>
        </Panel>

        <Panel>
          <div className="m-sheet__list">
            {players.map((p) => (
              <div key={p.id} className="m-sheet__player-row">
                <span>
                  <SheetPlayerName name={p.name} />{" "}
                  {p.hp <= 0
                    ? t("modals.gameOver.eliminated")
                    : `(${p.hp}/${p.maxHp} HP)`}
                </span>
                <span className="m-sheet__player-role">
                  {p.role ? tRole(p.role) : t("roles.unknown")}
                </span>
              </div>
            ))}
          </div>
        </Panel>
      </MobileBottomSheet.Body>

      <MobileBottomSheet.Footer>
        <Button variant="primary" onClick={onReturnToLobby}>
          {t("modals.gameOver.returnLobby")}
        </Button>
      </MobileBottomSheet.Footer>
    </MobileBottomSheet>
  );
};
