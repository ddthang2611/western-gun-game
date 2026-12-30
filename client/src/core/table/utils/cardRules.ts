import type {
  Card,
  CardRuleCatalog,
  CardRuleMeta,
  Character,
  Player,
  PlayerCapabilitySummary,
} from "@core/domain/types";
import { getAllEquipments } from "@core/domain/equipments";

// Offline mock fallback sets only
export const DISCARD_COST_CARDS = new Set([
  "SPRINGFIELD",
  "WHISKY",
  "RAG TIME",
  "TEQUILA",
  "BRAWL",
]);

export const MANIPULATE_CARDS = new Set([
  "CAT BALOU",
  "CAN CAN",
  "PANIC!",
  "RAG TIME",
  "CONESTOGA",
]);

export const TARGETED_SINGLE_CARDS = new Set([
  "BANG!",
  "PUNCH",
  "SPRINGFIELD",
  "DUEL",
  "JAIL",
  "KNIFE",
  "DERRINGER",
  "PEPPERBOX",
  "BUFFALO RIFLE",
]);

export const TARGETED_GREEN_CARDS = new Set([
  "KNIFE",
  "DERRINGER",
  "PEPPERBOX",
  "BUFFALO RIFLE",
  "CAN CAN",
  "CONESTOGA",
]);

export const GREEN_DEFENSE_NAMES = new Set([
  "BIBLE",
  "SOMBRERO",
  "IRON PLATE",
  "TEN GALLON HAT",
]);

export const TARGETED_CARD_NAMES = new Set([
  "BANG!",
  "PUNCH",
  "SPRINGFIELD",
  "DUEL",
  "PANIC!",
  "CAT BALOU",
  "RAG TIME",
  "CONESTOGA",
  "CAN CAN",
  "JAIL",
  "TEQUILA",
  "KNIFE",
  "DERRINGER",
  "PEPPERBOX",
  "BUFFALO RIFLE",
]);

function lookupRule(
  cardName: string | undefined,
  catalog?: CardRuleCatalog
): CardRuleMeta | undefined {
  if (!cardName || !catalog) return undefined;
  return catalog[cardName.trim().toUpperCase()];
}

// Check extra hand discard requirement
export function requiresExtraHandDiscard(
  cardName: string | undefined,
  catalog?: CardRuleCatalog
): boolean {
  if (!cardName) return false;
  const meta = lookupRule(cardName, catalog);
  if (meta) return meta.extraHandDiscard > 0;
  return DISCARD_COST_CARDS.has(cardName);
}

// Check steal or destroy card
export function isManipulationCard(
  cardName: string | undefined,
  catalog?: CardRuleCatalog
): boolean {
  if (!cardName) return false;
  const meta = lookupRule(cardName, catalog);
  if (meta) return Boolean(meta.manipulation);
  return MANIPULATE_CARDS.has(cardName);
}

// Resolve manipulation action mode
export function getManipulationAction(
  cardName: string | undefined,
  catalog?: CardRuleCatalog
): "destroy" | "steal" {
  const meta = lookupRule(cardName, catalog);
  if (meta?.manipulation) {
    return meta.manipulation === "DESTROY" ? "destroy" : "steal";
  }
  return cardName === "CAT BALOU" || cardName === "CAN CAN" ? "destroy" : "steal";
}

// Check single-opponent targeted card
export function isTargetedSingleCard(
  cardName: string | undefined,
  catalog?: CardRuleCatalog
): boolean {
  if (!cardName) return false;
  const meta = lookupRule(cardName, catalog);
  if (meta) {
    return meta.targetScope === "SINGLE_OTHER" && !meta.manipulation;
  }
  return TARGETED_SINGLE_CARDS.has(cardName);
}

// Check single-any heal card
export function isAnyTargetHealCard(
  cardName: string | undefined,
  catalog?: CardRuleCatalog
): boolean {
  if (!cardName) return false;
  const meta = lookupRule(cardName, catalog);
  if (meta) {
    return meta.targetScope === "SINGLE_ANY";
  }
  return cardName === "TEQUILA";
}

