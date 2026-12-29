import React, { useEffect, useMemo, useRef, useState } from "react";
import type { Player } from "@core/domain/types";
import { resolveCardTacticalTag } from "@core/domain/cardTags";
import {
  getExtraEquipments,
  getFixedEquipmentSlots,
  getWeaponBadgeInfo,
  normalizeEquipmentName,
} from "@core/domain/equipments";
import { useI18n } from "@core/i18n";
import {
  Badge,
  BulletMeter,
  CardTooltipContent,
  CharacterPortrait,
  CharacterStatusOverlay,
  EquipmentSlotIcon,
} from "@shared-ui/primitives";
import { DesktopPopover } from "@desktop/components/DesktopPopover/DesktopPopover";
import { OpponentJudgementBadges } from "./OpponentJudgementBadges";
import "./OpponentSeat.scss";

export interface OpponentSeatProps {
  player: Player;
  isCurrentTurn?: boolean;
  isNearDeath?: boolean;
  equipmentNegated?: boolean;
  isTargetSelected?: boolean;
  isTargetable?: boolean;
  isInRange?: boolean;
  isSpotlight?: boolean;
  isSpotlightDimmed?: boolean;
  isResponding?: boolean;
  distance?: number;
  myDistanceModKey?: string;
  concealedInPlayCardIds?: string[];
  onSelectTarget?: () => void;
  onOutOfRangeTap?: () => void;
}

