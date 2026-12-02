import React, { useMemo } from "react";
import type { Player, Card, EquipmentSlot, GreenCard } from "../../../types/game";
import { OpponentSeat } from "../../../components/game";
import { getExtraEquipments, normalizeEquipmentName } from "../../../utils/equipments";
import {
  MANIPULATE_CARDS,
  TARGETED_CARD_NAMES,
  countInPlayCards,
  hasStealableCards,
} from "../utils/cardRules";
import "./OpponentRing.scss";

export interface OpponentRingProps {
  opponents: Player[];
  activePlayerId?: string;
  selectedCard?: Card;
  selectedGreenCard?: GreenCard;
  forcedTargetMode?: string | null;
  ricochetActive?: boolean;
  selectedTargetId: string | null;
  weaponRange: number;
  myEquipments?: EquipmentSlot;
  nearDeathPlayerIds?: string[];
  canTarget?: boolean;
  disabled?: boolean;
  concealedInPlayCardIds?: string[];
  onSelectTarget: (id: string) => void;
  centerNode?: React.ReactNode;
}

export const OpponentRing: React.FC<OpponentRingProps> = ({
  opponents,
  activePlayerId,
  selectedCard,
  selectedGreenCard,
  forcedTargetMode,
  ricochetActive = false,
  selectedTargetId,
  weaponRange,
  myEquipments,
  nearDeathPlayerIds,
  canTarget = true,
  disabled = false,
  concealedInPlayCardIds,
  onSelectTarget,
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
    selectedCard && selectedCard.border !== "green" ? selectedCard.name : undefined;
  const activeCardName =
    forcedTargetMode || selectedGreenCard?.card.name || handCardName;
  const isCardTargeted = Boolean(
    targetingAllowed && activeCardName && TARGETED_CARD_NAMES.has(activeCardName)
  );

  const isOpponentValidTarget = (opp: Player): boolean => {
    if (!activeCardName || opp.hp <= 0) return false;

    if (activeCardName === "JAIL") {
      return !opp.isSheriff && !opp.hasJail;
    }
    if (
      activeCardName === "PANIC!" ||
      activeCardName === "PUNCH" ||
      activeCardName === "KNIFE" ||
      activeCardName === "DERRINGER"
    ) {
      if (activeCardName === "PANIC!" && !hasStealableCards(opp)) return false;
      return (opp.distanceFromMe ?? 1) <= 1;
    }
    if (activeCardName === "BANG!" || activeCardName === "PEPPERBOX") {
      if (
        activeCardName === "BANG!" &&
        ricochetActive &&
        countInPlayCards(opp) > 0
      ) {
        return true;
      }
      return (opp.distanceFromMe ?? 1) <= weaponRange;
    }
    if (MANIPULATE_CARDS.has(activeCardName)) {
      return hasStealableCards(opp);
    }
    return true;
  };

  let leftOpps: Player[] = [];
  let topOpps: Player[] = [];
  let rightOpps: Player[] = [];

  if (opponents.length <= 3) {
    topOpps = opponents;
  } else if (opponents.length <= 5) {
    leftOpps = [opponents[0]];
    topOpps = opponents.slice(1, 4);
    rightOpps = opponents.slice(4);
  } else {
    leftOpps = opponents.slice(0, 2);
    topOpps = opponents.slice(2, 5);
    rightOpps = opponents.slice(5);
  }

  const renderSeat = (opp: Player) => {
    const inRange = isCardTargeted ? isOpponentValidTarget(opp) : opp.hp > 0;
    return (
      <OpponentSeat
        key={opp.id}
        player={opp}
        isCurrentTurn={Boolean(activePlayerId && opp.id === activePlayerId)}
        isNearDeath={nearDeathSet.has(opp.id) || (!opp.isDead && opp.hp <= 0)}
        isTargetSelected={selectedTargetId === opp.id}
        isTargetable={isCardTargeted}
        isInRange={inRange}
        distance={opp.distanceFromMe}
        myDistanceModKey={myDistanceModKey}
        concealedInPlayCardIds={concealedInPlayCardIds}
        onSelectTarget={() => {
          if (!targetingAllowed) return;
          onSelectTarget(opp.id);
        }}
      />
    );
  };

  return (
    <section className="game-table__opponents-arena">
      <div className="game-table__opponents-wing game-table__opponents-wing--top">
        {topOpps.map(renderSeat)}
      </div>

      <div className="game-table__opponents-middle">
        <div className="game-table__opponents-wing game-table__opponents-wing--left">
          {leftOpps.map(renderSeat)}
        </div>

        <div className="game-table__center-stage" data-flight-anchor="center-stage">
          {centerNode}
        </div>

        <div className="game-table__opponents-wing game-table__opponents-wing--right">
          {rightOpps.map(renderSeat)}
        </div>
      </div>
    </section>
  );
};
