import { CardRegistry } from "../../engine/rules/cards/card_registry";
import { PlayerCommand } from "../../engine/types/actions";
import { EngineCard } from "../../engine/types/cards";
import { BotActionCandidate, BotDecisionContext } from "../bot_types";
import {
  buildCommandSignature,
  calculateDistance,
  getLivingContenders,
  getWeaponRange,
  hasEquippedByName,
  hasSkill,
  isImmuneToCard,
} from "../bot_state_utils";
import { evaluateKeepValue } from "../bot_card_evaluator";
import {
  computeHostility,
  estimateLivingRoleCount,
  evaluateTargetStrategicModifiers,
  pickBestManipulationArea,
  resolveManipulationStance,
  scoreJailTarget,
} from "../bot_target_scorer";

export function norm(name: string): string {
  const u = (name || "").trim().toUpperCase();
  return u === "BINOCULARS" ? "BINOCULAR" : u;
}

export function pushCand(
  out: BotActionCandidate[],
  command: PlayerCommand,
  score: number,
  reason: string
): void {
  out.push({
    command,
    score,
    reason,
    signature: buildCommandSignature(command),
  });
}

export function pickCheapestExtraDiscard(
  excludeCardId: string,
  ctx: BotDecisionContext
): EngineCard | null {
  const others = ctx.hand.filter((c) => c.id !== excludeCardId);
  if (others.length === 0) return null;
  others.sort((a, b) => evaluateKeepValue(a, ctx) - evaluateKeepValue(b, ctx));
  return others[0];
}

export function countBangCardsInHand(
  ctx: BotDecisionContext,
  excludeId?: string
): number {
  const isCalamity = hasSkill(ctx.me, "Calamity Janet", ctx.snapshot);
  return ctx.hand.filter((c) => {
    if (c.id === excludeId) return false;
    const n = norm(c.name);
    return n === "BANG!" || (n === "MISSED!" && isCalamity);
  }).length;
}

// Compute weapon and scope unlock bonus
export function computeRangeUnlockBonus(
  ctx: BotDecisionContext,
  mod: { addedEquip?: EngineCard; overrideWeapon?: EngineCard }
): number {
  const { snapshot, me, botId } = ctx;
  const readyAttacks = countBangCardsInHand(ctx);
  if (readyAttacks === 0) return 0;

  const curRange = getWeaponRange(snapshot, me);
  const nextRange = mod.overrideWeapon
    ? getWeaponRange(snapshot, me, mod.overrideWeapon)
    : curRange;

  let unlockedBest = 0;
  for (const target of ctx.alivePlayers) {
    if (target.id === botId) continue;
    const h = computeHostility(target, ctx);
    if (h <= 25) continue;
    const curDist = calculateDistance(snapshot, me, target);
    const nextDist = mod.addedEquip
      ? calculateDistance(snapshot, me, target, { addedAttackerEquip: mod.addedEquip })
      : curDist;
    if (curDist > curRange && nextDist <= nextRange) {
      unlockedBest = Math.max(unlockedBest, 42 + Math.min(2, readyAttacks) * 16 + (target.hp <= 1 ? 20 : 0));
    }
  }
  return unlockedBest;
}

// Score AOE attack net value
export function scoreAoeAttack(card: EngineCard, ctx: BotDecisionContext): number {
  const { snapshot, me, botId } = ctx;
  let total = 0;
  let hitEnemies = 0;

  for (const target of ctx.alivePlayers) {
    if (target.id === botId) continue;
    if (isImmuneToCard(target, card, me, snapshot)) continue;

    const h = computeHostility(target, ctx);
    const b = ctx.beliefs.get(target.id) ?? { deputy: 0.25, outlaw: 0.5, renegade: 0.25 };
    const pDeputy = target.role === "deputy" ? 1 : target.role === "UNKNOWN" ? b.deputy : 0;
    const estOutlaws = estimateLivingRoleCount(ctx, "outlaw");

    // Block catastrophic friendly lethal AOE
    if (ctx.myRole === "sheriff" && target.hp <= 1 && pDeputy >= 0.35) {
      return -200;
    }
    if (ctx.myRole === "deputy" && target.isSheriff && target.hp <= 1) {
      return -200;
    }
    if (ctx.myRole === "renegade" && target.isSheriff && target.hp <= 1 && estOutlaws >= 0.5) {
      return -250;
    }

    if (h > 20) {
      hitEnemies += 1;
      total += h * 0.48 + (target.hp <= 1 ? 18 : 0);
    } else if (h < -20) {
      total += h * (target.hp <= 2 ? 0.75 : 0.45);
    }

    if (ctx.difficulty === "hard") {
      total += evaluateTargetStrategicModifiers(target, ctx, {
        isAoe: true,
        ...(target.isGhost ? { killProb: 0 } : {}),
      }).totalDelta;
    }
  }

  return hitEnemies > 0 ? total : -50;
}

