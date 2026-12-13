import React, { useMemo } from "react";
import type {
  Player,
  Card,
  CardRuleCatalog,
  EquipmentSlot,
  GreenCard,
} from "../../../types/game";
import { OpponentSeat } from "../../../components/game";
import { useI18n } from "../../../i18n";
import { getExtraEquipments, normalizeEquipmentName } from "../../../utils/equipments";
import {
  countInPlayCards,
  getCardTargetDistance,
  hasStealableCards,
  isManipulationCard,
  isTargetedCard,
} from "../utils/cardRules";
import "./OpponentRing.scss";

export interface OpponentRingProps {
  opponents: Player[];
  direction?: 1 | -1;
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
  onSelectTarget: (id: string) => void;
  centerNode?: React.ReactNode;
}

function getPortraitSlotPlacement(
  index: number,
  total: number
): { row: number; col: string; isTopCenter: boolean } {
  const isOdd = total % 2 === 1;
  const totalRows = Math.ceil(total / 2);
  const mid = Math.floor(total / 2);

  if (isOdd && index === mid) {
    return { row: 1, col: "1 / -1", isTopCenter: true };
  }
  if (index < mid) {
    return { row: totalRows - index, col: "1", isTopCenter: false };
  }
  return { row: index - mid + 1, col: "2", isTopCenter: false };
}

export const OpponentRing: React.FC<OpponentRingProps> = ({
  opponents,
  direction = 1,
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
  onSelectTarget,
  centerNode,
}) => {
  const { t } = useI18n();
  const opponentIndexMap = useMemo(
    () => new Map(opponents.map((opp, idx) => [opp.id, idx])),
    [opponents]
  );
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
    targetingAllowed && activeCardName && isTargetedCard(activeCardName, cardRulesCatalog)
  );

  const isOpponentValidTarget = (opp: Player): boolean => {
    if (!activeCardName || opp.isDead || (opp.hp <= 0 && !opp.isGhost)) return false;

    if (activeCardName === "JAIL") {
      return !opp.isSheriff && !opp.hasJail;
    }
    const distanceRule = getCardTargetDistance(activeCardName, cardRulesCatalog);
    if (distanceRule === "EXACT_1") {
      if (isManipulationCard(activeCardName, cardRulesCatalog) && !hasStealableCards(opp)) {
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
    const isAliveOrGhost = !opp.isDead && (opp.hp > 0 || Boolean(opp.isGhost));
    const inRange = isCardTargeted ? isOpponentValidTarget(opp) : isAliveOrGhost;
    const seatIdx = opponentIndexMap.get(opp.id) ?? 0;
    const placement = getPortraitSlotPlacement(seatIdx, opponents.length);
    return (
      <div
        key={opp.id}
        className="game-table__opponents-slot"
        data-portrait-span={placement.isTopCenter ? "true" : undefined}
        style={
          {
            "--portrait-row": placement.row,
            "--portrait-col": placement.col,
          } as React.CSSProperties
        }
      >
        <OpponentSeat
          player={opp}
          isCurrentTurn={Boolean(activePlayerId && opp.id === activePlayerId)}
          isNearDeath={
            nearDeathSet.has(opp.id) || (!opp.isDead && !opp.isGhost && opp.hp <= 0)
          }
          equipmentNegated={equipmentNegated}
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
      </div>
    );
  };

  const hasWings = leftOpps.length > 0 || rightOpps.length > 0;
  const hasTop = topOpps.length > 0;

  return (
    <section
      className="game-table__opponents-arena"
      data-opponent-count={opponents.length}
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

      {opponents.length > 1 && (
        <div
          className={`game-table__ring-direction${
            direction === -1 ? " game-table__ring-direction--reverse" : ""
          }`}
        >
          {direction === -1
            ? t("table.ringDirectionReverse")
            : t("table.ringDirectionForward")}
        </div>
      )}

      <div className="game-table__center-stage" data-flight-anchor="center-stage">
        {centerNode}
      </div>
    </section>
  );
};
