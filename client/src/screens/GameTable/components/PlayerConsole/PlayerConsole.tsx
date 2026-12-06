import React from "react";
import type { EquipmentSlot, Card, GreenCard, Character } from "../../../../types/game";
import { EquipmentColumn } from "./EquipmentColumn";
import { HandCardsFan } from "./HandCardsFan";
import { GreenDelayGrid } from "./GreenDelayGrid";
import { CharacterProfiles } from "./CharacterProfiles";
import "./PlayerConsole.scss";

export interface PlayerConsoleProps {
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
  selectedGreenCardId?: string | null;
  isCurrentTurn?: boolean;
  isNearDeath?: boolean;
  isLocked?: boolean;
  onSelectCard: (card: Card) => void;
  onTriggerGreenCard: (card: GreenCard) => void;
}

export const PlayerConsole: React.FC<PlayerConsoleProps> = ({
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
  selectedGreenCardId,
  isCurrentTurn = false,
  isNearDeath = false,
  isLocked = false,
  onSelectCard,
  onTriggerGreenCard,
}) => {
  return (
    <footer
      className={`game-table__player-console${
        isNearDeath
          ? " game-table__player-console--near-death"
          : isCurrentTurn
          ? " game-table__player-console--active-turn"
          : ""
      }${isLocked ? " game-table__player-console--locked" : ""}`}
    >
      {/* Left: 6 fixed equipment slots */}
      <EquipmentColumn
        equipments={equipments}
        concealedCardIds={concealedInPlayCardIds}
      />

      {/* Center: Hand cards fan */}
      <HandCardsFan
        hand={hand}
        selectedCardId={selectedCardId}
        selectedCardIds={selectedCardIds}
        discardCardIds={discardCardIds}
        concealedCardIds={concealedCardIds}
        onSelectCard={(card) => {
          if (!isLocked) onSelectCard(card);
        }}
      />

      {/* Right-Center: Enlarged Green-Delay buttons */}
      <GreenDelayGrid
        greenCards={greenCards}
        concealedCardIds={concealedInPlayCardIds}
        selectedGreenCardId={selectedGreenCardId}
        onTriggerGreenCard={(card) => {
          if (!isLocked) onTriggerGreenCard(card);
        }}
      />

      {/* Far Right: Character portraits, names, diagonal HP */}
      <CharacterProfiles
        characters={characters}
        myHp={myHp}
        myMaxHp={myMaxHp}
      />
    </footer>
  );
};
