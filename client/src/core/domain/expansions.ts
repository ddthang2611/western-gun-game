import type { EventCapabilities, ExpansionOptionInfo } from "./types";

export const TABLE_SIZE_OPTIONS = [3, 4, 5, 6, 7, 8] as const;

export const DEFAULT_EVENT_CAPABILITIES: EventCapabilities = {
  canRicochet: false,
  canSniperCombo: false,
  allowsDeadManRevive: false,
  allowsGhostTown: false,
  negatesEquipment: false,
  suppressesSkills: false,
  drawsFromDiscardPile: false,
  disablesBeerRescue: false,
  forbidsBeer: false,
  forbidsTurnBang: false,
  forbidsInPlayCards: false,
  effectiveSuitOverride: null,
};

export interface EventModifierFlag {
  kind: "ccw" | "hangover" | "lasso";
  labelKey: string;
}

// Resolve event pack label key
export function resolveEventPackLabelKey(
  pack?: string
): "table.eventPackFistful" | "table.eventPackHighNoon" {
  return pack === "fistful" || pack === "fistful_of_cards"
    ? "table.eventPackFistful"
    : "table.eventPackHighNoon";
}

// Collect active event modifier flags
export function getActiveEventModifierFlags(params: {
  direction?: 1 | -1;
  skillsSuppressed?: boolean;
  equipmentNegated?: boolean;
}): EventModifierFlag[] {
  const flags: EventModifierFlag[] = [];
  if (params.direction === -1) {
    flags.push({ kind: "ccw", labelKey: "table.directionReverse" });
  }
  if (params.skillsSuppressed) {
    flags.push({ kind: "hangover", labelKey: "table.eventHangoverTag" });
  }
  if (params.equipmentNegated) {
    flags.push({ kind: "lasso", labelKey: "table.eventLassoTag" });
  }
  return flags;
}

export const BASE_EXPANSION_INFO: ExpansionOptionInfo = {
  id: "base",
  label: "Base Game",
  kind: "core",
  active: true,
  defaultEnabled: true,
  hostToggleable: false,
};

export const DEFAULT_EXPANSION_CATALOG: ExpansionOptionInfo[] = [
  {
    id: "dodge_city",
    label: "Dodge City",
    kind: "card_pack",
    active: true,
    defaultEnabled: true,
    hostToggleable: true,
  },
  {
    id: "high_noon",
    label: "High Noon",
    kind: "event_pack",
    active: true,
    defaultEnabled: false,
    hostToggleable: true,
  },
  {
    id: "fistful_of_cards",
    label: "Fistful of Cards",
    kind: "event_pack",
    active: true,
    defaultEnabled: false,
    hostToggleable: true,
  },
];

// Merge server catalog with fallback defaults
export function resolveExpansionCatalog(
  catalog?: ExpansionOptionInfo[]
): ExpansionOptionInfo[] {
  if (!catalog || catalog.length === 0) {
    return DEFAULT_EXPANSION_CATALOG;
  }
  const byId = new Map(DEFAULT_EXPANSION_CATALOG.map((item) => [item.id, item]));
  return catalog
    .filter((item) => item.id !== "base")
    .map((item) => {
      const fallback = byId.get(item.id);
      return {
        ...fallback,
        ...item,
        defaultEnabled: item.defaultEnabled ?? fallback?.defaultEnabled ?? item.active,
        hostToggleable:
          item.hostToggleable ?? fallback?.hostToggleable ?? Boolean(item.active),
      };
    });
}

// Check if Host may toggle pack
export function isExpansionHostToggleable(exp: ExpansionOptionInfo): boolean {
  if (exp.id === "base" || exp.kind === "core") return false;
  return Boolean(exp.active && (exp.hostToggleable ?? true));
}

// Compute default enabled pack IDs
export function getDefaultSelectedExpansions(
  catalog?: ExpansionOptionInfo[]
): string[] {
  return resolveExpansionCatalog(catalog)
    .filter((exp) => isExpansionHostToggleable(exp) && (exp.defaultEnabled ?? true))
    .map((exp) => exp.id);
}

// Format active expansion labels for summary
export function formatActiveExpansionsSummary(
  expansions: string[] | undefined,
  catalog?: ExpansionOptionInfo[]
): string {
  const activeIds = new Set(expansions && expansions.length > 0 ? expansions : ["base"]);
  const resolved = resolveExpansionCatalog(catalog);
  const labels = [BASE_EXPANSION_INFO.label];
  for (const exp of resolved) {
    if (exp.active && activeIds.has(exp.id)) {
      labels.push(exp.label);
    }
  }
  return labels.join(" + ");
}