// Score Brawl across targets with 3-band stance
export function scoreBrawlPlay(card: EngineCard, ctx: BotDecisionContext): number {
  const { snapshot, me, botId } = ctx;
  let total = 0;
  for (const target of ctx.alivePlayers) {
    if (target.id === botId) continue;
    if (isImmuneToCard(target, card, me, snapshot)) continue;

    const stance = resolveManipulationStance(target, ctx);
    if (stance === "NEUTRAL") continue;

    const sel = pickBestManipulationArea(target, false, ctx, {
      allowHand: true,
      sourceCard: card,
      selfPlacedJailCardIds: ctx.selfPlacedJailCardIds,
    });
    if (!sel) continue;

    if (stance === "ALLY_RESCUE") {
      const isRescueJudgement = sel.targetArea === "JUDGEMENT" && sel.utility > 0;
      if (isRescueJudgement || sel.utility < 0) {
        total += sel.utility * 0.65;
      }
      continue;
    }

    total += sel.utility * 0.65;
  }
  return total;
}

// Score Saloon across injured players
export function scoreSaloonPlay(card: EngineCard, ctx: BotDecisionContext): number {
  const { snapshot, me, botId } = ctx;
  let total = 0;
  for (const target of ctx.alivePlayers) {
    if (target.isGhost || target.hp >= target.maxHp) continue;
    if (target.id !== botId && isImmuneToCard(target, card, me, snapshot)) continue;
    if (target.id === botId) {
      total += me.hp <= 1 ? 95 : me.hp <= 2 ? 62 : 24;
    } else {
      const h = computeHostility(target, ctx);
      if (h < -25) {
        total += target.hp <= 2 ? 65 : 30;
      } else if (h > 25) {
        total -= target.hp <= 2 ? 52 : 28;
      }
    }
  }
  return total;
}

