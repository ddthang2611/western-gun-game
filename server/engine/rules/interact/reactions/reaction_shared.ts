import { EnginePlayer, SimulationState } from "../../../types/state";
import { EngineCard } from "../../../types/cards";
import { CommandResult, DomainEvent, PlayerCommand } from "../../../types/actions";
import { DeckManager } from "../../../core/deck/deck_manager";
import { PendingReaction, ReactionType } from "../../../types/interactions";
import { AoePipeline } from "../pipeline/aoe_pipeline";
import { VultureSamDualScavenge } from "../special/vulture_sam_dual_scavenge";
import { AtomicEffects } from "../primitives/atomic_effects";
import {
  countPlayerTotalCards,
  hasBlueCardInPlay,
  removeEquippedCardById,
} from "../../../core/utils/inventory";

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
export function pruneStaleReactions(
  state: SimulationState,
  events: DomainEvent[] = []
): void {
  if (state.gameOver) {
    state.pendingReactions = [];
    state.pendingAoeQueue = null;
    state.activeChain = [];
    return;
  }

  while (Array.isArray(state.activeChain) && state.activeChain.length > 0) {
    const head = state.activeChain[0];
    if (!head) {
      state.activeChain.shift();
      continue;
    }
    if (head.type === "LUCKY_DUKE_PICK") {
      const owner = state.players.get(head.playerId);
      if (!owner || owner.isDead) {
        state.activeChain.shift();
        continue;
      }
      break;
    }
    if (head.type === "EL_GRINGO_PICK") {
      const victim = state.players.get(head.victimId);
      const attacker = state.players.get(head.attackerId);
      if (!victim || victim.isDead || !attacker || attacker.isDead || attacker.handCards.length === 0) {
        state.activeChain.shift();
        continue;
      }
      break;
    }
    if (head.type === "VULTURE_SAM_DUAL_SCAVENGE") {
      if (VultureSamDualScavenge.pruneOrAutoResolve(state, head, events)) {
        continue;
      }
      break;
    }
    if (head.type === "BRAWL_CARD_PICK") {
      const actor = state.players.get(head.actorPlayerId);
      if (!actor || actor.isDead) {
        state.activeChain.shift();
        continue;
      }
      const currentTarget = state.players.get(head.currentTargetId);
      if (!currentTarget || currentTarget.isDead || countPlayerTotalCards(currentTarget) === 0) {
        head.remainingTargetIds = head.remainingTargetIds.filter(
          (id) => id !== head.currentTargetId
        );
        AoePipeline.advanceBrawlQueue(state, head, events);
        if (head.remainingTargetIds.length === 0) {
          state.activeChain.shift();
          continue;
        }
      }
      break;
    }
    if ("storePool" in head && Array.isArray(head.storePool)) {
      while (head.currentPickerIndex < head.draftOrder.length) {
        const picker = state.players.get(head.draftOrder[head.currentPickerIndex]);
        if (picker && !picker.isDead) break;
        head.currentPickerIndex += 1;
      }
      if (head.currentPickerIndex >= head.draftOrder.length || head.storePool.length === 0) {
        if (head.storePool.length > 0) {
          AtomicEffects.discardCards(state, head.storePool.splice(0));
        }
        state.activeChain.shift();
        continue;
      }
      break;
    }
    break;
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

  if (
    !state.gameOver &&
    state.activeChain.length === 0 &&
    state.pendingReactions.length === 0 &&
    state.pendingAoeQueue
  ) {
    AoePipeline.advanceReactionAoeQueue(state, events);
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
