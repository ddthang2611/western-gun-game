import React from "react";
import type { Player } from "@core/domain/types";
import {
  getFixedEquipmentSlots,
  getWeaponBadgeInfo,
} from "@core/domain/equipments";
import { useI18n } from "@core/i18n";
import {
  Badge,
  CharacterPortrait,
  EquipmentSlotIcon,
  SheriffBadgeIcon,
} from "@shared-ui/primitives";
import { MobileJudgementBadges } from "../../../components/MobileJudgementBadges/MobileJudgementBadges";

const GREEN_DOT_LIMIT = 6;

const HandCardMiniIcon: React.FC = () => (
  <svg
    width="10"
    height="10"
    viewBox="0 0 16 16"
    fill="none"
    aria-hidden="true"
    className="m-opp-card__hand-icon"
  >
    <rect
      x="2"
      y="3.5"
      width="7.5"
      height="10.5"
      rx="1.2"
      transform="rotate(-10 2 3.5)"
      fill="rgba(229, 231, 235, 0.35)"
      stroke="currentColor"
      strokeWidth="1.2"
    />
    <rect
      x="6"
      y="2"
      width="7.5"
      height="10.5"
      rx="1.2"
      fill="rgba(245, 238, 223, 0.9)"
      stroke="currentColor"
      strokeWidth="1.2"
    />
  </svg>
);

export interface MobileOpponentCardProps {
  player: Player;
  isCurrentTurn?: boolean;
  isNearDeath?: boolean;
  equipmentNegated?: boolean;
  isTargetSelected?: boolean;
  isTargetable?: boolean;
  isInRange?: boolean;
  isSpotlight?: boolean;
  isSpotlightDimmed?: boolean;
  distance?: number;
  concealedInPlayCardIds?: string[];
  timerNode?: React.ReactNode;
  onSelectTarget?: () => void;
  onOutOfRangeTap?: () => void;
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
  isSpotlight = false,
  isSpotlightDimmed = false,
  distance,
  concealedInPlayCardIds,
  timerNode,
  onSelectTarget,
  onOutOfRangeTap,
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
  const isOutOfRangeTarget = !isDead && !isGhost && isTargetable && !isInRange;

  const equipSlots = getFixedEquipmentSlots(player.equipments, concealedSet);
  const greens = (player.greenCards || []).filter(
    (g) => !concealedSet?.has(g.card.id) && !concealedSet?.has(g.id)
  );
  const greenDots = greens.slice(0, GREEN_DOT_LIMIT);
  const readyGreenCount = greens.filter((g) => !g.isDelay).length;
  const chars = player.characters.slice(0, 2);
  const showDistance = distance !== undefined && !isDead && distance < 99;

  const seatLabel = [
    player.name,
    player.isSheriff ? t("table.sheriffTag") : null,
    isGhost ? t("table.ghostTag") : null,
    isDead
      ? t("table.deadTag")
      : t("mobile.seatHp", { hp: player.hp, maxHp: player.maxHp }),
    showDistance ? t("mobile.seatDistance", { dist: distance }) : null,
  ]
    .filter(Boolean)
    .join(", ");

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
    isSpotlight ? "m-opp-card--spotlight" : "",
    isSpotlightDimmed ? "m-opp-card--spotlight-dim" : "",
    isDead
      ? "m-opp-card--dead"
      : isOutOfRangeTarget
      ? "m-opp-card--out-of-range"
      : "",
  ]
    .filter(Boolean)
    .join(" ");

  const handleCardClick = () => {
    if (canSelect) {
      onSelectTarget?.();
    } else if (isOutOfRangeTarget) {
      onOutOfRangeTap?.();
    } else {
      onInspect?.();
    }
  };

  return (
    <button
      type="button"
      id={`seat-${player.id}`}
      data-flight-anchor={`seat-${player.id}`}
      data-dead={isDead ? "true" : "false"}
      aria-pressed={canSelect ? isTargetSelected : undefined}
      aria-label={seatLabel}
      onClick={handleCardClick}
      className={classes}
    >
      <div className="m-opp-card__header">
        <div className="m-opp-card__meta">
          {player.isSheriff && (
            <SheriffBadgeIcon
              size={13}
              role="img"
              aria-label={t("table.sheriffTag")}
              className="m-opp-card__sheriff-icon"
            />
          )}
          {isGhost && (
            <Badge variant="info" shape="tag" className="m-opp-card__role-tag">
              {t("table.ghostTag")}
            </Badge>
          )}
          <span className="m-opp-card__name">{player.name}</span>
        </div>
        <div className="m-opp-card__stats">
          <span className="m-opp-card__hand">
            <HandCardMiniIcon />
            <span>{player.handCount}</span>
          </span>
          <span
            className={`m-opp-card__hp${
              isNearDeathActive ? " m-opp-card__hp--critical" : ""
            }`}
          >
            {player.hp}/{player.maxHp}
          </span>
        </div>
      </div>

      <div className="m-opp-card__body">
        <div className="m-opp-card__left-col">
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
            <MobileJudgementBadges
              hasJail={Boolean(visibleHasJail)}
              hasDynamite={Boolean(visibleHasDynamite)}
              size="seat"
            />
            {timerNode && <span className="m-opp-card__timer">{timerNode}</span>}
          </div>

          <div className="m-opp-card__equip-grid">
            {equipSlots.map((slot) => {
              const filled = Boolean(slot.card);
              const weaponInfo =
                slot.slotKey === "weapon"
                  ? getWeaponBadgeInfo(slot.card)
                  : null;
              return (
                <div
                  key={slot.slotKey}
                  className={`m-opp-card__equip-slot${
                    filled
                      ? " m-opp-card__equip-slot--filled"
                      : " m-opp-card__equip-slot--empty"
                  }`}
                >
                  {!weaponInfo && (
                    <EquipmentSlotIcon
                      slotKey={slot.slotKey}
                      active={filled}
                      size={10}
                    />
                  )}
                  {weaponInfo && (
                    <span className="m-opp-card__weapon-meta">
                      {weaponInfo.rangeText}
                      {weaponInfo.isUnlimited ? "∞" : ""}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="m-opp-card__right-col">
          <div className="m-opp-card__top-tags">
            {showDistance && (
              <span
                className={`m-opp-card__dist ${
                  isInRange ? "m-opp-card__dist--in" : "m-opp-card__dist--out"
                }`}
              >
                D{distance}
              </span>
            )}
          </div>

          {greens.length > 0 && (
            <div
              className="m-opp-card__greens"
              role="img"
              aria-label={t("mobile.greenCountLabel", {
                ready: readyGreenCount,
                total: greens.length,
              })}
            >
              <span className="m-opp-card__green-dots">
                {greenDots.map((g) => (
                  <span
                    key={g.id}
                    className={`m-opp-card__green-dot ${
                      g.isDelay
                        ? "m-opp-card__green-dot--delay"
                        : "m-opp-card__green-dot--ready"
                    }`}
                  />
                ))}
              </span>
              <span className="m-opp-card__green-count">{greens.length}</span>
            </div>
          )}
        </div>
      </div>
    </button>
  );
};
