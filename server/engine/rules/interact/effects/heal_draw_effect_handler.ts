import { DomainEvent, CommandResult } from "../../../types/actions";
import { SeatManager } from "../../../core/board/seat_manager";
import { SkillHooks } from "../skill_hooks";
import { AtomicEffects } from "../primitives/atomic_effects";
import { AoePipeline } from "../pipeline/aoe_pipeline";
import { CardEffectContext } from "./effect_types";

// Resolve card draw and heal effects
export function resolveHealAndDrawEffect(
  ctx: CardEffectContext
): CommandResult | null {
  const { state, player, plan, deckManager } = ctx;
  const { card, def, targetPlayer } = plan;
  if (!def) return null;

  const events: DomainEvent[] = [];

  if (def.drawOnPlay && !def.combat.reactionType) {
    const { cards: drawn, events: drawEvents } = AtomicEffects.drawCards(
      state,
      def.drawOnPlay,
      deckManager
    );
    player.handCards.push(...drawn);
    events.push(...drawEvents);
    if (plan.originZone === "HAND" || drawn.length > 0) {
      events.push({
        type: "CARDS_DRAWN",
        visibleTo: [player.id],
        payload: {
          playerId: player.id,
          playerName: player.name,
          sourceCard: card,
          count: drawn.length,
          cards: drawn,
        },
        maskedPayload: {
          playerId: player.id,
          playerName: player.name,
          sourceCard: card,
          count: drawn.length,
        },
        timestamp: Date.now(),
      });
    }
    if (plan.originZone === "GREEN") {
      events.push({
        type: "GREEN_CARD_ACTIVATED",
        payload: {
          playerId: player.id,
          playerName: player.name,
          card,
          drawnCount: drawn.length,
        },
        timestamp: Date.now(),
      });
    }
    return { success: true, events };
  }

  if (def.healAmount) {
    if (card.name === "BEER") {
      const living = SeatManager.getLivingContenders(state);
      if (living.length <= 2) {
        events.push({
          type: "BEER_NO_EFFECT_2P",
          payload: {
            playerId: player.id,
            card,
            message: "Beer has no effect when only 2 players remain.",
          },
          timestamp: Date.now(),
        });
        return { success: true, events };
      }
      const beerHeal = SkillHooks.getBeerHealAmount(player, state);
      if (beerHeal > 1 && SkillHooks.hasSkill(player, "Tequila Joe", state)) {
        events.push({
          type: "ACTIVE_SKILL_USED",
          payload: {
            playerId: player.id,
            playerName: player.name,
            skill: "Tequila Joe",
            detail: `healed +${beerHeal} HP from Beer`,
          },
          timestamp: Date.now(),
        });
      }
      AtomicEffects.applyHeal(state, player, 1, card, events, deckManager);
      return { success: true, events };
    }

    if (card.name === "SALOON") {
      const res = AoePipeline.executeInstantAoe(
        state,
        player,
        card,
        "ALL_PLAYERS",
        (target) => {
          const stepEvents: DomainEvent[] = [];
          if (
            SkillHooks.checkAndEmitCardImmunity(
              target,
              card,
              player,
              state,
              stepEvents
            )
          ) {
            return stepEvents;
          }
          AtomicEffects.applyHeal(state, target, 1, card, stepEvents, deckManager);
          return stepEvents;
        }
      );
      return {
        success: res.success,
        message: res.message,
        events: [
          ...(res.events || []),
          {
            type: "SALOON_HEALED",
            payload: { sourcePlayerId: player.id, card },
            timestamp: Date.now(),
          },
        ],
      };
    }

    const healTarget = card.name === "TEQUILA" ? targetPlayer ?? player : player;
    AtomicEffects.applyHeal(
      state,
      healTarget,
      def.healAmount,
      card,
      events,
      deckManager
    );
    if (plan.originZone === "GREEN") {
      events.push({
        type: "GREEN_CARD_ACTIVATED",
        payload: {
          playerId: player.id,
          playerName: player.name,
          card,
          currentHp: player.hp,
        },
        timestamp: Date.now(),
      });
    }
    return { success: true, events };
  }

  return null;
}
