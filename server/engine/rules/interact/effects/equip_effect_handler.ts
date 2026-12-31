import { EnginePlayer, SimulationState } from "../../../types/state";
import { ActiveGreenCard, ActiveJudgement } from "../../../types/cards";
import { CommandResult, DomainEvent } from "../../../types/actions";
import { ArenaChainManager } from "../../../core/arena/arena_chain_manager";
import { ExecutionPlan } from "./effect_types";

// Place equipment, judgement, or green card
export function resolveEquipPlacement(
  state: SimulationState,
  player: EnginePlayer,
  plan: ExecutionPlan
): CommandResult {
  const { card, targetPlayer } = plan;
  const events: DomainEvent[] = [];

  if (plan.isWeaponEquip) {
    player.equipments.weapon = card;
    events.push({
      type: "EQUIPMENT_EQUIPPED",
      payload: {
        playerId: player.id,
        playerName: player.name,
        slot: "weapon",
        card,
      },
      timestamp: Date.now(),
    });
    return { success: true, events };
  }

  if (card.name === "JAIL" && targetPlayer) {
    state.attachedSeqCounter += 1;
    const newJail: ActiveJudgement = {
      id: `jail_${Date.now()}_${card.id}`,
      card,
      type: "JAIL",
      attachedSeq: state.attachedSeqCounter,
      attachedTimestamp: Date.now(),
    };
    targetPlayer.judgements.push(newJail);
    events.push({
      type: "JAIL_ATTACHED",
      payload: {
        sourcePlayerId: player.id,
        targetPlayerId: targetPlayer.id,
        seq: state.attachedSeqCounter,
        card,
      },
      timestamp: Date.now(),
    });
    return { success: true, events };
  }

  if (card.name === "DYNAMITE") {
    state.attachedSeqCounter += 1;
    const newDynamite: ActiveJudgement = {
      id: `dynamite_${Date.now()}_${card.id}`,
      card,
      type: "DYNAMITE",
      attachedSeq: state.attachedSeqCounter,
      attachedTimestamp: Date.now(),
    };
    player.judgements.push(newDynamite);
    events.push({
      type: "DYNAMITE_ATTACHED",
      payload: {
        playerId: player.id,
        seq: state.attachedSeqCounter,
        card,
      },
      timestamp: Date.now(),
    });
    return { success: true, events };
  }

  if (plan.isBlueEquip) {
    const slotKey =
      plan.equipSlotKey ?? ArenaChainManager.resolveEquipmentSlotKey(card);
    if (slotKey === "horseDef") {
      player.equipments.horseDef = card;
    } else if (slotKey === "horseOff") {
      player.equipments.horseOff = card;
    } else if (slotKey === "barrel") {
      player.equipments.barrel = card;
    } else {
      const extras = player.equipments.extras ? [...player.equipments.extras] : [];
      if (
        player.equipments.extra &&
        !extras.some((e) => e.id === player.equipments.extra!.id)
      ) {
        extras.unshift(player.equipments.extra);
      }
      extras.push(card);
      player.equipments.extras = extras;
      player.equipments.extra = extras[0];
    }
    events.push({
      type: "EQUIPMENT_EQUIPPED",
      payload: {
        playerId: player.id,
        playerName: player.name,
        card,
      },
      timestamp: Date.now(),
    });
    return { success: true, events };
  }

  const greenCard: ActiveGreenCard = {
    id: `green_${Date.now()}_${card.id}`,
    card,
    isDelay: true,
    attachedTurnRound: state.roundNumber,
  };
  player.greenCards.push(greenCard);
  events.push({
    type: "GREEN_CARD_EQUIPPED",
    payload: {
      playerId: player.id,
      playerName: player.name,
      card,
    },
    timestamp: Date.now(),
  });
  return { success: true, events };
}
