import React, { useEffect, useMemo, useRef, useState } from "react";
import type { Player } from "../../../types/game";
import { CardTooltipContent, useI18n } from "../../../i18n";
import { resolveCardTacticalTag } from "../../../utils/cardTags";
import {
  getExtraEquipments,
  getFixedEquipmentSlots,
  normalizeEquipmentName,
} from "../../../utils/equipments";
import { BulletMeter } from "../BulletMeter/BulletMeter";
import { CharacterPortrait } from "../CharacterPortrait/CharacterPortrait";
import { DebouncedPopover } from "../../ui/DebouncedPopover/DebouncedPopover";
import { Badge } from "../../ui/Badge/Badge";
import { EquipmentSlotIcon } from "../../ui/icons/Icons";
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
  distance?: number;
  myDistanceModKey?: string;
  concealedInPlayCardIds?: string[];
  onSelectTarget?: () => void;
}

export const OpponentSeat: React.FC<OpponentSeatProps> = ({
  player,
  isCurrentTurn = false,
  isNearDeath = false,
  equipmentNegated = false,
  isTargetSelected = false,
  isTargetable = false,
  isInRange = true,
  distance,
  myDistanceModKey = "",
  concealedInPlayCardIds,
  onSelectTarget,
}) => {
  const { t, tCard, tChar } = useI18n();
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
  const isNearDeathActive = !isDead && !isGhost && (isNearDeath || player.hp <= 0);
  const canSelect = !isDead && isTargetable && isInRange;
  const isDimmed = !isDead && !isNearDeathActive && !isGhost && isTargetable && !isInRange;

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
  const [distDelta, setDistDelta] = useState<{ value: number; key: number } | null>(null);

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
    isDead ? "opponent-seat--dead" : isDimmed ? "opponent-seat--out-of-range" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      id={`seat-${player.id}`}
      role={canSelect ? "button" : undefined}
      tabIndex={canSelect ? 0 : undefined}
      aria-pressed={canSelect ? isTargetSelected : undefined}
      aria-label={canSelect ? `Target ${player.name}` : undefined}
      onClick={canSelect ? onSelectTarget : undefined}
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

      <div className="opponent-seat__main-pane">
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

        {/* Header: sheriff badge and player name */}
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

        {/* Character portraits, names, and vertical HP */}
        <div className="opponent-seat__body">
          <div className="opponent-seat__character-columns">
            {player.characters.slice(0, 2).map((character) => {
              const charLoc = tChar(character);
              return (
                <DebouncedPopover
                  key={character.id}
                  content={
                    <CardTooltipContent
                      primaryDesc={charLoc.primary.desc}
                      secondaryDesc={charLoc.secondary?.desc}
                    />
                  }
                  touchMode={canSelect ? "hold" : "tap"}
                >
                  <div className="opponent-seat__character-slot">
                    <CharacterPortrait character={character} size="seat" />
                  </div>
                </DebouncedPopover>
              );
            })}
          </div>

          <div className="opponent-seat__side-meta">
            <BulletMeter
              currentHp={player.hp}
              maxHp={player.maxHp}
              size="small"
              orientation="vertical"
              showText={false}
            />
            {distance !== undefined && (
              <span className="opponent-seat__distance-wrap">
                <span
                  className={`opponent-seat__distance ${
                    isInRange
                      ? "opponent-seat__distance--in-range"
                      : "opponent-seat__distance--out-of-range"
                  }`}
                  title={t("table.distanceLabel", { dist: distance })}
                >
                  D{distance}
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
                    {distDelta.value > 0 ? `+${distDelta.value}` : distDelta.value}
                  </span>
                )}
              </span>
            )}
          </div>
        </div>

        {/* Fixed 2x3 equipment grid: 1 Weapon, 2 Barrel, 3 Mustang, 4 Scope, 5 Hideout, 6 Binocular */}
        {(() => {
          const equipSlots = getFixedEquipmentSlots(player.equipments, concealedSet);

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
                        size={14}
                        className="opponent-seat__equip-placeholder-icon"
                      />
                    </div>
                  );
                }

                const cardLoc = tCard(slot.card);
                return (
                  <DebouncedPopover
                    key={slot.slotKey}
                    content={
                      <CardTooltipContent
                        tacticalTag={resolveCardTacticalTag(slot.card)}
                        primaryDesc={cardLoc.primary.desc || slot.card.desc}
                        secondaryDesc={cardLoc.secondary?.desc}
                      />
                    }
                    delayMs={250}
                    touchMode={canSelect ? "hold" : "tap"}
                  >
                    <div
                      data-flight-anchor={anchor}
                      className="opponent-seat__equip-row opponent-seat__equip-row--occupied"
                    >
                      <span className="opponent-seat__equip-name">{slot.card.name}</span>
                    </div>
                  </DebouncedPopover>
                );
              })}
            </div>
          );
        })()}
      </div>

      {/* Right pane: Scrollable Green Cards */}
      {(() => {
        const greens = concealedSet
          ? (player.greenCards || []).filter(
              (g) => !concealedSet.has(g.card.id) && !concealedSet.has(g.id)
            )
          : player.greenCards || [];
        const greenSlots = Array.from({ length: Math.max(6, greens.length) }).map(
          (_, idx) => greens[idx]
        );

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
                  <DebouncedPopover
                    key={gCard.id || `grn_${idx}`}
                    content={
                      <CardTooltipContent
                        tacticalTag={resolveCardTacticalTag(gCard.card)}
                        primaryDesc={gLoc.primary.desc || gCard.card.desc}
                        secondaryDesc={gLoc.secondary?.desc}
                      />
                    }
                    delayMs={250}
                    touchMode={canSelect ? "hold" : "tap"}
                  >
                    <div
                      className={`opponent-seat__equip-row ${
                        gCard.isDelay
                          ? "opponent-seat__equip-row--green-delay"
                          : "opponent-seat__equip-row--green-ready"
                      }`}
                    >
                      <span className="opponent-seat__equip-name">{gCard.card.name}</span>
                    </div>
                  </DebouncedPopover>
                );
              })}
            </div>
          </div>
        );
      })()}
    </div>
  );
};
