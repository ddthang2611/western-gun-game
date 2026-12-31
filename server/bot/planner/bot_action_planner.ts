import { performance } from "perf_hooks";
import { PlayerCommand } from "../../engine/types/actions";
import { EngineCard } from "../../engine/types/cards";
import { SanitizedPlayerState } from "../../engine/core/state/fog_of_war";
import {
  BOT_MAX_ACTIONS_PER_TURN,
  BotActionCandidate,
  BotDecisionContext,
  BotDecisionTrace,
  BotSequenceTrace,
} from "../bot_types";
import {
  calculateDistance,
  canUseBeerHeal,
  getEffectiveSuit,
  getPhase3HandLimit,
  getWeaponRange,
  hasSkill,
} from "../bot_state_utils";
import {
  evaluateBlueCardForJose,
  evaluateKeepValue,
} from "../bot_card_evaluator";
import { scoreAttackTarget } from "../bot_target_scorer";
import { buildForcedCardFallback } from "./bot_forced_card_fallback";
import {
  collectHandCardCandidates,
  collectReadyGreenCandidates,
} from "./bot_phase2_candidates";
import { norm, pushCand } from "./bot_planner_helpers";

export { buildForcedCardFallback } from "./bot_forced_card_fallback";

// Solve Phase 3 excess discard
export function solvePhase3Discard(ctx: BotDecisionContext): PlayerCommand {
  const { snapshot, me, hand, botId } = ctx;
  if (Boolean(snapshot.myState?.isGhost || me.isGhost)) {
    return { playerId: botId, type: "END_TURN" };
  }
  const handLimit = getPhase3HandLimit(me, snapshot);
  const excess = hand.length - handLimit;
  if (excess <= 0) {
    return { playerId: botId, type: "END_TURN" };
  }

  const ranked = [...hand].sort(
    (a, b) => evaluateKeepValue(a, ctx) - evaluateKeepValue(b, ctx)
  );
  const discardIds = ranked.slice(0, excess).map((c) => c.id);
  return {
    playerId: botId,
    type: "DISCARD_CARD",
    discardCardIds: discardIds,
  };
}

// Evaluate and rank Phase 2 candidates
function evaluatePhase2Candidates(ctx: BotDecisionContext): {
  viable: BotActionCandidate[];
  forcedFallback: PlayerCommand | null;
} {
  const { botId, turnMemory, snapshot, me, hand } = ctx;

  if (turnMemory.actionsTaken >= BOT_MAX_ACTIONS_PER_TURN) {
    return { viable: [], forcedFallback: null };
  }

  const candidates: BotActionCandidate[] = [];

  collectReadyGreenCandidates(ctx, candidates);
  collectHandCardCandidates(ctx, candidates);
  collectActiveSkillCandidates(ctx, candidates);

  // Forced play and Suzy bonuses
  const forcedId = me.forcedPlayCardId;
  const isSuzy = hasSkill(me, "Suzy Lafayette", snapshot);

  for (const cand of candidates) {
    if (forcedId && cand.command.cardId === forcedId) {
      cand.score += 120;
    }
    if (isSuzy && cand.command.type === "PLAY_CARD") {
      const consumed = 1 + (cand.command.discardCardIds?.length ?? 0);
      if (hand.length > 0 && consumed >= hand.length) {
        cand.score += 35;
      }
    }
  }

  // Filter rejected and low-score candidates
  const viable = candidates
    .filter(
      (c) =>
        c.score > 4 &&
        !turnMemory.rejectedSignatures.has(c.signature)
    )
    .sort((a, b) => b.score - a.score || a.signature.localeCompare(b.signature));

  const forcedFallback =
    viable.length === 0 && forcedId
      ? buildForcedCardFallback(snapshot, botId, turnMemory.rejectedSignatures)
      : null;

  return { viable, forcedFallback };
}

// Plan best Phase 2 action
export function planPhase2Action(ctx: BotDecisionContext): PlayerCommand {
  const { viable, forcedFallback } = evaluatePhase2Candidates(ctx);
  if (viable.length > 0) return viable[0].command;
  return forcedFallback ?? { playerId: ctx.botId, type: "END_TURN" };
}

// Plan Phase 2 action with top-5 trace
export function planNormalPhase2WithTrace(ctx: BotDecisionContext): {
  command: PlayerCommand;
  trace: BotDecisionTrace;
} {
  const startedAt = performance.now();
  const { viable, forcedFallback } = evaluatePhase2Candidates(ctx);
  const command: PlayerCommand =
    viable.length > 0
      ? viable[0].command
      : forcedFallback ?? { playerId: ctx.botId, type: "END_TURN" };

  const topSequences: BotSequenceTrace[] =
    viable.length > 0
      ? viable.slice(0, 5).map((cand) => ({
          steps: [
            {
              command: cand.command,
              label: cand.reason,
              stepScore: cand.score,
            },
          ],
          stepScoreSum: cand.score,
          terminalDelta: 0,
          totalScore: cand.score,
        }))
      : forcedFallback
      ? [
          {
            steps: [
              {
                command: forcedFallback,
                label: "forced_fallback",
                stepScore: 0,
              },
            ],
            stepScoreSum: 0,
            terminalDelta: 0,
            totalScore: 0,
          },
        ]
      : [];

  const beliefs: Record<string, { deputy: number; outlaw: number; renegade: number }> = {};
  for (const [playerId, b] of ctx.beliefs.entries()) {
    beliefs[playerId] = {
      deputy: b.deputy,
      outlaw: b.outlaw,
      renegade: b.renegade,
    };
  }

  const computeTimeMs = Math.max(0, performance.now() - startedAt);
  const trace: BotDecisionTrace = {
    botId: ctx.botId,
    difficulty: ctx.difficulty,
    stateSeq: ctx.snapshot.stateSeq,
    phase:
      ctx.snapshot.matchPhase === "PLAYING"
        ? `PHASE_${ctx.snapshot.currentPhase}`
        : ctx.snapshot.matchPhase,
    computeTimeMs,
    baselineEndTurnScore: 0,
    chosenCommand: command,
    beliefs,
    topSequences,
  };

  return { command, trace };
}

