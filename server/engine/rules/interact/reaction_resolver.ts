import { SimulationState, EnginePlayer } from "../../types/state";
import { EngineCard } from "../../types/cards";
import { PlayerCommand, CommandResult, DomainEvent } from "../../types/actions";
import { DeckManager } from "../../core/deck/deck_manager";
import { PendingReaction } from "../../types/interactions";
import {
  ReactionDispatchContext,
  ReactionHandlerRegistry,
  pruneStaleReactions,
} from "./reactions/reaction_shared";
import { resolveNearDeathRescue } from "./reactions/near_death_resolver";
import { resolveDaltonsDiscard } from "./reactions/event_reaction_resolver";
import {
  resolveBarrelCheckAction,
  resolveBarrelOutcome,
} from "./reactions/draw_check_resolver";
import {
  resolveGreenCardDefense,
  resolveHandCardDefense,
  resolveTakeDamagePenalty,
} from "./reactions/combat_defense_resolver";

export class ReactionResolver {
  // Remove dead or inapplicable reactions
  public static pruneStaleReactions(
    state: SimulationState,
    events?: DomainEvent[]
  ): void {
    pruneStaleReactions(state, events);
  }

  // Resolve Barrel or Jourdonnais check outcome
  public static resolveBarrelOutcome(
    state: SimulationState,
    player: EnginePlayer,
    reaction: PendingReaction,
    checkSource: "BARREL" | "JOURDONNAIS",
    chosenCard: EngineCard | undefined,
    drawnCards: EngineCard[],
    events: DomainEvent[]
  ): void {
    resolveBarrelOutcome(
      state,
      player,
      reaction,
      checkSource,
      chosenCard,
      drawnCards,
      events
    );
  }

  // Resolve pending player reaction
  public static resolve(
    state: SimulationState,
    command: PlayerCommand,
    deckManager?: DeckManager
  ): CommandResult {
    const player = state.players.get(command.playerId);
    if (!player) return { success: false, message: "Player not found." };
    if (player.isDead) return { success: false, message: "Dead player cannot react." };

    pruneStaleReactions(state);
    if (state.activeChain.length > 0) {
      return { success: false, message: "Resolve pending card selection first." };
    }
    if (state.pendingReactions.length === 0) {
      return { success: false, message: "No pending reaction." };
    }

    const reactionIdx = 0;
    const reaction: PendingReaction = state.pendingReactions[0];
    if (reaction.targetPlayerId !== player.id) {
      return {
        success: false,
        message: "Wait for the active target player to resolve their reaction first.",
      };
    }

    const attacker =
      reaction.sourcePlayerId &&
      reaction.sourcePlayerId !== "SYSTEM" &&
      reaction.sourcePlayerId !== "ENV_DAMAGE"
        ? state.players.get(reaction.sourcePlayerId)
        : undefined;
    const turnPlayer = state.players.get(state.turnPlayerId);

    const ctx: ReactionDispatchContext = {
      state,
      player,
      reaction,
      reactionIdx,
      attacker,
      turnPlayer,
      command,
      deckManager,
    };

    const customHandler = ReactionHandlerRegistry.get(reaction.type);
    if (customHandler) {
      const customRes = customHandler(ctx);
      if (customRes) {
        pruneStaleReactions(state, customRes.events);
        return customRes;
      }
    }

    if (reaction.type === "NEAR_DEATH_RESCUE") {
      const rescueRes = resolveNearDeathRescue(ctx);
      pruneStaleReactions(state, rescueRes.events);
      return rescueRes;
    }

    if (reaction.type === "EVENT_DALTONS_DISCARD") {
      const daltonsRes = resolveDaltonsDiscard(ctx);
      pruneStaleReactions(state, daltonsRes.events);
      return daltonsRes;
    }

    if (command.payload?.action === "BARREL_CHECK") {
      return resolveBarrelCheckAction(ctx);
    }

    const explicitGreenId =
      command.greenCardId ??
      (typeof command.payload?.greenCardId === "string"
        ? command.payload.greenCardId
        : undefined) ??
      (command.payload?.action === "USE_GREEN_DEFENSE" ? command.cardId : undefined);
    const greenCards = player.greenCards || [];
    const fallbackGreenMatch =
      !explicitGreenId &&
      command.cardId &&
      !player.handCards.some((c) => c.id === command.cardId)
        ? greenCards.find(
            (g) => g.id === command.cardId || g.card.id === command.cardId
          )
        : undefined;
    const requestedGreenId = explicitGreenId ?? fallbackGreenMatch?.id;

    if (requestedGreenId && command.payload?.action !== "TAKE_DAMAGE") {
      return resolveGreenCardDefense(ctx, requestedGreenId);
    }

    if (command.cardId && command.payload?.action !== "TAKE_DAMAGE") {
      return resolveHandCardDefense(ctx, command.cardId);
    }

    if (command.payload?.action === "TAKE_DAMAGE") {
      return resolveTakeDamagePenalty(ctx);
    }

    if (!command.cardId) {
      return { success: false, message: "Select a defense card or choose Take Damage." };
    }
    return { success: false, message: "Invalid reaction action." };
  }
}
