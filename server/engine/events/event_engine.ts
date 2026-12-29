import crypto from "crypto";
import { EngineCharacter, EnginePlayer, SimulationState } from "../types/state";
import { EngineCard, EngineEventCard } from "../types/cards";
import {
  CommandResult,
  DomainEvent,
  PlayerCommand,
  createDomainEvent,
} from "../types/actions";
import { PendingReaction } from "../interact/interact_types";
import { DeckManager } from "../deck/deck_manager";
import { SeatManager } from "../board/seat_manager";
import { SkillHooks } from "../interact/skill_hooks";
import { EventRevealContext, EventRuleRegistry } from "./event_rule_registry";
import { ExpansionManifestRegistry } from "../expansions/expansion_manifest";
import { ArenaChainManager } from "../arena/arena_chain_manager";
import { getAllEquippedCards, hasBarrelCard, hasBlueCardInPlay } from "../utils/inventory";

export interface TurnStartPrepResult {
  needsHighNoonDamage: boolean;
  fistfulBangCount: number;
  pausedForChoice: boolean;
}

export class EventEngine {
  // Build balanced event deck from active packs
  public static setupEventDeck(
    eventCards: EngineEventCard[],
    packs: string[]
  ): EngineEventCard[] {
    const activePackIds = Array.from(new Set(packs)).filter((packId) => {
      const manifest = ExpansionManifestRegistry.get(packId);
      return Boolean(manifest && manifest.active && manifest.providesEvents);
    });
    if (activePackIds.length === 0) return [];

    const activePackSet = new Set<string>(activePackIds);
    const filtered = eventCards.filter((e) => activePackSet.has(e.pack));
    if (filtered.length === 0) return [];

    const finals = filtered.filter((e) => e.isFinalCard);
    const targetDeckSize = Math.max(
      ...activePackIds.map(
        (id) => ExpansionManifestRegistry.get(id)?.eventDeckSize ?? 13
      )
    );
    const totalNormalsNeeded = finals.length > 0 ? Math.max(0, targetDeckSize - 1) : targetDeckSize;

    let selectedNormals: EngineEventCard[] = [];
    if (activePackIds.length === 1) {
      const normals = EventEngine.shuffleEvents(filtered.filter((e) => !e.isFinalCard));
      selectedNormals = normals.slice(0, Math.min(totalNormalsNeeded, normals.length));
    } else {
      const perPackQuota = Math.floor(totalNormalsNeeded / activePackIds.length);
      const selectedIds = new Set<string>();
      const leftovers: EngineEventCard[] = [];

      for (const packId of activePackIds) {
        const packNormals = EventEngine.shuffleEvents(
          filtered.filter((e) => e.pack === packId && !e.isFinalCard)
        );
        const picked = packNormals.slice(0, perPackQuota);
        for (const card of picked) {
          selectedIds.add(card.id);
          selectedNormals.push(card);
        }
        leftovers.push(...packNormals.slice(perPackQuota));
      }

      if (selectedNormals.length < totalNormalsNeeded && leftovers.length > 0) {
        const extraPool = EventEngine.shuffleEvents(
          leftovers.filter((e) => !selectedIds.has(e.id))
        );
        selectedNormals.push(
          ...extraPool.slice(0, totalNormalsNeeded - selectedNormals.length)
        );
      }

      selectedNormals = EventEngine.shuffleEvents(selectedNormals);
    }

    if (finals.length > 0) {
      const finalCard = finals[crypto.randomInt(0, finals.length)];
      return [finalCard, ...selectedNormals];
    }

    return selectedNormals;
  }

  // Reveal event on Sheriff turn
  public static advanceRoundEvent(
    state: SimulationState,
    events: DomainEvent[]
  ): void {
    if (state.roundNumber < 2) return;
    if (state.eventDeck.length === 0 && state.activeEvent === null) return;
    if (state.activeEvent?.isFinalCard) return;

    const nextEvent = state.eventDeck.pop();
    if (!nextEvent) return;

    if (state.activeEvent) {
      state.eventDiscardPile.push(state.activeEvent);
    }

    state.direction = 1;
    state.vendettaExtraTurnUsed = false;
    state.activeEvent = nextEvent;

    events.push(
      createDomainEvent("EVENT_REVEALED", {
        event: nextEvent,
        roundNumber: state.roundNumber,
      })
    );

    EventEngine.applyEntryEffect(state, nextEvent, events);
  }

