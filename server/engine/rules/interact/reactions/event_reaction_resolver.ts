import { EngineCard } from "../../../types/cards";
import { CommandResult, DomainEvent } from "../../../types/actions";
import { SeatManager } from "../../../core/board/seat_manager";
import { EventEngine } from "../../events/event_engine";
import { ArenaChainManager } from "../../../core/arena/arena_chain_manager";
import { CardRegistry } from "../../cards/card_registry";
import { AtomicEffects } from "../primitives/atomic_effects";
import { hasBlueCardInPlay } from "../../../core/utils/inventory";
import {
  ReactionDispatchContext,
  extractBlueCardInPlay,
} from "./reaction_shared";

// Handle The Daltons blue discard
export function resolveDaltonsDiscard(
  ctx: ReactionDispatchContext
): CommandResult {
  const { state, player, reactionIdx, command, deckManager } = ctx;
  const events: DomainEvent[] = [];

  if (!hasBlueCardInPlay(player)) {
    state.pendingReactions.splice(reactionIdx, 1);
    return { success: true, events };
  }

  const payloadCardId =
    typeof command.payload?.cardId === "string" ? command.payload.cardId : undefined;
  const selectedId = command.targetCardId ?? command.cardId ?? payloadCardId;
  if (!selectedId || command.payload?.action === "TAKE_DAMAGE") {
    return {
      success: false,
      message: "Select one blue card in play to discard for The Daltons.",
    };
  }

  const removedCard = extractBlueCardInPlay(player, selectedId);
  if (!removedCard) {
    return {
      success: false,
      message: "Selected blue card not found in front of player.",
    };
  }

  AtomicEffects.discardCard(state, removedCard, deckManager);
  const isJudgement = CardRegistry.get(removedCard)?.zone === "JUDGEMENT";
  ArenaChainManager.appendBatch(state, [
    {
      kind: "DISCARD_CARD",
      card: removedCard,
      actorPlayerId: player.id,
      actorPlayerName: player.name,
      originZone: isJudgement ? "JUDGEMENT" : "EQUIPMENT",
      originSlotKey: isJudgement
        ? undefined
        : ArenaChainManager.resolveEquipmentSlotKey(removedCard),
      destinationZone: "DISCARD",
      actionLabel: `The Daltons (${removedCard.name})`,
    },
  ]);
  state.pendingReactions.splice(reactionIdx, 1);

  events.push({
    type: "EVENT_DALTONS_DISCARDED",
    payload: {
      playerId: player.id,
      playerName: player.name,
      card: removedCard,
    },
    timestamp: Date.now(),
  });

  return { success: true, events };
}

// Advance or finish Russian Roulette chain
export function resolveRussianRouletteSurvival(
  ctx: ReactionDispatchContext,
  card: EngineCard,
  events: DomainEvent[]
): CommandResult {
  const { state, player, reaction, reactionIdx } = ctx;
  state.pendingReactions.splice(reactionIdx, 1);
  events.push({
    type: "RUSSIAN_ROULETTE_SURVIVED",
    payload: {
      playerId: player.id,
      playerName: player.name,
      card,
    },
    timestamp: Date.now(),
  });

  const stopId =
    reaction.rouletteStartPlayerId ||
    (reaction.sourcePlayerId && reaction.sourcePlayerId !== "SYSTEM"
      ? reaction.sourcePlayerId
      : state.turnPlayerId);
  const ring = SeatManager.getClockwisePlayers(state, stopId, true).filter(
    (p) => !p.isDead && !p.isGhost
  );
  const curIdx = ring.findIndex((p) => p.id === player.id);
  const nextPlayer =
    curIdx !== -1 && curIdx + 1 < ring.length ? ring[curIdx + 1] : undefined;

  if (
    nextPlayer &&
    !nextPlayer.isDead &&
    nextPlayer.id !== stopId &&
    nextPlayer.id !== player.id
  ) {
    const nextReaction = EventEngine.createRussianRouletteReaction(
      state,
      nextPlayer.id,
      stopId
    );
    state.pendingReactions.push(nextReaction);
    events.push({
      type: "RUSSIAN_ROULETTE_PASSED",
      payload: {
        fromPlayerId: player.id,
        toPlayerId: nextPlayer.id,
      },
      timestamp: Date.now(),
    });
  } else {
    events.push({
      type: "RUSSIAN_ROULETTE_COMPLETED",
      payload: { lastSurvivorId: player.id },
      timestamp: Date.now(),
    });
  }

  return { success: true, events };
}
