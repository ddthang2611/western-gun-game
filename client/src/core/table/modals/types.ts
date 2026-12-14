export type CardPickerAction = "destroy" | "steal";

export interface SelectedTargetCard {
  region: "hand" | "equipment" | "green" | "judgement";
  cardId?: string;
  handIndex?: number;
  label: string;
}

export interface BlueCardInPlayItem {
  id: string;
  label: string;
  card: import("@core/domain/types").Card;
}

export type DevForcedModalType =
  | "char_select"
  | "defense"
  | "card_picker"
  | "general_store"
  | "game_over"
  | "combat_log"
  | null;

export interface CardPickerConfig {
  isOpen: boolean;
  targetPlayer?: import("@core/domain/types").Player;
  action: CardPickerAction;
  cardName?: string;
  allowHand?: boolean;
  allowInPlay?: boolean;
  sourceGreenCardId?: string;
  stealContext?: {
    mode: "JESSE_STEAL_AND_DECK" | "PAT_BRENNAN_STEAL";
  };
}

export type HpRuleType = "strict" | "balanced" | "juggernaut";
