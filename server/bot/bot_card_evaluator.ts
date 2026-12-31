import { CardRegistry } from "../engine/rules/cards/card_registry";
import { SkillRegistry } from "../engine/rules/cards/skill_registry";
import { EngineCard } from "../engine/types/cards";
import { EngineCharacter, RoleType } from "../engine/types/state";
import { SanitizedGameState, SanitizedPlayerState } from "../engine/core/state/fog_of_war";
import { BotDecisionContext, ManipulationStance } from "./bot_types";
import {
  canUseBeerHeal,
  getAllInPlayCards,
  getEquippedBlueCards,
  getLivingContenders,
  getPlayerById,
  getWeaponRange,
  hasEquippedByName,
  isEquipmentEffective,
} from "./bot_state_utils";

function norm(name: string): string {
  const u = (name || "").trim().toUpperCase();
  return u === "BINOCULARS" ? "BINOCULAR" : u;
}

// Score character candidate for role selection
export function evaluateCharacterForRole(
  char: EngineCharacter,
  role: RoleType,
  is3PlayerVariant: boolean
): number {
  const weights =
    SkillRegistry.get(char.name)?.aiMeta?.roleWeights ??
    SkillRegistry.get(char.id)?.aiMeta?.roleWeights;
  let score = weights ? weights[role] : 72;
  if (is3PlayerVariant) {
    // 3P Quarry favors burst and sustainability
    score = weights ? weights.outlaw * 0.55 + weights.renegade * 0.45 : 74;
  }
  score += (char.baseHp || 4) * 3.5;
  return score;
}

