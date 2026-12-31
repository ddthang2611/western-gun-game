import { EngineCard } from "../../types/cards";
import { EnginePlayer, EquipmentSlotKey, SimulationState } from "../../types/state";
import { ReactionType } from "../../types/interactions";
import { normalizeEquipName } from "../../core/utils/inventory";

export interface ClientCardRuleMeta {
  zone: CardZone;
  extraHandDiscard: number;
  targetScope: TargetScope;
  targetDistance: TargetDistanceRule;
  countsAsBang: boolean;
  greenKind?: "ACTIVE" | "DEFENSE";
  manipulation?: "STEAL" | "DESTROY";
}

export type ClientCardRuleCatalog = Record<string, ClientCardRuleMeta>;

export type CardZone =
  | "HAND"
  | "GREEN_IN_PLAY"
  | "EQUIP_BLUE"
  | "EQUIP_GREEN"
  | "JUDGEMENT"
  | "REACTION_ONLY";

export type TargetScope =
  | "NONE"
  | "SELF"
  | "SINGLE_OTHER"
  | "SINGLE_ANY"
  | "ALL_OTHERS"
  | "ALL_LIVING";

export type TargetDistanceRule = "NONE" | "EXACT_1" | "WEAPON_RANGE";

export type CardSelectionMode =
  | "NONE"
  | "STEAL_ONE"
  | "DESTROY_ONE"
  | "DESTROY_EACH_TARGET";

export interface CardTargetingMeta {
  scope: TargetScope;
  distance: TargetDistanceRule;
  cardSelection?: CardSelectionMode;
  allowSelf?: boolean;
}

export interface CardCombatMeta {
  countsAsBang: boolean;
  bangLimitApplied: boolean;
  reactionType?: ReactionType;
  allowBarrel?: boolean;
  allowJourdonnais?: boolean;
  drawOnPlay?: number;
}

export interface CardAiMeta {
  role:
    | "draw"
    | "defense"
    | "heal"
    | "manipulation"
    | "attack"
    | "aoe"
    | "equipment"
    | "judgement";
  baseKeepValue: number;
  inPlayThreatValue?: number;
}

export interface CardDefinition {
  name: string;
  zone: CardZone;
  extraHandDiscard: number;
  targeting: CardTargetingMeta;
  combat: CardCombatMeta;
  checkApacheKid: boolean;
  healAmount?: number;
  drawOnPlay?: number;
  slotKey?: EquipmentSlotKey;
  replacesExistingSlot?: boolean;
  weaponRange?: number;
  greenKind?: "ACTIVE" | "DEFENSE";
  manipulation?: "STEAL" | "DESTROY";
  aiMeta?: CardAiMeta;
}

const DEFAULT_COMBAT: CardCombatMeta = {
  countsAsBang: false,
  bangLimitApplied: false,
};

const DEFAULT_TARGETING: CardTargetingMeta = {
  scope: "NONE",
  distance: "NONE",
};

function def(
  name: string,
  zone: CardZone,
  overrides: Partial<CardDefinition> = {}
): CardDefinition {
  return {
    name,
    zone,
    extraHandDiscard: 0,
    targeting: DEFAULT_TARGETING,
    combat: DEFAULT_COMBAT,
    checkApacheKid: false,
    ...overrides,
  };
}

