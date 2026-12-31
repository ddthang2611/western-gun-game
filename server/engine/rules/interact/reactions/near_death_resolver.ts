import { EngineCard } from "../../../types/cards";
import { CommandResult, DomainEvent } from "../../../types/actions";
import { SeatManager } from "../../../core/board/seat_manager";
import { EliminationHandler } from "../../../core/elimination/elimination_handler";
import { EventRuleRegistry } from "../../events/event_rule_registry";
import { ArenaChainManager } from "../../../core/arena/arena_chain_manager";
import { SkillHooks } from "../skill_hooks";
import { AtomicEffects } from "../primitives/atomic_effects";
import { ReactionDispatchContext } from "./reaction_shared";

// Handle Beer and Sid near-death rescue
export function resolveNearDeathRescue(
  ctx: ReactionDispatchContext
): CommandResult {
  const { state, player, reaction, reactionIdx, attacker, command, deckManager } = ctx;
  const events: DomainEvent[] = [];

  if (player.hp > 0) {
    state.pendingReactions.splice(reactionIdx, 1);
    return { success: true, events };
  }

  const action = command.payload?.action;
  const isDeclining = action === "TAKE_DAMAGE" || action === "DECLINE_RESCUE";

  if (isDeclining) {
    state.pendingReactions.splice(reactionIdx, 1);
    const elimRes = EliminationHandler.handleElimination(
      state,
      player,
      attacker,
      deckManager
    );
    events.push(...elimRes.events);
    return { success: true, events };
  }

  if (command.cardId) {
    const canBeerRevive =
      SeatManager.getLivingContenders(state).length > 2 &&
      !EventRuleRegistry.disablesBeerRescue(state);
    if (!canBeerRevive) {
      return {
        success: false,
        message: "Beer cannot be used for near-death rescue right now.",
      };
    }

    const cardIdx = player.handCards.findIndex((c) => c.id === command.cardId);
    if (cardIdx === -1) {
      return { success: false, message: "Beer card not in hand." };
    }

    const beerCard = player.handCards[cardIdx];
    if (beerCard.name !== "BEER") {
      return {
        success: false,
        message: "Only BEER can be played as a single near-death rescue card.",
      };
    }

    player.handCards.splice(cardIdx, 1);
    AtomicEffects.discardCard(state, beerCard, deckManager);

    ArenaChainManager.appendBatch(state, [
      {
        kind: "DEFENSE_CARD",
        card: beerCard,
        actorPlayerId: player.id,
        actorPlayerName: player.name,
        originZone: "HAND",
        destinationZone: "DISCARD",
        actionLabel: "BEER (Revive)",
        vfxType: "heal",
        vfxTargetId: player.id,
      },
    ]);

    const beerHealEach = SkillHooks.getBeerHealAmount(player, state);
    player.hp = Math.min(player.hp + beerHealEach, player.maxHp);

    if (beerHealEach > 1) {
      events.push({
        type: "ACTIVE_SKILL_USED",
        payload: {
          playerId: player.id,
          playerName: player.name,
          skill: "Tequila Joe",
          detail: `Beer healed +${beerHealEach} HP`,
        },
        timestamp: Date.now(),
      });
    }

    events.push({
      type: "FATAL_DAMAGE_REVIVED_WITH_BEER",
      payload: {
        playerId: player.id,
        playerName: player.name,
        card: beerCard,
        healedAmount: beerHealEach,
        currentHp: player.hp,
      },
      timestamp: Date.now(),
    });

    if (state.turnPlayerId !== player.id) {
      reaction.rescueBeersUsed = (reaction.rescueBeersUsed ?? 0) + 1;
    }
  } else {
    if (!SkillHooks.hasSkill(player, "Sid Ketchum", state)) {
      return { success: false, message: "Select a Beer card or decline rescue." };
    }

    const discardIds = command.discardCardIds;
    if (!Array.isArray(discardIds) || discardIds.length === 0) {
      return {
        success: false,
        message:
          "Select pairs of cards to discard for rescue or choose Decline Rescue.",
      };
    }
    if (new Set(discardIds).size !== discardIds.length) {
      return { success: false, message: "Duplicate card IDs in rescue discard." };
    }
    if (discardIds.length < 2 || discardIds.length % 2 !== 0) {
      return {
        success: false,
        message: "Near-death rescue requires pairs of cards (2 per 1 HP).",
      };
    }

    for (const id of discardIds) {
      if (!player.handCards.some((c) => c.id === id)) {
        return { success: false, message: "Rescue discard card not in hand." };
      }
    }

    const discardedCards: EngineCard[] = [];
    for (const id of discardIds) {
      const idx = player.handCards.findIndex((c) => c.id === id);
      if (idx !== -1) {
        discardedCards.push(player.handCards.splice(idx, 1)[0]);
      }
    }
    AtomicEffects.discardCards(state, discardedCards, deckManager);

    ArenaChainManager.appendBatch(
      state,
      discardedCards.map((c, idx) => ({
        kind: "DEFENSE_CARD" as const,
        card: c,
        actorPlayerId: player.id,
        actorPlayerName: player.name,
        originZone: "HAND" as const,
        destinationZone: "DISCARD" as const,
        actionLabel: "Sid Ketchum Rescue",
        vfxType: idx === 0 ? ("heal" as const) : undefined,
        vfxTargetId: idx === 0 ? player.id : undefined,
      }))
    );

    const healAmount = discardedCards.length / 2;
    player.hp = Math.min(player.hp + healAmount, player.maxHp);

    if (player.hp > 0) {
      events.push({
        type: "SID_KETCHUM_RESCUED",
        payload: {
          playerId: player.id,
          playerName: player.name,
          healedAmount: healAmount,
          currentHp: player.hp,
          discardedCards,
        },
        timestamp: Date.now(),
      });
    } else {
      events.push({
        type: "HEAL_RESOLVED",
        payload: {
          playerId: player.id,
          playerName: player.name,
          healedAmount: healAmount,
          currentHp: player.hp,
          maxHp: player.maxHp,
        },
        timestamp: Date.now(),
      });
    }
  }

  if (player.hp > 0) {
    state.pendingReactions.splice(reactionIdx, 1);
    SkillHooks.checkSuzyLafayette(state, player, events);

    const deferredSelf = reaction.deferredMollyDraws?.[player.id] ?? 0;
    const totalMollyDraws = deferredSelf + (reaction.rescueBeersUsed ?? 0);
    if (reaction.deferredMollyDraws) {
      delete reaction.deferredMollyDraws[player.id];
      SkillHooks.flushDeferredMollyDraws(state, reaction, events);
    }
    if (totalMollyDraws > 0) {
      SkillHooks.onPlayOutOfTurn(state, player, events, totalMollyDraws);
    }

    if (!player.isDead && player.hp > 0) {
      SkillHooks.onTakeDamage(
        state,
        player,
        attacker,
        reaction.originalDamage ?? reaction.pendingDamage ?? 1,
        events
      );
    }
    return { success: true, events };
  }

  const canBeerRevive =
    SeatManager.getLivingContenders(state).length > 2 &&
    !EventRuleRegistry.disablesBeerRescue(state);
  const beerCount = canBeerRevive
    ? player.handCards.filter((c) => c.name === "BEER").length
    : 0;
  const beerHealEach = SkillHooks.getBeerHealAmount(player, state);
  const hasSid = SkillHooks.canSidKetchumRescue(state, player);
  const maxFeasibleHeal = AtomicEffects.computeMaxNearDeathHeal(
    player.handCards.length,
    canBeerRevive ? beerCount : 0,
    beerHealEach,
    hasSid
  );

  if (player.hp + maxFeasibleHeal <= 0) {
    state.pendingReactions.splice(reactionIdx, 1);
    const elimRes = EliminationHandler.handleElimination(
      state,
      player,
      attacker,
      deckManager
    );
    events.push(...elimRes.events);
  } else {
    reaction.pendingDamage = Math.abs(player.hp) + 1;
    reaction.canUseBeer = canBeerRevive && beerCount > 0;
    reaction.canUseSidKetchum = hasSid;
  }

  return { success: true, events };
}
