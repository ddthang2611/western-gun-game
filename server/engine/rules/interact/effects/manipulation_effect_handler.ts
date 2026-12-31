import { CommandResult, DomainEvent } from "../../../types/actions";
import { AtomicEffects } from "../primitives/atomic_effects";
import { AoePipeline } from "../pipeline/aoe_pipeline";
import { CardEffectContext } from "./effect_types";

// Resolve General Store, Brawl, steal, and destroy
export function resolveManipulationEffect(
  ctx: CardEffectContext
): CommandResult | null {
  const { state, player, plan, command, deckManager } = ctx;
  const { card, def, targetPlayer } = plan;
  if (!def) return null;

  if (card.name === "GENERAL STORE") {
    return AoePipeline.executeDraftStoreAoe(state, player, card, deckManager);
  }

  if (card.name === "BRAWL") {
    return AoePipeline.executeBrawlAoe(state, player, card, command, deckManager);
  }

  if (def.manipulation && targetPlayer && plan.targetArea) {
    const events: DomainEvent[] = [];
    const isSteal = def.manipulation === "STEAL";
    const transferred = isSteal
      ? AtomicEffects.stealCard(
          state,
          player,
          targetPlayer,
          plan.targetArea,
          plan.targetCardId,
          events,
          deckManager
        )
      : AtomicEffects.destroyCard(
          state,
          player,
          targetPlayer,
          plan.targetArea,
          plan.targetCardId,
          events,
          deckManager
        );
    if (!transferred) {
      return { success: false, message: "Target card not found." };
    }
    if (plan.originZone === "GREEN") {
      const hideTransferred = isSteal && plan.targetArea === "HAND";
      events.push({
        type: "GREEN_CARD_ACTIVATED",
        payload: {
          playerId: player.id,
          playerName: player.name,
          targetId: targetPlayer.id,
          card,
          ...(hideTransferred ? {} : { transferredCard: transferred }),
        },
        timestamp: Date.now(),
      });
    }
    return { success: true, events };
  }

  return null;
}
