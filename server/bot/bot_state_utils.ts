import { CardRegistry } from "../engine/rules/cards/card_registry";
import { SkillRegistry } from "../engine/rules/cards/skill_registry";
import { EventRuleRegistry } from "../engine/rules/events/event_rule_registry";
import { EngineCard, Suit } from "../engine/types/cards";
import { PlayerCommand } from "../engine/types/actions";
import { SanitizedGameState, SanitizedPlayerState } from "../engine/core/state/fog_of_war";
import { InPlayCardEntry, VirtualTurnState } from "./bot_types";

export interface DistanceOverride {
  addedAttackerEquip?: EngineCard;
  removedDefenderCardId?: string;
}

function normalizeName(name: string): string {
  const upper = (name || "").trim().toUpperCase();
  if (upper === "BINOCULARS") return "BINOCULAR";
  return upper;
}

// Find player in sanitized snapshot
export function getPlayerById(
  snapshot: SanitizedGameState,
  playerId: string | undefined
): SanitizedPlayerState | undefined {
  if (!playerId) return undefined;
  return snapshot.players.find((p) => p.id === playerId);
}

// Get living players sorted by seat
export function getAlivePlayers(
  snapshot: SanitizedGameState,
  includeGhosts: boolean = true
): SanitizedPlayerState[] {
  return snapshot.players
    .filter((p) => !p.isDead && (includeGhosts ? p.hp > 0 || p.isGhost : !p.isGhost && p.hp > 0))
    .sort((a, b) => a.seatIndex - b.seatIndex);
}

// Get non-ghost living contenders
export function getLivingContenders(
  snapshot: SanitizedGameState
): SanitizedPlayerState[] {
  return getAlivePlayers(snapshot, false);
}

// Check character skill with event guard
export function hasSkill(
  player: SanitizedPlayerState | undefined,
  skillName: string,
  snapshot: SanitizedGameState
): boolean {
  if (!player) return false;
  const target = skillName.trim().toLowerCase();
  return SkillRegistry.getActiveDefinitions(player, snapshot).some(
    (def) => def.name.toLowerCase() === target || def.id.toLowerCase() === target
  );
}

// Check equipment active status
export function isEquipmentEffective(
  target: SanitizedPlayerState,
  turnPlayer: SanitizedPlayerState | undefined,
  snapshot: SanitizedGameState
): boolean {
  if (EventRuleRegistry.negatesEquipment(snapshot)) return false;
  if (
    turnPlayer &&
    turnPlayer.id !== target.id &&
    SkillRegistry.getActiveDefinitions(turnPlayer, snapshot).some(
      (def) => Boolean(def.passive?.negateOthersInPlayDuringOwnTurn)
    )
  ) {
    return false;
  }
  return true;
}

// Resolve card suit under active event
export function getEffectiveSuit(
  card: EngineCard,
  snapshot: SanitizedGameState
): Suit {
  return EventRuleRegistry.getEffectiveSuit(snapshot, card);
}

// Check suit immunity from active skills
export function isImmuneToCard(
  target: SanitizedPlayerState,
  card: EngineCard,
  attacker: SanitizedPlayerState,
  snapshot: SanitizedGameState
): boolean {
  if (target.id === attacker.id) return false;
  const suit = getEffectiveSuit(card, snapshot);
  return SkillRegistry.getActiveDefinitions(target, snapshot).some(
    (def) => def.passive?.immuneToOtherPlayersSuit === suit
  );
}

// List all equipped blue cards
export function getEquippedBlueCards(player: SanitizedPlayerState): EngineCard[] {
  const eq = player.equipments || {};
  const list: EngineCard[] = [];
  if (eq.weapon) list.push(eq.weapon);
  if (eq.horseDef) list.push(eq.horseDef);
  if (eq.horseOff) list.push(eq.horseOff);
  if (eq.barrel) list.push(eq.barrel);
  if (eq.extra) list.push(eq.extra);
  if (Array.isArray(eq.extras)) {
    for (const c of eq.extras) {
      if (c && !list.some((x) => x.id === c.id)) list.push(c);
    }
  }
  return list;
}

// Check duplicate equipped card name
export function hasEquippedByName(
  player: SanitizedPlayerState,
  cardName: string
): boolean {
  const target = normalizeName(cardName);
  return getEquippedBlueCards(player).some((c) => normalizeName(c.name) === target);
}

