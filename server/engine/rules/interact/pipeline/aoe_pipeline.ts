import { SimulationState, EnginePlayer } from "../../../types/state";
import { EngineCard } from "../../../types/cards";
import {
  CommandResult,
  DomainEvent,
  PlayerCommand,
  TargetSelectionEntry,
} from "../../../types/actions";
import { DeckManager } from "../../../core/deck/deck_manager";
import { ClockwiseTraversal } from "../primitives/clockwise_traversal";
import { AtomicEffects } from "../primitives/atomic_effects";
import { SkillHooks } from "../skill_hooks";
import {
  AoeScope,
  BrawlCardPickState,
  ReactionConfig,
  GeneralStoreDraftState,
} from "../../../types/interactions";
import { countPlayerTotalCards, hasTargetCardInArea } from "../../../core/utils/inventory";

export class AoePipeline {
  // Execute instant effect across scope
  public static executeInstantAoe(
    state: SimulationState,
    originPlayer: EnginePlayer,
    sourceCard: EngineCard,
    scope: AoeScope,
    effectFn: (target: EnginePlayer, index: number) => DomainEvent[]
  ): CommandResult {
    const targets = ClockwiseTraversal.getTraversalList(state, originPlayer.id, scope);
    const events: DomainEvent[] = [];

    targets.forEach((target, index) => {
      const stepEvents = effectFn(target, index);
      events.push(...stepEvents);
    });

    events.push({
      type: "INSTANT_AOE_RESOLVED",
      payload: {
        sourcePlayerId: originPlayer.id,
        sourcePlayerName: originPlayer.name,
        sourceCard,
        scope,
        affectedCount: targets.length,
      },
      timestamp: Date.now(),
    });

    return { success: true, events };
  }

  // Queue reaction AOE sequentially
  public static executeReactionAoe(
    state: SimulationState,
    originPlayer: EnginePlayer,
    sourceCard: EngineCard,
    scope: AoeScope,
    configFn: (target: EnginePlayer) => ReactionConfig
  ): CommandResult {
    const targets = ClockwiseTraversal.getTraversalList(state, originPlayer.id, scope);
    const events: DomainEvent[] = [];

    events.push({
      type: "REACTION_AOE_LAUNCHED",
      payload: {
        sourcePlayerId: originPlayer.id,
        sourcePlayerName: originPlayer.name,
        sourceCard,
        scope,
        affectedPlayerIds: targets.map((t) => t.id),
      },
      timestamp: Date.now(),
    });

    if (targets.length === 0) {
      return { success: true, events };
    }

    const reactionConfig = configFn(targets[0]);
    state.pendingAoeQueue = {
      sourcePlayerId: originPlayer.id,
      sourcePlayerName: originPlayer.name,
      sourceCard,
      scope,
      remainingTargetIds: targets.map((t) => t.id),
      reactionConfig,
    };

    this.advanceReactionAoeQueue(state, events);

    return { success: true, events };
  }

  // Open next reaction AOE target
  public static advanceReactionAoeQueue(
    state: SimulationState,
    events: DomainEvent[]
  ): void {
    if (state.gameOver) {
      state.pendingAoeQueue = null;
      return;
    }
    if (!state.pendingAoeQueue) return;
    if (state.pendingReactions.length > 0 || state.activeChain.length > 0) return;

    while (
      state.pendingAoeQueue &&
      state.pendingAoeQueue.remainingTargetIds.length > 0 &&
      !state.gameOver
    ) {
      const queue = state.pendingAoeQueue;
      const nextTargetId = queue.remainingTargetIds.shift()!;
      if (queue.remainingTargetIds.length === 0) {
        state.pendingAoeQueue = null;
      }

      const target = state.players.get(nextTargetId);
      const origin =
        state.players.get(queue.sourcePlayerId) ??
        ({ id: queue.sourcePlayerId, name: queue.sourcePlayerName } as EnginePlayer);
      if (!target || target.isDead) continue;

      const res = AtomicEffects.createReaction(
        state,
        target,
        origin,
        queue.sourceCard,
        queue.reactionConfig
      );
      events.push(...res.events);

      if (!res.isImmune && res.reaction) {
        break;
      }
    }

    if (state.pendingAoeQueue && state.pendingAoeQueue.remainingTargetIds.length === 0) {
      state.pendingAoeQueue = null;
    }
  }

