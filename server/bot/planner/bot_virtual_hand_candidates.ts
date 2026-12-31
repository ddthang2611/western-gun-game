import { CardRegistry } from "../../engine/rules/cards/card_registry";
import { SkillRegistry } from "../../engine/rules/cards/skill_registry";
import { EventRuleRegistry } from "../../engine/rules/events/event_rule_registry";
import { SanitizedGameState, SanitizedPlayerState } from "../../engine/core/state/fog_of_war";
import { PlayerCommand } from "../../engine/types/actions";
import { EngineCard } from "../../engine/types/cards";
import { SeenCardStats } from "../bot_belief_tracker";
import { evaluateKeepValue } from "../bot_card_evaluator";
import { computeAttackOutcome } from "../bot_combat_math";
import {
  buildCommandSignature,
  calculateVirtualDistance,
  canUseBeerHeal,
  getLivingContenders,
  isCardBlockedByEvent,
  isEquipmentEffective,
  isHandBangCard,
  isImmuneToCard,
} from "../bot_state_utils";
import {
  pickBestManipulationArea,
  resolveManipulationStance,
  scoreHealTarget,
  scoreJailTarget,
} from "../bot_target_scorer";
import { BotDecisionContext, VirtualTurnState } from "../bot_types";
import type {
  BrawlTargetEntry,
  VirtualCandidate,
  VirtualCandidateCategory,
} from "./bot_candidate_collector";
import { norm } from "./bot_planner_helpers";

// Compute weapon range from virtual equipment
export function getVirtualWeaponRange(
  virtualState: VirtualTurnState,
  snapshot: SanitizedGameState,
  attacker: SanitizedPlayerState
): number {
  const equips = virtualState.equipByPlayer.get(attacker.id) ?? [];
  const weapon = equips.find((c) => CardRegistry.isWeaponCard(c) || Boolean(c.weaponRange));
  if (!weapon || !isEquipmentEffective(attacker, attacker, snapshot)) return 1;
  return weapon.weaponRange || CardRegistry.get(weapon)?.weaponRange || 1;
}

// Compute BANG! limit from virtual equipment
export function getVirtualBangLimit(
  virtualState: VirtualTurnState,
  snapshot: SanitizedGameState,
  player: SanitizedPlayerState
): number {
  const equips = virtualState.equipByPlayer.get(player.id) ?? [];
  const hasVolcanic =
    equips.some((c) => norm(c.name) === "VOLCANIC") &&
    isEquipmentEffective(player, player, snapshot);
  const hasUnlimitedSkill = SkillRegistry.getActiveDefinitions(player, snapshot).some(
    (def) => Boolean(def.passive?.unlimitedBang)
  );
  const baseLimit = hasVolcanic || hasUnlimitedSkill ? Infinity : 1;
  return EventRuleRegistry.getBangLimit(snapshot, player, baseLimit);
}

// Build virtual player view from state
export function buildVirtualPlayerView(
  player: SanitizedPlayerState,
  virtualState: VirtualTurnState,
  removedInPlayIds?: ReadonlySet<string>
): SanitizedPlayerState {
  const metrics = virtualState.playerMetrics.get(player.id);
  const equips = virtualState.equipByPlayer.get(player.id);
  let weapon: EngineCard | undefined;
  let horseDef: EngineCard | undefined;
  let horseOff: EngineCard | undefined;
  let barrel: EngineCard | undefined;
  let extra: EngineCard | undefined;
  const extras: EngineCard[] = [];

  if (equips) {
    for (const c of equips) {
      const slot = CardRegistry.getSlotKey(c);
      if (slot === "weapon" && !weapon) weapon = c;
      else if (slot === "horseDef" && !horseDef) horseDef = c;
      else if (slot === "horseOff" && !horseOff) horseOff = c;
      else if (slot === "barrel" && !barrel) barrel = c;
      else if (!extra) extra = c;
      else extras.push(c);
    }
  }

  return {
    ...player,
    hp: metrics ? metrics.hp : player.hp,
    handCount: metrics ? Math.max(0, Math.floor(metrics.hand)) : player.handCount,
    equipments: equips ? { weapon, horseDef, horseOff, barrel, extra, extras } : player.equipments,
    greenCards: removedInPlayIds
      ? (player.greenCards || []).filter((g) => !removedInPlayIds.has(g.card.id))
      : player.greenCards,
    judgements: removedInPlayIds
      ? (player.judgements || []).filter((j) => !removedInPlayIds.has(j.card.id))
      : player.judgements,
  };
}

