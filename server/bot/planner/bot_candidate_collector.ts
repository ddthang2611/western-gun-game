import { CardRegistry } from "../../engine/rules/cards/card_registry";
import { SkillRegistry } from "../../engine/rules/cards/skill_registry";
import { SanitizedGameState, SanitizedPlayerState } from "../../engine/core/state/fog_of_war";
import { PlayerCommand } from "../../engine/types/actions";
import { EngineCard } from "../../engine/types/cards";
import { SeenCardStats } from "../bot_belief_tracker";
import { evaluateBlueCardForJose, evaluateKeepValue } from "../bot_card_evaluator";
import { AttackOutcome, computeAttackOutcome } from "../bot_combat_math";
import {
  buildCommandSignature,
  calculateVirtualDistance,
  getEffectiveSuit,
  hasSkill,
  isEquipmentEffective,
  isImmuneToCard,
} from "../bot_state_utils";
import {
  computeHostility,
  ManipulationSelection,
  pickBestManipulationArea,
} from "../bot_target_scorer";
import { BotDecisionContext, VirtualTurnState } from "../bot_types";
import { norm } from "./bot_planner_helpers";
import {
  buildVirtualPlayerView,
  collectVirtualHandCandidates,
  computeAvgRemainingKeep,
  getVirtualWeaponRange,
  isTargetAliveInVirtual,
} from "./bot_virtual_hand_candidates";

export {
  buildVirtualPlayerView,
  computeAvgRemainingKeep,
  getVirtualBangLimit,
  getVirtualWeaponRange,
  isTargetAliveInVirtual,
  pickCheapestExtra,
} from "./bot_virtual_hand_candidates";

export type VirtualCandidateCategory =
  | "GREEN_DRAW"
  | "GREEN_HEAL"
  | "GREEN_AOE"
  | "GREEN_MANIP"
  | "GREEN_ATTACK"
  | "PLAY_DRAW"
  | "PLAY_EQUIP_BLUE"
  | "PLAY_EQUIP_GREEN"
  | "PLAY_JUDGEMENT"
  | "PLAY_HEAL"
  | "PLAY_MANIP"
  | "PLAY_BRAWL"
  | "PLAY_AOE"
  | "PLAY_DUEL"
  | "PLAY_ATTACK"
  | "SKILL_CHUCK"
  | "SKILL_JOSE"
  | "SKILL_SID"
  | "SKILL_DOC";

export interface BrawlTargetEntry {
  targetPlayerId: string;
  targetArea: "HAND" | "EQUIPMENT" | "GREEN" | "JUDGEMENT";
  targetCardId?: string;
  utility: number;
}

export interface VirtualCandidate {
  command: PlayerCommand;
  signature: string;
  label: string;
  category: VirtualCandidateCategory;
  mainCard?: EngineCard;
  readyGreenId?: string;
  extraDiscards: EngineCard[];
  targetPlayerId?: string;
  targetArea?: "HAND" | "EQUIPMENT" | "GREEN" | "JUDGEMENT";
  targetCardId?: string;
  brawlTargets?: BrawlTargetEntry[];
  isSteal?: boolean;
  isRicochet?: boolean;
  isSniper?: boolean;
  isCalamityBangSub?: boolean;
  consumesBangLimit?: boolean;
  drawCount?: number;
  healAmount?: number;
  chuckDanger?: number;
  outcome?: AttackOutcome;
  manipSelection?: ManipulationSelection;
  jailScore?: number;
}

function pushCand(
  out: VirtualCandidate[],
  command: PlayerCommand,
  fields: Omit<VirtualCandidate, "command" | "signature" | "extraDiscards"> & {
    extraDiscards?: EngineCard[];
  }
): void {
  out.push({
    command,
    signature: buildCommandSignature(command),
    extraDiscards: fields.extraDiscards ?? [],
    ...fields,
  });
}

