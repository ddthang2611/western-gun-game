import type {
  Card,
  CardRuleCatalog,
  GreenCard,
} from "@core/domain/types";
import {
  isAnyTargetHealCard,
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
  isSelfValidHealTarget?: boolean;
  hasInjuredOpponent?: boolean;
  selectedTargetName?: string;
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
  isSelfValidHealTarget,
  hasInjuredOpponent,
  selectedTargetName,
  cardRulesCatalog,
  t,
}: ComputeActionHintParams): string | null {
  const tr = (key: string, params: Record<string, string | number>, fallback: string) =>
    t ? t(key, params, fallback) : fallback;

  if (blockedCardErrorKey) {
    return tr(blockedCardErrorKey, {}, "Card restricted by active event.");
  }

  if (skillMode === "CHUCK_WENGAM_SACRIFICE") {
    return tr("table.hints.chuck", {}, "-1 HP to draw 2 cards");
  }
  if (skillMode === "JOSE_DELGADO_DRAW") {
    return tr(
      "table.hints.jose",
      { count: skillDiscardIds.length },
      `Pick 1 blue card (${skillDiscardIds.length}/1)`
    );
  }
  if (skillMode === "SID_KETCHUM_HEAL") {
    return tr(
      "table.hints.sid",
      { count: skillDiscardIds.length },
      `Pick 2 cards (${skillDiscardIds.length}/2)`
    );
  }
  if (skillMode === "DOC_HOLYDAY_BANG") {
    return tr(
      "table.hints.doc",
      { count: skillDiscardIds.length },
      `Pick 2 cards (${skillDiscardIds.length}/2) + target`
    );
  }
  if (selectedGreenCard) {
    return isTargetedGreenCard(selectedGreenCard.card.name, cardRulesCatalog) &&
      !selectedTargetId
      ? tr("table.hints.greenNeedTarget", {}, "Pick target")
      : tr("table.hints.greenReady", {}, "Ready to activate");
  }
  if (selectedCard && selectedCard.border === "green" && currentPhase !== 3) {
    return isGreenDefenseCard(selectedCard.name, cardRulesCatalog)
      ? tr("table.hints.greenPlaceDefense", {}, "Place in play (defense)")
      : tr("table.hints.greenPlace", {}, "Place in play");
  }
  if (requiresExtraDiscard && selectedCard) {
    if (activeHandLength < 2) {
      return tr("table.hints.extraNeedSecondCard", {}, "Need 1 extra hand card");
    }
    if (discardCostIds.length < 1) {
      return tr("table.hints.extraSelectCost", {}, "Pick 1 extra card (0/1)");
    }
    if (isAnyTargetHealCard(selectedCard.name, cardRulesCatalog)) {
      if (selectedTargetId) {
        return isSelfValidHealTarget
          ? tr(
              "table.hints.tequilaTargetToggleSelf",
              { target: selectedTargetName || "" },
              "Heal target — tap again for self"
            )
          : tr(
              "table.hints.tequilaTargetReady",
              { target: selectedTargetName || "" },
              "Heal target (cost 1/1)"
            );
      }
      if (!isSelfValidHealTarget) {
        return tr(
          "table.hints.tequilaNeedInjured",
          {},
          "Pick injured target (cost 1/1)"
        );
      }
      return hasInjuredOpponent
        ? tr(
            "table.hints.tequilaSelfOrAlly",
            {},
            "Play: heal self, or pick ally (1/1)"
          )
        : tr(
            "table.hints.tequilaSelfReady",
            {},
            "Play: heal self (cost 1/1)"
          );
    }
    if (
      isTargetedSingleCard(selectedCard.name, cardRulesCatalog) ||
      isManipulationCard(selectedCard.name, cardRulesCatalog)
    ) {
      return selectedTargetId
        ? tr("table.hints.extraReady", {}, "Ready (cost 1/1)")
        : tr("table.hints.extraNeedTarget", {}, "Pick target (cost 1/1)");
    }
    return tr("table.hints.extraReady", {}, "Ready (cost 1/1)");
  }
  if (isSniperBangSelected) {
    return discardCostIds.length > 0
      ? tr("table.hints.sniperReady", {}, "2 BANG! ready, pick target")
      : tr("table.hints.sniperPrompt", {}, "Pick target or 2nd BANG!");
  }
  if (canRicochetEquip) {
    return tr("table.hints.ricochet", {}, "Play (HP) or Ricochet (Card)");
  }
  if (forcedPlayCardName) {
    return tr("table.forcedPlayHint", {}, "Play this card first!");
  }
  return null;
}
