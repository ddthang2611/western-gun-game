import type { EnginePlayer, SimulationState } from "../../../types/state";
import type { EngineCard } from "../../../types/cards";
import type { PlayerCommand } from "../../../types/actions";
import { TargetArea, TargetValidator } from "../../../core/combat/target_validator";
import { BangLimiter } from "../../../core/combat/bang_limiter";
import { EventEngine } from "../../events/event_engine";
import { EventRuleRegistry } from "../../events/event_rule_registry";
import { CardRegistry } from "../../cards/card_registry";
import { ArenaChainManager } from "../../../core/arena/arena_chain_manager";
import { SkillHooks } from "../skill_hooks";
import { getAllEquippedCards, hasEquippedCardByName } from "../../../core/utils/inventory";
import type { ExecutionPlan } from "./effect_types";

export type ValidationResult =
  | { ok: true; plan: ExecutionPlan }
  | { ok: false; message: string };

// Validate phase 2 hand card play into execution plan
export function validateHandPlay(
  state: SimulationState,
  player: EnginePlayer,
  card: EngineCard,
  cardIndex: number,
  command: PlayerCommand
): ValidationResult {
  const blockReason = EventEngine.shouldBlockPlayCard(state, player, card);
  if (blockReason) {
    return { ok: false, message: blockReason };
  }

  const isBangSubstitute =
    card.name === "MISSED!" &&
    SkillHooks.canSubstituteCard(player, card, "BANG", state);
  const def = isBangSubstitute ? CardRegistry.get("BANG!") : CardRegistry.get(card);

  if (isBangSubstitute) {
    const bangBlock = EventEngine.shouldBlockPlayCard(state, player, {
      ...card,
      name: "BANG!",
    });
    if (bangBlock) {
      return { ok: false, message: bangBlock };
    }
  }

  if (def?.zone === "REACTION_ONLY" && !isBangSubstitute) {
    return {
      ok: false,
      message: `${card.name} can only be played as a reaction to an attack.`,
    };
  }

  const targetPlayer = command.targetPlayerId
    ? state.players.get(command.targetPlayerId)
    : undefined;

  const isWeaponEquip = def
    ? def.slotKey === "weapon"
    : card.category === "weapon" ||
      (card.border === "blue" && Boolean(card.weaponRange));
  const isGreenEquip = def
    ? def.zone === "EQUIP_GREEN"
    : card.border === "green" ||
      card.category === "green_delayed" ||
      card.category === "green_delay" ||
      card.category === "green_active";
  const isBlueEquip = def ? def.zone === "EQUIP_BLUE" : card.border === "blue";
  const isEquip =
    isWeaponEquip ||
    isBlueEquip ||
    isGreenEquip ||
    def?.zone === "JUDGEMENT" ||
    card.category === "judgement" ||
    card.name === "JAIL" ||
    card.name === "DYNAMITE";

  if (isEquip) {
    const equipSlotKey =
      def?.slotKey ?? ArenaChainManager.resolveEquipmentSlotKey(card);
    if (isWeaponEquip) {
      const replacesSlot = def ? Boolean(def.replacesExistingSlot) : true;
      if (!replacesSlot && player.equipments.weapon?.name === card.name) {
        return { ok: false, message: `You already have ${card.name} equipped.` };
      }
    } else if (card.name === "JAIL") {
      const val = TargetValidator.validate(state, card, player, targetPlayer, {
        requiresRange: false,
      });
      if (!val.valid) {
        return { ok: false, message: val.reason ?? "Invalid target for Jail." };
      }
    } else if (card.name === "DYNAMITE") {
      if (
        player.judgements.some(
          (j) => j.type === "DYNAMITE" || j.card.name === card.name
        )
      ) {
        return { ok: false, message: "You already have Dynamite in play." };
      }
    } else if (isBlueEquip) {
      if (equipSlotKey === "horseDef" && player.equipments.horseDef) {
        return { ok: false, message: "You already have Mustang equipped." };
      }
      if (equipSlotKey === "horseOff" && player.equipments.horseOff) {
        return { ok: false, message: "You already have Scope equipped." };
      }
      if (equipSlotKey === "barrel" && player.equipments.barrel) {
        return { ok: false, message: "You already have Barrel equipped." };
      }
      if (
        equipSlotKey !== "horseDef" &&
        equipSlotKey !== "horseOff" &&
        equipSlotKey !== "barrel" &&
        hasEquippedCardByName(player, card.name)
      ) {
        return { ok: false, message: `You already have ${card.name} equipped.` };
      }
    } else if (isGreenEquip) {
      if (player.greenCards.some((g) => g.card.name === card.name)) {
        return { ok: false, message: `You already have ${card.name} in play.` };
      }
    }

    const isImmuneShortcut =
      card.name === "JAIL" &&
      Boolean(
        targetPlayer &&
          SkillHooks.isImmuneToCard(targetPlayer, card, player, state)
      );

    return {
      ok: true,
      plan: {
        card,
        def,
        originZone: "HAND",
        cardIndex,
        greenIndex: -1,
        targetPlayer,
        isBangSubstitute: false,
        isRicochet: false,
        isEquip: true,
        isWeaponEquip,
        isBlueEquip,
        isGreenEquip,
        equipSlotKey,
        isImmuneShortcut,
      },
    };
  }

  if (!def) {
    return { ok: false, message: `Unsupported action card: ${card.name}` };
  }

  const isBangCard = card.name === "BANG!" || isBangSubstitute;
  const isRicochet =
    isBangCard &&
    EventRuleRegistry.allowsRicochetTarget(state) &&
    Boolean(command.targetArea && command.targetArea !== "HAND");

  let resolvedRicochetCardId: string | undefined;
  let sniperExtraCard: EngineCard | undefined;

  if (isBangCard) {
    if (!targetPlayer) {
      return { ok: false, message: "Target required for BANG!." };
    }
    if (isRicochet && command.targetArea) {
      if (
        command.targetArea !== "EQUIPMENT" &&
        command.targetArea !== "GREEN" &&
        command.targetArea !== "JUDGEMENT"
      ) {
        return { ok: false, message: "Ricochet targets cards in play only." };
      }
      const validation = TargetValidator.validate(state, card, player, targetPlayer, {
        targetArea: command.targetArea,
        targetCardId: command.targetCardId,
        requiresRange: false,
      });
      if (!validation.valid) {
        return { ok: false, message: validation.reason ?? "Invalid target." };
      }
      resolvedRicochetCardId = resolveRicochetTargetCardId(
        targetPlayer,
        command.targetArea,
        command.targetCardId
      );
      if (!resolvedRicochetCardId) {
        return { ok: false, message: "Target card not found in play." };
      }
    } else {
      if (
        EventRuleRegistry.allowsSniperCombo(state) &&
        command.discardCardIds &&
        command.discardCardIds.length > 0
      ) {
        const extraId = command.discardCardIds[0];
        const candidate =
          extraId !== card.id
            ? player.handCards.find((c) => c.id === extraId)
            : undefined;
        const isBangLike =
          candidate &&
          (candidate.name === "BANG!" ||
            SkillHooks.canSubstituteCard(player, candidate, "BANG", state));
        if (!isBangLike) {
          return {
            ok: false,
            message: "Sniper requires discarding a second BANG! card.",
          };
        }
        sniperExtraCard = candidate;
      }
      if (!sniperExtraCard && !BangLimiter.canPlayBang(state, player)) {
        return {
          ok: false,
          message: "You have already reached the BANG! limit this turn.",
        };
      }
      const validation = TargetValidator.validate(state, card, player, targetPlayer, {
        requiresRange: true,
      });
      if (!validation.valid) {
        return { ok: false, message: validation.reason ?? "Invalid target." };
      }
    }
  }

  let extraCostCard: EngineCard | undefined;
  if (def.extraHandDiscard > 0) {
    const extraRes = validateExtraDiscard(
      player,
      card,
      command.discardCardIds?.[0]
    );
    if (!extraRes.ok) {
      return extraRes;
    }
    extraCostCard = extraRes.extraCard;
  }

  let resolvedTarget = targetPlayer;
  let targetArea: TargetArea | undefined;
  let targetCardId: string | undefined;

  if (card.name === "TEQUILA") {
    resolvedTarget = targetPlayer ?? player;
    if (resolvedTarget.isDead || resolvedTarget.isGhost) {
      return { ok: false, message: "Target player cannot regain life points." };
    }
    if (resolvedTarget.hp >= resolvedTarget.maxHp) {
      return { ok: false, message: "Target player is already at maximum HP." };
    }
  } else if (!isBangCard && def.targeting.scope === "SINGLE_OTHER") {
    if (!targetPlayer) {
      return { ok: false, message: `Target required for ${card.name}.` };
    }
    if (CardRegistry.isManipulationCard(card)) {
      targetArea = command.targetArea || "HAND";
      targetCardId = command.targetCardId;
      const validation = TargetValidator.validate(state, card, player, targetPlayer, {
        targetArea,
        targetCardId,
        exactDistance: def.targeting.distance === "EXACT_1" ? 1 : undefined,
        requiresRange: def.targeting.distance === "EXACT_1" ? undefined : false,
      });
      if (!validation.valid) {
        return { ok: false, message: validation.reason ?? "Invalid target." };
      }
      if (!hasTargetCard(targetPlayer, targetArea, targetCardId)) {
        return {
          ok: false,
          message: `Target card not found in ${targetArea.toLowerCase()}.`,
        };
      }
    } else {
      const valOpts =
        def.targeting.distance === "EXACT_1"
          ? { exactDistance: 1 }
          : { requiresRange: false };
      const validation = TargetValidator.validate(
        state,
        card,
        player,
        targetPlayer,
        valOpts
      );
      if (!validation.valid) {
        return { ok: false, message: validation.reason ?? "Invalid target." };
      }
    }
  }

  const usesImmunityShortcut =
    def.checkApacheKid &&
    !def.combat.reactionType &&
    def.targeting.scope !== "ALL_OTHERS" &&
    def.targeting.scope !== "ALL_LIVING" &&
    Boolean(resolvedTarget && resolvedTarget.id !== player.id) &&
    SkillHooks.isImmuneToCard(resolvedTarget!, card, player, state);

  return {
    ok: true,
    plan: {
      card,
      def,
      originZone: "HAND",
      cardIndex,
      greenIndex: -1,
      targetPlayer: resolvedTarget,
      targetArea: isRicochet ? command.targetArea : targetArea,
      targetCardId: isRicochet ? command.targetCardId : targetCardId,
      extraCostCard,
      sniperExtraCard,
      isBangSubstitute,
      isRicochet,
      isEquip: false,
      isWeaponEquip: false,
      isBlueEquip: false,
      isGreenEquip: false,
      resolvedRicochetCardId,
      isImmuneShortcut: usesImmunityShortcut,
    },
  };
}

