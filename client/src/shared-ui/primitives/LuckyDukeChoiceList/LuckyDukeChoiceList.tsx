import React from "react";
import type { LuckyDukeCardOption } from "@core/domain/types";
import { CardView } from "../CardView/CardView";

export interface LuckyDukeChoiceListClasses {
  container: string;
  option: string;
  badge: string;
  badgePass: string;
  badgeFail: string;
}

export interface LuckyDukeChoiceListProps {
  drawnCards: LuckyDukeCardOption[];
  selectedCardId: string | null;
  disabled?: boolean;
  isMini?: boolean;
  classes: LuckyDukeChoiceListClasses;
  getBadgeLabel: (card: LuckyDukeCardOption) => string;
  onToggleCard: (cardId: string) => void;
}

// Render Lucky Duke draw-check card options
export const LuckyDukeChoiceList: React.FC<LuckyDukeChoiceListProps> = ({
  drawnCards,
  selectedCardId,
  disabled = false,
  isMini = false,
  classes,
  getBadgeLabel,
  onToggleCard,
}) => (
  <div className={classes.container}>
    {drawnCards.map((card) => (
      <div key={card.id} className={classes.option}>
        <CardView
          card={card}
          isMini={isMini}
          isPlayable={!disabled}
          isDisabled={disabled}
          isSelected={!disabled && selectedCardId === card.id}
          onClick={() => onToggleCard(card.id)}
        />
        <span
          className={`${classes.badge} ${
            card.matches ? classes.badgePass : classes.badgeFail
          }`}
        >
          {getBadgeLabel(card)}
        </span>
      </div>
    ))}
  </div>
);
