import { CommandResult, DomainEvent } from "../../../types/actions";
import { SkillHooks } from "../skill_hooks";
import { AtomicEffects } from "../primitives/atomic_effects";
import { AoePipeline } from "../pipeline/aoe_pipeline";
import { CardEffectContext } from "./effect_types";

// Resolve Duel, AoE, Ricochet, and single attacks
export function resolveCombatEffect(
  ctx: CardEffectContext
): CommandResult | null {
  const { state, player, plan, prevBangCount, deckManager } = ctx;
  const { card, def, targetPlayer } = plan;
  if (!def) return null;

  const events: DomainEvent[] = [];

  if (card.name === "DUEL" && targetPlayer) {
    const reactionRes = AtomicEffects.createReaction(
      state,
      targetPlayer,
      player,
      card,
      {
        type: "DUEL_RESPONSE",
        requiredCard: "BANG",
        requiredCount: 1,
        allowBarrel: false,
        allowJourdonnais: false,
      },
      { duelInitiatorId: player.id }
    );
    events.push(...reactionRes.events);
    if (!reactionRes.isImmune && reactionRes.reaction) {
      events.push({
        type: "DUEL_STARTED",
        payload: {
          initiatorId: player.id,
          initiatorName: player.name,
          targetId: targetPlayer.id,
          targetName: targetPlayer.name,
          card,
          nextResponderId: targetPlayer.id,
        },
        timestamp: Date.now(),
      });
    }
    return { success: true, events };
  }

  if (def.targeting.scope === "ALL_OTHERS" && def.combat.reactionType) {
    const reactionType = def.combat.reactionType;
    const requiredCard = reactionType === "INDIANS_DEFENSE" ? "BANG" : "MISSED";
    const allowBarrel = Boolean(def.combat.allowBarrel);
    const allowJourdonnais = Boolean(def.combat.allowJourdonnais);

    const res = AoePipeline.executeReactionAoe(
      state,
      player,
      card,
      "ALL_OTHERS",
      () => ({
        type: reactionType,
        requiredCard,
        requiredCount: 1,
        allowBarrel,
        allowJourdonnais,
      })
    );
    if (plan.originZone === "GREEN") {
      return {
        success: res.success,
        message: res.message,
        events: [
          {
            type: "GREEN_CARD_ACTIVATED",
            payload: {
              playerId: player.id,
              playerName: player.name,
              card,
            },
            timestamp: Date.now(),
          },
          ...(res.events || []),
        ],
      };
    }
    return res;
  }

  if (plan.isRicochet && targetPlayer && plan.targetArea && plan.resolvedRicochetCardId) {
    const reactionRes = AtomicEffects.createReaction(
      state,
      targetPlayer,
      player,
      card,
      {
        type: "EVENT_RICOCHET_DEFENSE",
        requiredCard: "MISSED",
        requiredCount: 1,
        allowBarrel: false,
        allowJourdonnais: false,
      },
      {
        ricochetTargetArea: plan.targetArea as "EQUIPMENT" | "GREEN" | "JUDGEMENT",
        ricochetTargetCardId: plan.resolvedRicochetCardId,
      }
    );
    events.push(...reactionRes.events);
    if (!reactionRes.isImmune && reactionRes.reaction) {
      events.push({
        type: "RICOCHET_SHOT_LAUNCHED",
        payload: {
          attackerId: player.id,
          attackerName: player.name,
          targetId: targetPlayer.id,
          targetName: targetPlayer.name,
          targetArea: plan.targetArea,
          targetCardId: plan.resolvedRicochetCardId,
          card,
        },
        timestamp: Date.now(),
      });
    }
    return { success: true, events };
  }

  if (def.combat.reactionType && targetPlayer) {
    if (plan.originZone === "GREEN" && def.drawOnPlay) {
      const { cards: drawn, events: drawEvents } = AtomicEffects.drawCards(
        state,
        def.drawOnPlay,
        deckManager
      );
      player.handCards.push(...drawn);
      events.push(...drawEvents);
      if (drawn.length > 0) {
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
    }

    const reactionRes = AtomicEffects.createReaction(
      state,
      targetPlayer,
      player,
      card,
      {
        type: def.combat.reactionType,
        requiredCard: "MISSED",
        requiredCount: plan.sniperExtraCard
          ? 2
          : card.name === "BANG!" || plan.isBangSubstitute
          ? undefined
          : 1,
        allowBarrel: Boolean(def.combat.allowBarrel),
        allowJourdonnais: Boolean(def.combat.allowJourdonnais),
      }
    );
    events.push(...reactionRes.events);

    if (card.name === "BANG!" || plan.isBangSubstitute) {
      if (plan.isBangSubstitute) {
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
      if (
        prevBangCount >= 1 &&
        player.equipments.weapon?.name !== "VOLCANIC" &&
        SkillHooks.hasSkill(player, "Willy the Kid", state)
      ) {
        events.push({
          type: "ACTIVE_SKILL_USED",
          payload: {
            playerId: player.id,
            playerName: player.name,
            skill: "Willy the Kid",
            detailCode: "WILLY_UNLIMITED_BANG",
            detail: "unlimited BANG! per turn",
          },
          timestamp: Date.now(),
        });
      }
      if (
        !reactionRes.isImmune &&
        reactionRes.reaction &&
        reactionRes.reaction.requiredCount >= 2 &&
        !plan.sniperExtraCard &&
        SkillHooks.hasSkill(player, "Slab the Killer", state)
      ) {
        events.push({
          type: "ACTIVE_SKILL_USED",
          payload: {
            playerId: player.id,
            playerName: player.name,
            skill: "Slab the Killer",
            detail: "requires 2 Missed! to evade",
          },
          timestamp: Date.now(),
        });
      }
      if (!reactionRes.isImmune && reactionRes.reaction) {
        events.push({
          type: "BANG_ATTACK_LAUNCHED",
          payload: {
            attackerId: player.id,
            attackerName: player.name,
            targetId: targetPlayer.id,
            targetName: targetPlayer.name,
            card,
            isSniper: Boolean(plan.sniperExtraCard),
            requiredMissedCount: reactionRes.reaction.requiredCount,
            canUseBarrel: reactionRes.reaction.canUseBarrel,
            canUseJourdonnais: reactionRes.reaction.canUseJourdonnais,
          },
          timestamp: Date.now(),
        });
      }
    } else if (card.name === "PUNCH") {
      if (!reactionRes.isImmune && reactionRes.reaction) {
        events.push({
          type: "PUNCH_LAUNCHED",
          payload: { attackerId: player.id, targetId: targetPlayer.id, card },
          timestamp: Date.now(),
        });
      }
    } else if (card.name === "SPRINGFIELD") {
      if (!reactionRes.isImmune && reactionRes.reaction) {
        events.push({
          type: "SPRINGFIELD_LAUNCHED",
          payload: {
            attackerId: player.id,
            targetId: targetPlayer.id,
            card,
            extraCard: plan.extraCostCard,
          },
          timestamp: Date.now(),
        });
      }
    } else if (plan.originZone === "GREEN") {
      events.push({
        type: "GREEN_CARD_ACTIVATED",
        payload: {
          playerId: player.id,
          playerName: player.name,
          targetId: targetPlayer.id,
          card,
          evadedByImmunity: reactionRes.isImmune,
        },
        timestamp: Date.now(),
      });
    }

    return { success: true, events };
  }

  return null;
}
