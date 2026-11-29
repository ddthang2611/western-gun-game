import type { Card, CardTacticalTag } from "../types/game";
import { normalizeEquipmentName } from "./equipments";

const EQUIPMENT_SLOT_BY_TEMPLATE: Record<string, CardTacticalTag> = {
  base_volcanic: "slot_1",
  base_schofield: "slot_1",
  base_remington: "slot_1",
  dc_remington: "slot_1",
  base_carabine: "slot_1",
  dc_carabine: "slot_1",
  base_winchester: "slot_1",
  base_barrel: "slot_2",
  dc_barrel: "slot_2",
  base_mustang: "slot_3",
  dc_mustang: "slot_3",
  base_scope: "slot_4",
  dc_hideout: "slot_5",
  dc_binocular: "slot_6",
};

const EQUIPMENT_SLOT_BY_NAME: Record<string, CardTacticalTag> = {
  VOLCANIC: "slot_1",
  SCHOFIELD: "slot_1",
  REMINGTON: "slot_1",
  "REV. CARABINE": "slot_1",
  CARABINE: "slot_1",
  WINCHESTER: "slot_1",
  BARREL: "slot_2",
  MUSTANG: "slot_3",
  SCOPE: "slot_4",
  HIDEOUT: "slot_5",
  BINOCULAR: "slot_6",
};

const DEFENSIVE_TEMPLATES = new Set([
  "base_beer",
  "dc_beer",
  "base_missed",
  "dc_missed",
  "base_saloon",
  "dc_dodge",
  "dc_tequila",
  "dc_whisky",
  "base_stagecoach",
  "base_wells_fargo",
  "base_general_store",
  "dc_general_store",
  "dc_bible",
  "dc_canteen",
  "dc_iron_plate",
  "dc_sombrero",
  "dc_ten_gallon_hat",
  "dc_pony_express",
]);

const DEFENSIVE_NAMES = new Set([
  "BEER",
  "MISSED!",
  "MISSED",
  "SALOON",
  "DODGE",
  "TEQUILA",
  "WHISKY",
  "STAGECOACH",
  "WELLS FARGO",
  "GENERAL STORE",
  "BIBLE",
  "CANTEEN",
  "IRON PLATE",
  "SOMBRERO",
  "TEN GALLON HAT",
  "PONY EXPRESS",
]);

// Resolve card tactical classification with DB tag priority
export function resolveCardTacticalTag(
  card?: Pick<Card, "templateId" | "name" | "border" | "range" | "tacticalTag"> | null
): CardTacticalTag | undefined {
  if (!card) return undefined;
  if (card.tacticalTag) return card.tacticalTag;
  if (card.templateId) {
    const slotTag = EQUIPMENT_SLOT_BY_TEMPLATE[card.templateId];
    if (slotTag) return slotTag;
    if (DEFENSIVE_TEMPLATES.has(card.templateId)) return "defensive";
    return "offensive";
  }
  if (card.range) return "slot_1";
  const upper = normalizeEquipmentName(card.name);
  const slotByName = EQUIPMENT_SLOT_BY_NAME[upper];
  if (slotByName) return slotByName;
  if (DEFENSIVE_NAMES.has(upper)) return "defensive";
  return "offensive";
}