// Check if target is alive virtually
export function isTargetAliveInVirtual(
  target: SanitizedPlayerState,
  virtualState: VirtualTurnState
): boolean {
  if (target.isDead) return false;
  const m = virtualState.playerMetrics.get(target.id);
  if (!m) return target.isGhost || target.hp > 0;
  return m.survivalProb > 0 && (target.isGhost || m.hp > 0);
}

// Pick cheapest extra discard card
export function pickCheapestExtra(
  hand: EngineCard[],
  excludeIds: ReadonlySet<string>,
  ctx: BotDecisionContext
): EngineCard | null {
  const candidates = hand.filter((c) => !excludeIds.has(c.id));
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => evaluateKeepValue(a, ctx) - evaluateKeepValue(b, ctx));
  return candidates[0];
}

// Compute mean keep value of remaining hand
export function computeAvgRemainingKeep(
  hand: EngineCard[],
  excludeIds: ReadonlySet<string>,
  ctx: BotDecisionContext
): number {
  const remaining = hand.filter((c) => !excludeIds.has(c.id));
  if (remaining.length === 0) return 0;
  let total = 0;
  for (const c of remaining) total += evaluateKeepValue(c, ctx);
  return total / remaining.length;
}

interface HandScanContext {
  virtualState: VirtualTurnState;
  ctx: BotDecisionContext;
  snapshot: SanitizedGameState;
  me: SanitizedPlayerState;
  botId: string;
  hand: EngineCard[];
  meHp: number;
  range: number;
  canBang: boolean;
  isCalamity: boolean;
  isUnlimitedBang: boolean;
  isLuckyDuke: boolean;
  beerHealAmt: number;
  seenStats?: SeenCardStats;
  removedInPlayIds?: ReadonlySet<string>;
  placedGreenNames?: ReadonlySet<string>;
  placedDynamite?: boolean;
}

type CandidatePayload = Omit<
  VirtualCandidate,
  "command" | "signature" | "extraDiscards"
> & { extraDiscards?: EngineCard[] };

function pushPlay(out: VirtualCandidate[], command: PlayerCommand, fields: CandidatePayload): void {
  out.push({
    command,
    signature: buildCommandSignature(command),
    extraDiscards: fields.extraDiscards ?? [],
    ...fields,
  });
}

function playCmd(
  botId: string,
  cardId: string,
  targetPlayerId?: string,
  extra?: EngineCard | null,
  targetArea?: "HAND" | "EQUIPMENT" | "GREEN" | "JUDGEMENT",
  targetCardId?: string
): PlayerCommand {
  return {
    playerId: botId,
    type: "PLAY_CARD",
    cardId,
    ...(targetPlayerId ? { targetPlayerId } : {}),
    ...(targetArea ? { targetArea } : {}),
    ...(targetCardId ? { targetCardId } : {}),
    ...(extra ? { discardCardIds: [extra.id] } : {}),
  };
}

