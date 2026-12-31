import type { EnginePlayer, SimulationState } from "../../types/state";
import type { EngineCard } from "../../types/cards";
import type {
  CommandResult,
  DomainEvent,
  PlayerCommand,
} from "../../types/actions";
import type { DeckManager } from "../../core/deck/deck_manager";
import { SkillHooks } from "./skill_hooks";
import { SkillTriggerBus } from "./skill_trigger_bus";
import { AtomicEffects } from "./primitives/atomic_effects";
import { recordPlayArenaEntries } from "./effects/arena_entry_recorder";
import { resolveCombatEffect } from "./effects/combat_effect_handler";
import {
  CardEffectContext,
  EffectHandlerRegistry,
  ExecutionPlan,
} from "./effects/effect_types";
import { resolveEquipPlacement } from "./effects/equip_effect_handler";
import { resolveHealAndDrawEffect } from "./effects/heal_draw_effect_handler";
import { resolveManipulationEffect } from "./effects/manipulation_effect_handler";
import {
  validateGreenActivation,
  validateHandPlay,
} from "./effects/play_validator";

export class CardExecutionPipeline {
  // Execute phase 2 hand card play
  public static executeHandPlay(
    state: SimulationState,
    player: EnginePlayer,
    card: EngineCard,
    cardIndex: number,
    command: PlayerCommand,
    deckManager?: DeckManager
  ): CommandResult {
    const validated = validateHandPlay(state, player, card, cardIndex, command);
    if (!validated.ok) {
      return { success: false, message: validated.message };
    }
    const result = this.runLifecycle(state, player, validated.plan, command, deckManager);
    return this.clearForcedPlayIfMatched(player, card.id, result);
  }

  // Execute green card activation
  public static executeGreenActivation(
    state: SimulationState,
    command: PlayerCommand,
    deckManager?: DeckManager
  ): CommandResult {
    const player = state.players.get(command.playerId);
    if (!player) return { success: false, message: "Player not found." };
    if (player.isDead) return { success: false, message: "Dead players cannot act." };

    const validated = validateGreenActivation(state, player, command);
    if (!validated.ok) {
      return { success: false, message: validated.message };
    }
    return this.runLifecycle(state, player, validated.plan, command, deckManager);
  }

  // Clear forced Law of the West card
  public static clearForcedPlayIfMatched(
    player: EnginePlayer,
    playedCardId: string | undefined,
    result: CommandResult
  ): CommandResult {
    if (result.success && playedCardId && player.forcedPlayCardId === playedCardId) {
      player.forcedPlayCardId = null;
    }
    return result;
  }

  // Run 7-step card lifecycle
  private static runLifecycle(
    state: SimulationState,
    player: EnginePlayer,
    plan: ExecutionPlan,
    command: PlayerCommand,
    deckManager?: DeckManager
  ): CommandResult {
    const events: DomainEvent[] = [];

    const prevBangCount = state.bangCountThisTurn;
    this.consumeCards(state, player, plan, deckManager);

    recordPlayArenaEntries(state, player, plan);

    if (plan.originZone === "HAND") {
      SkillTriggerBus.onHandCardsConsumed(state, player, events, deckManager);
    }

    if (plan.isImmuneShortcut && plan.targetPlayer) {
      SkillHooks.checkAndEmitCardImmunity(
        plan.targetPlayer,
        plan.card,
        player,
        state,
        events
      );
      if (plan.originZone === "GREEN") {
        events.push({
          type: "GREEN_CARD_ACTIVATED",
          payload: {
            playerId: player.id,
            playerName: player.name,
            targetId: plan.targetPlayer.id,
            card: plan.card,
            evadedByImmunity: true,
          },
          timestamp: Date.now(),
        });
      }
      return { success: true, events };
    }

    const res = this.resolveEffect(
      state,
      player,
      plan,
      command,
      prevBangCount,
      deckManager
    );
    if (!res.success) {
      return res;
    }
    if (res.events && res.events.length > 0) {
      events.push(...res.events);
    }

    return { success: true, events };
  }

  // Consume played and cost cards
  private static consumeCards(
    state: SimulationState,
    player: EnginePlayer,
    plan: ExecutionPlan,
    deckManager?: DeckManager
  ): void {
    if (plan.originZone === "GREEN") {
      const removedGreen = (player.greenCards || []).splice(plan.greenIndex, 1)[0];
      if (removedGreen) {
        AtomicEffects.discardCard(state, removedGreen.card, deckManager);
      }
      return;
    }

    const idsToRemove = [plan.card.id];
    if (plan.extraCostCard) idsToRemove.push(plan.extraCostCard.id);
    if (plan.sniperExtraCard) idsToRemove.push(plan.sniperExtraCard.id);

    const idSet = new Set(idsToRemove);
    const removed: EngineCard[] = [];
    player.handCards = player.handCards.filter((c) => {
      if (idSet.has(c.id)) {
        removed.push(c);
        return false;
      }
      return true;
    });

    if (plan.isEquip) {
      if (plan.isWeaponEquip && player.equipments.weapon) {
        const previousWeapon = player.equipments.weapon;
        player.equipments.weapon = undefined;
        AtomicEffects.discardCard(state, previousWeapon, deckManager);
      } else if (plan.isImmuneShortcut) {
        AtomicEffects.discardCards(state, removed, deckManager);
      }
    } else {
      AtomicEffects.discardCards(state, removed, deckManager);
    }

    if (
      (plan.card.name === "BANG!" || plan.isBangSubstitute) &&
      !plan.isRicochet &&
      !plan.sniperExtraCard
    ) {
      state.bangCountThisTurn += 1;
    }
  }

  // Execute resolved card effect
  private static resolveEffect(
    state: SimulationState,
    player: EnginePlayer,
    plan: ExecutionPlan,
    command: PlayerCommand,
    prevBangCount: number,
    deckManager?: DeckManager
  ): CommandResult {
    if (plan.isEquip) {
      return resolveEquipPlacement(state, player, plan);
    }

    if (!plan.def) {
      return { success: false, message: `Unsupported card: ${plan.card.name}` };
    }

    const ctx: CardEffectContext = {
      state,
      player,
      plan,
      command,
      prevBangCount,
      deckManager,
    };

    for (const custom of EffectHandlerRegistry.getCustomHandlers()) {
      const res = custom(ctx);
      if (res) return res;
    }

    return (
      resolveHealAndDrawEffect(ctx) ||
      resolveManipulationEffect(ctx) ||
      resolveCombatEffect(ctx) || {
        success: false,
        message: `Unsupported card execution: ${plan.card.name}`,
      }
    );
  }
}