  // Launch General Store draft pool
  public static executeDraftStoreAoe(
    state: SimulationState,
    originPlayer: EnginePlayer,
    sourceCard: EngineCard,
    deckManager?: DeckManager
  ): CommandResult {
    const rawTargets = ClockwiseTraversal.getTraversalList(
      state,
      originPlayer.id,
      "ALL_PLAYERS"
    );
    const immunityEvents: DomainEvent[] = [];
    const targets = rawTargets.filter(
      (target) =>
        !SkillHooks.checkAndEmitCardImmunity(
          target,
          sourceCard,
          originPlayer,
          state,
          immunityEvents
        )
    );
    const draftOrder = targets.map((t) => t.id);

    const { cards: drawnCards, events: drawEvents } = AtomicEffects.drawCards(
      state,
      targets.length,
      deckManager
    );
    const events: DomainEvent[] = [...immunityEvents, ...drawEvents];

    if (drawnCards.length === 0 || draftOrder.length === 0) {
      state.activeChain = [];
      events.push({
        type: "GENERAL_STORE_OPENED",
        payload: {
          originPlayerId: originPlayer.id,
          originPlayerName: originPlayer.name,
          sourceCard,
          pool: [],
          draftOrder: [],
          currentPickerId: null,
        },
        timestamp: Date.now(),
      });
      events.push({
        type: "GENERAL_STORE_COMPLETED",
        payload: { originPlayerId: originPlayer.id },
        timestamp: Date.now(),
      });
      return { success: true, events };
    }

    const effectiveOrder = draftOrder.slice(0, drawnCards.length);
    const draftState: GeneralStoreDraftState = {
      type: "GENERAL_STORE_DRAFT",
      originPlayerId: originPlayer.id,
      storePool: drawnCards,
      draftOrder: effectiveOrder,
      currentPickerIndex: 0,
    };

    state.activeChain = [draftState];

    events.push({
      type: "GENERAL_STORE_OPENED",
      payload: {
        originPlayerId: originPlayer.id,
        originPlayerName: originPlayer.name,
        sourceCard,
        pool: drawnCards,
        draftOrder: effectiveOrder,
        currentPickerId: effectiveOrder[0],
      },
      timestamp: Date.now(),
    });

    return { success: true, events };
  }

  // Resolve Brawl targets sequentially
  public static executeBrawlAoe(
    state: SimulationState,
    player: EnginePlayer,
    card: EngineCard,
    command?: PlayerCommand,
    deckManager?: DeckManager
  ): CommandResult {
    const preselectedByTarget: Record<string, TargetSelectionEntry> = {};
    for (const sel of command?.targetSelections || []) {
      preselectedByTarget[sel.targetPlayerId] = sel;
    }

    const events: DomainEvent[] = [];
    const targets = ClockwiseTraversal.getTraversalList(
      state,
      player.id,
      "ALL_OTHERS"
    );
    const brawlState: BrawlCardPickState = {
      type: "BRAWL_CARD_PICK",
      actorPlayerId: player.id,
      sourceCard: card,
      remainingTargetIds: targets.map((t) => t.id),
      currentTargetId: "",
      affectedCount: 0,
      preselectedByTarget,
    };

    this.advanceBrawlQueue(state, brawlState, events, deckManager);

    if (brawlState.remainingTargetIds.length === 0) {
      events.push({
        type: "BRAWL_RESOLVED",
        payload: {
          sourcePlayerId: player.id,
          sourcePlayerName: player.name,
          card,
          affectedCount: brawlState.affectedCount,
        },
        timestamp: Date.now(),
      });
      return { success: true, events };
    }

    state.activeChain.push(brawlState);

    events.push({
      type: "BRAWL_PICK_STARTED",
      payload: {
        sourcePlayerId: player.id,
        sourcePlayerName: player.name,
        currentTargetId: brawlState.currentTargetId,
        remainingCount: brawlState.remainingTargetIds.length,
        card,
      },
      timestamp: Date.now(),
    });

    return { success: true, events };
  }

  // Advance sequential Brawl target queue
  public static advanceBrawlQueue(
    state: SimulationState,
    brawlState: BrawlCardPickState,
    events: DomainEvent[],
    deckManager?: DeckManager
  ): void {
    while (brawlState.remainingTargetIds.length > 0) {
      if (state.gameOver) {
        brawlState.remainingTargetIds = [];
        break;
      }

      const nextId = brawlState.remainingTargetIds[0];
      const target = state.players.get(nextId);
      const actor = state.players.get(brawlState.actorPlayerId);

      if (!target || target.isDead) {
        brawlState.remainingTargetIds.shift();
        continue;
      }

      if (
        actor &&
        SkillHooks.checkAndEmitCardImmunity(
          target,
          brawlState.sourceCard,
          actor,
          state,
          events
        )
      ) {
        brawlState.remainingTargetIds.shift();
        continue;
      }

      if (countPlayerTotalCards(target) === 0) {
        brawlState.remainingTargetIds.shift();
        continue;
      }

      const sel = brawlState.preselectedByTarget?.[target.id];
      if (
        sel?.targetArea &&
        hasTargetCardInArea(target, sel.targetArea, sel.targetCardId) &&
        actor
      ) {
        const destroyed = AtomicEffects.destroyCard(
          state,
          actor,
          target,
          sel.targetArea,
          sel.targetCardId,
          events,
          deckManager
        );
        if (destroyed) {
          brawlState.affectedCount += 1;
          if (brawlState.preselectedByTarget) {
            delete brawlState.preselectedByTarget[target.id];
          }
          brawlState.remainingTargetIds.shift();
          continue;
        }
      }

      brawlState.currentTargetId = target.id;
      break;
    }
  }
}
