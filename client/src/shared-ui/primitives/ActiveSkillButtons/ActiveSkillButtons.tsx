import React from "react";
import type { Character } from "@core/domain/types";

export interface ActiveSkillButtonItem {
  character: Character;
  enabled: boolean;
  fullLabel: string;
  shortLabel: string;
}

export interface ActiveSkillButtonsProps {
  items: ActiveSkillButtonItem[];
  isSkillMode?: boolean;
  compactLabel?: boolean;
  maxCount?: number;
  buttonClassName: string;
  activeClassName: string;
  onTriggerSkill: (characterId: string) => void;
}

// Render active character skill trigger buttons
export const ActiveSkillButtons: React.FC<ActiveSkillButtonsProps> = ({
  items,
  isSkillMode = false,
  compactLabel = false,
  maxCount,
  buttonClassName,
  activeClassName,
  onTriggerSkill,
}) => {
  const visibleItems =
    maxCount !== undefined ? items.slice(0, maxCount) : items;
  if (visibleItems.length === 0) return null;

  return (
    <>
      {visibleItems.map((item) => (
        <button
          key={item.character.id}
          type="button"
          onClick={() => onTriggerSkill(item.character.id)}
          disabled={!item.enabled}
          className={`${buttonClassName}${isSkillMode ? ` ${activeClassName}` : ""}`}
          title={compactLabel ? item.fullLabel : undefined}
        >
          {compactLabel ? item.shortLabel : item.fullLabel}
        </button>
      ))}
    </>
  );
};
