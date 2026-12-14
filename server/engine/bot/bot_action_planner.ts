import { PlayerCommand } from "../types/actions";
import { planNormalPhase2Action } from "./bot_normal_planner";
import { planHardPhase2Sequence } from "./bot_sequence_planner";
import { BotDecisionContext } from "./bot_types";

export { buildForcedCardFallback, solvePhase3Discard } from "./bot_forced_fallback";

// Route Phase 2 planning by bot difficulty
export function planPhase2Action(ctx: BotDecisionContext): PlayerCommand {
  if (ctx.difficulty === "normal") {
    return planNormalPhase2Action(ctx).command;
  }
  return planHardPhase2Sequence(ctx).command;
}