// Collect ready green card activations
function collectReadyGreenCandidates(
  out: VirtualCandidate[],
  virtualState: VirtualTurnState,
  ctx: BotDecisionContext,
  meHp: number,
  range: number,
  seenStats?: SeenCardStats,
  removedInPlayIds?: ReadonlySet<string>
): void {
  const { snapshot, me, botId } = ctx;
  if (!isEquipmentEffective(me, me, snapshot)) return;

  for (const entry of virtualState.readyGreens) {
    if (entry.isDelay || !CardRegistry.isGreenActiveCard(entry.card)) continue;
    const gName = norm(entry.card.name);
    const greenId = entry.greenEntryId ?? entry.card.id;
    const baseCmd = (targetId?: string, area?: "HAND" | "EQUIPMENT" | "GREEN" | "JUDGEMENT", cardId?: string): PlayerCommand => ({
      playerId: botId,
      type: "ACTIVATE_GREEN_CARD",
      greenCardId: greenId,
      ...(targetId ? { targetPlayerId: targetId } : {}),
      ...(area ? { targetArea: area } : {}),
      ...(cardId ? { targetCardId: cardId } : {}),
    });

    if (gName === "PONY EXPRESS") {
      pushCand(out, baseCmd(), { label: "Pony Express", category: "GREEN_DRAW", readyGreenId: greenId, drawCount: 3 });
      continue;
    }
    if (gName === "CANTEEN") {
      if (!me.isGhost && meHp < me.maxHp) {
        pushCand(out, baseCmd(), { label: "Canteen", category: "GREEN_HEAL", readyGreenId: greenId, healAmount: 1 });
      }
      continue;
    }
    if (gName === "HOWITZER") {
      const hasTarget = ctx.alivePlayers.some(
        (p) => p.id !== botId && isTargetAliveInVirtual(p, virtualState) && !isImmuneToCard(p, entry.card, me, snapshot)
      );
      if (hasTarget) {
        pushCand(out, baseCmd(), { label: "Howitzer", category: "GREEN_AOE", mainCard: entry.card, readyGreenId: greenId });
      }
      continue;
    }
    if (gName === "CAN CAN" || gName === "CONESTOGA") {
      const isSteal = gName === "CONESTOGA";
      for (const target of ctx.alivePlayers) {
        if (target.id === botId || !isTargetAliveInVirtual(target, virtualState)) continue;
        const vTarget = buildVirtualPlayerView(target, virtualState, removedInPlayIds);
        const sel = pickBestManipulationArea(vTarget, isSteal, ctx, { allowHand: true, sourceCard: entry.card, virtualState });
        if (!sel || sel.utility <= 0) continue;
        pushCand(out, baseCmd(target.id, sel.targetArea, sel.targetCardId), {
          label: `${entry.card.name} -> ${target.name}`,
          category: "GREEN_MANIP",
          mainCard: entry.card,
          readyGreenId: greenId,
          targetPlayerId: target.id,
          targetArea: sel.targetArea,
          targetCardId: sel.targetCardId,
          isSteal,
          manipSelection: sel,
        });
      }
      continue;
    }

    const def = CardRegistry.get(entry.card);
    const distRule = def?.targeting.distance ?? "NONE";
    const avgKeep = computeAvgRemainingKeep(virtualState.hand, new Set(), ctx);
    for (const target of ctx.alivePlayers) {
      if (target.id === botId || !isTargetAliveInVirtual(target, virtualState)) continue;
      if (isImmuneToCard(target, entry.card, me, snapshot)) continue;
      const dist = calculateVirtualDistance(virtualState, snapshot, botId, target.id);
      if ((distRule === "EXACT_1" && dist !== 1) || (distRule === "WEAPON_RANGE" && dist > range)) continue;
      const outcome = computeAttackOutcome({ ctx, virtualState, target, card: entry.card, allowBarrel: true, avgBotKeepValue: avgKeep, seenStats });
      pushCand(out, baseCmd(target.id), {
        label: `${entry.card.name} -> ${target.name}`,
        category: "GREEN_ATTACK",
        mainCard: entry.card,
        readyGreenId: greenId,
        targetPlayerId: target.id,
        outcome,
        drawCount: def?.drawOnPlay,
      });
    }
  }
}

