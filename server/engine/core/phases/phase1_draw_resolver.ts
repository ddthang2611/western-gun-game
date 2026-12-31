import { EnginePlayer, SimulationState } from "../../types/state";
import { EngineCard } from "../../types/cards";
import { CommandResult, DomainEvent, PlayerCommand } from "../../types/actions";
import { DeckManager } from "../deck/deck_manager";
import { SeatManager } from "../board/seat_manager";
import { EventRuleRegistry } from "../../rules/events/event_rule_registry";
import { SkillHooks } from "../../rules/interact/skill_hooks";
import { AtomicEffects } from "../../rules/interact/primitives/atomic_effects";
import { ArenaChainManager } from "../arena/arena_chain_manager";
import {
  drawMultipleTracked,
  drawSingleTracked,
  emitPhase1CardsDrawn,
  executeSpecialPhase1CountDraw,
  finalizePhase1,
  findCardInPlayArea,
  hasCardInPlay,
  pushPhase1DrawEvent,
  startKitCarlsonPick,
} from "./phase1_draw_helpers";

export type Phase1ChoiceHandler = (
  state: SimulationState,
  player: EnginePlayer,
  command: PlayerCommand,
  events: DomainEvent[]
) => CommandResult | null;

const CUSTOM_PHASE1_HANDLERS = new Map<string, Phase1ChoiceHandler>();

export class Phase1DrawResolver {
  // Register custom Phase 1 mode handler
  public static registerChoiceHandler(
    mode: string,
    handler: Phase1ChoiceHandler
  ): void {
    CUSTOM_PHASE1_HANDLERS.set(mode, handler);
  }

