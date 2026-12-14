import React, { useMemo } from "react";
import type {
  Card,
  CardRuleCatalog,
  GreenCard,
  Player,
} from "@core/domain/types";
import {
  countInPlayCards,
  getCardTargetDistance,
  hasStealableCards,
  isManipulationCard,
  isTargetedCard,
} from "@core/table/utils/cardRules";
import { getCircularMobileGridPlacement } from "../mobileGridLayout";
import { MobileOpponentCard } from "./MobileOpponentCard";
import "./MobileOpponentGrid.scss";

export interface MobileOpponentGridProps {
  opponents: Player[];
  activePlayerId?: string;
  selectedCard?: Card;
  selectedGreenCard?: GreenCard;
  forcedTargetMode?: string | null;
  ricochetActive?: boolean;
  selectedTargetId: string | null;
  weaponRange: number;
  cardRulesCatalog?: CardRuleCatalog;
  nearDeathPlayerIds?: string[];
  equipmentNegated?: boolean;
  canTarget?: boolean;
  disabled?: boolean;
  concealedInPlayCardIds?: string[];
  onSelectTarget: (id: string) => void;
  onInspectPlayer: (player: Player) => void;
}

export const MobileOpponentGrid: React.FC<MobileOpponentGridProps> = ({
  opponents,
  activePlayerId,
  selectedCard,
  selectedGreenCard,
  forcedTargetMode,
  ricochetActive = false,
  selectedTargetId,
  weaponRange,
  cardRulesCatalog,
  nearDeathPlayerIds,
  equipmentNegated = false,
  canTarget = true,
  disabled = false,
  concealedInPlayCardIds,
  onSelectTarget,
  onInspectPlayer,
}) => {
  const nearDeathSet = useMemo(
    () => new Set(nearDeathPlayerIds || []),
    [nearDeathPlayerIds]
  );
  const targetingAllowed = canTarget && !disabled;
  const handCardName =
    selectedCard && selectedCard.border !== "green"
      ? selectedCard.name
      : undefined;
  const activeCardName =
    forcedTargetMode || selectedGreenCard?.card.name || handCardName;
  const isCardTargeted = Boolean(
    targetingAllowed &&
      activeCardName &&
      isTargetedCard(activeCardName, cardRulesCatalog)
  );

  const isOpponentValidTarget = (opp: Player): boolean => {
    if (!activeCardName || opp.isDead || (opp.hp <= 0 && !opp.isGhost)) {
      return false;
    }
    if (activeCardName === "JAIL") {
      return !opp.isSheriff && !opp.hasJail;
    }
    const distanceRule = getCardTargetDistance(
      activeCardName,
      cardRulesCatalog
    );
    if (distanceRule === "EXACT_1") {
      if (
        isManipulationCard(activeCardName, cardRulesCatalog) &&
        !hasStealableCards(opp)
      ) {
        return false;
      }
      return (opp.distanceFromMe ?? 1) <= 1;
    }
    if (distanceRule === "WEAPON_RANGE") {
      if (
        activeCardName === "BANG!" &&
        ricochetActive &&
        countInPlayCards(opp) > 0
      ) {
        return true;
      }
      return (opp.distanceFromMe ?? 1) <= weaponRange;
    }
    if (isManipulationCard(activeCardName, cardRulesCatalog)) {
      return hasStealableCards(opp);
    }
    return true;
  };

  const totalRows = Math.max(1, Math.ceil(opponents.length / 2));

  return (
    <section
      className="m-opp-grid"
      style={{ "--m-opp-rows": totalRows } as React.CSSProperties}
      aria-label="Opponents"
    >
      {opponents.map((opp, index) => {
        const placement = getCircularMobileGridPlacement(
          index,
          opponents.length
        );
        const isAliveOrGhost =
          !opp.isDead && (opp.hp > 0 || Boolean(opp.isGhost));
        const inRange = isCardTargeted
          ? isOpponentValidTarget(opp)
          : isAliveOrGhost;
        return (
          <div
            key={opp.id}
            className="m-opp-grid__slot"
            data-top-center={placement.isTopCenter ? "true" : undefined}
            style={{
              gridRow: placement.row,
              gridColumn: placement.col,
            }}
          >
            <MobileOpponentCard
              player={opp}
              isCurrentTurn={Boolean(
                activePlayerId && opp.id === activePlayerId
              )}
              isNearDeath={
                nearDeathSet.has(opp.id) ||
                (!opp.isDead && !opp.isGhost && opp.hp <= 0)
              }
              equipmentNegated={equipmentNegated}
              isTargetSelected={selectedTargetId === opp.id}
              isTargetable={isCardTargeted}
              isInRange={inRange}
              distance={opp.distanceFromMe}
              concealedInPlayCardIds={concealedInPlayCardIds}
              onSelectTarget={() => {
                if (targetingAllowed) onSelectTarget(opp.id);
              }}
              onInspect={() => onInspectPlayer(opp)}
            />
          </div>
        );
      })}
    </section>
  );
};