// Collect draw, equip, and judgement hand plays
function collectDrawEquipAndJudgement(
  out: VirtualCandidate[],
  card: EngineCard,
  name: string,
  zone: string,
  slotKey: string | undefined,
  cardWeaponRange: number | undefined,
  isForcedCard: boolean,
  isSuzyLastCard: boolean,
  h: HandScanContext
): boolean {
  const { virtualState, ctx, snapshot, me, botId, meHp } = h;

  if (name === "WELLS FARGO" || name === "STAGECOACH" || name === "GENERAL STORE") {
    pushPlay(out, playCmd(botId, card.id), {
      label: card.name,
      category: "PLAY_DRAW",
      mainCard: card,
      drawCount: name === "WELLS FARGO" ? 3 : name === "STAGECOACH" ? 2 : 1,
    });
    return true;
  }

  if (zone === "EQUIP_BLUE") {
    const myEquips = virtualState.equipByPlayer.get(botId) ?? [];
    const isWeapon = slotKey === "weapon" || Boolean(card.weaponRange);
    if (!isWeapon) {
      const hasDupSlot =
        (slotKey === "barrel" && myEquips.some((c) => CardRegistry.getSlotKey(c) === "barrel")) ||
        (slotKey === "horseDef" && myEquips.some((c) => CardRegistry.getSlotKey(c) === "horseDef")) ||
        (slotKey === "horseOff" && myEquips.some((c) => CardRegistry.getSlotKey(c) === "horseOff")) ||
        myEquips.some((c) => norm(c.name) === name);
      if (!hasDupSlot) {
        pushPlay(out, playCmd(botId, card.id), { label: `Equip ${card.name}`, category: "PLAY_EQUIP_BLUE", mainCard: card });
      }
      return true;
    }

    const curWeapon = myEquips.find((c) => CardRegistry.isWeaponCard(c) || Boolean(c.weaponRange));
    if (curWeapon && norm(curWeapon.name) === name && !isForcedCard && !isSuzyLastCard) return true;
    if (name === "VOLCANIC") {
      if (h.isUnlimitedBang && !isForcedCard && !isSuzyLastCard) return true;
    } else {
      const curRange = getVirtualWeaponRange(virtualState, snapshot, me);
      if ((card.weaponRange ?? cardWeaponRange ?? 1) <= curRange && !isForcedCard && !isSuzyLastCard) return true;
    }
    pushPlay(out, playCmd(botId, card.id), { label: `Equip ${card.name}`, category: "PLAY_EQUIP_BLUE", mainCard: card });
    return true;
  }

  if (zone === "EQUIP_GREEN") {
    const alreadyHas =
      (me.greenCards || []).some((g) => norm(g.card.name) === name) || Boolean(h.placedGreenNames?.has(name));
    if (!alreadyHas) {
      pushPlay(out, playCmd(botId, card.id), { label: `Place ${card.name}`, category: "PLAY_EQUIP_GREEN", mainCard: card });
    }
    return true;
  }

  if (zone === "JUDGEMENT") {
    if (name === "JAIL") {
      for (const target of ctx.alivePlayers) {
        if (target.id === botId || !isTargetAliveInVirtual(target, virtualState)) continue;
        if (virtualState.playerMetrics.get(target.id)?.jailed) continue;
        const jailScore = scoreJailTarget(buildVirtualPlayerView(target, virtualState, h.removedInPlayIds), ctx, card, { virtualState });
        if (!Number.isFinite(jailScore)) continue;
        pushPlay(out, playCmd(botId, card.id, target.id), {
          label: `Jail -> ${target.name}`,
          category: "PLAY_JUDGEMENT",
          mainCard: card,
          targetPlayerId: target.id,
          jailScore,
        });
      }
      return true;
    }
    if (name === "DYNAMITE") {
      const hasDyn =
        Boolean(h.placedDynamite) ||
        (me.judgements || []).some((j) => j.type === "DYNAMITE" || norm(j.card.name) === "DYNAMITE");
      if (hasDyn) return true;
      const living = getLivingContenders(snapshot).length;
      const eligible =
        (h.isLuckyDuke && living >= 4) ||
        (ctx.myRole === "outlaw" && living >= 5 && meHp >= 3) ||
        isForcedCard ||
        isSuzyLastCard;
      if (eligible) {
        pushPlay(out, playCmd(botId, card.id), { label: "Dynamite", category: "PLAY_JUDGEMENT", mainCard: card });
      }
      return true;
    }
  }
  return false;
}

// Collect manipulation targets for steal or destroy
function collectManipTargets(
  out: VirtualCandidate[],
  card: EngineCard,
  h: HandScanContext,
  opts: {
    allowHand: boolean;
    isSteal: boolean;
    exactDist1?: boolean;
    extra?: EngineCard | null;
    labelPrefix?: string;
    isRicochet?: boolean;
    isCalamityBangSub?: boolean;
  }
): void {
  const { virtualState, ctx, snapshot, botId } = h;
  for (const target of ctx.alivePlayers) {
    if (target.id === botId || !isTargetAliveInVirtual(target, virtualState)) continue;
    if (opts.exactDist1 && calculateVirtualDistance(virtualState, snapshot, botId, target.id) !== 1) continue;
    const vTarget = buildVirtualPlayerView(target, virtualState, h.removedInPlayIds);
    const sel = pickBestManipulationArea(vTarget, opts.isSteal, ctx, { allowHand: opts.allowHand, sourceCard: card, virtualState });
    if (!sel || sel.utility <= 0) continue;
    if (!opts.allowHand && (sel.targetArea === "HAND" || !sel.targetCardId)) continue;

    pushPlay(out, playCmd(botId, card.id, target.id, opts.extra, sel.targetArea, sel.targetCardId), {
      label: `${opts.labelPrefix ?? card.name} -> ${target.name}`,
      category: "PLAY_MANIP",
      mainCard: card,
      extraDiscards: opts.extra ? [opts.extra] : [],
      targetPlayerId: target.id,
      targetArea: sel.targetArea,
      targetCardId: sel.targetCardId,
      isSteal: opts.isSteal,
      ...(opts.isRicochet ? { isRicochet: true } : {}),
      ...(opts.isCalamityBangSub !== undefined ? { isCalamityBangSub: opts.isCalamityBangSub } : {}),
      manipSelection: sel,
    });
  }
}