// Playable card metadata registry
const CARD_DEFINITIONS: CardDefinition[] = [
  // Brown action cards
  def("BANG!", "HAND", {
    targeting: { scope: "SINGLE_OTHER", distance: "WEAPON_RANGE" },
    combat: {
      countsAsBang: true,
      bangLimitApplied: true,
      reactionType: "BANG_DEFENSE",
      allowBarrel: true,
      allowJourdonnais: true,
    },
    checkApacheKid: true,
    aiMeta: { role: "attack", baseKeepValue: 58 },
  }),
  def("PUNCH", "HAND", {
    targeting: { scope: "SINGLE_OTHER", distance: "EXACT_1" },
    combat: {
      countsAsBang: false,
      bangLimitApplied: false,
      reactionType: "BANG_DEFENSE",
      allowBarrel: true,
      allowJourdonnais: true,
    },
    checkApacheKid: true,
    aiMeta: { role: "attack", baseKeepValue: 64 },
  }),
  def("SPRINGFIELD", "HAND", {
    extraHandDiscard: 1,
    targeting: { scope: "SINGLE_OTHER", distance: "NONE" },
    combat: {
      countsAsBang: false,
      bangLimitApplied: false,
      reactionType: "BANG_DEFENSE",
      allowBarrel: true,
      allowJourdonnais: true,
    },
    checkApacheKid: true,
    aiMeta: { role: "attack", baseKeepValue: 62 },
  }),
  def("DUEL", "HAND", {
    targeting: { scope: "SINGLE_OTHER", distance: "NONE" },
    combat: {
      countsAsBang: false,
      bangLimitApplied: false,
      reactionType: "DUEL_RESPONSE",
      allowBarrel: false,
      allowJourdonnais: false,
    },
    checkApacheKid: true,
    aiMeta: { role: "attack", baseKeepValue: 66 },
  }),
  def("INDIANS!", "HAND", {
    targeting: { scope: "ALL_OTHERS", distance: "NONE" },
    combat: {
      countsAsBang: false,
      bangLimitApplied: false,
      reactionType: "INDIANS_DEFENSE",
      allowBarrel: false,
      allowJourdonnais: false,
    },
    checkApacheKid: true,
    aiMeta: { role: "aoe", baseKeepValue: 74 },
  }),
  def("GATLING", "HAND", {
    targeting: { scope: "ALL_OTHERS", distance: "NONE" },
    combat: {
      countsAsBang: false,
      bangLimitApplied: false,
      reactionType: "GATLING_DEFENSE",
      allowBarrel: true,
      allowJourdonnais: true,
    },
    checkApacheKid: true,
    aiMeta: { role: "aoe", baseKeepValue: 76 },
  }),
  def("BRAWL", "HAND", {
    extraHandDiscard: 1,
    targeting: {
      scope: "ALL_OTHERS",
      distance: "NONE",
      cardSelection: "DESTROY_EACH_TARGET",
    },
    checkApacheKid: true,
    aiMeta: { role: "manipulation", baseKeepValue: 64 },
  }),
  def("PANIC!", "HAND", {
    targeting: {
      scope: "SINGLE_OTHER",
      distance: "EXACT_1",
      cardSelection: "STEAL_ONE",
    },
    checkApacheKid: true,
    manipulation: "STEAL",
    aiMeta: { role: "manipulation", baseKeepValue: 78 },
  }),
  def("CAT BALOU", "HAND", {
    targeting: {
      scope: "SINGLE_OTHER",
      distance: "NONE",
      cardSelection: "DESTROY_ONE",
    },
    checkApacheKid: true,
    manipulation: "DESTROY",
    aiMeta: { role: "manipulation", baseKeepValue: 76 },
  }),
  def("RAG TIME", "HAND", {
    extraHandDiscard: 1,
    targeting: {
      scope: "SINGLE_OTHER",
      distance: "NONE",
      cardSelection: "STEAL_ONE",
    },
    checkApacheKid: true,
    manipulation: "STEAL",
    aiMeta: { role: "manipulation", baseKeepValue: 70 },
  }),
  def("STAGECOACH", "HAND", {
    targeting: { scope: "SELF", distance: "NONE" },
    combat: { countsAsBang: false, bangLimitApplied: false, drawOnPlay: 2 },
    drawOnPlay: 2,
    aiMeta: { role: "draw", baseKeepValue: 86 },
  }),
  def("WELLS FARGO", "HAND", {
    targeting: { scope: "SELF", distance: "NONE" },
    combat: { countsAsBang: false, bangLimitApplied: false, drawOnPlay: 3 },
    drawOnPlay: 3,
    aiMeta: { role: "draw", baseKeepValue: 92 },
  }),
  def("GENERAL STORE", "HAND", {
    targeting: { scope: "ALL_LIVING", distance: "NONE" },
    checkApacheKid: true,
    aiMeta: { role: "draw", baseKeepValue: 54 },
  }),
  def("BEER", "HAND", {
    targeting: { scope: "SELF", distance: "NONE", allowSelf: true },
    healAmount: 1,
    aiMeta: { role: "heal", baseKeepValue: 62 },
  }),
  def("SALOON", "HAND", {
    targeting: { scope: "ALL_LIVING", distance: "NONE", allowSelf: true },
    healAmount: 1,
    checkApacheKid: true,
    aiMeta: { role: "heal", baseKeepValue: 50 },
  }),
  def("WHISKY", "HAND", {
    extraHandDiscard: 1,
    targeting: { scope: "SELF", distance: "NONE", allowSelf: true },
    healAmount: 2,
    aiMeta: { role: "heal", baseKeepValue: 58 },
  }),
  def("TEQUILA", "HAND", {
    extraHandDiscard: 1,
    targeting: { scope: "SINGLE_ANY", distance: "NONE", allowSelf: true },
    healAmount: 1,
    checkApacheKid: true,
    aiMeta: { role: "heal", baseKeepValue: 52 },
  }),

  // Reaction-only brown cards
  def("MISSED!", "REACTION_ONLY", {
    aiMeta: { role: "defense", baseKeepValue: 64 },
  }),
  def("DODGE", "REACTION_ONLY", {
    combat: { countsAsBang: false, bangLimitApplied: false, drawOnPlay: 1 },
    drawOnPlay: 1,
    aiMeta: { role: "defense", baseKeepValue: 76 },
  }),

  // Blue weapons
  def("VOLCANIC", "EQUIP_BLUE", {
    targeting: { scope: "SELF", distance: "NONE" },
    slotKey: "weapon",
    replacesExistingSlot: true,
    weaponRange: 1,
    aiMeta: { role: "equipment", baseKeepValue: 74, inPlayThreatValue: 84 },
  }),
  def("SCHOFIELD", "EQUIP_BLUE", {
    targeting: { scope: "SELF", distance: "NONE" },
    slotKey: "weapon",
    replacesExistingSlot: true,
    weaponRange: 2,
    aiMeta: { role: "equipment", baseKeepValue: 68, inPlayThreatValue: 70 },
  }),
  def("REMINGTON", "EQUIP_BLUE", {
    targeting: { scope: "SELF", distance: "NONE" },
    slotKey: "weapon",
    replacesExistingSlot: true,
    weaponRange: 3,
    aiMeta: { role: "equipment", baseKeepValue: 73, inPlayThreatValue: 77 },
  }),
  def("REV. CARABINE", "EQUIP_BLUE", {
    targeting: { scope: "SELF", distance: "NONE" },
    slotKey: "weapon",
    replacesExistingSlot: true,
    weaponRange: 4,
    aiMeta: { role: "equipment", baseKeepValue: 78, inPlayThreatValue: 84 },
  }),
  def("WINCHESTER", "EQUIP_BLUE", {
    targeting: { scope: "SELF", distance: "NONE" },
    slotKey: "weapon",
    replacesExistingSlot: true,
    weaponRange: 5,
    aiMeta: { role: "equipment", baseKeepValue: 83, inPlayThreatValue: 91 },
  }),

  // Blue passive equipment
  def("BARREL", "EQUIP_BLUE", {
    targeting: { scope: "SELF", distance: "NONE" },
    slotKey: "barrel",
    aiMeta: { role: "equipment", baseKeepValue: 84, inPlayThreatValue: 92 },
  }),
  def("MUSTANG", "EQUIP_BLUE", {
    targeting: { scope: "SELF", distance: "NONE" },
    slotKey: "horseDef",
    aiMeta: { role: "equipment", baseKeepValue: 78, inPlayThreatValue: 86 },
  }),
  def("SCOPE", "EQUIP_BLUE", {
    targeting: { scope: "SELF", distance: "NONE" },
    slotKey: "horseOff",
    aiMeta: { role: "equipment", baseKeepValue: 74, inPlayThreatValue: 76 },
  }),
  def("HIDEOUT", "EQUIP_BLUE", {
    targeting: { scope: "SELF", distance: "NONE" },
    slotKey: "hideout",
    aiMeta: { role: "equipment", baseKeepValue: 78, inPlayThreatValue: 84 },
  }),
  def("BINOCULAR", "EQUIP_BLUE", {
    targeting: { scope: "SELF", distance: "NONE" },
    slotKey: "binocular",
    aiMeta: { role: "equipment", baseKeepValue: 74, inPlayThreatValue: 76 },
  }),

  // Judgement cards
  def("JAIL", "JUDGEMENT", {
    targeting: { scope: "SINGLE_OTHER", distance: "NONE" },
    checkApacheKid: true,
    aiMeta: { role: "judgement", baseKeepValue: 76, inPlayThreatValue: 95 },
  }),
  def("DYNAMITE", "JUDGEMENT", {
    targeting: { scope: "SELF", distance: "NONE" },
    aiMeta: { role: "judgement", baseKeepValue: 24, inPlayThreatValue: 105 },
  }),

  // Green active cards
  def("PONY EXPRESS", "EQUIP_GREEN", {
    greenKind: "ACTIVE",
    targeting: { scope: "SELF", distance: "NONE" },
    combat: { countsAsBang: false, bangLimitApplied: false, drawOnPlay: 3 },
    drawOnPlay: 3,
    aiMeta: { role: "draw", baseKeepValue: 80, inPlayThreatValue: 88 },
  }),
  def("CANTEEN", "EQUIP_GREEN", {
    greenKind: "ACTIVE",
    targeting: { scope: "SELF", distance: "NONE", allowSelf: true },
    healAmount: 1,
    aiMeta: { role: "heal", baseKeepValue: 64, inPlayThreatValue: 62 },
  }),
  def("BUFFALO RIFLE", "EQUIP_GREEN", {
    greenKind: "ACTIVE",
    targeting: { scope: "SINGLE_OTHER", distance: "NONE" },
    combat: {
      countsAsBang: false,
      bangLimitApplied: false,
      reactionType: "BANG_DEFENSE",
      allowBarrel: true,
      allowJourdonnais: true,
    },
    checkApacheKid: true,
    aiMeta: { role: "attack", baseKeepValue: 66, inPlayThreatValue: 82 },
  }),
  def("PEPPERBOX", "EQUIP_GREEN", {
    greenKind: "ACTIVE",
    targeting: { scope: "SINGLE_OTHER", distance: "WEAPON_RANGE" },
    combat: {
      countsAsBang: false,
      bangLimitApplied: false,
      reactionType: "BANG_DEFENSE",
      allowBarrel: true,
      allowJourdonnais: true,
    },
    checkApacheKid: true,
    aiMeta: { role: "attack", baseKeepValue: 66, inPlayThreatValue: 66 },
  }),
  def("DERRINGER", "EQUIP_GREEN", {
    greenKind: "ACTIVE",
    targeting: { scope: "SINGLE_OTHER", distance: "EXACT_1" },
    combat: {
      countsAsBang: false,
      bangLimitApplied: false,
      reactionType: "BANG_DEFENSE",
      allowBarrel: true,
      allowJourdonnais: true,
      drawOnPlay: 1,
    },
    drawOnPlay: 1,
    checkApacheKid: true,
    aiMeta: { role: "attack", baseKeepValue: 66, inPlayThreatValue: 66 },
  }),
  def("KNIFE", "EQUIP_GREEN", {
    greenKind: "ACTIVE",
    targeting: { scope: "SINGLE_OTHER", distance: "EXACT_1" },
    combat: {
      countsAsBang: false,
      bangLimitApplied: false,
      reactionType: "BANG_DEFENSE",
      allowBarrel: true,
      allowJourdonnais: true,
    },
    checkApacheKid: true,
    aiMeta: { role: "attack", baseKeepValue: 66, inPlayThreatValue: 66 },
  }),
  def("HOWITZER", "EQUIP_GREEN", {
    greenKind: "ACTIVE",
    targeting: { scope: "ALL_OTHERS", distance: "NONE" },
    combat: {
      countsAsBang: false,
      bangLimitApplied: false,
      reactionType: "GATLING_DEFENSE",
      allowBarrel: true,
      allowJourdonnais: true,
    },
    checkApacheKid: true,
    aiMeta: { role: "aoe", baseKeepValue: 66, inPlayThreatValue: 82 },
  }),
  def("CAN CAN", "EQUIP_GREEN", {
    greenKind: "ACTIVE",
    targeting: {
      scope: "SINGLE_OTHER",
      distance: "NONE",
      cardSelection: "DESTROY_ONE",
    },
    checkApacheKid: true,
    manipulation: "DESTROY",
    aiMeta: { role: "manipulation", baseKeepValue: 72, inPlayThreatValue: 78 },
  }),
  def("CONESTOGA", "EQUIP_GREEN", {
    greenKind: "ACTIVE",
    targeting: {
      scope: "SINGLE_OTHER",
      distance: "NONE",
      cardSelection: "STEAL_ONE",
    },
    checkApacheKid: true,
    manipulation: "STEAL",
    aiMeta: { role: "manipulation", baseKeepValue: 72, inPlayThreatValue: 78 },
  }),

  // Green defense cards
  def("SOMBRERO", "EQUIP_GREEN", {
    greenKind: "DEFENSE",
    targeting: { scope: "SELF", distance: "NONE" },
    aiMeta: { role: "defense", baseKeepValue: 68, inPlayThreatValue: 72 },
  }),
  def("IRON PLATE", "EQUIP_GREEN", {
    greenKind: "DEFENSE",
    targeting: { scope: "SELF", distance: "NONE" },
    aiMeta: { role: "defense", baseKeepValue: 68, inPlayThreatValue: 72 },
  }),
  def("TEN GALLON HAT", "EQUIP_GREEN", {
    greenKind: "DEFENSE",
    targeting: { scope: "SELF", distance: "NONE" },
    aiMeta: { role: "defense", baseKeepValue: 68, inPlayThreatValue: 72 },
  }),
  def("BIBLE", "EQUIP_GREEN", {
    greenKind: "DEFENSE",
    targeting: { scope: "SELF", distance: "NONE" },
    combat: { countsAsBang: false, bangLimitApplied: false, drawOnPlay: 1 },
    drawOnPlay: 1,
    aiMeta: { role: "defense", baseKeepValue: 78, inPlayThreatValue: 84 },
  }),
];

