export type ExpansionKind = "core" | "card_pack" | "event_pack";

export interface ExpansionManifest {
  id: string;
  label: string;
  kind: ExpansionKind;
  active: boolean;
  defaultEnabled: boolean;
  hostToggleable: boolean;
  providesCards?: boolean;
  providesCharacters?: boolean;
  providesEvents?: boolean;
  finalEventCode?: string;
  eventDeckSize?: number;
}

const BUILTIN_MANIFESTS: ExpansionManifest[] = [
  {
    id: "base",
    label: "Base Game",
    kind: "core",
    active: true,
    defaultEnabled: true,
    hostToggleable: false,
    providesCards: true,
    providesCharacters: true,
  },
  {
    id: "dodge_city",
    label: "Dodge City",
    kind: "card_pack",
    active: true,
    defaultEnabled: true,
    hostToggleable: true,
    providesCards: true,
    providesCharacters: true,
  },
  {
    id: "high_noon",
    label: "High Noon",
    kind: "event_pack",
    active: true,
    defaultEnabled: false,
    hostToggleable: true,
    providesEvents: true,
    finalEventCode: "EVENT_HN_HIGH_NOON",
    eventDeckSize: 13,
  },
  {
    id: "fistful_of_cards",
    label: "Fistful of Cards",
    kind: "event_pack",
    active: true,
    defaultEnabled: false,
    hostToggleable: true,
    providesEvents: true,
    finalEventCode: "EVENT_FOC_FISTFUL_OF_CARDS",
    eventDeckSize: 13,
  },
];

const MANIFEST_MAP = new Map<string, ExpansionManifest>(
  BUILTIN_MANIFESTS.map((m) => [m.id, m])
);

export class ExpansionManifestRegistry {
  // Register or update expansion manifest
  public static registerManifest(manifest: ExpansionManifest): void {
    MANIFEST_MAP.set(manifest.id, manifest);
  }

  // Lookup manifest by pack ID
  public static get(packId: string): ExpansionManifest | undefined {
    return MANIFEST_MAP.get(packId);
  }

  // Return all registered manifests
  public static getAllManifests(): ExpansionManifest[] {
    return Array.from(MANIFEST_MAP.values());
  }

  // Return selectable expansion packs for lobby
  public static getSelectableManifests(): ExpansionManifest[] {
    return Array.from(MANIFEST_MAP.values()).filter((m) => m.kind !== "core");
  }

  // Check if pack is unlocked
  public static isExpansionActive(packId: string): boolean {
    if (packId === "base") return true;
    return Boolean(MANIFEST_MAP.get(packId)?.active);
  }

  // Check if Host may toggle pack
  public static isHostToggleable(packId: string): boolean {
    const manifest = MANIFEST_MAP.get(packId);
    return Boolean(manifest && manifest.active && manifest.hostToggleable);
  }

  // Default enabled packs for new rooms
  public static getDefaultRoomExpansions(): string[] {
    const defaults = Array.from(MANIFEST_MAP.values())
      .filter((m) => m.active && m.defaultEnabled)
      .map((m) => m.id);
    return Array.from(new Set(["base", ...defaults]));
  }

  // Validate requested packs and return disallowed IDs
  public static findDisallowedExpansions(expansions?: string[] | null): string[] {
    if (!expansions) return [];
    const disallowed: string[] = [];
    for (const raw of expansions) {
      const id = String(raw || "").trim();
      if (!id || id === "base") continue;
      if (!this.isHostToggleable(id)) {
        disallowed.push(id);
      }
    }
    return disallowed;
  }

  // Sanitize room expansion list keeping base
  public static sanitizeRoomExpansions(expansions?: string[] | null): string[] {
    if (!expansions) {
      return this.getDefaultRoomExpansions();
    }
    const allowed = expansions
      .map((id) => String(id || "").trim())
      .filter((id) => id !== "base" && this.isHostToggleable(id));
    return ["base", ...Array.from(new Set(allowed))];
  }
}

export interface ExpansionOptionConfig {
  id: string;
  label: string;
  kind: ExpansionKind;
  active: boolean;
  defaultEnabled: boolean;
  hostToggleable: boolean;
}

// Return live selectable expansion catalog
export function getExpansionCatalog(): ExpansionOptionConfig[] {
  return ExpansionManifestRegistry.getSelectableManifests().map((m) => ({
    id: m.id,
    label: m.label,
    kind: m.kind,
    active: m.active,
    defaultEnabled: m.defaultEnabled,
    hostToggleable: m.hostToggleable,
  }));
}

// Check expansion active status
export function isExpansionActive(packId: string): boolean {
  return ExpansionManifestRegistry.isExpansionActive(packId);
}

// Keep base and active expansions
export function filterActiveExpansions(expansions?: string[] | null): string[] {
  if (!expansions) return ["base"];
  const filtered = expansions.filter((id) => isExpansionActive(id));
  return Array.from(new Set(["base", ...filtered]));
}