// Validate active green card play into execution plan
export function validateGreenActivation(
  state: SimulationState,
  player: EnginePlayer,
  command: PlayerCommand
): ValidationResult {
  const requestedGreenId = command.greenCardId ?? command.cardId;
  if (!requestedGreenId) {
    return { ok: false, message: "Green card ID is required." };
  }

  const greenCards = player.greenCards || [];
  const greenIndex = greenCards.findIndex(
    (g) => g.id === requestedGreenId || g.card.id === requestedGreenId
  );
  if (greenIndex === -1) {
    return { ok: false, message: "Green card not found in play." };
  }

  const greenEntry = greenCards[greenIndex];
  const card = greenEntry.card;
  const def = CardRegistry.get(card);

  if (CardRegistry.isGreenDefenseCard(card)) {
    return {
      ok: false,
      message: `${card.name} can only be activated during an attack reaction.`,
    };
  }
  if (!CardRegistry.isGreenActiveCard(card) || !def) {
    return { ok: false, message: `Unsupported green card: ${card.name}` };
  }
  if (greenEntry.isDelay) {
    return {
      ok: false,
      message: "Green card cannot be activated on the turn it was played.",
    };
  }

  const turnPlayer = state.players.get(state.turnPlayerId);
  if (!SkillHooks.isEquipmentEffective(player, turnPlayer ?? player, state)) {
    return {
      ok: false,
      message: "Green card abilities are currently negated.",
    };
  }

  if (card.name === "CANTEEN") {
    if (player.isGhost) {
      return { ok: false, message: "Ghosts cannot regain life points." };
    }
    if (player.hp >= player.maxHp) {
      return { ok: false, message: "Already at maximum HP." };
    }
  }

  const targetPlayer = command.targetPlayerId
    ? state.players.get(command.targetPlayerId)
    : undefined;
  let targetArea: TargetArea | undefined;
  let targetCardId: string | undefined;

  if (def.targeting.scope === "SINGLE_OTHER") {
    if (!targetPlayer) {
      return { ok: false, message: `Target required for ${card.name}.` };
    }
    if (CardRegistry.isManipulationCard(card)) {
      targetArea = command.targetArea || "HAND";
      targetCardId = command.targetCardId;
      const validation = TargetValidator.validate(state, card, player, targetPlayer, {
        targetArea,
        targetCardId,
        requiresRange: false,
      });
      if (!validation.valid) {
        return { ok: false, message: validation.reason ?? "Invalid target." };
      }
      if (!hasTargetCard(targetPlayer, targetArea, targetCardId)) {
        return {
          ok: false,
          message: `Target card not found in ${targetArea.toLowerCase()}.`,
        };
      }
    } else {
      const valOpts =
        def.targeting.distance === "WEAPON_RANGE"
          ? { requiresRange: true }
          : def.targeting.distance === "EXACT_1"
          ? { exactDistance: 1 }
          : { requiresRange: false };
      const validation = TargetValidator.validate(
        state,
        card,
        player,
        targetPlayer,
        valOpts
      );
      if (!validation.valid) {
        return { ok: false, message: validation.reason ?? "Invalid target." };
      }
    }
  }

  const usesImmunityShortcut =
    def.checkApacheKid &&
    !def.combat.reactionType &&
    def.targeting.scope === "SINGLE_OTHER" &&
    Boolean(
      targetPlayer &&
        SkillHooks.isImmuneToCard(targetPlayer, card, player, state)
    );

  return {
    ok: true,
    plan: {
      card,
      def,
      originZone: "GREEN",
      cardIndex: -1,
      greenIndex,
      greenEntry,
      targetPlayer,
      targetArea,
      targetCardId,
      isBangSubstitute: false,
      isRicochet: false,
      isEquip: false,
      isWeaponEquip: false,
      isBlueEquip: false,
      isGreenEquip: false,
      isImmuneShortcut: usesImmunityShortcut,
    },
  };
}

