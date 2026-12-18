import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import type {
  Card,
  Character,
  EquipmentSlot,
  GreenCard,
} from "@core/domain/types";
import { resolveCardTacticalTag } from "@core/domain/cardTags";
import {
  getFixedEquipmentSlots,
  getWeaponBadgeInfo,
} from "@core/domain/equipments";
import { useI18n } from "@core/i18n";
import {
  CardTooltipContent,
  CardView,
  CharacterPortrait,
  EquipmentSlotIcon,
} from "@shared-ui/primitives";
import { MobileCardPopover } from "../../../components/MobilePopover/MobileCardPopover";
import { MobileJudgementBadges } from "../../../components/MobileJudgementBadges/MobileJudgementBadges";
import "./MobileHandDock.scss";

const GREEN_GRID_COLUMNS = 3;
const HP_FLASH_MS = 420;

export interface MobileHandDockProps {
  hand: Card[];
  equipments: EquipmentSlot;
  greenCards: GreenCard[];
  characters: Character[];
  myHp: number;
  myMaxHp: number;
  myJudgements: { hasJail: boolean; hasDynamite: boolean };
  selectedCardId: string | null;
  selectedCardIds?: string[];
  discardCardIds?: string[];
  unplayableCardIds?: string[];
  concealedCardIds?: string[];
  concealedInPlayCardIds?: string[];
  selectedGreenCardId?: string | null;
  forcedPlayCardId?: string | null;
  isCurrentTurn?: boolean;
  isNearDeath?: boolean;
  isGhost?: boolean;
  isEliminated?: boolean;
  equipmentNegated?: boolean;
  isLocked?: boolean;
  onSelectCard: (card: Card) => void;
  onTriggerGreenCard: (card: GreenCard) => void;
}

