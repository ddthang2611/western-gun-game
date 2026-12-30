import React, { useLayoutEffect, useRef } from "react";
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
  Badge,
  CardTooltipContent,
  CardView,
  CharacterPortrait,
  CharacterStatusOverlay,
  EquipmentSlotIcon,
} from "@shared-ui/primitives";
import { MobileCardPopover } from "../../../components/MobilePopover/MobileCardPopover";
import "./MobileHandDock.scss";

const MIN_GREEN_GRID_SLOTS = 4;
const JAIL_TOOLTIP_CARD = { name: "JAIL", border: "blue" as const };
const DYNAMITE_TOOLTIP_CARD = { name: "DYNAMITE", border: "blue" as const };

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
  equipmentNegated?: boolean;
  isLocked?: boolean;
  canSelectSelf?: boolean;
  onSelectSelf?: () => void;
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
  equipmentNegated = false,
  isLocked = false,
  canSelectSelf = false,
  onSelectSelf,
  onSelectCard,
  onTriggerGreenCard,
}) => {
  const { t, tCard, tChar } = useI18n();
  const handRef = useRef<HTMLDivElement | null>(null);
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
  const greenSlotTotal = Math.max(MIN_GREEN_GRID_SLOTS, visibleGreens.length);
  const isGreenScrollable = visibleGreens.length > MIN_GREEN_GRID_SLOTS;
  const jailLoc = tCard(JAIL_TOOLTIP_CARD);
  const dynamiteLoc = tCard(DYNAMITE_TOOLTIP_CARD);
  const primaryChar = characters[0];
  const primaryCharLoc = primaryChar ? tChar(primaryChar) : null;
  const isCardActive = (cardId: string) =>
    selectedCardId === cardId ||
    Boolean(selectedCardIds?.includes(cardId)) ||
    Boolean(discardCardIds?.includes(cardId));

  useLayoutEffect(() => {
    const handEl = handRef.current;
    const fanEl = fanRef.current;
    if (!handEl || !fanEl) return;

    const updateOverlap = () => {
      const handW = handEl.clientWidth;
      if (handW <= 0) return;

      const nudgePx = handW >= 180 ? 8 : 5;
      const safePadX = nudgePx + 2;
      fanEl.style.setProperty("--m-hand-nudge", `${nudgePx}px`);
      fanEl.style.setProperty("--m-hand-safe-x", `${safePadX}px`);

      if (handCount <= 1) {
        fanEl.style.setProperty("--m-hand-overlap", "0px");
        return;
      }
      const fanStyle = window.getComputedStyle(fanEl);
      const availableW = Math.max(0, handW - safePadX * 2);
      const gap = parseFloat(fanStyle.columnGap || fanStyle.gap) || 4;
      const cardEl = fanEl.querySelector<HTMLElement>(".game-card");
      const cardW = cardEl
        ? cardEl.offsetWidth || cardEl.getBoundingClientRect().width
        : 76;
      const totalW = handCount * cardW + (handCount - 1) * gap;
      if (totalW <= availableW) {
        fanEl.style.setProperty("--m-hand-overlap", "0px");
        return;
      }
      // Fit all cards inside safe frame
      const step = (availableW - cardW) / (handCount - 1);
      const rawOverlap = Math.floor((step - cardW - gap) * 100) / 100;
      const minOverlap = -(cardW + gap - 12);
      const overlap = Math.min(0, Math.max(minOverlap, rawOverlap));
      fanEl.style.setProperty("--m-hand-overlap", `${overlap}px`);
    };

    updateOverlap();
    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(updateOverlap)
        : null;
    observer?.observe(handEl);
    window.addEventListener("resize", updateOverlap);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", updateOverlap);
    };
  }, [handCount]);

  const identityTone = isNearDeath && !isGhost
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
          isGreenScrollable ? " m-dock__greens-grid--scrollable" : ""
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
              touchMode={green.isDelay ? "tap" : "hold"}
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
                disabled={isLocked || green.isDelay}
                onClick={() => {
                  if (!isLocked && !green.isDelay) {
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
                    size={14}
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
                touchMode="tap"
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
                    size={14}
                  />
                  {weaponInfo && (
                    <span className="m-dock__weapon-meta">
                      {weaponInfo.rangeText}
                    </span>
                  )}
                </div>
              </MobileCardPopover>
            );
          })}
        </div>

        <div
          ref={handRef}
          className="m-dock__hand"
          data-flight-anchor="my-hand"
        >
          <div ref={fanRef} className="m-dock__fan">
            {visibleHand.map((card, idx) => {
              const isSelected =
                selectedCardId === card.id ||
                Boolean(selectedCardIds?.includes(card.id));
              const isDiscardCost = Boolean(discardCardIds?.includes(card.id));
              const isActive = isSelected || isDiscardCost;
              const prevActive = idx > 0 && isCardActive(visibleHand[idx - 1].id);
              const nextActive =
                idx < visibleHand.length - 1 &&
                isCardActive(visibleHand[idx + 1].id);
              const nudgeClass =
                !isActive && nextActive && !prevActive
                  ? "m-dock__card-wrap--nudge-left"
                  : !isActive && prevActive && !nextActive
                  ? "m-dock__card-wrap--nudge-right"
                  : "";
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
                    isActive ? "m-dock__card-wrap--selected" : "",
                    nudgeClass,
                    isForced ? "m-dock__card-wrap--forced" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <CardView
                    card={card}
                    isSelected={isSelected}
                    isDiscardCost={isDiscardCost}
                    isPlayable={!isLocked && !isUnplayable}
                    isDisabled={isLocked || isUnplayable}
                    onClick={() => {
                      if (!isLocked && !isUnplayable) {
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
            className="m-dock__judgements"
            data-flight-anchor="my-judgements"
          >
            {myJudgements.hasJail && (
              <div
                className="m-dock__judgement-item"
                aria-label={t("table.jailTag", undefined, "JAIL")}
              >
                <MobileCardPopover
                  touchMode="tap"
                  stopPropagation
                  title={jailLoc.primary.name}
                  content={
                    <CardTooltipContent
                      tacticalTag={resolveCardTacticalTag(JAIL_TOOLTIP_CARD)}
                      primaryDesc={jailLoc.primary.desc}
                      secondaryDesc={jailLoc.secondary?.desc}
                    />
                  }
                >
                  <Badge variant="info" shape="diamond">
                    J
                  </Badge>
                </MobileCardPopover>
              </div>
            )}
            {myJudgements.hasDynamite && (
              <div
                className="m-dock__judgement-item"
                aria-label={t("table.dynamiteTag", undefined, "DYNAMITE")}
              >
                <MobileCardPopover
                  touchMode="tap"
                  stopPropagation
                  title={dynamiteLoc.primary.name}
                  content={
                    <CardTooltipContent
                      tacticalTag={resolveCardTacticalTag(DYNAMITE_TOOLTIP_CARD)}
                      primaryDesc={dynamiteLoc.primary.desc}
                      secondaryDesc={dynamiteLoc.secondary?.desc}
                    />
                  }
                >
                  <Badge variant="danger" shape="diamond">
                    D
                  </Badge>
                </MobileCardPopover>
              </div>
            )}
          </div>

          {primaryChar && (
            <div
              className="m-dock__portrait"
              data-target-origin="player"
              role={canSelectSelf ? "button" : undefined}
              tabIndex={canSelectSelf ? 0 : undefined}
              style={canSelectSelf ? { cursor: "pointer" } : undefined}
              onClick={canSelectSelf ? onSelectSelf : undefined}
              onKeyDown={
                canSelectSelf
                  ? (e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSelectSelf?.();
                      }
                    }
                  : undefined
              }
            >
              <MobileCardPopover
                touchMode="tap"
                title={primaryCharLoc?.primary.name || primaryChar.name}
                content={
                  <CardTooltipContent
                    primaryDesc={
                      primaryCharLoc?.primary.desc || primaryChar.desc
                    }
                    secondaryDesc={primaryCharLoc?.secondary?.desc}
                  />
                }
              >
                <div className="m-dock__portrait-slot">
                  <CharacterPortrait character={primaryChar} size="console" />
                  <CharacterStatusOverlay
                    isDead={!isNearDeath && myHp <= 0}
                    isGhost={isGhost}
                    deadXClassName="m-dock__dead-x"
                    ghostClassName="m-dock__ghost-layer"
                  />
                </div>
              </MobileCardPopover>
            </div>
          )}

          <div className="m-dock__hp" data-hp-anchor="self">
            {myHp}/{myMaxHp}
          </div>
        </div>
      </div>
    </footer>
  );
};
