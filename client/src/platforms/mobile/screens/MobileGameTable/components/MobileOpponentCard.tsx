import React from "react";
import type { Player } from "@core/domain/types";
import { getAllEquipments } from "@core/domain/equipments";
import { useI18n } from "@core/i18n";
import { Badge, BulletMeter, CharacterPortrait } from "@shared-ui/primitives";

export interface MobileOpponentCardProps {
  player: Player;
  isCurrentTurn?: boolean;
  isNearDeath?: boolean;
  equipmentNegated?: boolean;
  isTargetSelected?: boolean;
  isTargetable?: boolean;
  isInRange?: boolean;
  distance?: number;
  concealedInPlayCardIds?: string[];
  onSelectTarget?: () => void;
  onInspect?: () => void;
}

export const MobileOpponentCard: React.FC<MobileOpponentCardProps> = ({
  player,
  isCurrentTurn = false,
  isNearDeath = false,
  equipmentNegated = false,
  isTargetSelected = false,
  isTargetable = false,
  isInRange = true,
  distance,
  concealedInPlayCardIds,
  onSelectTarget,
  onInspect,
}) => {
  const { t } = useI18n();
  const concealedSet = concealedInPlayCardIds?.length
    ? new Set(concealedInPlayCardIds)
    : undefined;
  const visibleHasJail = concealedSet
    ? (player.judgements || []).some(
        (j) =>
          j.type === "JAIL" &&
          !concealedSet.has(j.id) &&
          !(j.card && concealedSet.has(j.card.id))
      )
    : player.hasJail;
  const visibleHasDynamite = concealedSet
    ? (player.judgements || []).some(
        (j) =>
          j.type === "DYNAMITE" &&
          !concealedSet.has(j.id) &&
          !(j.card && concealedSet.has(j.card.id))
      )
    : player.hasDynamite;

  const isGhost = Boolean(player.isGhost);
  const isDead =
    player.isDead !== undefined
      ? Boolean(player.isDead)
      : !isNearDeath && !isGhost && player.hp <= 0;
  const isNearDeathActive =
    !isDead && !isGhost && (isNearDeath || player.hp <= 0);
  const canSelect = !isDead && isTargetable && isInRange;
  const isDimmed =
    !isDead && !isNearDeathActive && !isGhost && isTargetable && !isInRange;

  const equips = getAllEquipments(player.equipments).filter(
    (c) => !concealedSet?.has(c.id)
  );
  const greens = (player.greenCards || []).filter(
    (g) => !concealedSet?.has(g.card.id) && !concealedSet?.has(g.id)
  );
  const chars = player.characters.slice(0, 2);

  const classes = [
    "m-opp-card",
    isGhost ? "m-opp-card--ghost" : "",
    equipmentNegated ? "m-opp-card--equip-negated" : "",
    isNearDeathActive
      ? "m-opp-card--near-death"
      : isCurrentTurn && !isDead
      ? "m-opp-card--active-turn"
      : "",
    isTargetSelected ? "m-opp-card--selected" : "",
    canSelect ? "m-opp-card--targetable" : "",
    isDead
      ? "m-opp-card--dead"
      : isDimmed
      ? "m-opp-card--out-of-range"
      : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      type="button"
      id={`seat-${player.id}`}
      data-flight-anchor={`seat-${player.id}`}
      data-dead={isDead ? "true" : "false"}
      aria-pressed={canSelect ? isTargetSelected : undefined}
      onClick={() => {
        if (canSelect) {
          onSelectTarget?.();
        } else {
          onInspect?.();
        }
      }}
      className={classes}
    >
      <div className="m-opp-card__header">
        <div className="m-opp-card__meta">
          {player.isSheriff && (
            <Badge variant="warning" shape="tag">
              {t("table.sheriffTag")}
            </Badge>
          )}
          {isGhost && (
            <Badge variant="info" shape="tag">
              {t("table.ghostTag")}
            </Badge>
          )}
          <span className="m-opp-card__name">{player.name}</span>
        </div>
        <span className="m-opp-card__hand">{player.handCount}c</span>
      </div>

      <div className="m-opp-card__body">
        <div
          className={`m-opp-card__chars${
            chars.length > 1 ? " m-opp-card__chars--dual" : ""
          }`}
          data-target-anchor="portrait"
        >
          {chars.map((char) => (
            <div key={char.id} className="m-opp-card__char-slot">
              <CharacterPortrait character={char} size="seat" />
            </div>
          ))}
        </div>

        <div className="m-opp-card__side">
          <BulletMeter
            currentHp={player.hp}
            maxHp={player.maxHp}
            size="small"
            orientation="vertical"
            showText={false}
          />
          {distance !== undefined && (
            <span
              className={`m-opp-card__dist ${
                isInRange
                  ? "m-opp-card__dist--in"
                  : "m-opp-card__dist--out"
              }`}
            >
              D{distance}
            </span>
          )}
        </div>
      </div>

      <div className="m-opp-card__chips">
        {visibleHasJail && (
          <span className="m-opp-card__chip m-opp-card__chip--jail">J</span>
        )}
        {visibleHasDynamite && (
          <span className="m-opp-card__chip m-opp-card__chip--dynamite">D</span>
        )}
        {equips.slice(0, 2).map((eq) => (
          <span key={eq.id} className="m-opp-card__chip m-opp-card__chip--eq">
            {eq.name}
          </span>
        ))}
        {equips.length > 2 && (
          <span className="m-opp-card__chip m-opp-card__chip--eq">
            +{equips.length - 2}
          </span>
        )}
        {greens.length > 0 && (
          <span className="m-opp-card__chip m-opp-card__chip--green">
            G{greens.length}
          </span>
        )}
      </div>
    </button>
  );
};