// Collect active character skill plays
function collectActiveSkillCandidates(
  ctx: BotDecisionContext,
  out: BotActionCandidate[]
): void {
  const { snapshot, me, hand, botId, turnMemory } = ctx;

  // Chuck Wengam: HP to cards
  if (hasSkill(me, "Chuck Wengam", snapshot) && !me.isGhost) {
    const hasBeer = canUseBeerHeal(snapshot) && hand.some((c) => norm(c.name) === "BEER");
    if (me.hp >= 3 || (me.hp === 2 && hasBeer && hand.length <= 2)) {
      const score = me.hp >= 4 ? 86 : me.hp === 3 && hand.length <= 3 ? 64 : 38;
      pushCand(
        out,
        { playerId: botId, type: "USE_ACTIVE_SKILL", payload: { skillType: "CHUCK_WENGAM_HP" } },
        score,
        "skill_chuck_wengam"
      );
    }
  }

  // Jose Delgado: blue to cards
  if (hasSkill(me, "Jose Delgado", snapshot) && turnMemory.joseDelgadoUsed < 2) {
    const blueCards = hand.filter((c) => c.border === "blue");
    if (blueCards.length > 0) {
      const cheapest = [...blueCards].sort(
        (a, b) => evaluateBlueCardForJose(a, ctx) - evaluateBlueCardForJose(b, ctx)
      )[0];
      const cost = evaluateBlueCardForJose(cheapest, ctx);
      if (cost < 55) {
        pushCand(
          out,
          {
            playerId: botId,
            type: "USE_ACTIVE_SKILL",
            cardId: cheapest.id,
            payload: { skillType: "JOSE_DELGADO_DRAW", cardId: cheapest.id },
          },
          104 - cost,
          "skill_jose_delgado"
        );
      }
    }
  }

  // Sid Ketchum: discard two to heal
  if (hasSkill(me, "Sid Ketchum", snapshot) && !me.isGhost && me.hp < me.maxHp && hand.length >= 2) {
    const sorted = [...hand].sort(
      (a, b) => evaluateKeepValue(a, ctx) - evaluateKeepValue(b, ctx)
    );
    const pairCost = evaluateKeepValue(sorted[0], ctx) + evaluateKeepValue(sorted[1], ctx);
    const healWorth = me.hp <= 1 ? 162 : me.hp <= 2 ? 115 : hand.length > me.hp + 1 ? 95 : 70;
    if (healWorth - pairCost > 8) {
      pushCand(
        out,
        {
          playerId: botId,
          type: "USE_ACTIVE_SKILL",
          discardCardIds: [sorted[0].id, sorted[1].id],
          payload: {
            skillType: "SID_KETCHUM_HEAL",
            discardCardIds: [sorted[0].id, sorted[1].id],
          },
        },
        healWorth - pairCost * 0.5,
        "skill_sid_ketchum"
      );
    }
  }

  // Doc Holyday: discard two for BANG
  if (hasSkill(me, "Doc Holyday", snapshot) && turnMemory.docHolydayUsed < 1 && hand.length >= 2) {
    const range = getWeaponRange(snapshot, me);
    const sorted = [...hand].sort(
      (a, b) => evaluateKeepValue(a, ctx) - evaluateKeepValue(b, ctx)
    );

    for (const target of ctx.alivePlayers) {
      if (target.id === botId) continue;
      if (calculateDistance(snapshot, me, target) > range) continue;

      const pair = pickDocHolydayPair(sorted, target, ctx);
      if (!pair) continue;

      const base = scoreAttackTarget(target, ctx);
      if (base <= 20) continue;

      const pairCost = evaluateKeepValue(pair[0], ctx) + evaluateKeepValue(pair[1], ctx);
      const lethal = target.hp <= 1;
      const net = lethal ? base + 15 : base - pairCost * 0.52;
      if (net > 16) {
        pushCand(
          out,
          {
            playerId: botId,
            type: "USE_ACTIVE_SKILL",
            targetPlayerId: target.id,
            discardCardIds: [pair[0].id, pair[1].id],
            payload: {
              skillType: "DOC_HOLYDAY_BANG",
              targetPlayerId: target.id,
              discardCardIds: [pair[0].id, pair[1].id],
            },
          },
          net,
          "skill_doc_holyday"
        );
      }
    }
  }
}

// Pick Doc Holyday discard pair
function pickDocHolydayPair(
  sortedHand: EngineCard[],
  target: SanitizedPlayerState,
  ctx: BotDecisionContext
): [EngineCard, EngineCard] | null {
  if (sortedHand.length < 2) return null;
  if (hasSkill(target, "Apache Kid", ctx.snapshot)) {
    const firstNonDiamond = sortedHand.find(
      (c) => getEffectiveSuit(c, ctx.snapshot) !== "diamonds"
    );
    if (firstNonDiamond) {
      const partner = sortedHand.find((c) => c.id !== firstNonDiamond.id);
      if (partner) return [firstNonDiamond, partner];
    }
  }
  return [sortedHand[0], sortedHand[1]];
}
