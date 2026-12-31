import { PlayerCommand } from "../../engine/types/actions";
import { SeenCardStats } from "../bot_belief_tracker";
import {
  BotDecisionContext,
  BotDecisionTrace,
  BotSequenceTrace,
  BOT_MAX_ACTIONS_PER_TURN,
} from "../bot_types";
import { buildForcedCardFallback } from "./bot_forced_card_fallback";
import { ResponseTree, SearchTimeout, TreeMove, TreeStats, WINDOW_PLIES } from "./bot_response_tree";
import { createInitialVirtualState, GAMMA } from "./bot_virtual_state";

export { computeTerminalValue, createInitialVirtualState } from "./bot_virtual_state";

const ROOT_WIDTH = 4;
// Moves kept at plies two onward
const PASS_WIDTHS: ReadonlyArray<readonly number[]> = [[1, 1, 1], [2, 1, 1], [3, 2, 2]];
const WIDEN_BUDGET_MS = 14;
const HARD_BUDGET_MS = 18;
const MIN_SCORE_GAIN = 4.0;
const MAX_TRACED_LINES = 5;

export interface WindowLine {
  first: TreeMove;
  value: number;
  steps: TreeMove[];
}

export interface WindowSearchResult {
  baseline: number;
  lines: WindowLine[];
  completedPasses: number;
  stats: TreeStats;
}

function compareLines(a: WindowLine, b: WindowLine): number {
  return (
    b.value - a.value ||
    a.steps.length - b.steps.length ||
    a.first.cand.signature.localeCompare(b.first.cand.signature)
  );
}

// Search the next four moves
export function searchWindow(
  ctx: BotDecisionContext,
  seenStats?: SeenCardStats,
  startedAt: number = performance.now()
): WindowSearchResult {
  const { turnMemory } = ctx;
  const maxOwnMoves = Math.min(WINDOW_PLIES, BOT_MAX_ACTIONS_PER_TURN - turnMemory.actionsTaken);
  const tree = new ResponseTree(
    {
      state: createInitialVirtualState(ctx),
      removedInPlayIds: new Set<string>(),
      placedGreenNames: new Set<string>(),
      placedDynamite: false,
    },
    ctx,
    seenStats,
    maxOwnMoves
  );
  const lines = new Map<TreeMove, WindowLine>();
  let frontier = maxOwnMoves > 0 ? tree.selectRootMoves(turnMemory.rejectedSignatures, ROOT_WIDTH) : [];
  let completedPasses = 0;

  for (const widths of PASS_WIDTHS) {
    const isNarrow = completedPasses === 0;
    const passLines: WindowLine[] = [];
    try {
      tree.beginPass({ widths, deadline: isNarrow ? Infinity : startedAt + WIDEN_BUDGET_MS });
      for (const first of frontier) {
        // First full line always completes
        if (isNarrow && passLines.length > 0 && performance.now() - startedAt > HARD_BUDGET_MS) break;
        const { value } = tree.evaluateMove(tree.root, first, 0);
        passLines.push({ first, value, steps: tree.tracePrincipalLine(first) });
      }
    } catch (err) {
      if (!(err instanceof SearchTimeout)) throw err;
      // Partial wide values mislead ranking
      break;
    }
    for (const line of passLines) lines.set(line.first, line);
    completedPasses += 1;
    frontier = [...lines.values()].sort(compareLines).slice(0, ROOT_WIDTH).map((l) => l.first);
  }

  return {
    baseline: tree.baseline,
    lines: [...lines.values()].sort(compareLines),
    completedPasses,
    stats: tree.stats,
  };
}

function buildSequenceTrace(line: WindowLine): BotSequenceTrace {
  let stepScoreSum = 0;
  const steps = line.steps.map(({ cand, scored }, idx) => {
    const isLast = idx === line.steps.length - 1;
    const unlock = isLast && idx + 1 === WINDOW_PLIES ? scored.leafUnlockBonus : 0;
    const stepScore = scored.stepScore + unlock - (isLast ? scored.volcanicLeafPenalty : 0);
    stepScoreSum += Math.pow(GAMMA, idx) * stepScore;
    return {
      command: cand.command,
      label: cand.label,
      stepScore,
      ...(scored.hitProb !== undefined ? { hitProb: scored.hitProb } : {}),
      ...(scored.killProb !== undefined ? { killProb: scored.killProb } : {}),
      ...(scored.targetMetrics ? { targetMetrics: scored.targetMetrics } : {}),
    };
  });
  return { steps, stepScoreSum, terminalDelta: line.value - stepScoreSum, totalScore: line.value };
}

function buildBeliefRecord(
  ctx: BotDecisionContext
): Record<string, { deputy: number; outlaw: number; renegade: number }> {
  const out: Record<string, { deputy: number; outlaw: number; renegade: number }> = {};
  for (const [id, b] of ctx.beliefs.entries()) {
    out[id] = { deputy: b.deputy, outlaw: b.outlaw, renegade: b.renegade };
  }
  return out;
}

function chooseCommand(ctx: BotDecisionContext, lines: WindowLine[]): PlayerCommand {
  const { botId, snapshot, me, hand, turnMemory } = ctx;
  const best = lines[0];
  if (best && best.value > MIN_SCORE_GAIN) return best.first.cand.command;

  const forcedId = me.forcedPlayCardId;
  const mustPlay =
    turnMemory.actionsTaken < BOT_MAX_ACTIONS_PER_TURN && forcedId && hand.some((c) => c.id === forcedId);
  if (mustPlay) {
    const forced = lines.find((l) => l.steps.some((s) => s.cand.mainCard?.id === forcedId));
    if (forced) return forced.first.cand.command;
    const fallback = buildForcedCardFallback(snapshot, botId, turnMemory.rejectedSignatures);
    if (fallback) return fallback;
  }
  return { playerId: botId, type: "END_TURN" };
}

// Plan Phase 2 command by window search
export function planHardPhase2WithTrace(
  ctx: BotDecisionContext,
  seenStats?: SeenCardStats
): { command: PlayerCommand; trace: BotDecisionTrace } {
  const startedAt = performance.now();
  const { botId, snapshot } = ctx;
  const { baseline, lines } = searchWindow(ctx, seenStats, startedAt);
  const command = chooseCommand(ctx, lines);
  return {
    command,
    trace: {
      botId,
      difficulty: ctx.difficulty,
      stateSeq: snapshot.stateSeq,
      phase: `PHASE_${snapshot.currentPhase}`,
      computeTimeMs: performance.now() - startedAt,
      baselineEndTurnScore: baseline,
      chosenCommand: command,
      beliefs: buildBeliefRecord(ctx),
      topSequences: lines.slice(0, MAX_TRACED_LINES).map(buildSequenceTrace),
    },
  };
}
