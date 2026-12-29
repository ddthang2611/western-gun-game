import React from "react";
import type { EquipmentSlot } from "@core/domain/types";
import { resolveCardTacticalTag } from "@core/domain/cardTags";
import {
  getFixedEquipmentSlots,
  getWeaponBadgeInfo,
} from "@core/domain/equipments";
import { useI18n } from "@core/i18n";
import { CardTooltipContent, EquipmentSlotIcon } from "@shared-ui/primitives";
import { DesktopPopover } from "../../../../components/DesktopPopover/DesktopPopover";

export interface EquipmentColumnProps {
  equipments: EquipmentSlot;
  concealedCardIds?: string[];
}

export const EquipmentColumn: React.FC<EquipmentColumnProps> = ({
  equipments,
  concealedCardIds,
}) => {
  const { tCard } = useI18n();
  const concealedSet = concealedCardIds?.length
    ? new Set(concealedCardIds)
    : undefined;
  const slots = getFixedEquipmentSlots(equipments, concealedSet);

  return (
    <div
      className="game-table__console-equipments"
      data-flight-anchor="my-equip"
    >
      {slots.map((slot) => {
        const anchor = `my-equip-${slot.slotKey}`;
        if (!slot.card) {
          return (
            <div
              key={slot.slotKey}
              data-flight-anchor={anchor}
              className="game-table__equip-slot game-table__equip-slot--empty"
              aria-hidden="true"
            >
              <EquipmentSlotIcon
                slotKey={slot.slotKey}
                active={false}
                size={20}
                className="game-table__equip-icon"
              />
            </div>
          );
        }

        const cardLoc = tCard(slot.card);
        const weaponInfo =
          slot.slotKey === "weapon" ? getWeaponBadgeInfo(slot.card) : null;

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
            delayMs={250}
          >
            <div
              data-flight-anchor={anchor}
              className="game-table__equip-slot game-table__equip-slot--occupied"
            >
              <EquipmentSlotIcon
                slotKey={slot.slotKey}
                active
                size={20}
                className="game-table__equip-icon"
              />
              <span className="game-table__equip-name">
                {cardLoc.primary.name || slot.card.name}
              </span>
              {weaponInfo && (
                <span className="game-table__equip-range">
                  {weaponInfo.rangeText}
                </span>
              )}
            </div>
          </DesktopPopover>
        );
      })}
    </div>
  );
};