// Collect heal and manipulation hand plays
function collectHealAndManipulation(
  out: VirtualCandidate[],
  card: EngineCard,
  name: string,
  extraHandDiscard: number,
  distanceRule: string,
  h: HandScanContext
): boolean {
  const { virtualState, ctx, snapshot, me, botId, hand, meHp } = h;

  if (name === "BEER") {
    if (canUseBeerHeal(snapshot) && !me.isGhost && meHp < me.maxHp) {
      pushPlay(out, playCmd(botId, card.id), {
        label: "Beer", category: "PLAY_HEAL", mainCard: card, targetPlayerId: botId, healAmount: h.beerHealAmt,
      });
    }
    return true;
  }
  if (name === "SALOON") {
    const anyInjured = ctx.alivePlayers.some(
      (p) => isTargetAliveInVirtual(p, virtualState) && !p.isGhost && (virtualState.playerMetrics.get(p.id)?.hp ?? p.hp) < p.maxHp
    );
    if (anyInjured) {
      pushPlay(out, playCmd(botId, card.id), { label: "Saloon", category: "PLAY_HEAL", mainCard: card, healAmount: 1 });
    }
    return true;
  }
  if (name === "WHISKY") {
    if (!me.isGhost && meHp < me.maxHp && hand.length >= 2) {
      const extra = pickCheapestExtra(hand, new Set([card.id]), ctx);
      if (extra) {
        pushPlay(out, playCmd(botId, card.id, undefined, extra), {
          label: "Whisky", category: "PLAY_HEAL", mainCard: card, extraDiscards: [extra], targetPlayerId: botId, healAmount: 2,
        });
      }
    }
    return true;
  }
  if (name === "TEQUILA") {
    if (hand.length >= 2) {
      const extra = pickCheapestExtra(hand, new Set([card.id]), ctx);
      if (extra) {
        for (const target of ctx.alivePlayers) {
          if (!isTargetAliveInVirtual(target, virtualState) || target.isGhost) continue;
          if ((virtualState.playerMetrics.get(target.id)?.hp ?? target.hp) >= target.maxHp) continue;
          if (target.id !== botId && isImmuneToCard(target, card, me, snapshot)) continue;
          if (scoreHealTarget(buildVirtualPlayerView(target, virtualState, h.removedInPlayIds), ctx) <= 0) continue;
          pushPlay(out, playCmd(botId, card.id, target.id, extra), {
            label: `Tequila -> ${target.name}`, category: "PLAY_HEAL", mainCard: card, extraDiscards: [extra], targetPlayerId: target.id, healAmount: 1,
          });
        }
      }
    }
    return true;
  }
  if (name === "PANIC!" || name === "CAT BALOU" || name === "RAG TIME") {
    const needsExtra = extraHandDiscard > 0;
    const extra = needsExtra ? pickCheapestExtra(hand, new Set([card.id]), ctx) : null;
    if (needsExtra && !extra) return true;
    collectManipTargets(out, card, h, {
      allowHand: true,
      isSteal: name === "PANIC!" || name === "RAG TIME",
      exactDist1: distanceRule === "EXACT_1",
      extra,
    });
    return true;
  }
  if (name === "BRAWL") {
    if (hand.length >= 2) {
      const extra = pickCheapestExtra(hand, new Set([card.id]), ctx);
      if (extra) {
        const brawlTargets: BrawlTargetEntry[] = [];
        for (const target of ctx.alivePlayers) {
          if (target.id === botId || !isTargetAliveInVirtual(target, virtualState)) continue;
          if (isImmuneToCard(target, card, me, snapshot)) continue;
          const vTarget = buildVirtualPlayerView(target, virtualState, h.removedInPlayIds);
          const stance = resolveManipulationStance(vTarget, ctx);
          const sel = pickBestManipulationArea(vTarget, false, ctx, { allowHand: true, sourceCard: card, virtualState });
          if (!sel) continue;
          brawlTargets.push({
            targetPlayerId: target.id,
            targetArea: sel.targetArea,
            targetCardId: sel.targetCardId,
            utility: stance === "NEUTRAL" ? 0 : sel.utility,
          });
        }
        if (brawlTargets.length > 0) {
          pushPlay(out, playCmd(botId, card.id, undefined, extra), {
            label: "Brawl", category: "PLAY_BRAWL", mainCard: card, extraDiscards: [extra], brawlTargets,
          });
        }
      }
    }
    return true;
  }
  return false;
}

