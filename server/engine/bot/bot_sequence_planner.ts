import { SkillRegistry } from "../cards/skill_registry";
import { PlayerCommand } from "../types/actions";
import { evaluateKeepValue } from "./bot_card_evaluator";
import {
  calculateVirtualDistance,
  collectPlannedCandidates,
  createRootVirtualState,
} from "./bot_candidate_collector";
import { buildForcedCardFallback } from "./bot_forced_fallback";
import { buildCommandSignature, canUseBeerHeal, hasSkill } from "./bot_state_utils";
import { computeHostility } from "./bot_target_scorer";
import {
  BOT_MAX_ACTIONS_PER_TURN,
  BotDecisionContext,
  BotSequenceStepTrace,
  BotSequenceTrace,
  VirtualTurnState,
} from "./bot_types";

const BEAM_WIDTH = 6;
const BRANCH_LIMIT = 10;
const TIME_BUDGET_MS = 1.8;
const MIN_SCORE_GAIN = 4.0;
const GAMMA = 0.96;

interface BeamStepRecord extends BotSequenceStepTrace {
  signature: string;
  reason: string;
}

interface BeamNode {
  state: VirtualTurnState;
  steps: BeamStepRecord[];
  cumStepScore: number;
  terminalDelta: number;
  totalScore: number;
}

export interface HardSequencePlanResult {
  command: PlayerCommand;
  reason: string;
  baselineEndTurnScore: number;
  topSequences: BotSequenceTrace[];
}

function norm(name: string): string {
  return (name || "").trim().toUpperCase();
}

