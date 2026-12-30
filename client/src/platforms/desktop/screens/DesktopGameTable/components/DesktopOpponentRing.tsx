import React, { useMemo } from "react";
import type {
  Card,
  CardRuleCatalog,
  EquipmentSlot,
  GreenCard,
  Player,
} from "@core/domain/types";
import {
  getExtraEquipments,
  normalizeEquipmentName,
} from "@core/domain/equipments";
import {
  countInPlayCards,
  getCardTargetDistance,
  hasStealableCards,
  isAnyTargetHealCard,
  isManipulationCard,
  isTargetedCard,
} from "@core/table/utils/cardRules";
import { OpponentSeat } from "./OpponentSeat/OpponentSeat";
import "./DesktopOpponentRing.scss";

export interface DesktopOpponentRingProps {
  opponents: Player[];
  activePlayerId?: string;
  selectedCard?: Card;
  selectedGreenCard?: GreenCard;
  forcedTargetMode?: string | null;
  ricochetActive?: boolean;
  selectedTargetId: string | null;
  weaponRange: number;
  myEquipments?: EquipmentSlot;
  cardRulesCatalog?: CardRuleCatalog;
  nearDeathPlayerIds?: string[];
  equipmentNegated?: boolean;
  canTarget?: boolean;
  disabled?: boolean;
  concealedInPlayCardIds?: string[];
  spotlightActive?: boolean;
  spotlightPlayerIds?: Set<string>;
  spotlightResponderId?: string | null;
  onSelectTarget: (id: string) => void;
  onOutOfRangeTap?: (player: Player) => void;
  centerNode?: React.ReactNode;
}

export const DesktopOpponentRing: React.FC<DesktopOpponentRingProps> = ({
  opponents,
  activePlayerId,
  selectedCard,
  selectedGreenCard,
  forcedTargetMode,
  ricochetActive = false,
  selectedTargetId,
  weaponRange,
  myEquipments,
  cardRulesCatalog,
  nearDeathPlayerIds,
  equipmentNegated = false,
  canTarget = true,
  disabled = false,
  concealedInPlayCardIds,
  spotlightActive = false,
  spotlightPlayerIds,
  spotlightResponderId,
  onSelectTarget,
  onOutOfRangeTap,
  centerNode,
}) => {
  const myDistanceModKey = useMemo(() => {
    const binoculars = getExtraEquipments(myEquipments)
      .filter((c) => normalizeEquipmentName(c.name) === "BINOCULAR")
      .map((c) => c.id)
      .sort()
      .join(",");
    return `${myEquipments?.horseOff?.id || ""}|${binoculars}`;
  }, [myEquipments]);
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
    if (isAnyTargetHealCard(activeCardName, cardRulesCatalog)) {
      return !opp.isGhost && opp.hp > 0 && opp.hp < opp.maxHp;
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

  let leftOpps: Player[] = [];
  let topOpps: Player[] = [];
  let rightOpps: Player[] = [];

  if (opponents.length <= 1) {
    topOpps = opponents;
  } else if (opponents.length <= 5) {
    leftOpps = [opponents[0]];
    topOpps = opponents.slice(1, -1);
    rightOpps = [opponents[opponents.length - 1]];
  } else {
    leftOpps = opponents.slice(0, 2);
    topOpps = opponents.slice(2, -2);
    rightOpps = opponents.slice(-2);
  }

  const renderSeat = (opp: Player) => {
    const isAliveOrGhost =
      !opp.isDead && (opp.hp > 0 || Boolean(opp.isGhost));
    const inRange = isCardTargeted
      ? isOpponentValidTarget(opp)
      : isAliveOrGhost;
    const isSpotlight = Boolean(
      spotlightActive && spotlightPlayerIds?.has(opp.id)
    );
    const isSpotlightDimmed = Boolean(spotlightActive && !isSpotlight);
    return (
      <div key={opp.id} className="game-table__opponents-slot">
        <OpponentSeat
          player={opp}
          isCurrentTurn={Boolean(activePlayerId && opp.id === activePlayerId)}
          isNearDeath={
            nearDeathSet.has(opp.id) ||
            (!opp.isDead && !opp.isGhost && opp.hp <= 0)
          }
          equipmentNegated={equipmentNegated}
          isTargetSelected={selectedTargetId === opp.id}
          isTargetable={isCardTargeted}
          isInRange={inRange}
          isSpotlight={isSpotlight}
          isSpotlightDimmed={isSpotlightDimmed}
          isResponding={Boolean(
            spotlightActive &&
              spotlightResponderId &&
              spotlightResponderId === opp.id
          )}
          distance={opp.distanceFromMe}
          myDistanceModKey={myDistanceModKey}
          concealedInPlayCardIds={concealedInPlayCardIds}
          onSelectTarget={() => {
            if (!targetingAllowed) return;
            onSelectTarget(opp.id);
          }}
          onOutOfRangeTap={() => {
            if (!targetingAllowed) return;
            onOutOfRangeTap?.(opp);
          }}
        />
      </div>
    );
  };

  const hasWings = leftOpps.length > 0 || rightOpps.length > 0;
  const hasTop = topOpps.length > 0;
  const wingRows = Math.max(leftOpps.length, rightOpps.length, 1);

  return (
    <section
      className="game-table__opponents-arena"
      data-opponent-count={opponents.length}
      data-top-count={topOpps.length}
      data-wing-rows={wingRows}
      data-has-wings={hasWings ? "true" : "false"}
      data-has-top={hasTop ? "true" : "false"}
    >
      <div className="game-table__opponents-seats">
        <div className="game-table__opponents-wing game-table__opponents-wing--left">
          {leftOpps.map(renderSeat)}
        </div>

        <div className="game-table__opponents-wing game-table__opponents-wing--top">
          {topOpps.map(renderSeat)}
        </div>

        <div className="game-table__opponents-wing game-table__opponents-wing--right">
          {rightOpps.map(renderSeat)}
        </div>
      </div>

      <div
        className="game-table__center-stage"
        data-flight-anchor="center-stage"
      >
        {centerNode}
      </div>
    </section>
  );
};
