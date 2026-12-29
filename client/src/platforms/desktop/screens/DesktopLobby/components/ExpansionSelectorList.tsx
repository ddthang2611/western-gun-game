import React from "react";
import type { ExpansionOptionInfo } from "@core/domain/types";
import {
  BASE_EXPANSION_INFO,
  isExpansionHostToggleable,
} from "@core/domain/expansions";
import { useI18n } from "@core/i18n";

export interface ExpansionSelectorListProps {
  catalog: ExpansionOptionInfo[];
  selectedIds: string[];
  disabled?: boolean;
  onToggle: (exp: ExpansionOptionInfo, checked: boolean) => void;
}

// Group core/card packs separately from event packs
export const ExpansionSelectorList: React.FC<ExpansionSelectorListProps> = ({
  catalog,
  selectedIds,
  disabled = false,
  onToggle,
}) => {
  const { t } = useI18n();
  const cardPacks = catalog.filter((exp) => exp.kind !== "event_pack");
  const eventPacks = catalog.filter((exp) => exp.kind === "event_pack");
  const bothEventPacksOn =
    eventPacks.length >= 2 &&
    eventPacks.every((exp) => exp.active && selectedIds.includes(exp.id));

  const renderPackRow = (exp: ExpansionOptionInfo) => {
    const hostCanToggle = isExpansionHostToggleable(exp);
    const isRowDisabled = disabled || !hostCanToggle;
    const isChecked = exp.active && selectedIds.includes(exp.id);
    const badgeKey = !exp.active
      ? "lobby.expansionLockedBadge"
      : isChecked
      ? "lobby.expansionEnabledBadge"
      : "lobby.expansionOffBadge";
    const badgeModifier = !exp.active ? "locked" : isChecked ? "active" : "off";

    return (
      <label
        key={exp.id}
        className={`lobby-screen__expansion-row lobby-screen__checkbox-row${
          isRowDisabled ? " lobby-screen__checkbox-row--disabled" : ""
        }`}
      >
        <span className="lobby-screen__expansion-left">
          <input
            type="checkbox"
            checked={isChecked}
            disabled={isRowDisabled}
            onChange={(e) => {
              if (!isRowDisabled) onToggle(exp, e.target.checked);
            }}
          />
          <span className="lobby-screen__expansion-name">{exp.label}</span>
        </span>
        <span
          className={`lobby-screen__expansion-badge lobby-screen__expansion-badge--${badgeModifier}`}
        >
          {t(badgeKey)}
        </span>
      </label>
    );
  };

  return (
    <div className="lobby-screen__expansions-list">
      <div className="lobby-screen__expansion-group-label">
        {t("lobby.expansionsCardGroup")}
      </div>
      <label className="lobby-screen__expansion-row lobby-screen__expansion-row--core lobby-screen__checkbox-row">
        <span className="lobby-screen__expansion-left">
          <input type="checkbox" checked={true} disabled={true} readOnly />
          <span className="lobby-screen__expansion-name">
            {BASE_EXPANSION_INFO.label}
          </span>
        </span>
        <span className="lobby-screen__expansion-badge lobby-screen__expansion-badge--core">
          {t("lobby.expansionCoreBadge")}
        </span>
      </label>
      {cardPacks.map(renderPackRow)}

      {eventPacks.length > 0 && (
        <>
          <div className="lobby-screen__expansion-group-label">
            {t("lobby.expansionsEventGroup")}
          </div>
          {eventPacks.map(renderPackRow)}
          {bothEventPacksOn && (
            <div className="lobby-screen__expansion-note">
              {t("lobby.expansionsDualEventNote")}
            </div>
          )}
        </>
      )}
    </div>
  );
};