// List all cards in front of player
export function getAllInPlayCards(player: SanitizedPlayerState): InPlayCardEntry[] {
  const entries: InPlayCardEntry[] = [];
  for (const card of getEquippedBlueCards(player)) {
    entries.push({ area: "EQUIPMENT", card });
  }
  for (const g of player.greenCards || []) {
    entries.push({
      area: "GREEN",
      card: g.card,
      isDelay: g.isDelay,
      greenEntryId: g.id,
    });
  }
  for (const j of player.judgements || []) {
    entries.push({ area: "JUDGEMENT", card: j.card });
  }
  return entries;
}

// Shared seat distance computation
function computeDistanceFromSeats(
  alive: SanitizedPlayerState[],
  snapshot: SanitizedGameState,
  attacker: SanitizedPlayerState,
  attackerEquips: EngineCard[],
  defender: SanitizedPlayerState,
  defenderEquips: EngineCard[]
): number {
  if (attacker.id === defender.id) return 0;
  const fromIdx = alive.findIndex((p) => p.id === attacker.id);
  const toIdx = alive.findIndex((p) => p.id === defender.id);
  if (fromIdx === -1 || toIdx === -1) return Infinity;

  const isAmbush = EventRuleRegistry.usesAmbushDistance(snapshot);
  const count = alive.length;
  const diff = Math.abs(fromIdx - toIdx);
  const baseDistance = isAmbush ? 1 : Math.min(diff, count - diff);
  const turnPlayer = getPlayerById(snapshot, snapshot.turnPlayerId);

  let defMod = 0;
  if (isEquipmentEffective(defender, turnPlayer, snapshot)) {
    if (defenderEquips.some((c) => normalizeName(c.name) === "MUSTANG")) defMod += 1;
    if (defenderEquips.some((c) => normalizeName(c.name) === "HIDEOUT")) defMod += 1;
  }
  if (!isAmbush) {
    for (const def of SkillRegistry.getActiveDefinitions(defender, snapshot)) {
      defMod += def.passive?.defenseDistanceBonus ?? 0;
    }
  }

  let offMod = 0;
  if (isEquipmentEffective(attacker, turnPlayer, snapshot)) {
    if (attackerEquips.some((c) => normalizeName(c.name) === "SCOPE")) offMod += 1;
    if (attackerEquips.some((c) => normalizeName(c.name) === "BINOCULAR")) offMod += 1;
  }
  if (!isAmbush) {
    for (const def of SkillRegistry.getActiveDefinitions(attacker, snapshot)) {
      offMod -= def.passive?.offenseDistanceBonus ?? 0;
    }
  }

  return Math.max(1, baseDistance + defMod - offMod);
}

// Calculate distance with optional hypothetical overrides
export function calculateDistance(
  snapshot: SanitizedGameState,
  attacker: SanitizedPlayerState,
  defender: SanitizedPlayerState,
  override?: DistanceOverride
): number {
  if (attacker.id === defender.id) return 0;
  const alive = getAlivePlayers(snapshot, true);
  const defenderEquips = getEquippedBlueCards(defender).filter(
    (c) => c.id !== override?.removedDefenderCardId
  );
  const attackerEquips = [...getEquippedBlueCards(attacker)];
  if (override?.addedAttackerEquip) {
    attackerEquips.push(override.addedAttackerEquip);
  }
  return computeDistanceFromSeats(
    alive,
    snapshot,
    attacker,
    attackerEquips,
    defender,
    defenderEquips
  );
}

// Calculate distance against virtual turn state
export function calculateVirtualDistance(
  virtualState: VirtualTurnState,
  snapshot: SanitizedGameState,
  attackerId: string,
  defenderId: string
): number {
  if (attackerId === defenderId) return 0;
  const alive = getAlivePlayers(snapshot, true).filter((p) => {
    const m = virtualState.playerMetrics.get(p.id);
    return m ? m.survivalProb > 0 && (p.isGhost || m.hp > 0) : true;
  });
  const attacker = alive.find((p) => p.id === attackerId);
  const defender = alive.find((p) => p.id === defenderId);
  if (!attacker || !defender) return Infinity;
  const attackerEquips =
    virtualState.equipByPlayer.get(attackerId) ?? getEquippedBlueCards(attacker);
  const defenderEquips =
    virtualState.equipByPlayer.get(defenderId) ?? getEquippedBlueCards(defender);
  return computeDistanceFromSeats(
    alive,
    snapshot,
    attacker,
    attackerEquips,
    defender,
    defenderEquips
  );
}

