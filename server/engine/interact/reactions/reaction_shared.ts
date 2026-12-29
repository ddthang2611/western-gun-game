import { EnginePlayer, SimulationState } from "../../types/state";
import { EngineCard } from "../../types/cards";
import { CommandResult, DomainEvent, PlayerCommand } from "../../types/actions";
import { DeckManager } from "../../deck/deck_manager";
import { PendingReaction, ReactionType } from "../interact_types";
import { hasBlueCardInPlay, removeEquippedCardById } from "../../utils/inventory";

export interface ReactionDispatchContext {
  state: SimulationState;
  player: EnginePlayer;
  reaction: PendingReaction;
  reactionIdx: number;
  attacker?: EnginePlayer;
  turnPlayer?: EnginePlayer;
  command: PlayerCommand;
  deckManager?: DeckManager;
}

export type CustomReactionHandler = (
  ctx: ReactionDispatchContext
) => CommandResult | null;

const CUSTOM_REACTION_HANDLERS = new Map<ReactionType, CustomReactionHandler>();

export class ReactionHandlerRegistry {
  // Register custom reaction handler by type
  public static register(
    reactionType: ReactionType,
    handler: CustomReactionHandler
  ): void {
    CUSTOM_REACTION_HANDLERS.set(reactionType, handler);
  }

  public static get(reactionType: ReactionType): CustomReactionHandler | undefined {
    return CUSTOM_REACTION_HANDLERS.get(reactionType);
  }
}

// Remove dead or inapplicable reactions
export function pruneStaleReactions(state: SimulationState): void {
  if (state.gameOver) {
    state.pendingReactions = [];
    state.pendingAoeQueue = null;
    return;
  }

  if (Array.isArray(state.pendingReactions) && state.pendingReactions.length > 0) {
    state.pendingReactions = state.pendingReactions.filter((r: PendingReaction) => {
      const target = state.players.get(r.targetPlayerId);
      if (!target || target.isDead) {
        return false;
      }
      if (r.type === "DUEL_RESPONSE") {
        const opponent = state.players.get(r.sourcePlayerId);
        if (!opponent || opponent.isDead) {
          return false;
        }
      }
      if (r.type === "EVENT_DALTONS_DISCARD" && !hasBlueCardInPlay(target)) {
        return false;
      }
      return true;
    });
  }

  if (state.pendingAoeQueue) {
    const remaining = state.pendingAoeQueue.remainingTargetIds;
    while (remaining.length > 0) {
      const head = state.players.get(remaining[0]);
      if (head && !head.isDead) break;
      remaining.shift();
    }
    if (remaining.length === 0) {
      state.pendingAoeQueue = null;
    }
  }
}

// Extract selected blue card from play
export function extractBlueCardInPlay(
  player: EnginePlayer,
  targetId: string
): EngineCard | null {
  const equipped = removeEquippedCardById(player, targetId);
  if (equipped) return equipped;

  const judgements = player.judgements || [];
  const jIdx = judgements.findIndex(
    (j) => (j.id === targetId || j.card.id === targetId) && j.card.border === "blue"
  );
  if (jIdx !== -1) {
    return judgements.splice(jIdx, 1)[0].card;
  }

  return null;
}

// Emit private cards-drawn domain event
export function emitReactionCardsDrawn(
  player: EnginePlayer,
  sourceCard: EngineCard,
  drawn: EngineCard[],
  events: DomainEvent[]
): void {
  if (drawn.length === 0) return;
  events.push({
    type: "CARDS_DRAWN",
    visibleTo: [player.id],
    payload: {
      playerId: player.id,
      playerName: player.name,
      sourceCard,
      count: drawn.length,
      cards: drawn,
    },
    maskedPayload: {
      playerId: player.id,
      playerName: player.name,
      sourceCard,
      count: drawn.length,
    },
    timestamp: Date.now(),
  });
}
