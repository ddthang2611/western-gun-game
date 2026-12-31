import { CommandResult, DomainEvent } from "../../../types/actions";
import { CardRegistry } from "../../cards/card_registry";
import { ArenaChainManager } from "../../../core/arena/arena_chain_manager";
import { SkillHooks } from "../skill_hooks";
import { AtomicEffects } from "../primitives/atomic_effects";
import {
  ReactionDispatchContext,
  emitReactionCardsDrawn,
  pruneStaleReactions,
} from "./reaction_shared";
import { resolveRussianRouletteSurvival } from "./event_reaction_resolver";

// Resolve defensive green card in play
export function resolveGreenCardDefense(
  ctx: ReactionDispatchContext,
  requestedGreenId: string
): CommandResult {
  const { state, player, reaction, reactionIdx, attacker, turnPlayer, deckManager } =
    ctx;
  const events: DomainEvent[] = [];

  if (reaction.requiredCard !== "MISSED") {
    return {
      success: false,
      message: `Green defense cards cannot satisfy ${reaction.requiredCard}.`,
    };
  }
  if (reaction.type === "EVENT_RUSSIAN_ROULETTE") {
    return {
      success: false,
      message: "Green cards cannot be discarded for Russian Roulette.",
    };
  }
  if (!SkillHooks.isEquipmentEffective(player, turnPlayer ?? attacker, state)) {
    return {
      success: false,
      message: "Green card abilities are currently negated.",
    };
  }

  const greenCards = player.greenCards || [];
  const gIdx = greenCards.findIndex(
    (g) => g.id === requestedGreenId || g.card.id === requestedGreenId
  );
  if (gIdx === -1) {
    return { success: false, message: "Green defense card not found in play." };
  }

  const greenEntry = greenCards[gIdx];
  if (greenEntry.isDelay) {
    return {
      success: false,
      message: "Green card cannot be activated on the turn it was played.",
    };
  }
  if (!CardRegistry.isGreenDefenseCard(greenEntry.card)) {
    return {
      success: false,
      message: `Card ${greenEntry.card.name} is not a defensive green card.`,
    };
  }

  greenCards.splice(gIdx, 1);
  AtomicEffects.discardCard(state, greenEntry.card, deckManager);

  ArenaChainManager.appendBatch(state, [
    {
      kind: "DEFENSE_CARD",
      card: greenEntry.card,
      actorPlayerId: player.id,
      actorPlayerName: player.name,
      originZone: "GREEN",
      destinationZone: "DISCARD",
      actionLabel: `${greenEntry.card.name} (Missed!)`,
    },
  ]);

  if (greenEntry.card.name === "BIBLE") {
    const { cards: drawn, events: drawEvents } = AtomicEffects.drawCards(
      state,
      1,
      deckManager
    );
    player.handCards.push(...drawn);
    events.push(...drawEvents);
    emitReactionCardsDrawn(player, greenEntry.card, drawn, events);
  }

  reaction.currentCount += 1;
  events.push({
    type: "DEFENSE_CARD_PLAYED",
    payload: {
      playerId: player.id,
      card: greenEntry.card,
      fromGreen: true,
      currentCount: reaction.currentCount,
      requiredCount: reaction.requiredCount,
    },
    timestamp: Date.now(),
  });

  if (reaction.currentCount >= reaction.requiredCount) {
    state.pendingReactions.splice(reactionIdx, 1);
    events.push({
      type: "ATTACK_EVADED",
      payload: {
        targetId: player.id,
        attackerId: reaction.sourcePlayerId,
        sourceCard: reaction.sourceCard,
      },
      timestamp: Date.now(),
    });
    SkillHooks.flushDeferredMollyDraws(state, reaction, events);
  }

  return { success: true, events };
}