  // Execute Phase 1 draw logic
  public static executePhase1(
    state: SimulationState,
    player: EnginePlayer,
    events: DomainEvent[]
  ): void {
    state.currentPhase = 1;
    const ctx = EventRuleRegistry.buildDrawContext(state, player);

    if (ctx.overrideMode === "GHOST_TOWN") {
      const ghostRes = drawMultipleTracked(state, player, 3, events);
      const drawn = ghostRes.cards;
      const extraCards: EngineCard[] = [];
      let extraDeckCount = 0;
      for (let i = 0; i < ctx.postDrawBonus; i++) {
        const extra = drawSingleTracked(state, player, events);
        if (extra.card) {
          extraCards.push(extra.card);
          if (extra.fromDeck) extraDeckCount += 1;
          events.push({
            type: "EVENT_TRAIN_ARRIVAL_DRAW",
            payload: { playerId: player.id, playerName: player.name, drawnCount: 1 },
            timestamp: Date.now(),
          });
        }
      }
      pushPhase1DrawEvent(player, drawn, events, ghostRes.deckCount);
      if (extraCards.length > 0) {
        emitPhase1CardsDrawn(player, extraCards, events, extraDeckCount);
      }
      state.pendingPhase1Choice = null;
      state.currentPhase = 2;
      events.push({
        type: "PHASE_CHANGED",
        payload: { phase: 2 },
        timestamp: Date.now(),
      });
      return;
    }

    if (ctx.overrideMode === "PEYOTE_GUESS") {
      state.pendingPhase1Choice = {
        playerId: player.id,
        mode: "PEYOTE_GUESS",
        options: ["RED", "BLACK"],
        drawnSoFar: [],
      };
      events.push({
        type: "PHASE_CHANGED",
        payload: { phase: 1, mode: "PEYOTE_GUESS" },
        timestamp: Date.now(),
      });
      return;
    }

    const hasKit = SkillHooks.hasSkill(player, "Kit Carlson", state);
    const hasBill = SkillHooks.hasSkill(player, "Bill Noface", state);
    const hasPat = SkillHooks.hasSkill(player, "Pat Brennan", state);
    const hasPixie = SkillHooks.hasSkill(player, "Pixie Pete", state);
    const canPatSteal =
      hasPat &&
      SeatManager.getAlivePlayers(state, false).some(
        (p) => p.id !== player.id && !p.isGhost && hasCardInPlay(p)
      );

    const exclusiveOptions: string[] = [];
    if (hasKit) exclusiveOptions.push("KIT_CARLSON");
    if (hasBill) exclusiveOptions.push("BILL_NOFACE");
    if (hasPixie) exclusiveOptions.push("PIXIE_PETE");
    if (canPatSteal) exclusiveOptions.push("PAT_BRENNAN_STEAL");

    const hasHardLiquor = ctx.allowHardLiquorHeal && player.hp < player.maxHp;
    const hasPedro =
      SkillHooks.hasSkill(player, "Pedro Ramirez", state) &&
      state.discardPile.length > 0 &&
      ctx.allowPedroDiscardDraw &&
      exclusiveOptions.length === 0;
    const hasJesse =
      SkillHooks.hasSkill(player, "Jesse Jones", state) &&
      SeatManager.getAlivePlayers(state, false).some(
        (p) => p.id !== player.id && !p.isGhost && p.handCards.length > 0
      );

    const options: string[] = [];

    if (exclusiveOptions.length >= 2) {
      options.push(...exclusiveOptions);
      if (hasJesse) options.push("JESSE_STEAL_AND_DECK");
      if (hasHardLiquor) options.push("SKIP_DRAW_HEAL");
    } else if (canPatSteal) {
      options.push("PAT_BRENNAN_STEAL");
      if (hasJesse) options.push("JESSE_STEAL_AND_DECK");
      options.push("NORMAL_DRAW");
      if (hasHardLiquor) options.push("SKIP_DRAW_HEAL");
    } else if (exclusiveOptions.length === 1) {
      if (hasHardLiquor || hasJesse) {
        options.push(exclusiveOptions[0]);
        if (hasJesse) options.push("JESSE_STEAL_AND_DECK");
        if (hasHardLiquor) options.push("SKIP_DRAW_HEAL");
      } else {
        if (hasKit) {
          startKitCarlsonPick(state, player, events);
          return;
        }
        if (hasBill) {
          const wounds = Math.max(0, player.maxHp - player.hp);
          const count = Math.max(1, 1 + wounds + ctx.drawDelta);
          executeSpecialPhase1CountDraw(
            state,
            player,
            "Bill Noface",
            count,
            wounds,
            events
          );
          return;
        }
        if (hasPixie) {
          const count = Math.max(1, 3 + ctx.drawDelta);
          executeSpecialPhase1CountDraw(
            state,
            player,
            "Pixie Pete",
            count,
            0,
            events
          );
          return;
        }
      }
    } else {
      if (hasPedro) options.push("PEDRO_DISCARD_AND_DECK");
      if (hasJesse) options.push("JESSE_STEAL_AND_DECK");
      if (hasHardLiquor) options.push("SKIP_DRAW_HEAL");
      if (options.length > 0) {
        options.push("NORMAL_DECK");
      }
    }

    if (options.length > 0) {
      state.pendingPhase1Choice = {
        playerId: player.id,
        mode: "CHOOSE_DRAW_OPTION",
        options,
      };
      events.push({
        type: "PHASE_CHANGED",
        payload: { phase: 1, mode: "CHOOSE_DRAW_OPTION", options },
        timestamp: Date.now(),
      });
      return;
    }

    const drawCount = Math.max(1, 2 + ctx.drawDelta);
    const drawRes = drawMultipleTracked(state, player, drawCount, events);
    finalizePhase1(state, player, drawRes.cards, events, {
      deckDrawnCount: drawRes.deckCount,
    });
  }