export const OpponentSeat: React.FC<OpponentSeatProps> = ({
  player,
  isCurrentTurn = false,
  isNearDeath = false,
  equipmentNegated = false,
  isTargetSelected = false,
  isTargetable = false,
  isInRange = true,
  isSpotlight = false,
  isSpotlightDimmed = false,
  isResponding = false,
  distance,
  myDistanceModKey = "",
  concealedInPlayCardIds,
  onSelectTarget,
  onOutOfRangeTap,
}) => {
  const { t, tCard, tChar, tRole } = useI18n();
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

  const distanceEquipSig = useMemo(() => {
    const hideouts = getExtraEquipments(player.equipments)
      .filter((c) => normalizeEquipmentName(c.name) === "HIDEOUT")
      .map((c) => c.id)
      .sort()
      .join(",");
    return `${myDistanceModKey}|${player.equipments?.horseDef?.id || ""}|${hideouts}`;
  }, [myDistanceModKey, player.equipments]);

  const prevDistRef = useRef<{ dist?: number; sig: string }>({
    dist: distance,
    sig: distanceEquipSig,
  });
  const [distDelta, setDistDelta] = useState<{
    value: number;
    key: number;
  } | null>(null);

  useEffect(() => {
    const prev = prevDistRef.current;
    prevDistRef.current = { dist: distance, sig: distanceEquipSig };
    if (
      isDead ||
      distance === undefined ||
      prev.dist === undefined ||
      distance >= 99 ||
      prev.dist >= 99 ||
      prev.sig === distanceEquipSig
    ) {
      return;
    }
    const delta = distance - prev.dist;
    if (delta === 0) return;
    const seq = Date.now();
    const showTimer = window.setTimeout(() => {
      setDistDelta({ value: delta, key: seq });
    }, 0);
    const clearTimer = window.setTimeout(() => {
      setDistDelta((curr) => (curr?.key === seq ? null : curr));
    }, 1500);
    return () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(clearTimer);
    };
  }, [distance, distanceEquipSig, isDead]);

  const seatClasses = [
    "opponent-seat",
    isGhost ? "opponent-seat--ghost" : "",
    equipmentNegated ? "opponent-seat--equip-negated" : "",
    isNearDeathActive
      ? "opponent-seat--near-death"
      : isCurrentTurn && !isDead
      ? "opponent-seat--active-turn"
      : "",
    isTargetSelected ? "opponent-seat--selected" : "",
    canSelect ? "opponent-seat--targetable" : "",
    isSpotlight ? "opponent-seat--spotlight" : "",
    isResponding ? "opponent-seat--responding" : "",
    isSpotlightDimmed ? "opponent-seat--spotlight-dim" : "",
    isDead
      ? "opponent-seat--dead"
      : isDimmed
      ? "opponent-seat--out-of-range"
      : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      id={`seat-${player.id}`}
      data-flight-anchor={`seat-${player.id}`}
      data-dead={isDead ? "true" : "false"}
      data-char-count={Math.min(Math.max(player.characters.length, 1), 2)}
      role={canSelect ? "button" : undefined}
      tabIndex={canSelect ? 0 : undefined}
      aria-pressed={canSelect ? isTargetSelected : undefined}
      aria-label={canSelect ? `Target ${player.name}` : undefined}
      onClick={
        canSelect
          ? onSelectTarget
          : isDimmed
          ? onOutOfRangeTap
          : undefined
      }
      onKeyDown={
        canSelect
          ? (e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onSelectTarget?.();
              } else if (e.key === " ") {
                e.preventDefault();
              }
            }
          : undefined
      }
      onKeyUp={
        canSelect
          ? (e) => {
              if (e.key === " ") {
                onSelectTarget?.();
              }
            }
          : undefined
      }
      className={seatClasses}
    >
      <OpponentJudgementBadges
        hasJail={visibleHasJail}
        hasDynamite={visibleHasDynamite}
      />

      <div
        className="opponent-seat__hand-count"
        aria-label={t("common.cardsCount", { count: player.handCount })}
        title={t("common.cardsCount", { count: player.handCount })}
      >
        <span className="opponent-seat__hand-fan" aria-hidden="true">
          <span className="opponent-seat__mini-card opponent-seat__mini-card--left" />
          <span className="opponent-seat__mini-card opponent-seat__mini-card--center" />
          <span className="opponent-seat__mini-card opponent-seat__mini-card--right" />
        </span>
        <span className="opponent-seat__hand-num">{player.handCount}</span>
      </div>

      <div className="opponent-seat__header">
        <div className="opponent-seat__player-meta">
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
          <span className="opponent-seat__player-name">{player.name}</span>
        </div>
      </div>

      <div className="opponent-seat__content">
        <div className="opponent-seat__main-col">
          <div className="opponent-seat__body">
            <div
              className="opponent-seat__character-columns"
              data-target-anchor="portrait"
            >
              {player.characters.slice(0, 2).map((character) => {
                const charLoc = tChar(character);
                return (
                  <DesktopPopover
                    key={character.id}
                    content={
                      <CardTooltipContent
                        primaryDesc={charLoc.primary.desc}
                        secondaryDesc={charLoc.secondary?.desc}
                      />
                    }
                  >
                    <div className="opponent-seat__character-slot">
                      <CharacterPortrait character={character} size="seat" />
                    </div>
                  </DesktopPopover>
                );
              })}
              <CharacterStatusOverlay
                isDead={isDead}
                isGhost={isGhost}
                deadXClassName="opponent-seat__dead-x"
                ghostClassName="opponent-seat__ghost-layer"
                deadRoleLabel={player.role ? tRole(player.role) : undefined}
                deadRoleClassName={
                  player.role
                    ? `opponent-seat__dead-role opponent-seat__dead-role--${player.role}`
                    : undefined
                }
              />
            </div>

            <div className="opponent-seat__side-meta">
              <div
                className="opponent-seat__hp-anchor"
                data-hp-anchor={player.id}
              >
                <BulletMeter
                  currentHp={player.hp}
                  maxHp={player.maxHp}
                  size="small"
                  orientation="vertical"
                  showText={false}
                />
              </div>
              {!(isDead && !isGhost) && distance !== undefined && (
                <span className="opponent-seat__distance-wrap">
                  <span
                    className={`opponent-seat__distance ${
                      isInRange
                        ? "opponent-seat__distance--in-range"
                        : "opponent-seat__distance--out-of-range"
                    }`}
                    title={
                      distance >= 99
                        ? undefined
                        : t("table.distanceLabel", { dist: distance })
                    }
                  >
                    {distance >= 99 ? "D" : `D${distance}`}
                  </span>
                  {distDelta && (
                    <span
                      key={distDelta.key}
                      className={`opponent-seat__distance-delta ${
                        distDelta.value > 0
                          ? "opponent-seat__distance-delta--up"
                          : "opponent-seat__distance-delta--down"
                      }`}
                    >
                      {distDelta.value > 0
                        ? `+${distDelta.value}`
                        : distDelta.value}
                    </span>
                  )}
                </span>
              )}
            </div>
          </div>

          {(() => {
            const equipSlots = getFixedEquipmentSlots(
              player.equipments,
              concealedSet
            );

            return (
              <div
                className="opponent-seat__equip-rows"
                data-flight-anchor={`opp-equip-${player.id}`}
              >
                {equipSlots.map((slot) => {
                  const anchor = `opp-equip-${player.id}-${slot.slotKey}`;
                  if (!slot.card) {
                    return (
                      <div
                        key={slot.slotKey}
                        data-flight-anchor={anchor}
                        className="opponent-seat__equip-row"
                        aria-hidden="true"
                      >
                        <EquipmentSlotIcon
                          slotKey={slot.slotKey}
                          active={false}
                          size={13}
                          className="opponent-seat__equip-placeholder-icon"
                        />
                      </div>
                    );
                  }

                  const cardLoc = tCard(slot.card);
                  const weaponInfo =
                    slot.slotKey === "weapon"
                      ? getWeaponBadgeInfo(slot.card)
                      : null;
                  return (
                    <DesktopPopover
                      key={slot.slotKey}
                      content={
                        <CardTooltipContent
                          tacticalTag={resolveCardTacticalTag(slot.card)}
                          primaryDesc={cardLoc.primary.desc || slot.card.desc}
                          secondaryDesc={cardLoc.secondary?.desc}
                        />
                      }
                      delayMs={150}
                    >
                      <div
                        data-flight-anchor={anchor}
                        className="opponent-seat__equip-row opponent-seat__equip-row--occupied"
                      >
                        <span className="opponent-seat__equip-name">
                          {cardLoc.primary.name || slot.card.name}
                        </span>
                        {weaponInfo && (
                          <span className="opponent-seat__weapon-range">
                            {weaponInfo.rangeText}
                          </span>
                        )}
                      </div>
                    </DesktopPopover>
                  );
                })}
              </div>
            );
          })()}
        </div>

        {(() => {
          const greens = concealedSet
            ? (player.greenCards || []).filter(
                (g) => !concealedSet.has(g.card.id) && !concealedSet.has(g.id)
              )
            : player.greenCards || [];
          const greenSlots = Array.from({
            length: Math.max(6, greens.length),
          }).map((_, idx) => greens[idx]);

          return (
            <div
              className="opponent-seat__green-pane"
              data-flight-anchor={`opp-green-${player.id}`}
              aria-label="Green cards in play"
            >
              <div className="opponent-seat__green-list">
                {greenSlots.map((gCard, idx) => {
                  if (!gCard) {
                    return (
                      <div
                        key={`grn_empty_${idx}`}
                        className="opponent-seat__equip-row"
                        aria-hidden="true"
                      />
                    );
                  }

                  const gLoc = tCard(gCard.card);
                  return (
                    <DesktopPopover
                      key={gCard.id || `grn_${idx}`}
                      content={
                        <CardTooltipContent
                          tacticalTag={resolveCardTacticalTag(gCard.card)}
                          primaryDesc={gLoc.primary.desc || gCard.card.desc}
                          secondaryDesc={gLoc.secondary?.desc}
                        />
                      }
                      delayMs={150}
                    >
                      <div
                        className={`opponent-seat__equip-row ${
                          gCard.isDelay
                            ? "opponent-seat__equip-row--green-delay"
                            : "opponent-seat__equip-row--green-ready"
                        }`}
                      >
                        <span className="opponent-seat__equip-name">
                          {gLoc.primary.name || gCard.card.name}
                        </span>
                      </div>
                    </DesktopPopover>
                  );
                })}
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
};
