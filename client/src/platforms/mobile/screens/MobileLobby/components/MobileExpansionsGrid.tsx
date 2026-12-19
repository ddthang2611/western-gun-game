import React from "react";
import {
  BASE_EXPANSION_INFO,
  isExpansionHostToggleable,
} from "@core/domain/expansions";
import type { ExpansionOptionInfo } from "@core/domain/types";
import { useI18n } from "@core/i18n";

export const TABLE_SIZE_OPTIONS = [3, 4, 5, 6, 7, 8] as const;

export interface MobileExpansionsGridProps {
  catalog: ExpansionOptionInfo[];
  selectedIds: string[];
  disabled?: boolean;
  onToggle: (exp: ExpansionOptionInfo, checked: boolean) => void;
}

export const MobileExpansionsGrid: React.FC<MobileExpansionsGridProps> = ({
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

  const renderRow = (exp: ExpansionOptionInfo) => {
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
        className={`mobile-lobby__exp-card${
          isRowDisabled ? " mobile-lobby__exp-card--disabled" : ""
        }`}
      >
        <span className="mobile-lobby__exp-left">
          <input
            type="checkbox"
            checked={isChecked}
            disabled={isRowDisabled}
            onChange={(e) => {
              if (!isRowDisabled) onToggle(exp, e.target.checked);
            }}
          />
          <span className="mobile-lobby__exp-name">{exp.label}</span>
        </span>
        <span
          className={`mobile-lobby__exp-badge mobile-lobby__exp-badge--${badgeModifier}`}
        >
          {t(badgeKey)}
        </span>
      </label>
    );
  };

  return (
    <div className="mobile-lobby__exp-grid">
      <div className="mobile-lobby__exp-group">
        {t("lobby.expansionsCardGroup")}
      </div>
      <label className="mobile-lobby__exp-card">
        <span className="mobile-lobby__exp-left">
          <input type="checkbox" checked={true} disabled={true} readOnly />
          <span className="mobile-lobby__exp-name">
            {BASE_EXPANSION_INFO.label}
          </span>
        </span>
        <span className="mobile-lobby__exp-badge mobile-lobby__exp-badge--core">
          {t("lobby.expansionCoreBadge")}
        </span>
      </label>
      {cardPacks.map(renderRow)}

      {eventPacks.length > 0 && (
        <>
          <div className="mobile-lobby__exp-group">
            {t("lobby.expansionsEventGroup")}
          </div>
          {eventPacks.map(renderRow)}
          {bothEventPacksOn && (
            <div className="mobile-lobby__exp-note">
              {t("lobby.expansionsDualEventNote")}
            </div>
          )}
        </>
      )}
    </div>
  );
};