// Plan Phase 2 action with deterministic Beam Search
export function planHardPhase2Sequence(ctx: BotDecisionContext): HardSequencePlanResult {
  const { botId, turnMemory, snapshot, me } = ctx;

  if (turnMemory.actionsTaken >= BOT_MAX_ACTIONS_PER_TURN) {
    return {
      command: { playerId: botId, type: "END_TURN" },
      reason: "max_actions",
      baselineEndTurnScore: 0,
      topSequences: [],
    };
  }

  const t0 = performance.now();
  const rootState = createRootVirtualState(ctx);
  const vTerm0 = evaluateTerminalValue(ctx, rootState);
  const forcedId = me.forcedPlayCardId;

  const rootCandidates = collectPlannedCandidates(ctx, rootState, true);
  if (rootCandidates.length === 0) {
    if (forcedId) {
      const forcedFallback = buildForcedCardFallback(
        snapshot,
        botId,
        turnMemory.rejectedSignatures
      );
      if (forcedFallback) {
        return {
          command: forcedFallback,
          reason: "forced_fallback",
          baselineEndTurnScore: vTerm0,
          topSequences: [],
        };
      }
    }
    return {
      command: { playerId: botId, type: "END_TURN" },
      reason: "end_turn",
      baselineEndTurnScore: vTerm0,
      topSequences: [],
    };
  }

  const maxDepth = rootState.hand.length >= 7 || rootCandidates.length > 14 ? 2 : 3;
  const allSequences: BeamNode[] = [];

  let frontier: BeamNode[] = [
    {
      state: rootState,
      steps: [],
      cumStepScore: 0,
      terminalDelta: 0,
      totalScore: 0,
    },
  ];

  for (let depth = 1; depth <= maxDepth; depth++) {
    if (depth > 1 && performance.now() - t0 > TIME_BUDGET_MS) {
      break;
    }

    const dedupMap = new Map<string, BeamNode>();

    for (const parent of frontier) {
      if (parent.state.stopExpanding) continue;

      const cands =
        depth === 1
          ? rootCandidates
          : collectPlannedCandidates(ctx, parent.state, false);

      const topCands = [...cands]
        .sort((a, b) => {
          if (b.stepReward !== a.stepReward) return b.stepReward - a.stepReward;
          return a.signature.localeCompare(b.signature);
        })
        .slice(0, BRANCH_LIMIT);

      const discount = Math.pow(GAMMA, depth - 1);

      for (const cand of topCands) {
        const nextState = cand.transition(parent.state);
        const stepScore = discount * cand.stepReward;
        const cumStepScore = parent.cumStepScore + stepScore;
        let termVal = evaluateTerminalValue(ctx, nextState);
        if (depth === maxDepth && nextState.didStripTarget) {
          termVal += computeLeafUnlockResidual(ctx, nextState);
        }
        const terminalDelta = termVal - vTerm0;
        const totalScore = cumStepScore + terminalDelta;

        const stepTrace: BeamStepRecord = {
          signature: cand.signature,
          command: cand.command,
          label: cand.cardName ? `${cand.reason} (${cand.cardName})` : cand.reason,
          stepScore: cand.stepReward,
          ...(typeof cand.hitProb === "number" ? { hitProb: cand.hitProb } : {}),
          ...(typeof cand.killProb === "number" ? { killProb: cand.killProb } : {}),
          reason: cand.reason,
        };

        const childNode: BeamNode = {
          state: nextState,
          steps: [...parent.steps, stepTrace],
          cumStepScore,
          terminalDelta,
          totalScore,
        };

        allSequences.push(childNode);

        const tKey = buildTranspositionKey(nextState);
        const existing = dedupMap.get(tKey);
        if (!existing || childNode.cumStepScore > existing.cumStepScore) {
          dedupMap.set(tKey, childNode);
        }
      }
    }

    if (dedupMap.size === 0) break;

    frontier = Array.from(dedupMap.values())
      .sort(compareBeamNodes)
      .slice(0, BEAM_WIDTH);
  }

  const ranked = [...allSequences].sort(compareBeamNodes);
  const topSequences: BotSequenceTrace[] = ranked.slice(0, 5).map((node) => ({
    steps: node.steps.map((s) => ({
      command: s.command,
      label: s.label,
      stepScore: s.stepScore,
      ...(typeof s.hitProb === "number" ? { hitProb: s.hitProb } : {}),
      ...(typeof s.killProb === "number" ? { killProb: s.killProb } : {}),
    })),
    stepScoreSum: node.cumStepScore,
    terminalDelta: node.terminalDelta,
    totalScore: node.totalScore,
  }));

  if (ranked.length === 0) {
    return {
      command: { playerId: botId, type: "END_TURN" },
      reason: "no_viable_seq",
      baselineEndTurnScore: vTerm0,
      topSequences,
    };
  }

  const best = ranked[0];
  const satisfiesForced = Boolean(forcedId && best.state.forcedSatisfied);

  if (best.totalScore > MIN_SCORE_GAIN || satisfiesForced) {
    const firstStep = best.steps[0];
    const matchedCand = rootCandidates.find(
      (c) => buildCommandSignature(c.command) === firstStep.signature
    );
    if (matchedCand) {
      return {
        command: matchedCand.command,
        reason: firstStep.reason,
        baselineEndTurnScore: vTerm0,
        topSequences,
      };
    }
  }

  if (forcedId) {
    const forcedNode = ranked.find((n) => n.state.forcedSatisfied);
    if (forcedNode) {
      const matched = rootCandidates.find(
        (c) => buildCommandSignature(c.command) === forcedNode.steps[0].signature
      );
      if (matched) {
        return {
          command: matched.command,
          reason: "forced_sequence",
          baselineEndTurnScore: vTerm0,
          topSequences,
        };
      }
    }
    const forcedFallback = buildForcedCardFallback(
      snapshot,
      botId,
      turnMemory.rejectedSignatures
    );
    if (forcedFallback) {
      return {
        command: forcedFallback,
        reason: "forced_fallback",
        baselineEndTurnScore: vTerm0,
        topSequences,
      };
    }
  }

  return {
    command: { playerId: botId, type: "END_TURN" },
    reason: "end_turn_threshold",
    baselineEndTurnScore: vTerm0,
    topSequences,
  };
}