// Score contextual keep value K(c) in [0, 100]
export function evaluateKeepValue(
  card: EngineCard,
  ctx: BotDecisionContext
): number {
  const { snapshot, me, hand, myRole } = ctx;
  const name = norm(card.name);
  const def = CardRegistry.get(card);
  const baseKeep = def?.aiMeta?.baseKeepValue ?? 45;
  const living = getLivingContenders(snapshot).length;
  const hpRatio = me.maxHp > 0 ? me.hp / me.maxHp : 0.5;
  const lowHp = me.hp <= 2;
  const criticalHp = me.hp <= 1;

  const activeSkills = SkillRegistry.getActiveDefinitions(me, snapshot);
  const isCalamity = activeSkills.some((d) => Boolean(d.substitution?.allowMissedAsBang));
  const isWilly = activeSkills.some((d) => Boolean(d.passive?.unlimitedBang));
  const isTequilaJoe = activeSkills.some((d) => (d.passive?.beerHealAmount ?? 1) > 1);
  const isJose = activeSkills.some((d) => d.activeSkill?.code === "JOSE_DELGADO_DRAW");
  const isElena = activeSkills.some((d) => Boolean(d.substitution?.allowAnyHandAsMissed));
  const isLuckyDuke = activeSkills.some((d) => (d.passive?.drawCheckFlipCount ?? 1) > 1);
  const hasVolcanic = norm(me.equipments?.weapon?.name || "") === "VOLCANIC";
  const hasBarrel = Boolean(me.equipments?.barrel);

  const missedCount = hand.filter((c) => {
    const n = norm(c.name);
    return n === "MISSED!" || n === "DODGE";
  }).length;

  // Immediate card draw engines
  if (name === "WELLS FARGO" || name === "STAGECOACH" || name === "PONY EXPRESS" || name === "GENERAL STORE") {
    return baseKeep;
  }

  // Defense cards
  if (name === "DODGE") {
    const v = baseKeep + (lowHp ? 14 : 0) + (criticalHp ? 8 : 0) - Math.max(0, missedCount - 2) * 8;
    return clamp(v, 35, 98);
  }
  if (name === "MISSED!") {
    let v = baseKeep + (lowHp ? 16 : 0) + (criticalHp ? 10 : 0) - (hasBarrel ? 6 : 0);
    if (isCalamity) v += 10;
    v -= Math.max(0, missedCount - 2) * 10;
    return clamp(v, 28, 95);
  }
  if (name === "BIBLE") return clamp(baseKeep + (lowHp ? 12 : 0), 40, 95);
  if (name === "SOMBRERO" || name === "IRON PLATE" || name === "TEN GALLON HAT") {
    const dup = (me.greenCards || []).some((g) => norm(g.card.name) === name);
    return dup ? 22 : clamp(baseKeep + (lowHp ? 12 : 0), 35, 88);
  }

  // Healing cards
  if (name === "BEER") {
    if (!canUseBeerHeal(snapshot)) return isElena ? 38 : 16;
    let v = baseKeep + (lowHp ? 24 : 0) + (criticalHp ? 12 : 0) + (isTequilaJoe ? 10 : 0);
    if (myRole === "renegade" || myRole === "sheriff") v += 6;
    return clamp(v, 20, 99);
  }
  if (name === "WHISKY") {
    let v = baseKeep + (lowHp ? 22 : 0) + (hpRatio <= 0.5 ? 10 : 0);
    if (hand.length <= 1) v -= 20;
    return clamp(v, 22, 92);
  }
  if (name === "TEQUILA") {
    let v = baseKeep + (lowHp ? 16 : 0) + (myRole === "deputy" ? 14 : 0);
    if (hand.length <= 1) v -= 18;
    return clamp(v, 20, 86);
  }
  if (name === "SALOON") {
    let v = baseKeep + (lowHp ? 14 : 0) + (myRole === "deputy" ? 10 : 0);
    if (living === 2) v -= 18;
    return clamp(v, 20, 82);
  }
  if (name === "CANTEEN") {
    const dup = (me.greenCards || []).some((g) => norm(g.card.name) === "CANTEEN");
    return dup ? 20 : clamp(baseKeep + (lowHp ? 16 : 0), 30, 86);
  }

  // Control and manipulation
  if (name === "PANIC!" || name === "CAT BALOU") return baseKeep;
  if (name === "RAG TIME") return hand.length >= 2 ? baseKeep : 40;
  if (name === "CAN CAN" || name === "CONESTOGA") {
    const dup = (me.greenCards || []).some((g) => norm(g.card.name) === name);
    return dup ? 22 : baseKeep;
  }
  if (name === "JAIL") return living > 2 ? baseKeep : 68;
  if (name === "DYNAMITE") {
    return isLuckyDuke ? 52 : baseKeep;
  }

  // Offensive cards
  if (name === "BANG!") {
    let v = baseKeep;
    if (isWilly || hasVolcanic) v += 18;
    if (isCalamity) v += 12;
    if (myRole === "outlaw") v += 6;
    const bangCount = hand.filter((c) => norm(c.name) === "BANG!").length;
    if (!isWilly && !hasVolcanic && bangCount >= 3) v -= 12;
    return clamp(v, 30, 88);
  }
  if (name === "GATLING" || name === "INDIANS!" || name === "PUNCH") return baseKeep;
  if (name === "DUEL") return baseKeep + (myRole === "outlaw" ? 6 : 0);
  if (name === "SPRINGFIELD") return hand.length >= 2 ? baseKeep : 34;
  if (name === "BRAWL") return living >= 3 && hand.length >= 2 ? baseKeep : 28;
  if (
    name === "BUFFALO RIFLE" ||
    name === "PEPPERBOX" ||
    name === "DERRINGER" ||
    name === "KNIFE" ||
    name === "HOWITZER"
  ) {
    const dup = (me.greenCards || []).some((g) => norm(g.card.name) === name);
    return dup ? 20 : baseKeep;
  }

  // Blue passive equipment
  if (name === "BARREL") {
    if (hasEquippedByName(me, "BARREL")) return isJose ? 50 : 18;
    return baseKeep + (lowHp ? 8 : 0);
  }
  if (name === "MUSTANG" || name === "HIDEOUT") {
    if (hasEquippedByName(me, name)) return isJose ? 48 : 18;
    return baseKeep + (lowHp ? 8 : 0);
  }
  if (name === "SCOPE" || name === "BINOCULAR") {
    if (hasEquippedByName(me, name)) return isJose ? 48 : 18;
    return baseKeep;
  }

  // Blue weapons
  if (def?.slotKey === "weapon" || card.weaponRange) {
    if (name === "VOLCANIC") {
      if (hasVolcanic) return isJose ? 48 : 18;
      return baseKeep;
    }
    const curRange = getWeaponRange(snapshot, me);
    const newRange = card.weaponRange ?? def?.weaponRange ?? 1;
    if (norm(me.equipments?.weapon?.name || "") === name) {
      return isJose ? 48 : 16;
    }
    if (newRange > curRange) return 58 + newRange * 5;
    return isJose ? 46 : 22;
  }

  return baseKeep;
}