// Evaluate equip, green, or judgement play
export function evaluateEquipOrJudgement(
  card: EngineCard,
  zone: "EQUIP_BLUE" | "EQUIP_GREEN" | "JUDGEMENT",
  ctx: BotDecisionContext,
  out: BotActionCandidate[]
): void {
  const { snapshot, me, botId } = ctx;
  const name = norm(card.name);

  if (zone === "JUDGEMENT") {
    if (name === "JAIL") {
      for (const target of ctx.alivePlayers) {
        const s = scoreJailTarget(target, ctx, card);
        if (s > 18) {
          pushCand(
            out,
            { playerId: botId, type: "PLAY_CARD", cardId: card.id, targetPlayerId: target.id },
            s + 10,
            "play_jail"
          );
        }
      }
      return;
    }

    if (name === "DYNAMITE") {
      if ((me.judgements || []).some((j) => j.type === "DYNAMITE" || norm(j.card.name) === "DYNAMITE")) {
        return;
      }
      const isLucky = hasSkill(me, "Lucky Duke", snapshot);
      const living = getLivingContenders(snapshot).length;
      if ((isLucky && living >= 4) || (ctx.myRole === "outlaw" && living >= 5 && me.hp >= 3)) {
        pushCand(out, { playerId: botId, type: "PLAY_CARD", cardId: card.id }, isLucky ? 42 : 24, "play_dynamite");
      }
      return;
    }
  }

  if (zone === "EQUIP_GREEN") {
    if ((me.greenCards || []).some((g) => norm(g.card.name) === name)) return;
    const base = CardRegistry.isGreenDefenseCard(card) ? 74 : 68;
    const bonus = name === "PONY EXPRESS" || name === "BIBLE" ? 14 : 0;
    pushCand(out, { playerId: botId, type: "PLAY_CARD", cardId: card.id }, base + bonus, `place_green_${name}`);
    return;
  }

  // Blue equipment
  const def = CardRegistry.get(card);
  const isWeapon = def?.slotKey === "weapon" || Boolean(card.weaponRange);

  if (!isWeapon) {
    if (name === "BARREL" && me.equipments?.barrel) return;
    if (name === "MUSTANG" && me.equipments?.horseDef) return;
    if (name === "SCOPE" && me.equipments?.horseOff) return;
    if (hasEquippedByName(me, name)) return;

    let score = name === "BARREL" ? 96 : name === "MUSTANG" || name === "HIDEOUT" ? 90 : 82;

    if (name === "SCOPE" || name === "BINOCULAR") {
      score += computeRangeUnlockBonus(ctx, { addedEquip: card });
    }
    pushCand(out, { playerId: botId, type: "PLAY_CARD", cardId: card.id }, score, `equip_${name}`);
    return;
  }

  // Weapon replacement rules
  const isForcedCard = me.forcedPlayCardId === card.id;
  const isSuzyLastCard =
    hasSkill(me, "Suzy Lafayette", snapshot) && ctx.hand.length === 1;
  const curWeapon = me.equipments?.weapon;
  const curIsSameName = Boolean(curWeapon && norm(curWeapon.name) === name);

  const curRange = getWeaponRange(snapshot, me);
  const newRange = card.weaponRange ?? def?.weaponRange ?? 1;
  const bangCount = countBangCardsInHand(ctx);
  const hasEnemyAtDist1 = ctx.alivePlayers.some(
    (p) => p.id !== botId && computeHostility(p, ctx) > 25 && calculateDistance(snapshot, me, p) <= 1
  );

  if (curIsSameName) {
    if (!isForcedCard && !isSuzyLastCard) return;
    const score = isForcedCard ? 12 : 42;
    pushCand(out, { playerId: botId, type: "PLAY_CARD", cardId: card.id }, score, "replace_same_weapon");
    return;
  }

  if (name === "VOLCANIC") {
    // Guard Willy the Kid against redundant Volcanic
    if (hasSkill(me, "Willy the Kid", snapshot)) {
      if (isForcedCard) {
        pushCand(out, { playerId: botId, type: "PLAY_CARD", cardId: card.id }, 8, "forced_equip_volcanic");
      } else if (isSuzyLastCard) {
        pushCand(out, { playerId: botId, type: "PLAY_CARD", cardId: card.id }, 42, "suzy_equip_volcanic");
      }
      return;
    }
    if (curRange >= 2 && !(hasEnemyAtDist1 && bangCount >= 2)) {
      if (isForcedCard) {
        pushCand(out, { playerId: botId, type: "PLAY_CARD", cardId: card.id }, 8, "forced_equip_volcanic");
      }
      return;
    }
    if (!hasEnemyAtDist1 && bangCount < 2) {
      if (isForcedCard) {
        pushCand(out, { playerId: botId, type: "PLAY_CARD", cardId: card.id }, 8, "forced_equip_volcanic");
      }
      return;
    }
    const burstScore = hasEnemyAtDist1 && bangCount >= 2 ? 98 + bangCount * 10 : 52;
    pushCand(out, { playerId: botId, type: "PLAY_CARD", cardId: card.id }, burstScore, "equip_volcanic");
    return;
  }

  const curIsVolcanic = curWeapon && norm(curWeapon.name) === "VOLCANIC";
  if (curIsVolcanic && hasEnemyAtDist1 && bangCount >= 2) {
    if (isForcedCard) {
      pushCand(out, { playerId: botId, type: "PLAY_CARD", cardId: card.id }, 8, "forced_swap_weapon");
    }
    return;
  }

  if (newRange > curRange) {
    const unlock = computeRangeUnlockBonus(ctx, { overrideWeapon: card });
    const score = 68 + newRange * 6 + unlock;
    pushCand(out, { playerId: botId, type: "PLAY_CARD", cardId: card.id }, score, `equip_weapon_${name}`);
  } else if (isForcedCard) {
    pushCand(out, { playerId: botId, type: "PLAY_CARD", cardId: card.id }, 8, `forced_equip_weapon_${name}`);
  }
}