// Resolve defensive hand card play
export function resolveHandCardDefense(
  ctx: ReactionDispatchContext,
  cardId: string
): CommandResult {
  const { state, player, reaction, reactionIdx, deckManager } = ctx;
  const events: DomainEvent[] = [];

  const cardIdx = player.handCards.findIndex((c) => c.id === cardId);
  if (cardIdx === -1) {
    return { success: false, message: "Defense card not in hand." };
  }

  const card = player.handCards[cardIdx];
  let isValidCard = false;

  if (reaction.requiredCard === "MISSED") {
    if (reaction.type === "EVENT_RUSSIAN_ROULETTE") {
      isValidCard = card.name === "MISSED!";
    } else if (
      card.name === "MISSED!" ||
      card.name === "DODGE" ||
      SkillHooks.canSubstituteCard(player, card, "MISSED", state)
    ) {
      isValidCard = true;
    }
  } else if (reaction.requiredCard === "BANG") {
    if (
      card.name === "BANG!" ||
      SkillHooks.canSubstituteCard(player, card, "BANG", state)
    ) {
      isValidCard = true;
    }
  } else if (reaction.requiredCard === "ANY_HAND") {
    isValidCard = true;
  }

  if (!isValidCard) {
    return {
      success: false,
      message: `Card ${card.name} cannot satisfy ${reaction.requiredCard} reaction.`,
    };
  }

  player.handCards.splice(cardIdx, 1);
  AtomicEffects.discardCard(state, card, deckManager);

  const duelNextTarget =
    reaction.type === "DUEL_RESPONSE"
      ? state.players.get(reaction.sourcePlayerId)
      : undefined;
  ArenaChainManager.appendBatch(state, [
    {
      kind: "DEFENSE_CARD",
      card,
      actorPlayerId: player.id,
      actorPlayerName: player.name,
      targetPlayerId: duelNextTarget?.id,
      targetPlayerName: duelNextTarget?.name,
      originZone: "HAND",
      destinationZone: "DISCARD",
      actionLabel:
        reaction.type === "DUEL_RESPONSE" && duelNextTarget
          ? `Duel ${card.name} -> ${duelNextTarget.name}`
          : reaction.type === "INDIANS_DEFENSE"
          ? `Indians! ${card.name}`
          : reaction.type === "EVENT_RUSSIAN_ROULETTE"
          ? `Russian Roulette (${card.name})`
          : card.name,
      vfxType: reaction.type === "DUEL_RESPONSE" ? "bullet" : undefined,
      vfxTargetId: reaction.type === "DUEL_RESPONSE" ? duelNextTarget?.id : undefined,
    },
  ]);

  if (
    reaction.requiredCard === "MISSED" &&
    card.name !== "MISSED!" &&
    card.name !== "DODGE"
  ) {
    if (card.name === "BANG!" && SkillHooks.hasSkill(player, "Calamity Janet", state)) {
      events.push({
        type: "ACTIVE_SKILL_USED",
        payload: {
          playerId: player.id,
          playerName: player.name,
          skill: "Calamity Janet",
          detail: "played BANG! as MISSED!",
        },
        timestamp: Date.now(),
      });
    } else if (SkillHooks.hasSkill(player, "Elena Fuente", state)) {
      events.push({
        type: "ACTIVE_SKILL_USED",
        payload: {
          playerId: player.id,
          playerName: player.name,
          skill: "Elena Fuente",
          detailCode: "ELENA_HAND_AS_MISSED",
          detail: "used hand card as MISSED!",
        },
        timestamp: Date.now(),
      });
    }
  } else if (
    reaction.requiredCard === "BANG" &&
    card.name === "MISSED!" &&
    SkillHooks.hasSkill(player, "Calamity Janet", state)
  ) {
    events.push({
      type: "ACTIVE_SKILL_USED",
      payload: {
        playerId: player.id,
        playerName: player.name,
        skill: "Calamity Janet",
        detailCode: "CALAMITY_MISSED_AS_BANG",
        detail: "played MISSED! as BANG!",
      },
      timestamp: Date.now(),
    });
  }

  SkillHooks.checkSuzyLafayette(state, player, events);

  if (card.name === "DODGE") {
    const { cards: dodgeCards, events: dodgeEvents } = AtomicEffects.drawCards(
      state,
      1,
      deckManager
    );
    player.handCards.push(...dodgeCards);
    events.push(...dodgeEvents);
    emitReactionCardsDrawn(player, card, dodgeCards, events);
  }

  if (reaction.type === "DUEL_RESPONSE" || reaction.requiredCount > 1) {
    SkillHooks.queueDeferredMollyDraw(state, reaction, player);
  } else {
    SkillHooks.onPlayOutOfTurn(state, player, events, 1);
  }

  if (reaction.type === "DUEL_RESPONSE") {
    const nextTargetId = reaction.sourcePlayerId;
    const nextTarget = state.players.get(nextTargetId);
    if (!nextTarget || nextTarget.isDead) {
      state.pendingReactions.splice(reactionIdx, 1);
      SkillHooks.flushDeferredMollyDraws(state, reaction, events);
      return { success: true, events };
    }

    reaction.sourcePlayerId = player.id;
    reaction.targetPlayerId = nextTargetId;
    reaction.currentCount = 0;

    events.push({
      type: "DUEL_BANG_RETURNED",
      payload: {
        fromPlayerId: player.id,
        toPlayerId: nextTargetId,
        card,
      },
      timestamp: Date.now(),
    });
    return { success: true, events };
  }

  if (reaction.type === "INDIANS_DEFENSE") {
    state.pendingReactions.splice(reactionIdx, 1);
    events.push({
      type: "INDIANS_DEFENDED",
      payload: {
        playerId: player.id,
        card,
      },
      timestamp: Date.now(),
    });
    return { success: true, events };
  }

  if (reaction.type === "EVENT_RUSSIAN_ROULETTE") {
    return resolveRussianRouletteSurvival(ctx, card, events);
  }

  reaction.currentCount += 1;
  events.push({
    type: "DEFENSE_CARD_PLAYED",
    payload: {
      playerId: player.id,
      card,
      currentCount: reaction.currentCount,
      requiredCount: reaction.requiredCount,
    },
    timestamp: Date.now(),
  });

  if (reaction.currentCount >= reaction.requiredCount) {
    state.pendingReactions.splice(reactionIdx, 1);
    events.push({
      type: "ATTACK_EVADED",
      payload: {
        targetId: player.id,
        attackerId: reaction.sourcePlayerId,
        sourceCard: reaction.sourceCard,
      },
      timestamp: Date.now(),
    });
    SkillHooks.flushDeferredMollyDraws(state, reaction, events);
  }

  return { success: true, events };
}