  // Revive or ghost dead turn player
  public static resolveDeadPlayerTurnEntry(
    state: SimulationState,
    player: EnginePlayer,
    events: DomainEvent[]
  ): void {
    if (!player.isDead) return;
    const entryPolicy = EventRuleRegistry.getDeadPlayerEntryPolicy(state);

    if (
      entryPolicy === "DEAD_MAN" &&
      !state.deadManReviveUsed &&
      state.firstEliminatedPlayerId === player.id
    ) {
      player.isDead = false;
      player.isGhost = false;
      player.hp = Math.min(2, player.maxHp);
      state.deadManReviveUsed = true;

      const { cards: drawn, events: drawEvents } = DeckManager.drawCards(state, 2);
      events.push(...drawEvents);
      player.handCards.push(...drawn);

      events.push(
        createDomainEvent("EVENT_DEAD_MAN_REVIVED", {
          playerId: player.id,
          playerName: player.name,
          hp: player.hp,
          drawnCount: drawn.length,
        })
      );
    } else if (entryPolicy === "GHOST_TOWN") {
      player.isGhost = true;
      player.isDead = false;
      player.hp = 0;

      events.push(
        createDomainEvent("EVENT_GHOST_TOWN_ENTER", {
          playerId: player.id,
          playerName: player.name,
        })
      );
    }
  }

  // Prepare turn start state and choices
  public static prepareTurnStart(
    state: SimulationState,
    player: EnginePlayer,
    events: DomainEvent[]
  ): TurnStartPrepResult {
    if (state.turnPlayerId && state.turnPlayerId !== player.id) {
      state.vendettaExtraTurnUsed = false;
    }

    player.copiedCharacter = null;
    player.forcedPlayCardId = null;

    EventEngine.resolveDeadPlayerTurnEntry(state, player, events);

    if (player.isDead) {
      return {
        needsHighNoonDamage: false,
        fistfulBangCount: 0,
        pausedForChoice: false,
      };
    }

    const hazardPolicy = EventRuleRegistry.getTurnStartHazardPolicy(state);
    const needsHighNoonDamage =
      hazardPolicy === "HIGH_NOON_DAMAGE" && !player.isGhost;
    const fistfulBangCount =
      hazardPolicy === "FISTFUL_BANG_PER_HAND" && !player.isGhost
        ? player.handCards.length
        : 0;
    const pausedForChoice = EventEngine.maybeQueueVeraOrBloodBrothers(
      state,
      player,
      true
    );

    return {
      needsHighNoonDamage,
      fistfulBangCount,
      pausedForChoice,
    };
  }

  // Queue Blood Brothers or Vera choice
  public static maybeQueueVeraOrBloodBrothers(
    state: SimulationState,
    player: EnginePlayer,
    checkBloodBrothers: boolean
  ): boolean {
    if (player.isDead) return false;

    if (
      checkBloodBrothers &&
      EventRuleRegistry.allowsBloodBrothers(state) &&
      !player.isGhost &&
      player.hp > 1
    ) {
      const eligibleTargetIds = SeatManager.getAlivePlayers(state, false)
        .filter((p) => p.id !== player.id && !p.isGhost && p.hp > 0)
        .map((p) => p.id);

      if (eligibleTargetIds.length > 0) {
        state.pendingTurnStartChoice = {
          type: "BLOOD_BROTHERS",
          playerId: player.id,
          eligibleTargetIds,
        };
        return true;
      }
    }

    if (
      SkillHooks.hasSkill(player, "Vera Custer", state) &&
      !player.copiedCharacter
    ) {
      const availableCharacters: Array<{
        ownerPlayerId: string;
        ownerName: string;
        character: EngineCharacter;
      }> = [];

      const others = SeatManager.getAlivePlayers(state, false).filter(
        (p) => p.id !== player.id && !p.isGhost
      );
      for (const other of others) {
        for (const character of other.characters) {
          availableCharacters.push({
            ownerPlayerId: other.id,
            ownerName: other.name,
            character,
          });
        }
      }

      if (availableCharacters.length > 0) {
        state.pendingTurnStartChoice = {
          type: "VERA_CUSTER_COPY",
          playerId: player.id,
          availableCharacters,
        };
        return true;
      }
    }

    return false;
  }

