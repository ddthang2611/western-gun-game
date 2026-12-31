import { EnginePlayer, SimulationState } from "../../../types/state";
import { EngineCard } from "../../../types/cards";
import { CommandResult, DomainEvent } from "../../../types/actions";
import { ArenaChainManager } from "../../../core/arena/arena_chain_manager";
import { SkillHooks } from "../skill_hooks";
import { PendingReaction } from "../../../types/interactions";
import { hasBarrelCard } from "../../../core/utils/inventory";
import { ReactionDispatchContext } from "./reaction_shared";

// Resolve Barrel or Jourdonnais check outcome
export function resolveBarrelOutcome(
  state: SimulationState,
  player: EnginePlayer,
  reaction: PendingReaction,
  checkSource: "BARREL" | "JOURDONNAIS",
  chosenCard: EngineCard | undefined,
  drawnCards: EngineCard[],
  events: DomainEvent[]
): void {
  const sourceCheckCard =
    checkSource === "BARREL"
      ? ArenaChainManager.getRealBarrelCard(player)
      : ArenaChainManager.buildJourdonnaisCard(player);

  ArenaChainManager.appendBatch(state, [
    {
      kind: "CHECK_SOURCE",
      card: sourceCheckCard,
      actorPlayerId: player.id,
      actorPlayerName: player.name,
      originZone: checkSource === "BARREL" ? "EQUIPMENT" : "CHARACTER",
      originSlotKey: checkSource === "BARREL" ? "barrel" : undefined,
      actionLabel: checkSource === "BARREL" ? "BARREL Check" : "Jourdonnais Check",
    },
    ...drawnCards.map((drawnCard) => {
      const cardPassed = SkillHooks.getEffectiveSuit(drawnCard, state) === "hearts";
      return {
        kind: "CHECK_RESULT" as const,
        card: drawnCard,
        actorPlayerId: player.id,
        actorPlayerName: player.name,
        originZone: "DECK" as const,
        destinationZone: "DISCARD" as const,
        actionLabel: `${drawnCard.rank} ${drawnCard.suit} (${
          cardPassed ? "PASSED" : "FAILED"
        })`,
        outcome: (cardPassed ? "PASSED" : "FAILED") as "PASSED" | "FAILED",
      };
    }),
  ]);

  const success = Boolean(
    chosenCard && SkillHooks.getEffectiveSuit(chosenCard, state) === "hearts"
  );

  if (success) {
    reaction.currentCount += 1;
    events.push({
      type: "DEFENSE_CHECK_SUCCEEDED",
      payload: {
        playerId: player.id,
        checkSource,
        currentCount: reaction.currentCount,
        requiredCount: reaction.requiredCount,
      },
      timestamp: Date.now(),
    });

    if (reaction.currentCount >= reaction.requiredCount) {
      const idx = state.pendingReactions.findIndex((r) => r.id === reaction.id);
      if (idx !== -1) {
        state.pendingReactions.splice(idx, 1);
      }
      events.push({
        type: "ATTACK_EVADED",
        payload: {
          targetId: player.id,
          attackerId: reaction.sourcePlayerId,
          sourceCard: reaction.sourceCard,
        },
        timestamp: Date.now(),
      });
      SkillHooks.flushDeferredMollyDraws(state, reaction, events);
    }
  } else {
    events.push({
      type: "DEFENSE_CHECK_FAILED",
      payload: { playerId: player.id, checkSource },
      timestamp: Date.now(),
    });
  }
}

// Handle BARREL_CHECK reaction action
export function resolveBarrelCheckAction(
  ctx: ReactionDispatchContext
): CommandResult {
  const { state, player, reaction, attacker, turnPlayer, command } = ctx;
  const events: DomainEvent[] = [];

  if (reaction.type === "EVENT_RUSSIAN_ROULETTE") {
    return {
      success: false,
      message: "Barrel and Jourdonnais cannot be used against Russian Roulette.",
    };
  }

  if (!reaction.canUseBarrel && !reaction.canUseJourdonnais) {
    return {
      success: false,
      message: "No Barrel or Jourdonnais check available.",
    };
  }

  const equipEffective = SkillHooks.isEquipmentEffective(
    player,
    turnPlayer ?? attacker,
    state
  );
  const canBarrelNow =
    reaction.canUseBarrel &&
    !reaction.barrelChecked &&
    equipEffective &&
    hasBarrelCard(player);
  const canJourdonnaisNow =
    reaction.canUseJourdonnais &&
    !reaction.jourdonnaisChecked &&
    SkillHooks.hasInnateBarrel(player, state);

  const rawSource =
    command.payload?.checkSource ??
    (command as unknown as { checkSource?: unknown }).checkSource;
  if (
    rawSource !== undefined &&
    rawSource !== "BARREL" &&
    rawSource !== "JOURDONNAIS"
  ) {
    return {
      success: false,
      message: "Invalid checkSource; expected BARREL or JOURDONNAIS.",
    };
  }
  const requestedSource = rawSource as "BARREL" | "JOURDONNAIS" | undefined;

  let checkSource: "BARREL" | "JOURDONNAIS";
  if (requestedSource === "BARREL") {
    if (!canBarrelNow) {
      return {
        success: false,
        message: reaction.barrelChecked
          ? "Barrel check already used."
          : "Barrel check is not available.",
      };
    }
    reaction.barrelChecked = true;
    checkSource = "BARREL";
  } else if (requestedSource === "JOURDONNAIS") {
    if (!canJourdonnaisNow) {
      return {
        success: false,
        message: reaction.jourdonnaisChecked
          ? "Jourdonnais check already used."
          : "Jourdonnais check is not available.",
      };
    }
    reaction.jourdonnaisChecked = true;
    checkSource = "JOURDONNAIS";
  } else if (canBarrelNow) {
    reaction.barrelChecked = true;
    checkSource = "BARREL";
  } else if (canJourdonnaisNow) {
    reaction.jourdonnaisChecked = true;
    checkSource = "JOURDONNAIS";
  } else {
    return {
      success: false,
      message: "All available Checks already used or negated.",
    };
  }

  const drawCheck = SkillHooks.executeDrawCheck(
    state,
    player,
    checkSource,
    (c, st) => SkillHooks.getEffectiveSuit(c, st) === "hearts",
    { sourceReactionId: reaction.id }
  );
  events.push(...drawCheck.events);

  if (!drawCheck.pendingInteraction) {
    resolveBarrelOutcome(
      state,
      player,
      reaction,
      checkSource,
      drawCheck.chosenCard,
      drawCheck.drawnCards,
      events
    );
  }

  return { success: true, events };
}
