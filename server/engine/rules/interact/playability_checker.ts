import { SimulationState, EnginePlayer } from "../../types/state";
import { EngineCard } from "../../types/cards";
import { TargetValidator } from "../../core/combat/target_validator";
import { BangLimiter } from "../../core/combat/bang_limiter";
import { EventEngine } from "../events/event_engine";
import { EventRuleRegistry } from "../events/event_rule_registry";
import { SkillHooks } from "./skill_hooks";
import { CardRegistry } from "../cards/card_registry";
import { getAllEquippedCards, hasEquippedCardByName } from "../../core/utils/inventory";

export class PlayabilityChecker {
  // Check manipulation card targetability
  public static canTargetAnyZone(
    state: SimulationState,
    player: EnginePlayer,
    target: EnginePlayer,
    card: EngineCard,
    exactDistance?: number
  ): boolean {
    const distOpts =
      exactDistance !== undefined ? { exactDistance } : { requiresRange: false };
    if (
      target.handCards.length > 0 &&
      TargetValidator.validate(state, card, player, target, {
        ...distOpts,
        targetArea: "HAND",
      }).valid
    ) {
      return true;
    }
    const equipped = getAllEquippedCards(target);
    if (
      equipped.length > 0 &&
      TargetValidator.validate(state, card, player, target, {
        ...distOpts,
        targetArea: "EQUIPMENT",
        targetCardId: equipped[0].id,
      }).valid
    ) {
      return true;
    }
    if (
      (target.greenCards?.length ?? 0) > 0 &&
      TargetValidator.validate(state, card, player, target, {
        ...distOpts,
        targetArea: "GREEN",
        targetCardId: target.greenCards[0].id,
      }).valid
    ) {
      return true;
    }
    if (
      (target.judgements?.length ?? 0) > 0 &&
      TargetValidator.validate(state, card, player, target, {
        ...distOpts,
        targetArea: "JUDGEMENT",
        targetCardId: target.judgements[0].id,
      }).valid
    ) {
      return true;
    }
    return false;
  }

  // Check Phase 2 card playability
  public static isCardPlayableInPhase2(
    state: SimulationState,
    player: EnginePlayer,
    card: EngineCard
  ): boolean {
    if (player.isDead) return false;
    if (EventEngine.shouldBlockPlayCard(state, player, card)) return false;

    const def = CardRegistry.get(card);
    if (!def) return false;

    const isBangSub =
      card.name === "MISSED!" && SkillHooks.canSubstituteCard(player, card, "BANG", state);

    if (def.zone === "REACTION_ONLY" && !isBangSub) {
      return false;
    }

    if (def.extraHandDiscard > 0) {
      const extraCount = player.handCards.filter((c) => c.id !== card.id).length;
      if (extraCount < def.extraHandDiscard) return false;
    }

    const others = Array.from(state.players.values()).filter(
      (p) => !p.isDead && p.id !== player.id
    );

    if (def.name === "BANG!" || isBangSub) {
      if (
        isBangSub &&
        EventEngine.shouldBlockPlayCard(state, player, { ...card, name: "BANG!" })
      ) {
        return false;
      }
      if (
        EventRuleRegistry.allowsRicochetTarget(state) &&
        others.some(
          (t) =>
            getAllEquippedCards(t).length > 0 ||
            (t.greenCards?.length ?? 0) > 0 ||
            (t.judgements?.length ?? 0) > 0
        )
      ) {
        return true;
      }
      const hasReachableTarget = others.some(
        (t) => TargetValidator.validate(state, card, player, t).valid
      );
      if (
        EventRuleRegistry.allowsSniperCombo(state) &&
        hasReachableTarget &&
        player.handCards.some(
          (c) =>
            c.id !== card.id &&
            (c.name === "BANG!" || SkillHooks.canSubstituteCard(player, c, "BANG", state))
        )
      ) {
        return true;
      }
      if (!BangLimiter.canPlayBang(state, player)) return false;
      return hasReachableTarget;
    }

    if (CardRegistry.isEquippableCard(card)) {
      if (def.slotKey === "weapon") {
        return def.replacesExistingSlot
          ? true
          : player.equipments.weapon?.name !== card.name;
      }
      if (def.name === "JAIL") {
        return others.some(
          (t) => TargetValidator.validate(state, card, player, t, { requiresRange: false }).valid
        );
      }
      if (def.name === "DYNAMITE") {
        return !player.judgements.some(
          (j) => j.type === "DYNAMITE" || j.card.name === card.name
        );
      }
      if (def.zone === "EQUIP_BLUE") {
        if (def.slotKey === "horseDef") return !player.equipments.horseDef;
        if (def.slotKey === "horseOff") return !player.equipments.horseOff;
        if (def.slotKey === "barrel") return !player.equipments.barrel;
        return !hasEquippedCardByName(player, card.name);
      }
      if (def.zone === "EQUIP_GREEN") {
        return !(player.greenCards || []).some((g) => g.card.name === card.name);
      }
    }

    if (
      def.targeting.scope === "SELF" ||
      def.targeting.scope === "ALL_LIVING" ||
      def.targeting.scope === "ALL_OTHERS"
    ) {
      return true;
    }

    if (def.targeting.scope === "SINGLE_ANY") {
      return Array.from(state.players.values()).some((p) => {
        if (p.isDead || p.isGhost) return false;
        if (def.healAmount && p.hp >= p.maxHp) return false;
        return true;
      });
    }

    if (def.targeting.scope === "SINGLE_OTHER") {
      const exactDistance = def.targeting.distance === "EXACT_1" ? 1 : undefined;
      if (CardRegistry.isManipulationCard(card)) {
        return others.some((t) =>
          this.canTargetAnyZone(state, player, t, card, exactDistance)
        );
      }
      const valOpts =
        exactDistance !== undefined ? { exactDistance } : { requiresRange: false };
      return others.some((t) => TargetValidator.validate(state, card, player, t, valOpts).valid);
    }

    return false;
  }
}