  // Resolve interactive Phase 1 choice
  public static resolvePhase1Choice(
    state: SimulationState,
    command: PlayerCommand,
    events: DomainEvent[]
  ): CommandResult {
    const choiceState = state.pendingPhase1Choice;
    if (!choiceState) {
      return { success: false, message: "No pending Phase 1 choice." };
    }
    if (choiceState.playerId !== command.playerId) {
      return { success: false, message: "Phase 1 choice belongs to another player." };
    }

    const player = state.players.get(command.playerId);
    if (!player || player.isDead) {
      return { success: false, message: "Player not found or eliminated." };
    }

    const customHandler = CUSTOM_PHASE1_HANDLERS.get(choiceState.mode);
    if (customHandler) {
      const customRes = customHandler(state, player, command, events);
      if (customRes) return customRes;
    }

    const ctx = EventRuleRegistry.buildDrawContext(state, player);
    const keepCount = Math.max(1, 2 + ctx.drawDelta);

    if (choiceState.mode === "PEYOTE_GUESS") {
      const guess = String(
        command.payload?.choice ?? command.payload?.guess ?? ""
      ).toUpperCase();
      if (guess !== "RED" && guess !== "BLACK") {
        return { success: false, message: "Peyote guess must be RED or BLACK." };
      }

      const { cards, events: drawEvents } = DeckManager.drawCards(state, 1);
      events.push(...drawEvents);
      const drawnSoFar = [...(choiceState.drawnSoFar || [])];

      if (cards.length === 0) {
        state.pendingPhase1Choice = null;
        finalizePhase1(state, player, drawnSoFar, events, {
          skipBlackJack: true,
          deckDrawnCount: 0,
          secondCardFromDeck: false,
        });
        return { success: true, events };
      }

      const card = cards[0];
      const suit = SkillHooks.getEffectiveSuit(card, state);
      const isRed = suit === "hearts" || suit === "diamonds";
      const matched = (guess === "RED" && isRed) || (guess === "BLACK" && !isRed);

      ArenaChainManager.appendBatch(state, [
        {
          kind: "CHECK_RESULT",
          card,
          actorPlayerId: player.id,
          actorPlayerName: player.name,
          originZone: "DECK",
          destinationZone: matched ? "HAND" : "DISCARD",
          destinationPlayerId: matched ? player.id : undefined,
          actionLabel: `Peyote ${guess} (${matched ? "CORRECT" : "WRONG"})`,
          outcome: matched ? "CORRECT" : "WRONG",
        },
      ]);

      events.push({
        type: "EVENT_PEYOTE_GUESS",
        payload: {
          playerId: player.id,
          playerName: player.name,
          choice: guess,
          card,
          effectiveSuit: suit,
          matched,
        },
        timestamp: Date.now(),
      });

      if (matched) {
        player.handCards.push(card);
        drawnSoFar.push(card);
        choiceState.drawnSoFar = drawnSoFar;
        return { success: true, events };
      }

      AtomicEffects.discardCard(state, card, undefined, "PEYOTE_WRONG");

      state.pendingPhase1Choice = null;
      finalizePhase1(state, player, drawnSoFar, events, {
        skipBlackJack: true,
        deckDrawnCount: 0,
        secondCardFromDeck: false,
      });
      return { success: true, events };
    }

    if (choiceState.mode === "KIT_CARLSON_PICK") {
      const previewCards = choiceState.previewCards || [];
      const neededCount = Math.min(keepCount, previewCards.length);
      const rawIds: unknown =
        command.payload?.cardIds ??
        command.discardCardIds ??
        (command.cardId ? [command.cardId] : []);

      if (!Array.isArray(rawIds) || rawIds.length !== neededCount) {
        return {
          success: false,
          message: `Must choose exactly ${neededCount} card(s) for Kit Carlson.`,
        };
      }

      const pickedIds = rawIds.map(String);
      if (new Set(pickedIds).size !== neededCount) {
        return { success: false, message: "Selected card IDs must be distinct." };
      }

      const pickedSet = new Set(pickedIds);
      const pickedCards = previewCards.filter((c) => pickedSet.has(c.id));
      if (pickedCards.length !== neededCount) {
        return {
          success: false,
          message: "Selected cards not found in Kit Carlson preview.",
        };
      }

      const remainingCards = previewCards.filter((c) => !pickedSet.has(c.id));
      player.handCards.push(...pickedCards);
      for (const rem of remainingCards) {
        DeckManager.placeOnTopOfDeck(state, rem);
      }

      state.pendingPhase1Choice = null;
      events.push({
        type: "KIT_CARLSON_PICKED",
        payload: {
          playerId: player.id,
          playerName: player.name,
          pickedCount: pickedCards.length,
        },
        timestamp: Date.now(),
      });

      const kitDeckCount = Math.min(
        pickedCards.length,
        choiceState.remainingBaseDraws ?? pickedCards.length
      );
      finalizePhase1(state, player, pickedCards, events, {
        deckDrawnCount: kitDeckCount,
      });
      return { success: true, events };
    }

    if (choiceState.mode === "CHOOSE_DRAW_OPTION") {
      const rawOption = String(
        command.payload?.choice ?? command.payload?.option ?? ""
      );
      const option =
        rawOption === "PAT_BRENNAN" &&
        choiceState.options.includes("PAT_BRENNAN_STEAL")
          ? "PAT_BRENNAN_STEAL"
          : (rawOption === "NORMAL_DRAW" || rawOption === "NORMAL_DECK") &&
            !choiceState.options.includes(rawOption)
          ? choiceState.options.find(
              (o) => o === "NORMAL_DRAW" || o === "NORMAL_DECK"
            ) || rawOption
          : rawOption;

      if (!choiceState.options.includes(option)) {
        return { success: false, message: `Invalid draw option: ${rawOption}` };
      }

      if (option === "SKIP_DRAW_HEAL") {
        if (!ctx.allowHardLiquorHeal || player.hp >= player.maxHp) {
          return { success: false, message: "Cannot use Hard Liquor heal right now." };
        }
        player.hp = Math.min(player.maxHp, player.hp + 1);
        state.pendingPhase1Choice = null;
        state.currentPhase = 2;
        events.push({
          type: "EVENT_HARD_LIQUOR_HEAL",
          payload: {
            playerId: player.id,
            playerName: player.name,
            currentHp: player.hp,
            maxHp: player.maxHp,
          },
          timestamp: Date.now(),
        });
        events.push({
          type: "PHASE_CHANGED",
          payload: { phase: 2 },
          timestamp: Date.now(),
        });
        return { success: true, events };
      }

      if (option === "KIT_CARLSON") {
        startKitCarlsonPick(state, player, events);
        return { success: true, events };
      }

      if (option === "BILL_NOFACE") {
        state.pendingPhase1Choice = null;
        const wounds = Math.max(0, player.maxHp - player.hp);
        const count = Math.max(1, 1 + wounds + ctx.drawDelta);
        executeSpecialPhase1CountDraw(
          state,
          player,
          "Bill Noface",
          count,
          wounds,
          events
        );
        return { success: true, events };
      }

      if (option === "PIXIE_PETE") {
        state.pendingPhase1Choice = null;
        const count = Math.max(1, 3 + ctx.drawDelta);
        executeSpecialPhase1CountDraw(
          state,
          player,
          "Pixie Pete",
          count,
          0,
          events
        );
        return { success: true, events };
      }

      if (option === "PEDRO_DISCARD_AND_DECK") {
        const topDiscard = DeckManager.drawTopDiscard(state);
        if (!topDiscard) {
          return { success: false, message: "Discard pile is empty." };
        }
        player.handCards.push(topDiscard);
        events.push({
          type: "PEDRO_RAMIREZ_DRAW",
          payload: {
            playerId: player.id,
            playerName: player.name,
            card: topDiscard,
          },
          timestamp: Date.now(),
        });

        const drawn: EngineCard[] = [topDiscard];
        const remainingDraws = Math.max(0, keepCount - 1);
        let secondFromDeck = false;
        let extraDeckCount = 0;
        for (let i = 0; i < remainingDraws; i++) {
          const second = drawSingleTracked(state, player, events);
          if (second.card) {
            drawn.push(second.card);
            if (second.fromDeck) {
              extraDeckCount += 1;
              if (i === 0) secondFromDeck = true;
            }
          }
        }

        state.pendingPhase1Choice = null;
        finalizePhase1(state, player, drawn, events, {
          deckDrawnCount: extraDeckCount,
          secondCardFromDeck: secondFromDeck,
        });
        return { success: true, events };
      }

      if (option === "JESSE_STEAL_AND_DECK") {
        const payloadTargetId =
          typeof command.payload?.targetPlayerId === "string"
            ? command.payload.targetPlayerId
            : undefined;
        const targetId = command.targetPlayerId ?? payloadTargetId;
        const target = targetId ? state.players.get(targetId) : undefined;
        if (
          !target ||
          target.id === player.id ||
          target.isDead ||
          target.isGhost ||
          target.handCards.length === 0
        ) {
          return {
            success: false,
            message: "Target player must be alive and have cards in hand.",
          };
        }

        const beforeLen = player.handCards.length;
        const ok = AtomicEffects.stealCard(
          state,
          player,
          target,
          "HAND",
          undefined,
          events
        );
        if (!ok) {
          return { success: false, message: "Failed to steal card from target hand." };
        }

        const drawn: EngineCard[] = [];
        if (player.handCards.length > beforeLen) {
          drawn.push(player.handCards[player.handCards.length - 1]);
        }

        events.push({
          type: "JESSE_JONES_STEAL",
          payload: {
            playerId: player.id,
            playerName: player.name,
            targetPlayerId: target.id,
            targetPlayerName: target.name,
          },
          timestamp: Date.now(),
        });

        const remainingDraws = Math.max(0, keepCount - 1);
        let secondFromDeck = false;
        let extraDeckCount = 0;
        for (let i = 0; i < remainingDraws; i++) {
          const extra = drawSingleTracked(state, player, events);
          if (extra.card) {
            drawn.push(extra.card);
            if (extra.fromDeck) {
              extraDeckCount += 1;
              if (i === 0) secondFromDeck = true;
            }
          }
        }

        state.pendingPhase1Choice = null;
        finalizePhase1(state, player, drawn, events, {
          deckDrawnCount: extraDeckCount,
          secondCardFromDeck: secondFromDeck,
        });
        return { success: true, events };
      }

      if (option === "PAT_BRENNAN_STEAL") {
        const payloadTargetId =
          typeof command.payload?.targetPlayerId === "string"
            ? command.payload.targetPlayerId
            : undefined;
        const targetId = command.targetPlayerId ?? payloadTargetId;
        const target = targetId ? state.players.get(targetId) : undefined;
        if (!target || target.isDead || target.isGhost) {
          return { success: false, message: "Invalid target player for Pat Brennan." };
        }

        const payloadTargetCardId =
          typeof command.payload?.targetCardId === "string"
            ? command.payload.targetCardId
            : undefined;
        const cardId = command.targetCardId ?? command.cardId ?? payloadTargetCardId;
        if (!cardId) {
          return { success: false, message: "Target card ID in play is required." };
        }
        let area = (command.targetArea ?? command.payload?.targetArea) as
          | "HAND"
          | "EQUIPMENT"
          | "GREEN"
          | "JUDGEMENT"
          | undefined;

        if (area === "HAND") {
          return { success: false, message: "Pat Brennan can only steal cards in play." };
        }
        if (!area) {
          area = findCardInPlayArea(target, cardId);
        }
        if (!area) {
          return { success: false, message: "Target card area in play is required." };
        }

        const beforeLen = player.handCards.length;
        const ok = AtomicEffects.stealCard(
          state,
          player,
          target,
          area,
          cardId,
          events
        );
        if (!ok) {
          return { success: false, message: "Target card in play was not found." };
        }

        const drawn: EngineCard[] = [];
        if (player.handCards.length > beforeLen) {
          drawn.push(player.handCards[player.handCards.length - 1]);
        }

        events.push({
          type: "PAT_BRENNAN_STEAL",
          payload: {
            playerId: player.id,
            playerName: player.name,
            targetPlayerId: target.id,
            targetPlayerName: target.name,
            targetArea: area,
            card: drawn[0],
            cardName: drawn[0]?.name,
          },
          timestamp: Date.now(),
        });

        state.pendingPhase1Choice = null;
        finalizePhase1(state, player, drawn, events, {
          deckDrawnCount: 0,
          secondCardFromDeck: false,
        });
        return { success: true, events };
      }

      if (option === "NORMAL_DECK" || option === "NORMAL_DRAW") {
        state.pendingPhase1Choice = null;
        const drawRes = drawMultipleTracked(state, player, keepCount, events);
        finalizePhase1(state, player, drawRes.cards, events, {
          deckDrawnCount: drawRes.deckCount,
        });
        return { success: true, events };
      }
    }

    if (choiceState.mode === "RANCH_EXCHANGE") {
      const isSkip =
        command.payload?.skip === true ||
        String(command.payload?.choice ?? "").toUpperCase() === "SKIP";
      const payloadDiscardIds = Array.isArray(command.payload?.discardCardIds)
        ? command.payload.discardCardIds.map(String)
        : [];
      const discardIds: string[] = isSkip
        ? []
        : Array.isArray(command.discardCardIds)
        ? command.discardCardIds
        : payloadDiscardIds;

      if (new Set(discardIds).size !== discardIds.length) {
        return { success: false, message: "Duplicate card IDs in Ranch exchange." };
      }

      const idSet = new Set(discardIds);
      const matched = player.handCards.filter((c) => idSet.has(c.id));
      if (matched.length !== discardIds.length) {
        return { success: false, message: "One or more selected cards not in hand." };
      }

      let drawnCount = 0;
      if (matched.length > 0) {
        player.handCards = player.handCards.filter((c) => !idSet.has(c.id));
        const ranchDest =
          EventRuleRegistry.resolveDiscardDestination(state, "RANCH_EXCHANGE") === "DECK_TOP"
            ? "DECK"
            : "DISCARD";
        for (const card of matched) {
          AtomicEffects.discardCard(state, card, undefined, "RANCH_EXCHANGE");
        }
        ArenaChainManager.appendBatch(
          state,
          matched.map((card) => ({
            kind: "DISCARD_CARD" as const,
            card,
            actorPlayerId: player.id,
            actorPlayerName: player.name,
            originZone: "HAND" as const,
            destinationZone: ranchDest,
            actionLabel: "Ranch Discard",
          }))
        );
        const ranchDraw = AtomicEffects.drawCards(state, matched.length);
        events.push(...ranchDraw.events);
        player.handCards.push(...ranchDraw.cards);
        drawnCount = ranchDraw.cards.length;
        if (player.handCards.length === 0) {
          SkillHooks.checkSuzyLafayette(state, player, events);
        }
      }

      events.push({
        type: "EVENT_RANCH_EXCHANGE",
        payload: {
          playerId: player.id,
          playerName: player.name,
          discardedCount: matched.length,
          drawnCount,
        },
        timestamp: Date.now(),
      });

      state.pendingPhase1Choice = null;
      state.currentPhase = 2;
      events.push({
        type: "PHASE_CHANGED",
        payload: { phase: 2 },
        timestamp: Date.now(),
      });
      return { success: true, events };
    }

    return { success: false, message: "Unsupported Phase 1 choice mode." };
  }
}