// Get effective attacker weapon range
export function getWeaponRange(
  snapshot: SanitizedGameState,
  attacker: SanitizedPlayerState,
  overrideWeapon?: EngineCard
): number {
  const turnPlayer = getPlayerById(snapshot, snapshot.turnPlayerId);
  const weapon = overrideWeapon ?? attacker.equipments?.weapon;
  if (weapon && isEquipmentEffective(attacker, turnPlayer, snapshot)) {
    return weapon.weaponRange || 1;
  }
  return 1;
}

// Get allowed BANG! count per turn
export function getBangLimit(
  snapshot: SanitizedGameState,
  player: SanitizedPlayerState
): number {
  const turnPlayer = getPlayerById(snapshot, snapshot.turnPlayerId);
  const hasVolcanic =
    normalizeName(player.equipments?.weapon?.name || "") === "VOLCANIC" &&
    isEquipmentEffective(player, turnPlayer, snapshot);
  const hasUnlimitedSkill = SkillRegistry.getActiveDefinitions(player, snapshot).some(
    (def) => Boolean(def.passive?.unlimitedBang)
  );
  const baseLimit = hasVolcanic || hasUnlimitedSkill ? Infinity : 1;
  return EventRuleRegistry.getBangLimit(snapshot, player, baseLimit);
}

// Resolve Phase 3 hand limit from SkillRegistry
export function getPhase3HandLimit(
  player: SanitizedPlayerState,
  snapshot: SanitizedGameState
): number {
  for (const def of SkillRegistry.getActiveDefinitions(player, snapshot)) {
    if (def.passive?.phase3HandLimit !== undefined) {
      return def.passive.phase3HandLimit;
    }
  }
  return Math.max(0, Math.floor(player.hp));
}

// Check if active event blocks playing card
export function isCardBlockedByEvent(
  snapshot: SanitizedGameState,
  player: SanitizedPlayerState,
  card: EngineCard
): boolean {
  if (EventRuleRegistry.canPlayCard(snapshot, player, card)) return true;
  if (
    normalizeName(card.name) === "MISSED!" &&
    SkillRegistry.getActiveDefinitions(player, snapshot).some((def) =>
      Boolean(def.substitution?.allowMissedAsBang)
    ) &&
    EventRuleRegistry.canPlayCard(snapshot, player, { ...card, name: "BANG!" })
  ) {
    return true;
  }
  return false;
}

// Check if Beer heal is permitted
export function canUseBeerHeal(snapshot: SanitizedGameState): boolean {
  if (EventRuleRegistry.disablesBeerRescue(snapshot)) return false;
  return getLivingContenders(snapshot).length > 2;
}

// Check if card can act as Missed!
export function isHandMissedCard(
  card: EngineCard,
  player: SanitizedPlayerState,
  snapshot: SanitizedGameState,
  reactionType: string
): boolean {
  const name = normalizeName(card.name);
  if (name === "MISSED!") return true;
  if (reactionType === "EVENT_RUSSIAN_ROULETTE") return false;
  if (name === "DODGE") return true;
  const defs = SkillRegistry.getActiveDefinitions(player, snapshot);
  if (defs.some((def) => Boolean(def.substitution?.allowAnyHandAsMissed))) {
    return true;
  }
  if (name === "BANG!" && defs.some((def) => Boolean(def.substitution?.allowBangAsMissed))) {
    return true;
  }
  return false;
}

// Check if card can act as BANG! in reaction
export function isHandBangCard(
  card: EngineCard,
  player: SanitizedPlayerState,
  snapshot: SanitizedGameState
): boolean {
  const name = normalizeName(card.name);
  if (name === "BANG!") return true;
  if (
    name === "MISSED!" &&
    SkillRegistry.getActiveDefinitions(player, snapshot).some((def) =>
      Boolean(def.substitution?.allowMissedAsBang)
    )
  ) {
    return true;
  }
  return false;
}

// Build stable deduplication signature for command
export function buildCommandSignature(cmd: PlayerCommand): string {
  const discards = (cmd.discardCardIds || []).join(",");
  const chars = (cmd.characterIds || []).join(",");
  const action = cmd.payload?.action ?? cmd.payload?.choice ?? cmd.payload?.skillType ?? "";
  return [
    cmd.type,
    cmd.cardId ?? "",
    cmd.greenCardId ?? "",
    cmd.targetPlayerId ?? "",
    cmd.targetArea ?? "",
    cmd.targetCardId ?? "",
    discards,
    chars,
    String(action),
  ].join("|");
}
