import React from "react";
import type {
  DefenseCardItem,
  useDefenseModal,
} from "@core/table/modals/useDefenseModal";
import { Button } from "../Button/Button";
import { CardView } from "../CardView/CardView";

export interface DefenseCardGridProps {
  items: DefenseCardItem[];
  selectedIds: string[];
  disabled?: boolean;
  emptyText?: string;
  listClassName: string;
  emptyClassName?: string;
  onSelect: (id: string) => void;
}

// Render selectable defense mini card grid
export const DefenseCardGrid: React.FC<DefenseCardGridProps> = ({
  items,
  selectedIds,
  disabled = false,
  emptyText,
  listClassName,
  emptyClassName,
  onSelect,
}) => (
  <div className={listClassName}>
    {items.length === 0 && emptyText ? (
      <div className={emptyClassName}>{emptyText}</div>
    ) : (
      items.map((item) => {
        const eligible = item.eligible ?? true;
        return (
          <CardView
            key={item.id}
            card={item.card}
            isMini={true}
            isPlayable={!disabled && eligible}
            isDisabled={disabled || !eligible}
            isSelected={selectedIds.includes(item.id)}
            onClick={() => {
              if (!disabled && eligible) onSelect(item.id);
            }}
          />
        );
      })
    )}
  </div>
);

export interface DefenseActionFooterProps {
  dm: ReturnType<typeof useDefenseModal>;
  disabled?: boolean;
}

// Render shared defense and rescue action buttons
export const DefenseActionFooter: React.FC<DefenseActionFooterProps> = ({
  dm,
  disabled = false,
}) => (
  <>
    {dm.showBarrelButton && (
      <Button
        variant="info"
        disabled={disabled}
        onClick={() => dm.handleDrawCheck("BARREL")}
      >
        {dm.t("modals.defense.checkBarrel")}
      </Button>
    )}
    {dm.showJourdonnaisButton && (
      <Button
        variant="info"
        disabled={disabled}
        onClick={() => dm.handleDrawCheck("JOURDONNAIS")}
      >
        {dm.t("modals.defense.checkJourdonnais")}
      </Button>
    )}
    {dm.isDaltonsDiscard ? (
      <Button
        variant="primary"
        disabled={disabled || !dm.selectedBlueCardId}
        onClick={dm.submitDaltonsDiscard}
      >
        {dm.t("modals.defense.confirmBlueRemove")}
      </Button>
    ) : dm.isNearDeathRescue ? (
      <>
        {dm.canBeerRescue && (
          <Button
            variant="primary"
            disabled={disabled || !dm.singleSelectedBeer}
            onClick={dm.submitBeerRescue}
          >
            {dm.t("modals.defense.useBeerButton")}
          </Button>
        )}
        {dm.canSidRescue && (
          <Button
            variant="primary"
            disabled={
              disabled ||
              dm.rescueIds.length < 2 ||
              dm.rescueIds.length % 2 !== 0
            }
            onClick={dm.submitSidRescue}
          >
            {dm.t("modals.defense.sidHealButton", {
              hp: Math.floor(dm.rescueIds.length / 2),
            })}
          </Button>
        )}
      </>
    ) : (
      <Button
        variant="primary"
        disabled={disabled || (!dm.selectedCardId && !dm.selectedGreenId)}
        onClick={dm.submitDefenseCard}
      >
        {dm.t("modals.defense.playDefense")}
      </Button>
    )}
    {!dm.isDaltonsDiscard && (
      <Button
        variant="danger"
        disabled={disabled}
        onClick={dm.submitTakeDamage}
      >
        {dm.takeDamageLabel}
      </Button>
    )}
  </>
);
