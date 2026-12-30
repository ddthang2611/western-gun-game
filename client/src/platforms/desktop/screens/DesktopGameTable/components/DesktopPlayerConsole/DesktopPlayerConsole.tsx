import React from "react";
import type {
  Card,
  Character,
  EquipmentSlot,
  GreenCard,
} from "@core/domain/types";
import { CharacterProfiles } from "./CharacterProfiles";
import { EquipmentColumn } from "./EquipmentColumn";
import { GreenDelayGrid } from "./GreenDelayGrid";
import { HandCardsFan } from "./HandCardsFan";
import "./DesktopPlayerConsole.scss";

export interface DesktopPlayerConsoleProps {
  equipments: EquipmentSlot;
  hand: Card[];
  greenCards: GreenCard[];
  characters: Character[];
  myHp: number;
  myMaxHp: number;
  selectedCardId: string | null;
  selectedCardIds?: string[];
  discardCardIds?: string[];
  concealedCardIds?: string[];
  concealedInPlayCardIds?: string[];
  unplayableCardIds?: string[];
  selectedGreenCardId?: string | null;
  forcedPlayCardId?: string | null;
  isCurrentTurn?: boolean;
  isNearDeath?: boolean;
  isGhost?: boolean;
  equipmentNegated?: boolean;
  isLocked?: boolean;
  canSelectSelf?: boolean;
  onSelectSelf?: () => void;
  onSelectCard: (card: Card) => void;
  onTriggerGreenCard: (card: GreenCard) => void;
}

export const DesktopPlayerConsole: React.FC<DesktopPlayerConsoleProps> = ({
  equipments,
  hand,
  greenCards,
  characters,
  myHp,
  myMaxHp,
  selectedCardId,
  selectedCardIds,
  discardCardIds,
  concealedCardIds,
  concealedInPlayCardIds,
  unplayableCardIds,
  selectedGreenCardId,
  forcedPlayCardId,
  isCurrentTurn = false,
  isNearDeath = false,
  isGhost = false,
  equipmentNegated = false,
  isLocked = false,
  canSelectSelf = false,
  onSelectSelf,
  onSelectCard,
  onTriggerGreenCard,
}) => {
  return (
    <footer
      className={`game-table__player-console${
        isGhost ? " game-table__player-console--ghost" : ""
      }${equipmentNegated ? " game-table__player-console--equip-negated" : ""}${
        isNearDeath && !isGhost
          ? " game-table__player-console--near-death"
          : isCurrentTurn
          ? " game-table__player-console--active-turn"
          : ""
      }${isLocked ? " game-table__player-console--locked" : ""}`}
    >
      <EquipmentColumn
        equipments={equipments}
        concealedCardIds={concealedInPlayCardIds}
      />

      <HandCardsFan
        hand={hand}
        selectedCardId={selectedCardId}
        selectedCardIds={selectedCardIds}
        discardCardIds={discardCardIds}
        concealedCardIds={concealedCardIds}
        unplayableCardIds={unplayableCardIds}
        forcedPlayCardId={forcedPlayCardId}
        onSelectCard={(card) => {
          if (!isLocked) onSelectCard(card);
        }}
      />

      <GreenDelayGrid
        greenCards={greenCards}
        concealedCardIds={concealedInPlayCardIds}
        selectedGreenCardId={selectedGreenCardId}
        onTriggerGreenCard={(card) => {
          if (!isLocked) onTriggerGreenCard(card);
        }}
      />

      <CharacterProfiles
        characters={characters}
        myHp={myHp}
        myMaxHp={myMaxHp}
        isGhost={isGhost}
        isNearDeath={isNearDeath}
        canSelectSelf={canSelectSelf}
        onSelectSelf={onSelectSelf}
      />
    </footer>
  );
};
