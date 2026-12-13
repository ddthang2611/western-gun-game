import type {
  Card,
  CardRuleCatalog,
  GreenCard,
} from "../../../types/game";
import {
  isGreenDefenseCard,
  isManipulationCard,
  isTargetedGreenCard,
  isTargetedSingleCard,
} from "./cardRules";

export type SkillModeType =
  | "SID_KETCHUM_HEAL"
  | "CHUCK_WENGAM_SACRIFICE"
  | "JOSE_DELGADO_DRAW"
  | "DOC_HOLYDAY_BANG"
  | null;

export interface ComputeActionHintParams {
  skillMode: SkillModeType;
  skillDiscardIds: string[];
  selectedGreenCard?: GreenCard;
  selectedTargetId: string | null;
  selectedCard?: Card;
  currentPhase: number;
  requiresExtraDiscard: boolean;
  activeHandLength: number;
  discardCostIds: string[];
  isSniperBangSelected: boolean;
  canRicochetEquip: boolean;
  blockedCardErrorKey?: string | null;
  forcedPlayCardName?: string;
  cardRulesCatalog?: CardRuleCatalog;
  t?: (key: string, params?: Record<string, string | number>, fallback?: string) => string;
}

// Derive contextual action hint banner
export function computeActionHint({
  skillMode,
  skillDiscardIds,
  selectedGreenCard,
  selectedTargetId,
  selectedCard,
  currentPhase,
  requiresExtraDiscard,
  activeHandLength,
  discardCostIds,
  isSniperBangSelected,
  canRicochetEquip,
  blockedCardErrorKey,
  forcedPlayCardName,
  cardRulesCatalog,
  t,
}: ComputeActionHintParams): string | null {
  const tr = (key: string, params: Record<string, string | number>, fallback: string) =>
    t ? t(key, params, fallback) : fallback;

  if (blockedCardErrorKey) {
    return tr(blockedCardErrorKey, {}, "Card restricted by active event.");
  }

  if (skillMode === "CHUCK_WENGAM_SACRIFICE") {
    return tr(
      "table.hints.chuck",
      {},
      "Chuck Wengam: Sacrifice 1 HP to draw 2 cards - Click Confirm Skill"
    );
  }
  if (skillMode === "JOSE_DELGADO_DRAW") {
    return tr(
      "table.hints.jose",
      { count: skillDiscardIds.length },
      `Jose Delgado: Select 1 blue card (${skillDiscardIds.length}/1) - Click Confirm Skill`
    );
  }
  if (skillMode === "SID_KETCHUM_HEAL") {
    return tr(
      "table.hints.sid",
      { count: skillDiscardIds.length },
      `Sid Ketchum: Select 2 cards (${skillDiscardIds.length}/2) - Click Confirm Skill`
    );
  }
  if (skillMode === "DOC_HOLYDAY_BANG") {
    return tr(
      "table.hints.doc",
      { count: skillDiscardIds.length },
      `Doc Holyday: Select 2 cards (${skillDiscardIds.length}/2) & a target - Click Confirm Skill`
    );
  }
  if (selectedGreenCard) {
    return isTargetedGreenCard(selectedGreenCard.card.name, cardRulesCatalog) &&
      !selectedTargetId
      ? tr(
          "table.hints.greenNeedTarget",
          { card: selectedGreenCard.card.name },
          `Green Ready: ${selectedGreenCard.card.name} - Select a target opponent, then click Play.`
        )
      : tr(
          "table.hints.greenReady",
          { card: selectedGreenCard.card.name },
          `Green Ready: ${selectedGreenCard.card.name} - Click Activate to use.`
        );
  }
  if (selectedCard && selectedCard.border === "green" && currentPhase !== 3) {
    return isGreenDefenseCard(selectedCard.name, cardRulesCatalog)
      ? tr(
          "table.hints.greenPlaceDefense",
          { card: selectedCard.name },
          `Green Defense (${selectedCard.name}): Click Play to place in front of you (ready next turn).`
        )
      : tr(
          "table.hints.greenPlace",
          { card: selectedCard.name },
          `Green Card (${selectedCard.name}): Click Play to place in play (ready next turn).`
        );
  }
  if (requiresExtraDiscard && selectedCard) {
    if (activeHandLength < 2) {
      return tr(
        "table.hints.extraNeedSecondCard",
        { card: selectedCard.name },
        `${selectedCard.name}: Requires 1 extra card from hand, but your hand has no second card.`
      );
    }
    if (discardCostIds.length < 1) {
      return tr(
        "table.hints.extraSelectCost",
        { card: selectedCard.name },
        `${selectedCard.name}: Select 1 extra card from hand to pay cost (0/1).`
      );
    }
    if (
      isTargetedSingleCard(selectedCard.name, cardRulesCatalog) ||
      isManipulationCard(selectedCard.name, cardRulesCatalog)
    ) {
      return selectedTargetId
        ? tr(
            "table.hints.extraReady",
            { card: selectedCard.name },
            `${selectedCard.name}: Extra card cost ready (1/1) - Click Play.`
          )
        : tr(
            "table.hints.extraNeedTarget",
            { card: selectedCard.name },
            `${selectedCard.name}: Extra card cost ready (1/1) - Select a target opponent.`
          );
    }
    return tr(
      "table.hints.extraReady",
      { card: selectedCard.name },
      `${selectedCard.name}: Extra card cost ready (1/1) - Click Play.`
    );
  }
  if (isSniperBangSelected) {
    return discardCostIds.length > 0
      ? tr(
          "table.hints.sniperReady",
          {},
          "Sniper: 2nd BANG! selected (requires 2 Missed!) - Select target & click Play."
        )
      : tr(
          "table.hints.sniperPrompt",
          {},
          "Sniper: Select target for normal shot, or pick 2nd BANG! first."
        );
  }
  if (canRicochetEquip) {
    return tr(
      "table.hints.ricochet",
      {},
      "Ricochet: Click Play to shoot HP, or Ricochet Equip to shoot a card in play."
    );
  }
  if (forcedPlayCardName) {
    return tr(
      "table.forcedPlayHint",
      { card: forcedPlayCardName },
      `Law of the West: play ${forcedPlayCardName} first!`
    );
  }
  return null;
}