  // Resolve pending turn start choice
  public static resolveTurnStartChoice(
    state: SimulationState,
    command: PlayerCommand,
    events: DomainEvent[]
  ): CommandResult {
    const choice = state.pendingTurnStartChoice;
    if (!choice) {
      return { success: false, message: "No pending turn start choice." };
    }

    const player = state.players.get(command.playerId);
    if (!player) return { success: false, message: "Player not found." };
    if (player.isDead) {
      return { success: false, message: "Dead players cannot act." };
    }
    if (choice.playerId !== player.id) {
      return {
        success: false,
        message: "Turn start choice belongs to another player.",
      };
    }

    if (choice.type === "VERA_CUSTER_COPY") {
      const rawId =
        command.characterIds?.[0] ??
        command.payload?.characterId ??
        command.payload?.targetCharacterId ??
        command.payload?.targetCharId ??
        command.targetCardId ??
        command.cardId ??
        "";
      return SkillHooks.resolveVeraCusterCopy(
        state,
        player,
        String(rawId),
        events
      );
    }

    if (choice.type === "BLOOD_BROTHERS") {
      const targetId =
        command.targetPlayerId ?? command.payload?.targetPlayerId;
      const shouldSkip = !targetId || command.payload?.skip === true;

      if (shouldSkip) {
        state.pendingTurnStartChoice = null;
        events.push({
          type: "EVENT_BLOOD_BROTHERS_SKIPPED",
          payload: { playerId: player.id, playerName: player.name },
          timestamp: Date.now(),
        });
        EventEngine.maybeQueueVeraOrBloodBrothers(state, player, false);
        return { success: true, events };
      }

      if (player.isGhost || player.hp <= 1) {
        return {
          success: false,
          message: "Cannot sacrifice last life point.",
        };
      }

      if (
        choice.eligibleTargetIds &&
        !choice.eligibleTargetIds.includes(targetId)
      ) {
        return {
          success: false,
          message: "Invalid Blood Brothers target player.",
        };
      }

      const target = state.players.get(targetId);
      if (!target || target.isDead || target.isGhost || target.hp <= 0) {
        return { success: false, message: "Target player is not in play." };
      }

      player.hp -= 1;
      target.hp = Math.min(target.hp + 1, target.maxHp);
      state.pendingTurnStartChoice = null;

      events.push({
        type: "EVENT_BLOOD_BROTHERS_RESOLVED",
        payload: {
          fromPlayerId: player.id,
          fromPlayerName: player.name,
          targetPlayerId: target.id,
          targetPlayerName: target.name,
          fromHp: player.hp,
          targetHp: target.hp,
        },
        timestamp: Date.now(),
      });

      SkillHooks.onTakeDamage(state, player, undefined, 1, events);
      EventEngine.maybeQueueVeraOrBloodBrothers(state, player, false);
      return { success: true, events };
    }

    return { success: false, message: "Unsupported turn start choice." };
  }

  // Resolve Vendetta Draw! outcome
  public static resolveVendettaOutcome(
    state: SimulationState,
    player: EnginePlayer,
    chosenCard: EngineCard | undefined,
    drawnCards: EngineCard[],
    events: DomainEvent[]
  ): { extraTurnGranted: boolean } {
    if (drawnCards.length > 0) {
      ArenaChainManager.appendBatch(
        state,
        drawnCards.map((drawnCard) => {
          const passed = SkillHooks.getEffectiveSuit(drawnCard, state) === "hearts";
          return {
            kind: "CHECK_RESULT" as const,
            card: drawnCard,
            actorPlayerId: player.id,
            actorPlayerName: player.name,
            originZone: "DECK" as const,
            destinationZone: "DISCARD" as const,
            actionLabel: `Vendetta (${passed ? "PASSED" : "FAILED"})`,
            outcome: (passed ? "PASSED" : "FAILED") as "PASSED" | "FAILED",
          };
        })
      );
    }

    const success = Boolean(
      chosenCard && SkillHooks.getEffectiveSuit(chosenCard, state) === "hearts"
    );
    if (success) {
      state.vendettaExtraTurnUsed = true;
      events.push({
        type: "EVENT_VENDETTA_EXTRA_TURN",
        payload: {
          playerId: player.id,
          playerName: player.name,
        },
        timestamp: Date.now(),
      });
      return { extraTurnGranted: true };
    }

    state.vendettaExtraTurnUsed = false;
    return { extraTurnGranted: false };
  }

