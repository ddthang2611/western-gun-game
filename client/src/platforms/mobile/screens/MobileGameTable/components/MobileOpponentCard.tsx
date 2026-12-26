import React from "react";
import type { Player } from "@core/domain/types";
import { resolveCardTacticalTag } from "@core/domain/cardTags";
import {
  getFixedEquipmentSlots,
  getWeaponBadgeInfo,
} from "@core/domain/equipments";
import { useI18n } from "@core/i18n";
import {
  Badge,
  CardTooltipContent,
  CharacterPortrait,
  EquipmentSlotIcon,
} from "@shared-ui/primitives";
import { MobileCardPopover } from "../../../components/MobilePopover/MobileCardPopover";
import { useTurnCountdown, type TurnTimerInfo } from "../useTurnCountdown";

const GREEN_SLOT_COUNT = 5;
const JAIL_TOOLTIP_CARD = { name: "JAIL", border: "blue" as const };
const DYNAMITE_TOOLTIP_CARD = { name: "DYNAMITE", border: "blue" as const };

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
  timerActive?: boolean;
  turnTimer?: TurnTimerInfo | null;
  stateSeq?: number;
  timerFrozen?: boolean;
  concealedInPlayCardIds?: string[];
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
  timerActive = false,
  turnTimer,
  stateSeq,
  timerFrozen = false,
  concealedInPlayCardIds,
  onSelectTarget,
  onOutOfRangeTap,
  onInspect,
}) => {
  const { t, tCard, tRole } = useI18n();
  const timerSeconds = useTurnCountdown(
    timerActive ? turnTimer : null,
    stateSeq,
    timerFrozen,
    timerFrozen
  );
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
  const jailCard =
    (player.judgements || []).find((j) => j.type === "JAIL")?.card ??
    JAIL_TOOLTIP_CARD;
  const dynamiteCard =
    (player.judgements || []).find((j) => j.type === "DYNAMITE")?.card ??
    DYNAMITE_TOOLTIP_CARD;
  const jailLoc = tCard(jailCard);
  const dynamiteLoc = tCard(dynamiteCard);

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
  const visibleGreens = greens.slice(0, GREEN_SLOT_COUNT);
  const overflowGreenCount = Math.max(0, greens.length - GREEN_SLOT_COUNT);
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
      onClick={handleCardClick}
      className={classes}
    >
      <div className="m-opp-card__header">
        <div className="m-opp-card__meta">
          {player.isSheriff && (
            <span
              className="m-opp-card__sheriff-tag"
              aria-label={t("table.sheriffTag", undefined, "SHERIFF")}
            >
              S
            </span>
          )}
          {isGhost && (
            <Badge variant="info" shape="tag" className="m-opp-card__role-tag">
              {t("table.ghostTag", undefined, "GHOST")}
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
            data-hp-anchor={player.id}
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
            {isDead && !isGhost && (
              <svg
                className="m-opp-card__dead-x"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <line x1="12" y1="12" x2="88" y2="88" />
                <line x1="88" y1="12" x2="12" y2="88" />
              </svg>
            )}
            {isGhost && (
              <span className="m-opp-card__ghost-layer" aria-hidden="true" />
            )}
            {timerActive && timerSeconds !== null && !isDead && (
              <span
                className={`m-opp-card__timer${
                  timerSeconds <= 5
                    ? " m-opp-card__timer--urgent"
                    : timerSeconds <= 10
                    ? " m-opp-card__timer--warn"
                    : ""
                }`}
              >
                {timerSeconds}s
              </span>
            )}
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
                  <EquipmentSlotIcon
                    slotKey={slot.slotKey}
                    active={filled}
                    size={10}
                  />
                  {weaponInfo && (
                    <span className="m-opp-card__weapon-meta">
                      {weaponInfo.rangeText}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="m-opp-card__right-col">
          <div className="m-opp-card__top-tags">
            {isDead && !isGhost ? (
              player.role && (
                <span
                  className={`m-opp-card__dead-role m-opp-card__dead-role--${player.role}`}
                  title={tRole(player.role)}
                >
                  {tRole(player.role)}
                </span>
              )
            ) : (
              distance !== undefined && (
                <span
                  className={`m-opp-card__dist ${
                    isInRange ? "m-opp-card__dist--in" : "m-opp-card__dist--out"
                  }`}
                >
                  D{distance}
                </span>
              )
            )}
            {visibleHasJail && (
              <MobileCardPopover
                touchMode="tap"
                stopPropagation
                className="m-opp-card__trap-popover"
                title={jailLoc.primary.name}
                content={
                  <CardTooltipContent
                    tacticalTag={resolveCardTacticalTag(jailCard)}
                    primaryDesc={jailLoc.primary.desc}
                    secondaryDesc={jailLoc.secondary?.desc}
                  />
                }
              >
                <span
                  className="m-opp-card__trap m-opp-card__trap--jail"
                  aria-label={t("table.jailTag", undefined, "JAIL")}
                >
                  J
                </span>
              </MobileCardPopover>
            )}
            {visibleHasDynamite && (
              <MobileCardPopover
                touchMode="tap"
                stopPropagation
                className="m-opp-card__trap-popover"
                title={dynamiteLoc.primary.name}
                content={
                  <CardTooltipContent
                    tacticalTag={resolveCardTacticalTag(dynamiteCard)}
                    primaryDesc={dynamiteLoc.primary.desc}
                    secondaryDesc={dynamiteLoc.secondary?.desc}
                  />
                }
              >
                <span
                  className="m-opp-card__trap m-opp-card__trap--dyn"
                  aria-label={t("table.dynamiteTag", undefined, "DYNAMITE")}
                >
                  D
                </span>
              </MobileCardPopover>
            )}
          </div>

          <div className="m-opp-card__green-stack">
            {Array.from({ length: GREEN_SLOT_COUNT }).map((_, idx) => {
              const green = visibleGreens[idx];
              if (!green) {
                return (
                  <div
                    key={idx}
                    className="m-opp-card__green-slot m-opp-card__green-slot--empty"
                  />
                );
              }
              return (
                <div
                  key={green.id}
                  className={`m-opp-card__green-slot ${
                    green.isDelay
                      ? "m-opp-card__green-slot--delay"
                      : "m-opp-card__green-slot--ready"
                  }`}
                >
                  {tCard(green.card).primary.name || green.card.name}
                </div>
              );
            })}
          </div>

          <div className="m-opp-card__green-more">
            {overflowGreenCount > 0 && (
              <span className="m-opp-card__more-pill">
                +{overflowGreenCount}
              </span>
            )}
          </div>
        </div>
      </div>
    </button>
  );
};