const REGISTRY_BY_NAME = new Map<string, CardDefinition>(
  CARD_DEFINITIONS.map((entry) => [entry.name, entry])
);

const CLIENT_RULES_CATALOG: ClientCardRuleCatalog = Object.fromEntries(
  CARD_DEFINITIONS.map((entry) => [
    entry.name,
    {
      zone: entry.zone,
      extraHandDiscard: entry.extraHandDiscard,
      targetScope: entry.targeting.scope,
      targetDistance: entry.targeting.distance,
      countsAsBang: entry.combat.countsAsBang,
      ...(entry.greenKind ? { greenKind: entry.greenKind } : {}),
      ...(entry.manipulation ? { manipulation: entry.manipulation } : {}),
    },
  ])
);

function resolveCardName(cardOrName: EngineCard | string): string {
  const raw = typeof cardOrName === "string" ? cardOrName : cardOrName?.name || "";
  return normalizeEquipName(raw.trim().toUpperCase());
}

export class CardRegistry {
  // Lookup definition by card or name
  public static get(cardOrName: EngineCard | string): CardDefinition | undefined {
    return REGISTRY_BY_NAME.get(resolveCardName(cardOrName));
  }

  // Return all registered card definitions
  public static getAllDefinitions(): readonly CardDefinition[] {
    return CARD_DEFINITIONS;
  }

