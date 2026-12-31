import { SimulationState, EnginePlayer } from "../../types/state";
import { EngineCard } from "../../types/cards";
import { PlayerCommand, CommandResult, DomainEvent } from "../../types/actions";
import { DeckManager } from "../../core/deck/deck_manager";
import { DraftStore } from "./handlers/draft_store";
import { VultureSamDualScavenge } from "./special/vulture_sam_dual_scavenge";
import { ActiveSkills } from "./handlers/active_skills";
import { ReactionResolver } from "./reaction_resolver";
import { CardExecutionPipeline } from "./card_execution_pipeline";
import { PlayabilityChecker } from "./playability_checker";

export class InteractManager {
  // Route card play command
  public static resolveCardPlay(
    state: SimulationState,
    command: PlayerCommand,
    deckManager?: DeckManager
  ): CommandResult {
    const player = state.players.get(command.playerId);
    if (!player) return { success: false, message: "Player not found." };
    if (player.isDead) return { success: false, message: "Dead players cannot act." };

    if (command.greenCardId) {
      return this.resolveActivateGreenCard(state, command, deckManager);
    }

    if (!command.cardId) {
      return { success: false, message: "Card ID is required." };
    }

    const cardIndex = player.handCards.findIndex((c) => c.id === command.cardId);
    if (cardIndex === -1) {
      const greenMatch = (player.greenCards || []).find(
        (g) => g.id === command.cardId || g.card.id === command.cardId
      );
      if (greenMatch) {
        return this.resolveActivateGreenCard(
          state,
          { ...command, greenCardId: greenMatch.id },
          deckManager
        );
      }
      return { success: false, message: "Card not in hand." };
    }

    const card = player.handCards[cardIndex];
    return CardExecutionPipeline.executeHandPlay(
      state,
      player,
      card,
      cardIndex,
      command,
      deckManager
    );
  }

  // Activate ready green card
  public static resolveActivateGreenCard(
    state: SimulationState,
    command: PlayerCommand,
    eventsOrDeckManager?: DomainEvent[] | DeckManager,
    maybeDeckManager?: DeckManager
  ): CommandResult {
    const deckManager = Array.isArray(eventsOrDeckManager)
      ? maybeDeckManager
      : eventsOrDeckManager;
    return CardExecutionPipeline.executeGreenActivation(state, command, deckManager);
  }

  // Route reaction command
  public static resolveReaction(
    state: SimulationState,
    command: PlayerCommand,
    deckManager?: DeckManager
  ): CommandResult {
    return ReactionResolver.resolve(state, command, deckManager);
  }

  // Route active chain card selection
  public static resolveDraftSelection(
    state: SimulationState,
    command: PlayerCommand,
    deckManager?: DeckManager
  ): CommandResult {
    const player = state.players.get(command.playerId);
    if (!player) return { success: false, message: "Player not found." };
    const head = state.activeChain?.[0];
    if (head && head.type === "BRAWL_CARD_PICK") {
      return DraftStore.handleBrawlSelect(state, player, command, deckManager);
    }
    if (head && head.type === "LUCKY_DUKE_PICK") {
      return DraftStore.handleLuckyDukeSelect(state, player, command, deckManager);
    }
    if (head && head.type === "EL_GRINGO_PICK") {
      return DraftStore.handleElGringoSelect(state, player);
    }
    if (head && head.type === "VULTURE_SAM_DUAL_SCAVENGE") {
      return VultureSamDualScavenge.handleSelect(state, player, command, deckManager);
    }
    if (!command.cardId) {
      return { success: false, message: "Card ID required to pick." };
    }
    return DraftStore.handleDraftSelect(state, player, command.cardId, deckManager);
  }

  // Prune dead or stale reactions
  public static pruneStaleReactions(
    state: SimulationState,
    events?: DomainEvent[]
  ): void {
    ReactionResolver.pruneStaleReactions(state, events);
  }

  // Route character active skill
  public static executeActiveSkill(
    state: SimulationState,
    command: PlayerCommand,
    deckManager?: DeckManager
  ): CommandResult {
    const player = state.players.get(command.playerId);
    if (!player) return { success: false, message: "Player not found." };
    if (player.isDead) return { success: false, message: "Dead players cannot act." };

    const events: DomainEvent[] = [];
    const result = ActiveSkills.handleActiveSkill(state, command, events, deckManager);
    if (result && typeof result === "object" && "success" in result) {
      return result as CommandResult;
    }
    return { success: Boolean(result), events };
  }

  // Check Phase 2 card playability
  public static isCardPlayableInPhase2(
    state: SimulationState,
    player: EnginePlayer,
    card: EngineCard
  ): boolean {
    return PlayabilityChecker.isCardPlayableInPhase2(state, player, card);
  }
}