// Resolve accepted hit, Ricochet, or Duel loss
export function resolveTakeDamagePenalty(
  ctx: ReactionDispatchContext
): CommandResult {
  const { state, player, reaction, reactionIdx, attacker, deckManager } = ctx;
  const events: DomainEvent[] = [];

  state.pendingReactions.splice(reactionIdx, 1);
  ArenaChainManager.pruneResolvedChecks(state);

  if (reaction.type === "EVENT_RICOCHET_DEFENSE") {
    if (reaction.ricochetTargetArea) {
      AtomicEffects.destroyCard(
        state,
        attacker ?? player,
        player,
        reaction.ricochetTargetArea,
        reaction.ricochetTargetCardId,
        events,
        deckManager
      );
    }
    events.push({
      type: "RICOCHET_SHOT_RESOLVED",
      payload: {
        attackerId: attacker?.id,
        targetPlayerId: player.id,
        targetArea: reaction.ricochetTargetArea,
        targetCardId: reaction.ricochetTargetCardId,
      },
      timestamp: Date.now(),
    });
    return { success: true, events };
  }

  const damageAmount =
    reaction.type === "EVENT_RUSSIAN_ROULETTE"
      ? reaction.pendingDamage ?? 2
      : reaction.pendingDamage ?? 1;
  const damageSourceAttacker =
    reaction.type === "EVENT_RUSSIAN_ROULETTE"
      ? undefined
      : reaction.type === "DUEL_RESPONSE"
      ? reaction.duelInitiatorId !== undefined
        ? reaction.duelInitiatorId !== player.id
          ? state.players.get(reaction.duelInitiatorId)
          : undefined
        : attacker && attacker.id !== player.id
        ? attacker
        : undefined
      : attacker;

  if (reaction.type === "EVENT_RUSSIAN_ROULETTE") {
    events.push({
      type: "RUSSIAN_ROULETTE_HIT",
      payload: {
        playerId: player.id,
        playerName: player.name,
        damage: damageAmount,
      },
      timestamp: Date.now(),
    });
  }

  AtomicEffects.applyDamage(
    state,
    damageSourceAttacker,
    player,
    damageAmount,
    events,
    reaction.sourceCard,
    deckManager
  );
  pruneStaleReactions(state, events);
  SkillHooks.flushDeferredMollyDraws(state, reaction, events);
  return { success: true, events };
}
