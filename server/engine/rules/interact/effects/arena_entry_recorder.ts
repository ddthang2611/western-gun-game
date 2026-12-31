import type {
  ArenaVfxType,
  EnginePlayer,
  SimulationState,
} from "../../../types/state";
import { SeatManager } from "../../../core/board/seat_manager";
import { ArenaChainManager, ArenaEntryDraft } from "../../../core/arena/arena_chain_manager";
import { SkillHooks } from "../skill_hooks";
import type { ExecutionPlan } from "./effect_types";

// Append arena chain entries for played card
export function recordPlayArenaEntries(
  state: SimulationState,
  player: EnginePlayer,
  plan: ExecutionPlan
): void {
  const { card, def, targetPlayer } = plan;

  if (plan.isEquip) {
    if (plan.isWeaponEquip) {
      ArenaChainManager.appendBatch(state, [
        {
          kind: "EQUIP_PLACEMENT",
          card,
          actorPlayerId: player.id,
          actorPlayerName: player.name,
          originZone: "HAND",
          destinationZone: "EQUIPMENT",
          destinationPlayerId: player.id,
          destinationSlotKey: "weapon",
          actionLabel: `Equip ${card.name}`,
        },
      ]);
    } else if (card.name === "JAIL" && targetPlayer) {
      if (plan.isImmuneShortcut) {
        ArenaChainManager.appendBatch(state, [
          {
            kind: "PLAYED_CARD",
            card,
            actorPlayerId: player.id,
            actorPlayerName: player.name,
            targetPlayerId: targetPlayer.id,
            targetPlayerName: targetPlayer.name,
            originZone: "HAND",
            destinationZone: "DISCARD",
            actionLabel: `${card.name} -> ${targetPlayer.name} (Immune)`,
          },
        ]);
      } else {
        ArenaChainManager.appendBatch(state, [
          {
            kind: "EQUIP_PLACEMENT",
            card,
            actorPlayerId: player.id,
            actorPlayerName: player.name,
            targetPlayerId: targetPlayer.id,
            targetPlayerName: targetPlayer.name,
            originZone: "HAND",
            destinationZone: "JUDGEMENT",
            destinationPlayerId: targetPlayer.id,
            actionLabel: `${card.name} -> ${targetPlayer.name}`,
            vfxType: "jail",
            vfxTargetId: targetPlayer.id,
          },
        ]);
      }
    } else if (card.name === "DYNAMITE") {
      ArenaChainManager.appendBatch(state, [
        {
          kind: "EQUIP_PLACEMENT",
          card,
          actorPlayerId: player.id,
          actorPlayerName: player.name,
          originZone: "HAND",
          destinationZone: "JUDGEMENT",
          destinationPlayerId: player.id,
          actionLabel: `Place ${card.name}`,
          vfxType: "dynamite",
          vfxTargetId: player.id,
        },
      ]);
    } else if (plan.isBlueEquip) {
      ArenaChainManager.appendBatch(state, [
        {
          kind: "EQUIP_PLACEMENT",
          card,
          actorPlayerId: player.id,
          actorPlayerName: player.name,
          originZone: "HAND",
          destinationZone: "EQUIPMENT",
          destinationPlayerId: player.id,
          destinationSlotKey:
            plan.equipSlotKey ?? ArenaChainManager.resolveEquipmentSlotKey(card),
          actionLabel: `Equip ${card.name}`,
        },
      ]);
    } else {
      ArenaChainManager.appendBatch(state, [
        {
          kind: "EQUIP_PLACEMENT",
          card,
          actorPlayerId: player.id,
          actorPlayerName: player.name,
          originZone: "HAND",
          destinationZone: "GREEN",
          destinationPlayerId: player.id,
          actionLabel: `Place ${card.name}`,
        },
      ]);
    }
    return;
  }

  let actionLabel = targetPlayer ? `${card.name} -> ${targetPlayer.name}` : card.name;
  let vfxType: ArenaVfxType | undefined;
  let vfxTargetId: string | undefined;
  let vfxAoe: boolean | undefined;

  if (plan.isRicochet && targetPlayer) {
    actionLabel = `Ricochet ${card.name} -> ${targetPlayer.name}`;
    vfxType = "bullet";
    vfxTargetId = targetPlayer.id;
  } else if (def?.drawOnPlay && !def.combat.reactionType) {
    actionLabel = `${card.name} (+${def.drawOnPlay})`;
    vfxType = "draw";
  } else if (card.name === "BEER") {
    const livingCount = SeatManager.getLivingContenders(state).length;
    actionLabel =
      livingCount <= 2 ? `${card.name} (No Effect)` : `${card.name} (+HP)`;
    vfxType = livingCount > 2 ? "heal" : undefined;
    vfxTargetId = player.id;
  } else if (card.name === "SALOON") {
    actionLabel = `${card.name} (+1 HP All)`;
    vfxType = "heal";
    vfxAoe = true;
  } else if (card.name === "WHISKY") {
    actionLabel = `${card.name} (+2 HP)`;
    vfxType = "heal";
    vfxTargetId = player.id;
  } else if (card.name === "CANTEEN") {
    actionLabel = `${card.name} (+1 HP)`;
    vfxType = "heal";
    vfxTargetId = player.id;
  } else if (card.name === "TEQUILA" && targetPlayer) {
    vfxType = plan.isImmuneShortcut ? undefined : "heal";
    vfxTargetId = targetPlayer.id;
  } else if (card.name === "DUEL" && targetPlayer) {
    const duelImmune = SkillHooks.isImmuneToCard(targetPlayer, card, player, state);
    vfxType = duelImmune ? undefined : "bullet";
    vfxTargetId = targetPlayer.id;
  } else if (def?.combat.reactionType) {
    vfxType = "bullet";
    if (def.targeting.scope === "ALL_OTHERS") {
      vfxAoe = true;
    } else if (targetPlayer) {
      vfxTargetId = targetPlayer.id;
    }
  }

  const drafts: ArenaEntryDraft[] = [
    {
      kind: "PLAYED_CARD",
      card,
      actorPlayerId: player.id,
      actorPlayerName: player.name,
      targetPlayerId: targetPlayer?.id,
      targetPlayerName: targetPlayer?.name,
      originZone: plan.originZone,
      destinationZone: "DISCARD",
      actionLabel,
      vfxType,
      vfxTargetId,
      vfxAoe,
    },
  ];

  if (plan.extraCostCard) {
    drafts.push({
      kind: "EXTRA_COST",
      card: plan.extraCostCard,
      actorPlayerId: player.id,
      actorPlayerName: player.name,
      originZone: "HAND",
      destinationZone: "DISCARD",
      actionLabel: `Discard Cost (${plan.extraCostCard.name})`,
    });
  }

  if (plan.sniperExtraCard && targetPlayer) {
    drafts.push({
      kind: "EXTRA_COST",
      card: plan.sniperExtraCard,
      actorPlayerId: player.id,
      actorPlayerName: player.name,
      targetPlayerId: targetPlayer.id,
      targetPlayerName: targetPlayer.name,
      originZone: "HAND",
      destinationZone: "DISCARD",
      actionLabel: `Sniper Cost (${plan.sniperExtraCard.name})`,
    });
  }

  ArenaChainManager.appendBatch(state, drafts);
}