  // Handle Ghost exit and round turn-end rules
  public static onTurnEnd(
    state: SimulationState,
    player: EnginePlayer,
    events: DomainEvent[]
  ): { extraTurnGranted: boolean; pendingInteraction?: boolean } {
    if (player.isGhost) {
      DeckManager.discardCardsWithRule(state, player.handCards, "EVENT_CLEANUP");
      player.handCards = [];

      DeckManager.discardCardsWithRule(
        state,
        getAllEquippedCards(player),
        "EVENT_CLEANUP"
      );
      player.equipments = { extras: [] };

      DeckManager.discardCardsWithRule(
        state,
        player.greenCards.map((g) => g.card),
        "EVENT_CLEANUP"
      );
      player.greenCards = [];

      DeckManager.discardCardsWithRule(
        state,
        player.judgements.map((j) => j.card),
        "EVENT_CLEANUP"
      );
      player.judgements = [];

      player.isGhost = false;
      player.isDead = true;
      player.hp = 0;
      state.vendettaExtraTurnUsed = false;

      events.push(
        createDomainEvent("EVENT_GHOST_TOWN_EXIT", {
          playerId: player.id,
          playerName: player.name,
        })
      );

      return { extraTurnGranted: false };
    }

    const rule = EventRuleRegistry.getRule(state.activeEvent?.effectCode);
    if (rule?.onTurnEnd && !player.isDead && !state.vendettaExtraTurnUsed) {
      return rule.onTurnEnd({
        state,
        player,
        events,
        resolveVendetta: () => {
          const check = SkillHooks.executeDrawCheck(
            state,
            player,
            "VENDETTA",
            (card, st) => SkillHooks.getEffectiveSuit(card, st) === "hearts"
          );
          events.push(...check.events);
          if (check.pendingInteraction) {
            return { extraTurnGranted: false, pendingInteraction: true };
          }
          return this.resolveVendettaOutcome(
            state,
            player,
            check.chosenCard,
            check.drawnCards,
            events
          );
        },
      });
    }

    state.vendettaExtraTurnUsed = false;
    return { extraTurnGranted: false };
  }

  // Check event card play restrictions
  public static shouldBlockPlayCard(
    state: SimulationState,
    player: EnginePlayer,
    card: EngineCard
  ): string | null {
    return EventRuleRegistry.canPlayCard(state, player, card);
  }

  // Create Russian Roulette reaction entry
  public static createRussianRouletteReaction(
    state: SimulationState,
    targetPlayerId: string,
    rouletteStartPlayerId?: string
  ): PendingReaction {
    const sourceCard = state.activeEvent
      ? EventEngine.createEventSourceCard(state.activeEvent)
      : EventEngine.createFallbackEventCard(
          "foc_russian_roulette",
          "fistful_of_cards",
          "Russian Roulette"
        );

    return {
      id: `react_roulette_${targetPlayerId}_${crypto.randomUUID()}`,
      type: "EVENT_RUSSIAN_ROULETTE",
      sourcePlayerId: state.sheriffId || "SYSTEM",
      targetPlayerId,
      sourceCard,
      requiredCard: "MISSED",
      requiredCount: 1,
      currentCount: 0,
      canUseBarrel: false,
      canUseJourdonnais: false,
      barrelChecked: false,
      jourdonnaisChecked: false,
      pendingDamage: 2,
      rouletteChainNext: true,
      rouletteStartPlayerId: rouletteStartPlayerId ?? targetPlayerId,
      createdAt: Date.now(),
    };
  }

  // Create Fistful of Cards reactions
  public static createFistfulBangReactions(
    state: SimulationState,
    player: EnginePlayer,
    count: number
  ): PendingReaction[] {
    if (count <= 0) return [];

    const sourceCard = state.activeEvent
      ? EventEngine.createEventSourceCard(state.activeEvent, "BANG!")
      : EventEngine.createFallbackEventCard(
          "foc_fistful_of_cards",
          "fistful_of_cards",
          "BANG!"
        );

    const equipEffective = SkillHooks.isEquipmentEffective(player, player, state);
    const canUseBarrel = equipEffective && hasBarrelCard(player);
    const canUseJourdonnais = SkillHooks.hasInnateBarrel(player, state);

    const reactions: PendingReaction[] = [];
    for (let i = 0; i < count; i++) {
      reactions.push({
        id: `react_foc_${player.id}_${i}_${crypto.randomUUID()}`,
        type: "BANG_DEFENSE",
        sourcePlayerId: "SYSTEM",
        targetPlayerId: player.id,
        sourceCard,
        requiredCard: "MISSED",
        requiredCount: 1,
        currentCount: 0,
        canUseBarrel,
        canUseJourdonnais,
        barrelChecked: false,
        jourdonnaisChecked: false,
        pendingDamage: 1,
        createdAt: Date.now(),
      });
    }

    return reactions;
  }