// Score in-play card value across 3-band stance
export function evaluateInPlayCardValue(
  card: EngineCard,
  area: "EQUIPMENT" | "GREEN" | "JUDGEMENT",
  owner: SanitizedPlayerState,
  stanceOrIsEnemy: ManipulationStance | boolean,
  turnUrgency: number = 1
): number {
  const stance: ManipulationStance =
    typeof stanceOrIsEnemy === "boolean"
      ? stanceOrIsEnemy
        ? "HOSTILE"
        : "ALLY_RESCUE"
      : stanceOrIsEnemy;
  const urgency = clamp(turnUrgency, 0, 1);
  const name = norm(card.name);

  if (area === "JUDGEMENT") {
    if (name === "JAIL") {
      if (stance === "ALLY_RESCUE") return 95 * (0.75 + 0.25 * urgency);
      if (stance === "NEUTRAL") return -80;
      return -Infinity;
    }
    if (name === "DYNAMITE") {
      if (stance === "ALLY_RESCUE") return 105 * (0.75 + 0.25 * urgency);
      if (stance === "NEUTRAL") return -35;
      return -60;
    }
    if (stance === "ALLY_RESCUE") return 40 * (0.75 + 0.25 * urgency);
    return stance === "NEUTRAL" ? -40 : -60;
  }

  if (stance === "ALLY_RESCUE") return -90;
  if (stance === "NEUTRAL") return -40;

  const def = CardRegistry.get(card);
  const hostileMult = 0.85 + 0.15 * urgency;
  let baseThreat = def?.aiMeta?.inPlayThreatValue ?? (area === "EQUIPMENT" ? 60 : 66);

  if (area === "EQUIPMENT") {
    if (name === "VOLCANIC") {
      baseThreat = owner.handCount >= 2 ? 94 : 74;
    } else if (card.weaponRange && !def?.aiMeta?.inPlayThreatValue) {
      baseThreat = 56 + card.weaponRange * 7;
    }
  } else if (name === "CANTEEN") {
    baseThreat = owner.hp <= 2 ? 78 : 62;
  }

  return baseThreat * hostileMult;
}

// Estimate target defensive capacity E_def(i)
export function estimateTargetDefense(
  target: SanitizedPlayerState,
  snapshot: SanitizedGameState
): number {
  const turnPlayer = getPlayerById(snapshot, snapshot.turnPlayerId);
  const equipEffective = isEquipmentEffective(target, turnPlayer, snapshot);
  const targetSkills = SkillRegistry.getActiveDefinitions(target, snapshot);
  let def = 0;

  if (equipEffective && Boolean(target.equipments?.barrel)) {
    def += 0.25;
  }
  if (targetSkills.some((d) => Boolean(d.passive?.innateBarrel))) {
    def += 0.25;
  }
  if (equipEffective) {
    const readyGreenDef = (target.greenCards || []).filter(
      (g) => !g.isDelay && CardRegistry.isGreenDefenseCard(g.card)
    ).length;
    def += readyGreenDef * 0.9;
  }

  const perCardRate = targetSkills.some((d) => Boolean(d.substitution?.allowAnyHandAsMissed))
    ? 0.85
    : targetSkills.some((d) => Boolean(d.substitution?.allowBangAsMissed))
    ? 0.48
    : 0.3;
  def += Math.min(target.handCount, 6) * perCardRate;
  return def;
}

// Count defensive in-play cards on player
export function countTargetInPlayCount(target: SanitizedPlayerState): number {
  return getAllInPlayCards(target).length;
}

// Evaluate blue card discard cost for Jose Delgado
export function evaluateBlueCardForJose(
  card: EngineCard,
  ctx: BotDecisionContext
): number {
  const { me, snapshot } = ctx;
  const name = norm(card.name);
  if (hasEquippedByName(me, name)) return 10;
  const def = CardRegistry.get(card);
  if (def?.slotKey === "weapon" || card.weaponRange) {
    const cur = getWeaponRange(snapshot, me);
    const next = card.weaponRange ?? def?.weaponRange ?? 1;
    if (name !== "VOLCANIC" && next <= cur) return 14;
  }
  if (name === "DYNAMITE") return 12;
  return evaluateKeepValue(card, ctx);
}

// Check if equipped blue cards include any item
export function hasAnyBlueEquipment(player: SanitizedPlayerState): boolean {
  return getEquippedBlueCards(player).length > 0;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