// Collect active character skill candidates
function collectActiveSkillCandidates(
  out: VirtualCandidate[],
  virtualState: VirtualTurnState,
  ctx: BotDecisionContext,
  meHp: number,
  range: number,
  seenStats?: SeenCardStats
): void {
  const { snapshot, me, botId } = ctx;
  const hand = virtualState.hand;
  const skills = SkillRegistry.getActiveDefinitions(me, snapshot);
  const meMetrics = virtualState.playerMetrics.get(botId);

  if (skills.some((d) => d.activeSkill?.code === "CHUCK_WENGAM_HP") && !me.isGhost && meHp >= 3) {
    let dThreat = 0;
    for (const j of ctx.alivePlayers) {
      if (j.id === botId || !isTargetAliveInVirtual(j, virtualState) || computeHostility(j, ctx) <= 25) continue;
      const jRange = getVirtualWeaponRange(virtualState, snapshot, j);
      const jDist = calculateVirtualDistance(virtualState, { ...snapshot, turnPlayerId: j.id }, j.id, botId);
      if (jDist <= jRange) {
        dThreat += 0.55 + 0.15 * Math.min(virtualState.playerMetrics.get(j.id)?.hand ?? j.handCount, 4);
      }
    }
    if (!(meHp <= 3 && dThreat >= 1.4 && (meMetrics?.greenDef ?? 0) === 0)) {
      pushCand(
        out,
        { playerId: botId, type: "USE_ACTIVE_SKILL", payload: { skillType: "CHUCK_WENGAM_HP" } },
        { label: "Chuck Wengam", category: "SKILL_CHUCK", drawCount: 2, chuckDanger: dThreat }
      );
    }
  }

  if (skills.some((d) => d.activeSkill?.code === "JOSE_DELGADO_DRAW") && virtualState.skillUses.jose < 2) {
    const blueCards = hand.filter((c) => c.border === "blue");
    if (blueCards.length > 0) {
      const cheapestBlue = [...blueCards].sort((a, b) => evaluateBlueCardForJose(a, ctx) - evaluateBlueCardForJose(b, ctx))[0];
      pushCand(
        out,
        { playerId: botId, type: "USE_ACTIVE_SKILL", cardId: cheapestBlue.id, payload: { skillType: "JOSE_DELGADO_DRAW", cardId: cheapestBlue.id } },
        { label: `Jose Delgado (${cheapestBlue.name})`, category: "SKILL_JOSE", extraDiscards: [cheapestBlue], drawCount: 2 }
      );
    }
  }

  if (skills.some((d) => d.activeSkill?.code === "SID_KETCHUM_HEAL") && !me.isGhost && meHp < me.maxHp && hand.length >= 2) {
    const sorted = [...hand].sort((a, b) => evaluateKeepValue(a, ctx) - evaluateKeepValue(b, ctx));
    const pair: [EngineCard, EngineCard] = [sorted[0], sorted[1]];
    pushCand(
      out,
      { playerId: botId, type: "USE_ACTIVE_SKILL", discardCardIds: [pair[0].id, pair[1].id], payload: { skillType: "SID_KETCHUM_HEAL", discardCardIds: [pair[0].id, pair[1].id] } },
      { label: "Sid Ketchum", category: "SKILL_SID", extraDiscards: pair, targetPlayerId: botId, healAmount: 1 }
    );
  }

  if (skills.some((d) => d.activeSkill?.code === "DOC_HOLYDAY_BANG") && virtualState.skillUses.doc < 1 && hand.length >= 2) {
    const sorted = [...hand].sort((a, b) => evaluateKeepValue(a, ctx) - evaluateKeepValue(b, ctx));
    for (const target of ctx.alivePlayers) {
      if (target.id === botId || !isTargetAliveInVirtual(target, virtualState)) continue;
      if (calculateVirtualDistance(virtualState, snapshot, botId, target.id) > range) continue;
      const pair = pickVirtualDocHolydayPair(sorted, target, snapshot);
      if (!pair) continue;
      const avgKeep = computeAvgRemainingKeep(hand, new Set([pair[0].id, pair[1].id]), ctx);
      const outcome = computeAttackOutcome({ ctx, virtualState, target, card: pair[0], allowBarrel: true, avgBotKeepValue: avgKeep, seenStats });
      pushCand(
        out,
        { playerId: botId, type: "USE_ACTIVE_SKILL", targetPlayerId: target.id, discardCardIds: [pair[0].id, pair[1].id], payload: { skillType: "DOC_HOLYDAY_BANG", targetPlayerId: target.id, discardCardIds: [pair[0].id, pair[1].id] } },
        { label: `Doc Holyday -> ${target.name}`, category: "SKILL_DOC", extraDiscards: pair, targetPlayerId: target.id, outcome }
      );
    }
  }
}

// Pick non-diamond Doc Holyday card vs Apache Kid
function pickVirtualDocHolydayPair(
  sortedHand: EngineCard[],
  target: SanitizedPlayerState,
  snapshot: SanitizedGameState
): [EngineCard, EngineCard] | null {
  if (sortedHand.length < 2) return null;
  if (hasSkill(target, "Apache Kid", snapshot)) {
    const nonDiamond = sortedHand.find((c) => getEffectiveSuit(c, snapshot) !== "diamonds");
    if (!nonDiamond) return null;
    const partner = sortedHand.find((c) => c.id !== nonDiamond.id);
    return partner ? [nonDiamond, partner] : null;
  }
  return [sortedHand[0], sortedHand[1]];
}

// Collect all Phase 2 virtual candidates
export function collectVirtualCandidates(
  virtualState: VirtualTurnState,
  ctx: BotDecisionContext,
  seenStats?: SeenCardStats,
  removedInPlayIds?: ReadonlySet<string>,
  placedGreenNames?: ReadonlySet<string>,
  placedDynamite?: boolean
): VirtualCandidate[] {
  const out: VirtualCandidate[] = [];
  const { snapshot, me, botId } = ctx;
  const meHp = virtualState.playerMetrics.get(botId)?.hp ?? me.hp;
  const range = getVirtualWeaponRange(virtualState, snapshot, me);

  collectReadyGreenCandidates(out, virtualState, ctx, meHp, range, seenStats, removedInPlayIds);
  out.push(
    ...collectVirtualHandCandidates(virtualState, ctx, seenStats, removedInPlayIds, placedGreenNames, placedDynamite)
  );
  collectActiveSkillCandidates(out, virtualState, ctx, meHp, range, seenStats);
  return out;
}