function validateExtraDiscard(
  player: EnginePlayer,
  card: EngineCard,
  extraCardId: string | undefined
): { ok: true; extraCard: EngineCard } | { ok: false; message: string } {
  if (!extraCardId || extraCardId === card.id) {
    return {
      ok: false,
      message: `${card.name} requires discarding 1 extra card.`,
    };
  }
  const extraCard = player.handCards.find((c) => c.id === extraCardId);
  if (!extraCard) {
    return { ok: false, message: "Valid extra card required." };
  }
  return { ok: true, extraCard };
}

function hasTargetCard(
  targetPlayer: EnginePlayer,
  targetArea: TargetArea,
  targetCardId?: string
): boolean {
  if (targetArea === "HAND") return targetPlayer.handCards.length > 0;
  if (!targetCardId) return false;
  if (targetArea === "EQUIPMENT") {
    return getAllEquippedCards(targetPlayer).some((c) => c.id === targetCardId);
  }
  if (targetArea === "GREEN") {
    return (targetPlayer.greenCards || []).some(
      (g) => g.id === targetCardId || g.card.id === targetCardId
    );
  }
  if (targetArea === "JUDGEMENT") {
    return (targetPlayer.judgements || []).some(
      (j) => j.id === targetCardId || j.card.id === targetCardId
    );
  }
  return false;
}

function resolveRicochetTargetCardId(
  targetPlayer: EnginePlayer,
  area: "EQUIPMENT" | "GREEN" | "JUDGEMENT",
  requestedId?: string
): string | undefined {
  if (!requestedId) return undefined;

  if (area === "EQUIPMENT") {
    return getAllEquippedCards(targetPlayer).find((c) => c.id === requestedId)
      ?.id;
  }

  if (area === "GREEN") {
    const match = (targetPlayer.greenCards || []).find(
      (g) => g.id === requestedId || g.card.id === requestedId
    );
    return match?.card.id;
  }

  const match = (targetPlayer.judgements || []).find(
    (j) => j.id === requestedId || j.card.id === requestedId
  );
  return match?.card.id;
}
