import React, { useLayoutEffect, useRef } from "react";
import type { Card, EquipmentSlot, GreenCard } from "@core/domain/types";
import { resolveCardTacticalTag } from "@core/domain/cardTags";
import { getFixedEquipmentSlots } from "@core/domain/equipments";
import { useI18n } from "@core/i18n";
import {
  CardTooltipContent,
  CardView,
  EquipmentSlotIcon,
} from "@shared-ui/primitives";
import { MobileCardPopover } from "../../../components/MobilePopover/MobileCardPopover";
import "./MobileHandDock.scss";

export type MobileDockTab = "hand" | "board";

export interface MobileHandDockProps {
  activeTab: MobileDockTab;
  onChangeTab: (tab: MobileDockTab) => void;
  showSimultaneousBoard?: boolean;
  hand: Card[];
  equipments: EquipmentSlot;
  greenCards: GreenCard[];
  selectedCardId: string | null;
  selectedCardIds?: string[];
  discardCardIds?: string[];
  concealedCardIds?: string[];
  concealedInPlayCardIds?: string[];
  selectedGreenCardId?: string | null;
  forcedPlayCardId?: string | null;
  equipmentNegated?: boolean;
  isLocked?: boolean;
  onSelectCard: (card: Card) => void;
  onTriggerGreenCard: (card: GreenCard) => void;
}

export const MobileHandDock: React.FC<MobileHandDockProps> = ({
  activeTab,
  onChangeTab,
  showSimultaneousBoard = false,
  hand,
  equipments,
  greenCards,
  selectedCardId,
  selectedCardIds,
  discardCardIds,
  concealedCardIds,
  concealedInPlayCardIds,
  selectedGreenCardId,
  forcedPlayCardId,
  equipmentNegated = false,
  isLocked = false,
  onSelectCard,
  onTriggerGreenCard,
}) => {
  const { t, tCard } = useI18n();
  const fanRef = useRef<HTMLDivElement | null>(null);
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
  const installedCount =
    equipSlots.filter((s) => Boolean(s.card)).length + visibleGreens.length;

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
      const gap = parseFloat(style.columnGap || style.gap) || 6;
      const cardEl = fanEl.querySelector<HTMLElement>(".game-card");
      const cardW = cardEl
        ? cardEl.offsetWidth || cardEl.getBoundingClientRect().width
        : 82;
      const totalW = handCount * cardW + Math.max(0, handCount - 1) * gap;
      if (totalW <= availableW) {
        fanEl.style.setProperty("--m-hand-overlap", "0px");
        return;
      }
      // Always expose >= 48px for touch tapping
      const maxOverlap = Math.max(0, Math.floor(cardW - 48));
      const overlap = -Math.min(
        maxOverlap,
        Math.ceil((totalW - availableW) / Math.max(1, handCount - 1))
      );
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
  }, [handCount, activeTab, showSimultaneousBoard]);

  const showBoard = showSimultaneousBoard || activeTab === "board";
  const showHand = showSimultaneousBoard || activeTab === "hand";

  return (
    <footer className="m-dock" aria-label="Hand & Board">
      {!showSimultaneousBoard && (
        <div className="m-dock__tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "hand"}
            onClick={() => onChangeTab("hand")}
            data-flight-anchor={showHand ? undefined : "my-hand"}
            className={`m-dock__tab${
              activeTab === "hand" ? " m-dock__tab--active" : ""
            }`}
          >
            {t("mobile.handTab", undefined, "Hand")} ({handCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "board"}
            onClick={() => onChangeTab("board")}
            data-flight-anchor={showBoard ? undefined : "my-equip"}
            className={`m-dock__tab${
              activeTab === "board" ? " m-dock__tab--active" : ""
            }`}
          >
            {t("mobile.boardTab", undefined, "Board")} ({installedCount})
          </button>
        </div>
      )}

      <div
        className={`m-dock__content${
          showSimultaneousBoard ? " m-dock__content--split" : ""
        }`}
      >
        {showBoard && (
          <div
            className={`m-dock__board${
              equipmentNegated ? " m-dock__board--negated" : ""
            }`}
          >
            <div className="m-dock__equip-grid" data-flight-anchor="my-equip">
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
                        size={16}
                      />
                    </div>
                  );
                }
                const loc = tCard(slot.card);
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
                        active
                        size={16}
                      />
                      <span className="m-dock__slot-name">{slot.card.name}</span>
                    </div>
                  </MobileCardPopover>
                );
              })}
            </div>

            {visibleGreens.length > 0 && (
              <div className="m-dock__green-row" data-flight-anchor="my-green">
                {visibleGreens.map((g) => {
                  const loc = tCard(g.card);
                  const isSelected = selectedGreenCardId === g.id;
                  return (
                    <MobileCardPopover
                      key={g.id}
                      touchMode="hold"
                      content={
                        <CardTooltipContent
                          tacticalTag={resolveCardTacticalTag(g.card)}
                          primaryDesc={loc.primary.desc || g.card.desc}
                          secondaryDesc={loc.secondary?.desc}
                        />
                      }
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (!isLocked) onTriggerGreenCard(g);
                        }}
                        className={[
                          "m-dock__green-btn",
                          g.isDelay
                            ? "m-dock__green-btn--delay"
                            : "m-dock__green-btn--ready",
                          isSelected ? "m-dock__green-btn--selected" : "",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {g.card.name}
                      </button>
                    </MobileCardPopover>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {showHand && (
          <div className="m-dock__hand" data-flight-anchor="my-hand">
            <div ref={fanRef} className="m-dock__fan">
              {visibleHand.map((card, idx) => {
                const isSelected =
                  selectedCardId === card.id ||
                  Boolean(selectedCardIds?.includes(card.id));
                const isDiscardCost = Boolean(discardCardIds?.includes(card.id));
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
                      onClick={() => {
                        if (!isLocked) onSelectCard(card);
                      }}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </footer>
  );
};
