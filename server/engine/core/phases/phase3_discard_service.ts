import { EnginePlayer, SimulationState } from "../../types/state";
import { EngineCard } from "../../types/cards";
import { CommandResult, DomainEvent, PlayerCommand } from "../../types/actions";
import { SkillHooks } from "../../rules/interact/skill_hooks";
import { AtomicEffects } from "../../rules/interact/primitives/atomic_effects";
import { PlayabilityChecker } from "../../rules/interact/playability_checker";
import { ArenaChainManager } from "../arena/arena_chain_manager";
import { CardRegistry } from "../../rules/cards/card_registry";

export class Phase3DiscardService {
  // Discard excess Phase 3 hand cards
  public static discardExcessPhase3Cards(
    state: SimulationState,
    player: EnginePlayer,
    targetIds: string[],
    events: DomainEvent[],
    options?: { requireExactToLimit?: boolean }
  ): CommandResult {
    if (player.isGhost) {
      return {
        success: false,
        message: "Ghosts do not have a Phase 3 hand limit.",
        events,
      };
    }
    if (targetIds.length === 0) {
      return { success: false, message: "Card ID required to discard.", events };
    }
    if (new Set(targetIds).size !== targetIds.length) {
      return {
        success: false,
        message: "Duplicate card IDs cannot be discarded together.",
        events,
      };
    }

    for (const id of targetIds) {
      if (!player.handCards.some((c) => c.id === id)) {
        return { success: false, message: "Card not found in hand.", events };
      }
    }

    const handLimit = SkillHooks.getPhase3HandLimit(player, state);
    const excess = player.handCards.length - handLimit;
    if (excess <= 0) {
      return {
        success: false,
        message: `Hand size (${player.handCards.length}) does not exceed hand limit (${handLimit}).`,
        events,
      };
    }
    if (targetIds.length > excess) {
      return {
        success: false,
        message: `Can discard at most ${excess} excess card(s) (hand limit ${handLimit}).`,
        events,
      };
    }
    if (options?.requireExactToLimit && targetIds.length < excess) {
      return {
        success: false,
        message: `Discard ${excess - targetIds.length} more card(s) to meet hand limit (${handLimit}).`,
        events,
      };
    }

    const discardedBatch: EngineCard[] = [];
    for (const id of targetIds) {
      const idx = player.handCards.findIndex((c) => c.id === id);
      if (idx !== -1) {
        const card = player.handCards.splice(idx, 1)[0];
        AtomicEffects.discardCard(state, card, undefined, "PHASE_3_EXCESS");
        discardedBatch.push(card);
        if (player.forcedPlayCardId === card.id) {
          player.forcedPlayCardId = null;
        }
        events.push({
          type: "CARD_DISCARDED_PHASE_3",
          payload: { playerId: player.id, card },
          timestamp: Date.now(),
        });
      }
    }

    if (discardedBatch.length > 0) {
      ArenaChainManager.appendBatch(
        state,
        discardedBatch.map((card) => ({
          kind: "DISCARD_CARD" as const,
          card,
          actorPlayerId: player.id,
          actorPlayerName: player.name,
          originZone: "HAND" as const,
          destinationZone: "DISCARD" as const,
          actionLabel: `Discard (${card.name})`,
        }))
      );
    }

    SkillHooks.checkSuzyLafayette(state, player, events);
    return { success: true, events };
  }

  // Validate turn end and Phase 3 limit
  public static validateAndPrepareTurnEnd(
    state: SimulationState,
    commandOrPlayer: PlayerCommand | EnginePlayer,
    events: DomainEvent[]
  ):
    | { readyToEnd: true; player: EnginePlayer }
    | { readyToEnd: false; result: CommandResult } {
    const playerId =
      "playerId" in commandOrPlayer ? commandOrPlayer.playerId : commandOrPlayer.id;
    const player = state.players.get(playerId);

    if (!player) {
      return {
        readyToEnd: false,
        result: { success: false, message: "Player not found.", events },
      };
    }
    if (state.turnPlayerId !== player.id) {
      return {
        readyToEnd: false,
        result: { success: false, message: "It is not your turn.", events },
      };
    }
    if (state.currentPhase !== 2 && state.currentPhase !== 3) {
      return {
        readyToEnd: false,
        result: {
          success: false,
          message: "Can only end turn during Phase 2 or Phase 3.",
          events,
        },
      };
    }
    if (state.pendingReactions.length > 0) {
      return {
        readyToEnd: false,
        result: {
          success: false,
          message: "Cannot end turn while reactions remain pending.",
          events,
        },
      };
    }
    if (state.activeChain.length > 0) {
      return {
        readyToEnd: false,
        result: {
          success: false,
          message: "Cannot end turn while draft resolution is active.",
          events,
        },
      };
    }
    if (state.pendingTurnStartChoice || state.pendingPhase1Choice) {
      return {
        readyToEnd: false,
        result: {
          success: false,
          message: "Resolve pending turn choice before ending turn.",
          events,
        },
      };
    }

    if (player.forcedPlayCardId) {
      const forcedCard = player.handCards.find(
        (c) => c.id === player.forcedPlayCardId
      );
      if (
        forcedCard &&
        PlayabilityChecker.isCardPlayableInPhase2(state, player, forcedCard)
      ) {
        return {
          readyToEnd: false,
          result: {
            success: false,
            message:
              "Law of the West: you must play the revealed card before ending your turn",
            events,
          },
        };
      }
    }

    const payloadDiscardIds =
      "payload" in commandOrPlayer &&
      Array.isArray(commandOrPlayer.payload?.discardCardIds)
        ? commandOrPlayer.payload.discardCardIds
        : undefined;
    const batchDiscardIds =
      "discardCardIds" in commandOrPlayer &&
      Array.isArray(commandOrPlayer.discardCardIds)
        ? commandOrPlayer.discardCardIds
        : payloadDiscardIds;

    if (!player.isGhost) {
      const handLimit = SkillHooks.getPhase3HandLimit(player, state);

      if (batchDiscardIds && batchDiscardIds.length > 0) {
        const discardRes = this.discardExcessPhase3Cards(
          state,
          player,
          batchDiscardIds,
          events,
          { requireExactToLimit: true }
        );
        if (!discardRes.success) {
          return { readyToEnd: false, result: discardRes };
        }
      }

      if (player.handCards.length > handLimit) {
        const excess = player.handCards.length - handLimit;
        if (state.currentPhase !== 3) {
          state.currentPhase = 3;
          events.push({
            type: "PHASE_CHANGED",
            payload: { phase: 3, handLimit, excess },
            timestamp: Date.now(),
          });
          return { readyToEnd: false, result: { success: true, events } };
        }
        return {
          readyToEnd: false,
          result: {
            success: false,
            message: `Hand limit exceeded: discard ${excess} excess card(s) (limit ${handLimit}).`,
            events,
          },
        };
      }
    }

    player.greenCards.forEach((g) => {
      if (CardRegistry.isGreenDefenseCard(g.card)) {
        g.isDelay = false;
      }
    });
    player.forcedPlayCardId = null;
    state.currentPhase = 3;

    return { readyToEnd: true, player };
  }
}