  private static applyEntryEffect(
    state: SimulationState,
    eventCard: EngineEventCard,
    events: DomainEvent[]
  ): void {
    const rule = EventRuleRegistry.getRule(eventCard.effectCode);
    if (!rule?.onRevealEntry) return;

    const ctx: EventRevealContext = {
      state,
      eventCard,
      events,
      emitDirectionChanged: (direction) => {
        state.direction = direction;
        events.push(
          createDomainEvent("EVENT_DIRECTION_CHANGED", {
            direction,
            eventId: eventCard.id,
          })
        );
      },
      healLowestHpPlayers: () => {
        const originId = state.sheriffId || state.turnPlayerId;
        const alive = SeatManager.getClockwisePlayers(state, originId, true).filter(
          (p) => !p.isDead && !p.isGhost && p.hp > 0
        );
        if (alive.length === 0) return;

        const minHp = Math.min(...alive.map((p) => p.hp));
        const affectedPlayers: Array<{
          playerId: string;
          playerName: string;
          healedAmount: number;
          currentHp: number;
        }> = [];

        for (const player of alive) {
          if (player.hp === minHp) {
            const prevHp = player.hp;
            player.hp = Math.min(player.hp + 1, player.maxHp);
            affectedPlayers.push({
              playerId: player.id,
              playerName: player.name,
              healedAmount: player.hp - prevHp,
              currentHp: player.hp,
            });
          }
        }

        events.push(
          createDomainEvent("EVENT_THE_DOCTOR_HEAL", {
            minHp,
            affectedPlayers,
          })
        );
      },
      queueDaltonsDiscards: () => {
        const originId = state.sheriffId || state.turnPlayerId;
        const ordered = SeatManager.getClockwisePlayers(
          state,
          originId,
          true
        ).filter((p) => !p.isDead && !p.isGhost);
        const sourceCard = EventEngine.createEventSourceCard(eventCard);

        for (const player of ordered) {
          if (hasBlueCardInPlay(player)) {
            state.pendingReactions.push({
              id: `react_daltons_${player.id}_${crypto.randomUUID()}`,
              type: "EVENT_DALTONS_DISCARD",
              sourcePlayerId: state.sheriffId || "SYSTEM",
              targetPlayerId: player.id,
              sourceCard,
              requiredCard: "BLUE_EQUIP",
              requiredCount: 1,
              currentCount: 0,
              canUseBarrel: false,
              canUseJourdonnais: false,
              barrelChecked: false,
              jourdonnaisChecked: false,
              createdAt: Date.now(),
            });
          }
        }
      },
      queueRussianRoulette: () => {
        const originId = state.sheriffId || state.turnPlayerId;
        const ordered = SeatManager.getClockwisePlayers(
          state,
          originId,
          true
        ).filter((p) => !p.isDead && !p.isGhost);

        if (ordered.length > 0) {
          state.pendingReactions.push(
            EventEngine.createRussianRouletteReaction(
              state,
              ordered[0].id,
              ordered[0].id
            )
          );
        }
      },
    };

    rule.onRevealEntry(ctx);
  }

  private static createEventSourceCard(
    eventCard: EngineEventCard,
    nameOverride?: string
  ): EngineCard {
    return {
      id: eventCard.id,
      seq: 0,
      templateId: eventCard.id,
      pack: eventCard.pack,
      name: nameOverride ?? eventCard.name,
      border: "brown",
      category: "event",
      rank: "A",
      suit: "clubs",
      desc: eventCard.desc,
      image: eventCard.image,
    };
  }

  private static createFallbackEventCard(
    id: string,
    pack: string,
    name: string
  ): EngineCard {
    return {
      id,
      seq: 0,
      templateId: id,
      pack,
      name,
      border: "brown",
      category: "event",
      rank: "A",
      suit: "clubs",
      desc: "",
    };
  }

  private static shuffleEvents(cards: EngineEventCard[]): EngineEventCard[] {
    const list = [...cards];
    for (let i = list.length - 1; i > 0; i--) {
      const j = crypto.randomInt(0, i + 1);
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }
}
