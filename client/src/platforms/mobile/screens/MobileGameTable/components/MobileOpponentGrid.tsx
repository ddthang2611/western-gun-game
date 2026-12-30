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
  isAnyTargetHealCard,
  isManipulationCard,
  isTargetedCard,
} from "@core/table/utils/cardRules";
import {
  getCircularMobileRingSlots,
  type MobileRingZone,
} from "../mobileGridLayout";
import type { TurnTimerInfo } from "@core/table/hooks/useTurnCountdown";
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
  centerNode?: React.ReactNode;
  bottomHintNode?: React.ReactNode;
  spotlightActive?: boolean;
  spotlightPlayerIds?: ReadonlySet<string>;
  spotlightResponderId?: string | null;
  timerActorId?: string;
  turnTimer?: TurnTimerInfo | null;
  stateSeq?: number;
  timerFrozen?: boolean;
  onSelectTarget: (id: string) => void;
  onOutOfRangeTap?: (player: Player) => void;
  onInspectPlayer: (player: Player) => void;
}

interface PlacedOpponent {
  player: Player;
  zone: MobileRingZone;
  order: number;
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
  centerNode,
  bottomHintNode,
  spotlightActive = false,
  spotlightPlayerIds,
  spotlightResponderId,
  timerActorId,
  turnTimer,
  stateSeq,
  timerFrozen = false,
  onSelectTarget,
  onOutOfRangeTap,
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

  const slots = getCircularMobileRingSlots(opponents.length);
  const placed: PlacedOpponent[] = opponents.map((player, index) => {
    const slot = slots[index] || { zone: "topCrown", order: index };
    return { player, zone: slot.zone, order: slot.order };
  });

  const isSixOpponents = opponents.length === 6;
  const topSeats = placed
    .filter((entry) =>
      isSixOpponents
        ? entry.zone === "topCrown"
        : entry.zone === "upperLeft" ||
          entry.zone === "topCrown" ||
          entry.zone === "upperRight"
    )
    .sort((a, b) => {
      const rank: Record<MobileRingZone, number> = {
        upperLeft: 0,
        topCrown: 1,
        upperRight: 2,
        leftFlank: 3,
        rightFlank: 4,
      };
      if (rank[a.zone] !== rank[b.zone]) return rank[a.zone] - rank[b.zone];
      return a.order - b.order;
    });

  const leftSeats = placed
    .filter((entry) =>
      isSixOpponents
        ? entry.zone === "upperLeft" || entry.zone === "leftFlank"
        : entry.zone === "leftFlank"
    )
    .sort((a, b) => {
      if (isSixOpponents && a.zone !== b.zone) {
        return a.zone === "upperLeft" ? -1 : 1;
      }
      return a.order - b.order;
    });

  const rightSeats = placed
    .filter((entry) =>
      isSixOpponents
        ? entry.zone === "upperRight" || entry.zone === "rightFlank"
        : entry.zone === "rightFlank"
    )
    .sort((a, b) => {
      if (isSixOpponents && a.zone !== b.zone) {
        return a.zone === "upperRight" ? -1 : 1;
      }
      return a.order - b.order;
    });

  const renderCard = (entry: PlacedOpponent) => {
    const opp = entry.player;
    const isAliveOrGhost =
      !opp.isDead && (opp.hp > 0 || Boolean(opp.isGhost));
    const inRange = isCardTargeted
      ? isOpponentValidTarget(opp)
      : isAliveOrGhost;
    const isSpotlit = spotlightActive && Boolean(spotlightPlayerIds?.has(opp.id));
    const isSpotDimmed = spotlightActive && !isSpotlit;
    const isArcShoulder =
      !isSixOpponents &&
      opponents.length >= 5 &&
      (entry.zone === "upperLeft" || entry.zone === "upperRight");

    return (
      <div
        key={opp.id}
        className={`m-opp-ring__seat${
          isArcShoulder ? " m-opp-ring__seat--shoulder" : ""
        }`}
      >
        <MobileOpponentCard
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
          isSpotlight={isSpotlit}
          isSpotlightDimmed={isSpotDimmed}
          isResponding={Boolean(
            spotlightActive &&
              spotlightResponderId &&
              spotlightResponderId === opp.id
          )}
          distance={opp.distanceFromMe}
          timerActive={Boolean(timerActorId && opp.id === timerActorId)}
          turnTimer={turnTimer}
          stateSeq={stateSeq}
          timerFrozen={timerFrozen}
          concealedInPlayCardIds={concealedInPlayCardIds}
          onSelectTarget={() => {
            if (targetingAllowed) onSelectTarget(opp.id);
          }}
          onOutOfRangeTap={() => onOutOfRangeTap?.(opp)}
          onInspect={() => onInspectPlayer(opp)}
        />
      </div>
    );
  };

  return (
    <section
      className={`m-opp-ring${
        opponents.length <= 4 ? " m-opp-ring--spacious" : ""
      }`}
      aria-label="Opponents"
    >
      <div className="m-opp-ring__track" aria-hidden="true" />

      {topSeats.length > 0 && (
        <div className="m-opp-ring__top">
          {topSeats.map((entry) => renderCard(entry))}
        </div>
      )}

      <div className="m-opp-ring__middle">
        <div className="m-opp-ring__flank m-opp-ring__flank--left">
          {leftSeats.map((entry) => renderCard(entry))}
        </div>

        <div className="m-opp-ring__center">{centerNode}</div>

        <div className="m-opp-ring__flank m-opp-ring__flank--right">
          {rightSeats.map((entry) => renderCard(entry))}
        </div>
      </div>

      {bottomHintNode}
    </section>
  );
};