// Collect targeted attack candidates
function collectTargetedAttacks(
  out: VirtualCandidate[],
  card: EngineCard,
  h: HandScanContext,
  opts: {
    category: VirtualCandidateCategory;
    labelPrefix: string;
    distMode: "ANY" | "EXACT_1" | "WEAPON_RANGE";
    allowBarrel: boolean;
    extra?: EngineCard;
    isDuel?: boolean;
    isStandardBang?: boolean;
    isSniper?: boolean;
    isCalamityBangSub?: boolean;
    consumesBangLimit?: boolean;
    skipLowHpDuel?: boolean;
  }
): void {
  const { virtualState, ctx, snapshot, me, botId, hand, range, seenStats } = h;
  const excludeIds = new Set<string>(opts.extra ? [card.id, opts.extra.id] : [card.id]);
  const avgKeep = computeAvgRemainingKeep(hand, excludeIds, ctx);

  for (const target of ctx.alivePlayers) {
    if (target.id === botId || !isTargetAliveInVirtual(target, virtualState)) continue;
    if (isImmuneToCard(target, card, me, snapshot)) continue;
    if (opts.distMode !== "ANY") {
      const dist = calculateVirtualDistance(virtualState, snapshot, botId, target.id);
      if ((opts.distMode === "EXACT_1" && dist !== 1) || (opts.distMode === "WEAPON_RANGE" && dist > range)) continue;
    }

    const outcome = computeAttackOutcome({
      ctx,
      virtualState,
      target,
      card,
      isDuel: opts.isDuel,
      isStandardBang: opts.isStandardBang,
      isSniper: opts.isSniper,
      allowBarrel: opts.allowBarrel,
      avgBotKeepValue: avgKeep,
      seenStats,
    });
    if (opts.skipLowHpDuel && outcome.selfDmgProb > 0.35) continue;

    pushPlay(out, playCmd(botId, card.id, target.id, opts.extra), {
      label: `${opts.labelPrefix} -> ${target.name}`,
      category: opts.category,
      mainCard: card,
      extraDiscards: opts.extra ? [opts.extra] : [],
      targetPlayerId: target.id,
      ...(opts.isSniper ? { isSniper: true } : {}),
      ...(opts.isCalamityBangSub !== undefined ? { isCalamityBangSub: opts.isCalamityBangSub } : {}),
      ...(opts.consumesBangLimit ? { consumesBangLimit: true } : {}),
      outcome,
    });
  }
}