// Compute terminal value V_term(S)
export function evaluateTerminalValue(
  ctx: BotDecisionContext,
  vState: VirtualTurnState
): number {
  const { snapshot, me } = ctx;
  const activeDefs = SkillRegistry.getActiveDefinitions(me, snapshot);

  const isSuzy = activeDefs.some((d) => (d.triggers?.onEmptyHandDraw ?? 0) > 0);
  const bSuzy = isSuzy && vState.hand.length === 0 ? 48 : 0;

  let pForced = 0;
  if (!vState.forcedSatisfied && me.forcedPlayCardId) {
    const forcedStillPlayable = buildForcedCardFallback(
      snapshot,
      ctx.botId,
      ctx.turnMemory.rejectedSignatures
    );
    if (forcedStillPlayable) {
      pForced = 160;
    }
  }

  if (me.isGhost) {
    return bSuzy - pForced;
  }

  let lHand = Math.max(0, Math.floor(vState.hp));
  for (const def of activeDefs) {
    if (typeof def.passive?.phase3HandLimit === "number") {
      lHand = Math.max(lHand, def.passive.phase3HandLimit);
    }
  }

  const sortedValues = vState.hand
    .map((c) => evaluateKeepValue(c, ctx))
    .sort((a, b) => b - a);
  const keptCount = Math.min(sortedValues.length, lHand);
  let vHand = 0;
  for (let i = 0; i < keptCount; i++) {
    vHand += sortedValues[i];
  }
  vHand *= 0.55;

  const isCalamity = activeDefs.some((d) => Boolean(d.substitution?.allowBangAsMissed));
  const isElena = activeDefs.some((d) => Boolean(d.substitution?.allowAnyHandAsMissed));
  const canBeer = canUseBeerHeal(snapshot);
  const hasInnateBarrel = activeDefs.some((d) => Boolean(d.passive?.innateBarrel));

  let handDefCount = 0;
  for (const c of vState.hand) {
    const n = norm(c.name);
    if (
      n === "MISSED!" ||
      n === "DODGE" ||
      (n === "BEER" && canBeer) ||
      isElena ||
      (isCalamity && n === "BANG!")
    ) {
      handDefCount += 1;
    }
  }

  const mDef =
    handDefCount +
    (vState.equippedHasBarrel || hasInnateBarrel ? 0.5 : 0) +
    vState.myEndTurnGreenDefCount;

  const pDefGap = vState.hp <= 2 && mDef < 1 ? 45 * (1 - mDef) : 0;

  let pFistful = 0;
  if (snapshot.activeEvent?.effectCode === "EVENT_FOC_FISTFUL_OF_CARDS") {
    const exposed = Math.max(0, keptCount - mDef - 0.5);
    pFistful = exposed * (26 + (vState.hp <= 2 ? 28 : 0));
  }

  return vHand - pDefGap - pForced + bSuzy - pFistful;
}

function computeLeafUnlockResidual(
  ctx: BotDecisionContext,
  vState: VirtualTurnState
): number {
  const { snapshot, me, botId } = ctx;
  const isCalamity = hasSkill(me, "Calamity Janet", snapshot);
  const hasReadyBang =
    vState.bangUsed < vState.bangLimit &&
    vState.hand.some((c) => {
      const n = norm(c.name);
      return n === "BANG!" || (n === "MISSED!" && isCalamity);
    });
  if (!hasReadyBang) return 0;

  for (const target of ctx.alivePlayers) {
    if (target.id === botId) continue;
    if (computeHostility(target, ctx) <= 25) continue;
    if (calculateVirtualDistance(ctx, vState, me, target) <= vState.equippedWeaponRange) {
      return 14;
    }
  }
  return 0;
}

function buildTranspositionKey(state: VirtualTurnState): string {
  const handKey = state.hand.map((c) => c.id).sort().join(",");
  const greenKey = Array.from(state.playedGreenIds).sort().join(",");
  const equipKey = Array.from(state.myEquipIds).sort().join(",");
  const targetKey = Array.from(state.virtualTargets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, vt]) => `${id}:${vt.hp.toFixed(2)}:${vt.handCount.toFixed(1)}:${vt.horseDefBonus}:${vt.hasBarrel ? 1 : 0}`)
    .join(";");
  return `${handKey}|${greenKey}|${state.bangUsed}|${equipKey}|${targetKey}`;
}

function compareBeamNodes(a: BeamNode, b: BeamNode): number {
  if (Math.abs(b.totalScore - a.totalScore) > 1e-6) {
    return b.totalScore - a.totalScore;
  }
  if (a.steps.length !== b.steps.length) {
    return a.steps.length - b.steps.length;
  }
  const sigA = a.steps[0]?.signature ?? "";
  const sigB = b.steps[0]?.signature ?? "";
  return sigA.localeCompare(sigB);
}