export const MobileHandDock: React.FC<MobileHandDockProps> = ({
  hand,
  equipments,
  greenCards,
  characters,
  myHp,
  myMaxHp,
  myJudgements,
  selectedCardId,
  selectedCardIds,
  discardCardIds,
  unplayableCardIds,
  concealedCardIds,
  concealedInPlayCardIds,
  selectedGreenCardId,
  forcedPlayCardId,
  isCurrentTurn = false,
  isNearDeath = false,
  isGhost = false,
  isEliminated = false,
  equipmentNegated = false,
  isLocked = false,
  onSelectCard,
  onTriggerGreenCard,
}) => {
  const { t, tCard, tChar } = useI18n();
  const [hpFlash, setHpFlash] = useState<"loss" | "gain" | null>(null);
  const prevHpRef = useRef(myHp);
  const fanRef = useRef<HTMLDivElement | null>(null);
  const unplayableSet = new Set(unplayableCardIds || []);
  const visibleHand = concealedCardIds?.length
    ? hand.filter((c) => !concealedCardIds.includes(c.id))
    : hand;
  const handCount = visibleHand.length;
  const concealedSet = concealedInPlayCardIds?.length
    ? new Set(concealedInPlayCardIds)
    : undefined;
  const equipSlots = getFixedEquipmentSlots(equipments, concealedSet);
  const visibleGreens = concealedSet
    ? greenCards.filter(
        (g) => !concealedSet.has(g.card.id) && !concealedSet.has(g.id)
      )
    : greenCards;
  const greenSlotTotal =
    Math.ceil(visibleGreens.length / GREEN_GRID_COLUMNS) * GREEN_GRID_COLUMNS;
  const displayChars = characters.slice(0, 2);
  const handLocked = isLocked || isEliminated;

  // Short flash on HP change replaces the bullet meter feedback
  useEffect(() => {
    const prev = prevHpRef.current;
    prevHpRef.current = myHp;
    if (prev === myHp) return;
    const startId = window.setTimeout(
      () => setHpFlash(myHp < prev ? "loss" : "gain"),
      0
    );
    const endId = window.setTimeout(() => setHpFlash(null), HP_FLASH_MS);
    return () => {
      window.clearTimeout(startId);
      window.clearTimeout(endId);
    };
  }, [myHp]);

  useLayoutEffect(() => {
    const fanEl = fanRef.current;
    if (!fanEl) return;

    const updateOverlap = () => {
      if (handCount <= 1) {
        fanEl.style.setProperty("--m-hand-overlap", "0px");
        return;
      }
      const style = window.getComputedStyle(fanEl);
      const paddingX =
        (parseFloat(style.paddingLeft) || 0) +
        (parseFloat(style.paddingRight) || 0);
      const availableW = Math.max(0, fanEl.clientWidth - paddingX);
      const gap = parseFloat(style.columnGap || style.gap) || 4;
      const cardEl = fanEl.querySelector<HTMLElement>(".game-card");
      const cardW = cardEl
        ? cardEl.offsetWidth || cardEl.getBoundingClientRect().width
        : 76;
      const totalW = handCount * cardW + Math.max(0, handCount - 1) * gap;
      if (totalW <= availableW) {
        fanEl.style.setProperty("--m-hand-overlap", "0px");
        return;
      }
      // Last card fully visible; remaining width split evenly across the rest
      const step = Math.max(0, availableW - cardW) / (handCount - 1);
      const overlap = Math.floor((step - cardW - gap) * 100) / 100;
      fanEl.style.setProperty("--m-hand-overlap", `${overlap}px`);
    };

    updateOverlap();
    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(updateOverlap)
        : null;
    observer?.observe(fanEl);
    window.addEventListener("resize", updateOverlap);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", updateOverlap);
    };
  }, [handCount]);

  const identityTone = isEliminated
    ? " m-dock__identity--eliminated"
    : isNearDeath && !isGhost
    ? " m-dock__identity--near-death"
    : isCurrentTurn
    ? " m-dock__identity--active-turn"
    : isGhost
    ? " m-dock__identity--ghost"
    : "";

  return (
    <footer className="m-dock" aria-label="Player Console">
      <div
        className={`m-dock__greens-grid${
          greenSlotTotal === 0 ? " m-dock__greens-grid--empty" : ""
        }`}
        data-flight-anchor="my-green"
      >
        {Array.from({ length: greenSlotTotal }).map((_, idx) => {
          const green = visibleGreens[idx];
          if (!green) {
            return (
              <div
                key={`empty-green-${idx}`}
                className="m-dock__green-slot m-dock__green-slot--empty"
              />
            );
          }
          const loc = tCard(green.card);
          const isSelected = selectedGreenCardId === green.id;
          return (
            <MobileCardPopover
              key={green.id}
              touchMode="hold"
              content={
                <CardTooltipContent
                  tacticalTag={resolveCardTacticalTag(green.card)}
                  primaryDesc={loc.primary.desc || green.card.desc}
                  secondaryDesc={loc.secondary?.desc}
                />
              }
            >
              <button
                type="button"
                disabled={handLocked || green.isDelay}
                onClick={() => {
                  if (!handLocked && !green.isDelay) {
                    onTriggerGreenCard(green);
                  }
                }}
                className={[
                  "m-dock__green-slot",
                  green.isDelay
                    ? "m-dock__green-slot--delay"
                    : "m-dock__green-slot--ready",
                  isSelected ? "m-dock__green-slot--selected" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <span className="m-dock__green-name">
                  {loc.primary.name || green.card.name}
                </span>
              </button>
            </MobileCardPopover>
          );
        })}
      </div>

      <div className="m-dock__console">
        <div
          className={`m-dock__equip-grid${
            equipmentNegated ? " m-dock__equip-grid--negated" : ""
          }`}
          data-flight-anchor="my-equip"
        >
          {equipSlots.map((slot) => {
            if (!slot.card) {
              return (
                <div
                  key={slot.slotKey}
                  data-flight-anchor={`my-equip-${slot.slotKey}`}
                  className="m-dock__slot m-dock__slot--empty"
                >
                  <EquipmentSlotIcon
                    slotKey={slot.slotKey}
                    active={false}
                    size={13}
                  />
                </div>
              );
            }
            const loc = tCard(slot.card);
            const weaponInfo =
              slot.slotKey === "weapon" ? getWeaponBadgeInfo(slot.card) : null;
            return (
              <MobileCardPopover
                key={slot.slotKey}
                touchMode="hold"
                content={
                  <CardTooltipContent
                    tacticalTag={resolveCardTacticalTag(slot.card)}
                    primaryDesc={loc.primary.desc || slot.card.desc}
                    secondaryDesc={loc.secondary?.desc}
                  />
                }
              >
                <div
                  data-flight-anchor={`my-equip-${slot.slotKey}`}
                  className="m-dock__slot m-dock__slot--occupied"
                >
                  <EquipmentSlotIcon
                    slotKey={slot.slotKey}
                    active={true}
                    size={13}
                  />
                  {weaponInfo && (
                    <span className="m-dock__weapon-meta">
                      {weaponInfo.rangeText}
                      {weaponInfo.isUnlimited ? "∞" : ""}
                    </span>
                  )}
                </div>
              </MobileCardPopover>
            );
          })}
        </div>

        <div className="m-dock__hand" data-flight-anchor="my-hand">
          <div ref={fanRef} className="m-dock__fan">
            {visibleHand.map((card, idx) => {
              const isSelected =
                selectedCardId === card.id ||
                Boolean(selectedCardIds?.includes(card.id));
              const isDiscardCost = Boolean(discardCardIds?.includes(card.id));
              const isUnplayable = unplayableSet.has(card.id);
              const isForced = Boolean(
                forcedPlayCardId && forcedPlayCardId === card.id
              );
              const isLast = idx === visibleHand.length - 1;
              return (
                <div
                  key={card.id}
                  data-flight-anchor={isLast ? "my-hand-last" : undefined}
                  className={[
                    "m-dock__card-wrap",
                    isSelected || isDiscardCost
                      ? "m-dock__card-wrap--selected"
                      : "",
                    isForced ? "m-dock__card-wrap--forced" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <CardView
                    card={card}
                    isSelected={isSelected}
                    isDiscardCost={isDiscardCost}
                    isPlayable={!handLocked && !isUnplayable}
                    isDisabled={handLocked || isUnplayable}
                    onClick={() => {
                      if (!handLocked && !isUnplayable) {
                        onSelectCard(card);
                      }
                    }}
                  />
                </div>
              );
            })}
          </div>
        </div>

        <div
          className={`m-dock__identity${identityTone}`}
          data-flight-anchor="my-characters"
        >
          <div
            className={`m-dock__portraits${
              displayChars.length > 1 ? " m-dock__portraits--dual" : ""
            }`}
            data-target-origin="player"
          >
            {displayChars.map((ch, idx) => {
              const loc = tChar(ch);
              return (
                <MobileCardPopover
                  key={ch.id}
                  touchMode="hold"
                  className={`m-dock__portrait-slot m-dock__portrait-slot--${
                    idx === 0 ? "front" : "back"
                  }`}
                  title={loc.primary.name || ch.name}
                  content={
                    <CardTooltipContent
                      primaryDesc={loc.primary.desc || ch.desc}
                      secondaryDesc={loc.secondary?.desc}
                    />
                  }
                >
                  <CharacterPortrait character={ch} size="console" />
                </MobileCardPopover>
              );
            })}
            <MobileJudgementBadges
              hasJail={myJudgements.hasJail}
              hasDynamite={myJudgements.hasDynamite}
              size="console"
              flightAnchor="my-judgements"
            />
          </div>

          {isEliminated ? (
            <span className="m-dock__hp m-dock__hp--dead">
              {t("table.deadTag")}
            </span>
          ) : (
            <span
              role="img"
              aria-label={`${myHp} of ${myMaxHp} HP`}
              className={[
                "m-dock__hp",
                myHp <= 1 ? "m-dock__hp--critical" : "",
                hpFlash ? `m-dock__hp--flash-${hpFlash}` : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {myHp}/{myMaxHp}
            </span>
          )}
        </div>
      </div>
    </footer>
  );
};