  // Check if extra discard required
  public static requiresExtraDiscard(cardOrName: EngineCard | string): boolean {
    return (this.get(cardOrName)?.extraHandDiscard ?? 0) > 0;
  }

  // Get required extra discard count
  public static getExtraDiscardCount(cardOrName: EngineCard | string): number {
    return this.get(cardOrName)?.extraHandDiscard ?? 0;
  }

  // Check steal or destroy card
  public static isManipulationCard(cardOrName: EngineCard | string): boolean {
    return Boolean(this.get(cardOrName)?.manipulation);
  }

  // Check area-targeting card
  public static isAreaCard(cardOrName: EngineCard | string): boolean {
    const name = resolveCardName(cardOrName);
    return name === "RICOCHET" || this.isManipulationCard(name);
  }

  // Check green defense card
  public static isGreenDefenseCard(cardOrName: EngineCard | string): boolean {
    return this.get(cardOrName)?.greenKind === "DEFENSE";
  }

  // Check green active card
  public static isGreenActiveCard(cardOrName: EngineCard | string): boolean {
    return this.get(cardOrName)?.greenKind === "ACTIVE";
  }

  // Check in-play equippable card
  public static isEquippableCard(cardOrName: EngineCard | string): boolean {
    const zone = this.get(cardOrName)?.zone;
    return zone === "EQUIP_BLUE" || zone === "EQUIP_GREEN" || zone === "JUDGEMENT";
  }

