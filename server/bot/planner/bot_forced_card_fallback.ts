import { CardRegistry } from "../../engine/rules/cards/card_registry";
import { EventRuleRegistry } from "../../engine/rules/events/event_rule_registry";
import { PlayerCommand } from "../../engine/types/actions";
import { SanitizedGameState } from "../../engine/core/state/fog_of_war";
import {
  buildCommandSignature,
  calculateDistance,
  getBangLimit,
  getEquippedBlueCards,
  getPlayerById,
  getWeaponRange,
  hasEquippedByName,
  hasSkill,
  isCardBlockedByEvent,
  isImmuneToCard,
} from "../bot_state_utils";
import { norm } from "./bot_planner_helpers";

// Build fallback command for forced card
export function buildForcedCardFallback(
  snapshot: SanitizedGameState,
  botId: string,
  rejectedSignatures?: ReadonlySet<string>
): PlayerCommand | null {
  const me = getPlayerById(snapshot, botId);
  const hand = snapshot.myState?.handCards || [];
  const forcedId = me?.forcedPlayCardId;
  if (!me || me.isDead || !forcedId) return null;

  const card = hand.find((c) => c.id === forcedId);
  if (!card || isCardBlockedByEvent(snapshot, me, card)) return null;

  const name = norm(card.name);
  const isCalamity = hasSkill(me, "Calamity Janet", snapshot);
  const isBangSub = name === "MISSED!" && isCalamity;
  const def = isBangSub ? CardRegistry.get("BANG!") : CardRegistry.get(card);
  if (!def || (def.zone === "REACTION_ONLY" && !isBangSub)) return null;

  const tryCommand = (cmd: PlayerCommand): PlayerCommand | null => {
    if (!rejectedSignatures) return cmd;
    return rejectedSignatures.has(buildCommandSignature(cmd)) ? null : cmd;
  };

  let extraDiscardId: string | undefined;
  if (def.extraHandDiscard > 0) {
    const extra = hand.find((c) => c.id !== card.id);
    if (!extra) return null;
    extraDiscardId = extra.id;
  }
  const extraFields = extraDiscardId ? { discardCardIds: [extraDiscardId] } : {};

  if (def.zone === "EQUIP_BLUE" || def.zone === "EQUIP_GREEN") {
    if (def.slotKey === "weapon") {
      return tryCommand({ playerId: botId, type: "PLAY_CARD", cardId: card.id });
    }
    if (def.zone === "EQUIP_BLUE") {
      if (def.slotKey === "horseDef" && me.equipments?.horseDef) return null;
      if (def.slotKey === "horseOff" && me.equipments?.horseOff) return null;
      if (def.slotKey === "barrel" && me.equipments?.barrel) return null;
      if (
        def.slotKey !== "horseDef" &&
        def.slotKey !== "horseOff" &&
        def.slotKey !== "barrel" &&
        hasEquippedByName(me, name)
      ) {
        return null;
      }
      return tryCommand({ playerId: botId, type: "PLAY_CARD", cardId: card.id });
    }
    if ((me.greenCards || []).some((g) => norm(g.card.name) === name)) return null;
    return tryCommand({ playerId: botId, type: "PLAY_CARD", cardId: card.id });
  }

  if (def.zone === "JUDGEMENT") {
    if (name === "DYNAMITE") {
      if (
        (me.judgements || []).some(
          (j) => j.type === "DYNAMITE" || norm(j.card.name) === "DYNAMITE"
        )
      ) {
        return null;
      }
      return tryCommand({ playerId: botId, type: "PLAY_CARD", cardId: card.id });
    }
    if (name === "JAIL") {
      for (const target of snapshot.players) {
        if (target.isDead || target.id === botId || target.isSheriff) continue;
        if ((target.judgements || []).some((j) => j.type === "JAIL")) continue;
        const cmd = tryCommand({
          playerId: botId,
          type: "PLAY_CARD",
          cardId: card.id,
          targetPlayerId: target.id,
        });
        if (cmd) return cmd;
      }
      return null;
    }
  }

  if (
    def.targeting.scope === "SELF" ||
    def.targeting.scope === "ALL_LIVING" ||
    def.targeting.scope === "ALL_OTHERS"
  ) {
    return tryCommand({
      playerId: botId,
      type: "PLAY_CARD",
      cardId: card.id,
      ...extraFields,
    });
  }

  if (def.targeting.scope === "SINGLE_ANY") {
    const candidates = snapshot.players.filter(
      (p) => !p.isDead && !p.isGhost && (!def.healAmount || p.hp < p.maxHp)
    );
    for (const target of candidates) {
      if (target.id !== botId && isImmuneToCard(target, card, me, snapshot)) continue;
      const cmd = tryCommand({
        playerId: botId,
        type: "PLAY_CARD",
        cardId: card.id,
        targetPlayerId: target.id,
        ...extraFields,
      });
      if (cmd) return cmd;
    }
    return null;
  }

  const others = snapshot.players.filter((p) => !p.isDead && p.id !== botId);

  if (name === "BANG!" || isBangSub) {
    const range = getWeaponRange(snapshot, me);
    const bangLimit = getBangLimit(snapshot, me);
    const secondBang = EventRuleRegistry.allowsSniperCombo(snapshot)
      ? hand.find(
          (c) =>
            c.id !== card.id &&
            (norm(c.name) === "BANG!" || (norm(c.name) === "MISSED!" && isCalamity))
        )
      : undefined;

    if (snapshot.bangCountThisTurn < bangLimit) {
      for (const target of others) {
        if (calculateDistance(snapshot, me, target) > range) continue;
        const cmd = tryCommand({
          playerId: botId,
          type: "PLAY_CARD",
          cardId: card.id,
          targetPlayerId: target.id,
        });
        if (cmd) return cmd;
      }
    }

    if (secondBang) {
      for (const target of others) {
        if (calculateDistance(snapshot, me, target) > range) continue;
        const cmd = tryCommand({
          playerId: botId,
          type: "PLAY_CARD",
          cardId: card.id,
          targetPlayerId: target.id,
          discardCardIds: [secondBang.id],
        });
        if (cmd) return cmd;
      }
    }

    if (EventRuleRegistry.allowsRicochetTarget(snapshot)) {
      for (const target of others) {
        const blueCards = getEquippedBlueCards(target);
        const targetArea =
          blueCards.length > 0
            ? "EQUIPMENT"
            : (target.greenCards?.length ?? 0) > 0
            ? "GREEN"
            : (target.judgements?.length ?? 0) > 0
            ? "JUDGEMENT"
            : null;
        const targetCardId =
          blueCards[0]?.id ??
          target.greenCards?.[0]?.card.id ??
          target.judgements?.[0]?.card?.id;
        if (!targetArea || !targetCardId) continue;
        const cmd = tryCommand({
          playerId: botId,
          type: "PLAY_CARD",
          cardId: card.id,
          targetPlayerId: target.id,
          targetArea,
          targetCardId,
        });
        if (cmd) return cmd;
      }
    }
    return null;
  }

  if (CardRegistry.isManipulationCard(card)) {
    for (const target of others) {
      if (
        def.targeting.distance === "EXACT_1" &&
        calculateDistance(snapshot, me, target) !== 1
      ) {
        continue;
      }
      if (target.handCount > 0) {
        const cmd = tryCommand({
          playerId: botId,
          type: "PLAY_CARD",
          cardId: card.id,
          targetPlayerId: target.id,
          targetArea: "HAND",
          ...extraFields,
        });
        if (cmd) return cmd;
      }
      const blueCards = getEquippedBlueCards(target);
      if (blueCards.length > 0) {
        const cmd = tryCommand({
          playerId: botId,
          type: "PLAY_CARD",
          cardId: card.id,
          targetPlayerId: target.id,
          targetArea: "EQUIPMENT",
          targetCardId: blueCards[0].id,
          ...extraFields,
        });
        if (cmd) return cmd;
      }
      if ((target.greenCards?.length ?? 0) > 0) {
        const cmd = tryCommand({
          playerId: botId,
          type: "PLAY_CARD",
          cardId: card.id,
          targetPlayerId: target.id,
          targetArea: "GREEN",
          targetCardId: target.greenCards[0].card.id,
          ...extraFields,
        });
        if (cmd) return cmd;
      }
      if ((target.judgements?.length ?? 0) > 0 && target.judgements[0].card) {
        const cmd = tryCommand({
          playerId: botId,
          type: "PLAY_CARD",
          cardId: card.id,
          targetPlayerId: target.id,
          targetArea: "JUDGEMENT",
          targetCardId: target.judgements[0].card.id,
          ...extraFields,
        });
        if (cmd) return cmd;
      }
    }
    return null;
  }

  for (const target of others) {
    if (
      def.targeting.distance === "EXACT_1" &&
      calculateDistance(snapshot, me, target) !== 1
    ) {
      continue;
    }
    const cmd = tryCommand({
      playerId: botId,
      type: "PLAY_CARD",
      cardId: card.id,
      targetPlayerId: target.id,
      ...extraFields,
    });
    if (cmd) return cmd;
  }

  return null;
}