// Collect attack, Duel, and BANG! plays
function collectAttackCandidates(
  out: VirtualCandidate[],
  card: EngineCard,
  name: string,
  isBangSub: boolean,
  isForcedCard: boolean,
  h: HandScanContext
): void {
  const { virtualState, ctx, snapshot, me, botId, hand, meHp } = h;

  if (name === "GATLING" || name === "INDIANS!") {
    const hasTarget = ctx.alivePlayers.some(
      (p) => p.id !== botId && isTargetAliveInVirtual(p, virtualState) && !isImmuneToCard(p, card, me, snapshot)
    );
    if (hasTarget) pushPlay(out, playCmd(botId, card.id), { label: card.name, category: "PLAY_AOE", mainCard: card });
    return;
  }
  if (name === "DUEL") {
    collectTargetedAttacks(out, card, h, {
      category: "PLAY_DUEL", labelPrefix: "Duel", distMode: "ANY", allowBarrel: false, isDuel: true,
      skipLowHpDuel: !me.isGhost && meHp <= 1 && !isForcedCard,
    });
    return;
  }
  if (name === "PUNCH") {
    collectTargetedAttacks(out, card, h, { category: "PLAY_ATTACK", labelPrefix: "Punch", distMode: "EXACT_1", allowBarrel: true });
    return;
  }
  if (name === "SPRINGFIELD") {
    if (hand.length >= 2) {
      const extra = pickCheapestExtra(hand, new Set([card.id]), ctx);
      if (extra) {
        collectTargetedAttacks(out, card, h, { category: "PLAY_ATTACK", labelPrefix: "Springfield", distMode: "ANY", allowBarrel: true, extra });
      }
    }
    return;
  }
  if (name === "BANG!" || isBangSub) {
    if (EventRuleRegistry.allowsRicochetTarget(snapshot)) {
      collectManipTargets(out, card, h, {
        allowHand: false, isSteal: false, labelPrefix: "Ricochet", isRicochet: true, isCalamityBangSub: isBangSub,
      });
    }
    if (h.canBang) {
      collectTargetedAttacks(out, card, h, {
        category: "PLAY_ATTACK", labelPrefix: isBangSub ? "Calamity BANG!" : "BANG!", distMode: "WEAPON_RANGE",
        allowBarrel: true, isStandardBang: true, isCalamityBangSub: isBangSub, consumesBangLimit: true,
      });
    }
    if (EventRuleRegistry.allowsSniperCombo(snapshot)) {
      const secondBang = hand
        .filter((c) => c.id !== card.id && isHandBangCard(c, me, snapshot))
        .sort((a, b) => evaluateKeepValue(a, ctx) - evaluateKeepValue(b, ctx))[0];
      if (secondBang) {
        collectTargetedAttacks(out, card, h, {
          category: "PLAY_ATTACK", labelPrefix: "Sniper", distMode: "WEAPON_RANGE",
          allowBarrel: true, extra: secondBang, isSniper: true, isCalamityBangSub: isBangSub,
        });
      }
    }
  }
}

// Collect all legal hand-card candidates
export function collectVirtualHandCandidates(
  virtualState: VirtualTurnState,
  ctx: BotDecisionContext,
  seenStats?: SeenCardStats,
  removedInPlayIds?: ReadonlySet<string>,
  placedGreenNames?: ReadonlySet<string>,
  placedDynamite?: boolean
): VirtualCandidate[] {
  const out: VirtualCandidate[] = [];
  const { snapshot, me, botId } = ctx;
  const virtualMe = buildVirtualPlayerView(me, virtualState, removedInPlayIds);
  const hand = virtualState.hand;
  const skills = SkillRegistry.getActiveDefinitions(me, snapshot);
  const isCalamity = skills.some((d) => Boolean(d.substitution?.allowMissedAsBang));
  const isSuzy = skills.some((d) => (d.triggers?.onEmptyHandDraw ?? 0) > 0);

  const scanCtx: HandScanContext = {
    virtualState, ctx, snapshot, me, botId, hand,
    meHp: virtualState.playerMetrics.get(botId)?.hp ?? me.hp,
    range: getVirtualWeaponRange(virtualState, snapshot, me),
    canBang: virtualState.bangCount < getVirtualBangLimit(virtualState, snapshot, me),
    isCalamity,
    isUnlimitedBang: skills.some((d) => Boolean(d.passive?.unlimitedBang)),
    isLuckyDuke: skills.some((d) => (d.passive?.drawCheckFlipCount ?? 1) > 1),
    beerHealAmt: skills.reduce((mx, d) => Math.max(mx, d.passive?.beerHealAmount ?? 1), 1),
    seenStats, removedInPlayIds, placedGreenNames, placedDynamite,
  };

  for (const card of hand) {
    if (isCardBlockedByEvent(snapshot, virtualMe, card)) continue;
    const name = norm(card.name);
    const isBangSub = name === "MISSED!" && isCalamity;
    const def = isBangSub ? CardRegistry.get("BANG!") : CardRegistry.get(card);
    if (!def || (def.zone === "REACTION_ONLY" && !isBangSub)) continue;

    const isForcedCard = me.forcedPlayCardId === card.id && !virtualState.forcedSatisfied;
    const isSuzyLastCard = isSuzy && hand.length === 1;

    if (
      collectDrawEquipAndJudgement(
        out, card, name, def.zone, def.slotKey, def.weaponRange, isForcedCard, isSuzyLastCard, scanCtx
      )
    ) {
      continue;
    }
    if (collectHealAndManipulation(out, card, name, def.extraHandDiscard, def.targeting.distance, scanCtx)) {
      continue;
    }
    collectAttackCandidates(out, card, name, isBangSub, isForcedCard, scanCtx);
  }
  return out;
}