  // Check weapon card
  public static isWeaponCard(cardOrName: EngineCard | string): boolean {
    return this.get(cardOrName)?.slotKey === "weapon";
  }

  // Check if equip replaces slot
  public static replacesExistingSlot(cardOrName: EngineCard | string): boolean {
    return Boolean(this.get(cardOrName)?.replacesExistingSlot);
  }

  // Resolve equipment slot key
  public static getSlotKey(cardOrName: EngineCard | string): EquipmentSlotKey | undefined {
    return this.get(cardOrName)?.slotKey;
  }

  // Check self-targeting permission
  public static allowsSelfTarget(cardOrName: EngineCard | string): boolean {
    return Boolean(this.get(cardOrName)?.targeting.allowSelf);
  }

  // Export card rules metadata for clients
  public static exportClientRulesCatalog(): ClientCardRuleCatalog {
    return CLIENT_RULES_CATALOG;
  }

  // Check Phase 2 template playability
  public static canPlayInPhase2(
    card: EngineCard,
    state?: SimulationState,
    player?: EnginePlayer,
    options?: { skillsSuppressed?: boolean }
  ): boolean {
    const entry = this.get(card);
    if (!entry) return false;
    if (entry.zone !== "REACTION_ONLY") return true;
    if (
      entry.name === "MISSED!" &&
      player &&
      state &&
      !options?.skillsSuppressed &&
      (player.characters.some((c) => c.name === "Calamity Janet") ||
        player.copiedCharacter?.name === "Calamity Janet")
    ) {
      return true;
    }
    return false;
  }
}
