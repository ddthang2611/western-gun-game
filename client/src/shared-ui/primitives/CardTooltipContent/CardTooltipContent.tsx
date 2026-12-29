import React from "react";
import type { CardTacticalTag, EquipmentSlotKey } from "@core/domain/types";
import { useI18n } from "@core/i18n";
import { EquipmentSlotIcon } from "../Icons/Icons";
import "./CardTooltipContent.scss";

const TACTICAL_SLOT_MAP: Partial<Record<CardTacticalTag, EquipmentSlotKey>> = {
  slot_1: "weapon",
  slot_2: "barrel",
  slot_3: "horseDef",
  slot_4: "horseOff",
  slot_5: "hideout",
  slot_6: "binocular",
};

export interface CardTooltipContentProps {
  tacticalTag?: CardTacticalTag;
  typeLabel?: string;
  primaryDesc: string;
  secondaryTitle?: string;
  secondaryDesc?: string;
  actionSummary?: string;
  range?: number;
  suit?: string;
  rank?: string;
}

export const CardTooltipContent: React.FC<CardTooltipContentProps> = ({
  tacticalTag,
  typeLabel,
  primaryDesc,
  secondaryTitle,
  secondaryDesc,
  actionSummary,
  range,
  suit,
  rank,
}) => {
  const { bilingualCards, locale, t, tSuitSymbol, tSuitName } = useI18n();
  const suitSym = tSuitSymbol(suit);
  const suitName = tSuitName(suit);
  const equipSlotKey = tacticalTag ? TACTICAL_SLOT_MAP[tacticalTag] : undefined;

  return (
    <div className="wg-card-tooltip">
      {(tacticalTag ||
        typeLabel ||
        range !== undefined ||
        (rank && suitSym)) && (
        <div className="wg-card-tooltip__badges">
          {tacticalTag && (
            <span
              className={`wg-card-tooltip__tag wg-card-tooltip__tag--${tacticalTag}${
                equipSlotKey ? " wg-card-tooltip__tag--icon" : ""
              }`}
              aria-label={
                equipSlotKey ? t(`popover.tag.${tacticalTag}`) : undefined
              }
            >
              {equipSlotKey ? (
                <EquipmentSlotIcon
                  slotKey={equipSlotKey}
                  active={false}
                  size={15}
                  style={{ color: "#dbeafe" }}
                />
              ) : (
                t(`popover.tag.${tacticalTag}`)
              )}
            </span>
          )}
          {typeLabel && (
            <span className="wg-card-tooltip__badge">{typeLabel}</span>
          )}
          {range !== undefined && (
            <span className="wg-card-tooltip__badge wg-card-tooltip__badge--range">
              {t("common.range", { range })}
            </span>
          )}
          {rank && suitSym && (
            <span
              className={`wg-card-tooltip__badge wg-card-tooltip__badge--suit ${
                suit === "hearts" || suit === "diamonds"
                  ? "is-red"
                  : "is-black"
              }`}
            >
              {rank}
              {suitSym} ({suitName})
            </span>
          )}
        </div>
      )}

      {actionSummary && (
        <div className="wg-card-tooltip__summary">{actionSummary}</div>
      )}

      <p className="wg-card-tooltip__desc">{primaryDesc}</p>

      {bilingualCards && (secondaryTitle || secondaryDesc) && (
        <div className="wg-card-tooltip__secondary">
          <span className="wg-card-tooltip__secondary-tag">
            {locale === "vi" ? "EN" : "VI"}
          </span>
          <div className="wg-card-tooltip__secondary-body">
            {secondaryTitle && (
              <div className="wg-card-tooltip__secondary-title">
                {secondaryTitle}
              </div>
            )}
            {secondaryDesc && (
              <div className="wg-card-tooltip__secondary-desc">
                {secondaryDesc}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
