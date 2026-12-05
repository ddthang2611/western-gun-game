import {
  ExpansionKind,
  ExpansionManifest,
  ExpansionManifestRegistry,
} from "../expansions/expansion_manifest";

export type { ExpansionKind, ExpansionManifest };

export interface ExpansionOptionConfig {
  id: string;
  label: string;
  kind: ExpansionKind;
  active: boolean;
  defaultEnabled: boolean;
  hostToggleable: boolean;
}

export const EXPANSION_CONFIG: ExpansionOptionConfig[] =
  ExpansionManifestRegistry.getSelectableManifests().map((m) => ({
    id: m.id,
    label: m.label,
    kind: m.kind,
    active: m.active,
    defaultEnabled: m.defaultEnabled,
    hostToggleable: m.hostToggleable,
  }));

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