// Check reaction-triggering AOE card
export function isReactionAoeCard(
  cardName: string | undefined,
  catalog?: CardRuleCatalog
): boolean {
  if (!cardName) return false;
  const rule = lookupRule(cardName, catalog);
  return rule
    ? rule.targetScope === "ALL_OTHERS" && !rule.manipulation
    : cardName === "GATLING" || cardName === "INDIANS!" || cardName === "HOWITZER";
}

// Check green card requiring target
export function isTargetedGreenCard(
  cardName: string | undefined,
  catalog?: CardRuleCatalog
): boolean {
  if (!cardName) return false;
  const meta = lookupRule(cardName, catalog);
  if (meta) {
    return (
      meta.zone === "EQUIP_GREEN" &&
      (meta.targetScope === "SINGLE_OTHER" || meta.targetScope === "SINGLE_ANY")
    );
  }
  return TARGETED_GREEN_CARDS.has(cardName);
}

// Check green defense card
export function isGreenDefenseCard(
  cardName: string | undefined,
  catalog?: CardRuleCatalog
): boolean {
  if (!cardName) return false;
  const meta = lookupRule(cardName, catalog);
  if (meta) return meta.greenKind === "DEFENSE";
  return GREEN_DEFENSE_NAMES.has(cardName);
}

// Check any targeted card
export function isTargetedCard(
  cardName: string | undefined,
  catalog?: CardRuleCatalog
): boolean {
  if (!cardName) return false;
  const meta = lookupRule(cardName, catalog);
  if (meta) {
    return meta.targetScope === "SINGLE_OTHER" || meta.targetScope === "SINGLE_ANY";
  }
  return TARGETED_CARD_NAMES.has(cardName);
}

// Resolve target distance rule
export function getCardTargetDistance(
  cardName: string | undefined,
  catalog?: CardRuleCatalog
): "NONE" | "EXACT_1" | "WEAPON_RANGE" {
  const meta = lookupRule(cardName, catalog);
  if (meta) return meta.targetDistance;
  if (
    cardName === "PANIC!" ||
    cardName === "PUNCH" ||
    cardName === "KNIFE" ||
    cardName === "DERRINGER"
  ) {
    return "EXACT_1";
  }
  if (cardName === "BANG!" || cardName === "PEPPERBOX") {
    return "WEAPON_RANGE";
  }
  return "NONE";
}

// Check BANG eligibility using server capabilities
export function isBangCardForCapabilities(
  card: Card | undefined,
  capabilities: PlayerCapabilitySummary | undefined,
  charactersFallback: Character[]
): boolean {
  if (!card) return false;
  if (card.name === "BANG!") return true;
  if (capabilities) {
    return card.name === "MISSED!" && capabilities.canPlayMissedAsBang;
  }
  return (
    card.name === "MISSED!" &&
    charactersFallback.some((c) => c.name === "Calamity Janet")
  );
}

// Check BANG eligibility with Calamity Janet
export function isBangCardForCharacters(
  card: Card | undefined,
  characters: Character[]
): boolean {
  return isBangCardForCapabilities(card, undefined, characters);
}

// Resolve Phase 3 hand limit
export function getPhase3HandLimit(
  activeHp: number,
  capabilities: PlayerCapabilitySummary | undefined,
  charactersFallback: Character[]
): number {
  if (capabilities) {
    return capabilities.phase3HandLimit;
  }
  return charactersFallback.some((c) => c.name === "Sean Mallory") ? 10 : activeHp;
}

// Count equipments, greens, and judgements
export function countInPlayCards(player: Player): number {
  const equipCount = getAllEquipments(player.equipments).length;
  const judgementCount =
    player.judgements && player.judgements.length > 0
      ? player.judgements.length
      : (player.hasJail ? 1 : 0) + (player.hasDynamite ? 1 : 0);
  return equipCount + player.greenCards.length + judgementCount;
}

// Count hand plus in-play cards
export function countInspectableCards(player: Player): number {
  return player.handCount + countInPlayCards(player);
}

// Check if target holds stealable cards
export function hasStealableCards(player: Player): boolean {
  return player.handCount > 0 || countInPlayCards(player) > 0;
}
