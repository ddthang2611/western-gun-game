import { EnginePlayer, SimulationState } from "../../types/state";
import { EngineCard } from "../../types/cards";
import { DomainEvent } from "../../types/actions";
import { DeckManager } from "../deck/deck_manager";
import { EventRuleRegistry } from "../../rules/events/event_rule_registry";
import { SkillHooks } from "../../rules/interact/skill_hooks";
import { AtomicEffects } from "../../rules/interact/primitives/atomic_effects";
import { ArenaChainManager } from "../arena/arena_chain_manager";
import { getAllEquippedCards } from "../utils/inventory";

// Emit Fog-of-War Phase 1 draw event
export function pushPhase1DrawEvent(
  player: EnginePlayer,
  drawnCards: EngineCard[],
  events: DomainEvent[],
  deckDrawnCount: number = drawnCards.length
): void {
  const safeDeckCount = Math.max(0, Math.min(drawnCards.length, deckDrawnCount));
  events.push({
    type: "PHASE_CHANGED",
    payload: {
      phase: 1,
      playerId: player.id,
      playerName: player.name,
      drawnCount: drawnCards.length,
      deckDrawnCount: safeDeckCount,
      drawnCards,
    },
    visibleTo: [player.id],
    maskedPayload: {
      phase: 1,
      playerId: player.id,
      playerName: player.name,
      drawnCount: drawnCards.length,
      deckDrawnCount: safeDeckCount,
    },
    timestamp: Date.now(),
  });
}

// Draw single card tracking deck origin
export function drawSingleTracked(
  state: SimulationState,
  player: EnginePlayer,
  events: DomainEvent[]
): { card?: EngineCard; fromDeck: boolean } {
  if (
    EventRuleRegistry.drawsFromDiscardPile(state) &&
    state.discardPile.length > 0
  ) {
    const topDiscard = DeckManager.drawTopDiscard(state);
    if (topDiscard) {
      player.handCards.push(topDiscard);
      events.push({
        type: "ABANDONED_MINE_DRAW",
        payload: {
          playerId: player.id,
          playerName: player.name,
          cardId: topDiscard.id,
          card: topDiscard,
        },
        timestamp: Date.now(),
      });
      return { card: topDiscard, fromDeck: false };
    }
  }

  const drawRes = AtomicEffects.drawCards(state, 1);
  events.push(...drawRes.events);
  player.handCards.push(...drawRes.cards);
  return { card: drawRes.cards[0], fromDeck: drawRes.cards.length > 0 };
}

// Draw multiple cards tracking deck origin
export function drawMultipleTracked(
  state: SimulationState,
  player: EnginePlayer,
  count: number,
  events: DomainEvent[]
): { cards: EngineCard[]; deckCount: number } {
  const cards: EngineCard[] = [];
  let deckCount = 0;
  for (let i = 0; i < count; i++) {
    const res = drawSingleTracked(state, player, events);
    if (!res.card) break;
    cards.push(res.card);
    if (res.fromDeck) deckCount += 1;
  }
  return { cards, deckCount };
}

// Emit Fog-of-War CARDS_DRAWN event
export function emitPhase1CardsDrawn(
  player: EnginePlayer,
  cards: EngineCard[],
  events: DomainEvent[],
  deckDrawnCount: number = cards.length
): void {
  if (cards.length === 0) return;
  const safeDeckCount = Math.max(0, Math.min(cards.length, deckDrawnCount));
  events.push({
    type: "CARDS_DRAWN",
    visibleTo: [player.id],
    payload: {
      playerId: player.id,
      playerName: player.name,
      count: cards.length,
      deckDrawnCount: safeDeckCount,
      cards,
    },
    maskedPayload: {
      playerId: player.id,
      playerName: player.name,
      count: cards.length,
      deckDrawnCount: safeDeckCount,
    },
    timestamp: Date.now(),
  });
}

// Check if player has cards in play
export function hasCardInPlay(player: EnginePlayer): boolean {
  return (
    getAllEquippedCards(player).length > 0 ||
    player.greenCards.length > 0 ||
    player.judgements.length > 0
  );
}

// Infer area for card in play
export function findCardInPlayArea(
  target: EnginePlayer,
  cardId: string
): "EQUIPMENT" | "GREEN" | "JUDGEMENT" | undefined {
  if (getAllEquippedCards(target).some((c) => c.id === cardId)) return "EQUIPMENT";
  if (target.greenCards.some((g) => g.id === cardId || g.card.id === cardId)) {
    return "GREEN";
  }
  if (target.judgements.some((j) => j.id === cardId || j.card.id === cardId)) {
    return "JUDGEMENT";
  }
  return undefined;
}

// Finalize Phase 1 post-draw triggers
export function finalizePhase1(
  state: SimulationState,
  player: EnginePlayer,
  drawnCards: EngineCard[],
  events: DomainEvent[],
  options?: {
    skipBlackJack?: boolean;
    ranchDone?: boolean;
    deckDrawnCount?: number;
    secondCardFromDeck?: boolean;
  }
): void {
  const ctx = EventRuleRegistry.buildDrawContext(state, player);
  const allDrawn = [...drawnCards];
  let deckFlightCount = options?.deckDrawnCount ?? drawnCards.length;
  const secondFromDeck =
    options?.secondCardFromDeck ??
    (drawnCards.length >= 2 && deckFlightCount >= 1);
  let secondRevealedInArena = false;

  if (
    !options?.skipBlackJack &&
    !ctx.disableSecondCardTrigger &&
    drawnCards.length >= 2 &&
    SkillHooks.hasSkill(player, "Black Jack", state)
  ) {
    const secondCard = drawnCards[1];
    const effectiveSuit = SkillHooks.getEffectiveSuit(secondCard, state);
    const isRed = effectiveSuit === "hearts" || effectiveSuit === "diamonds";
    let bonusCard: EngineCard | undefined;
    if (isRed) {
      const bonusRes = drawSingleTracked(state, player, events);
      bonusCard = bonusRes.card;
      if (bonusCard) {
        allDrawn.push(bonusCard);
        if (bonusRes.fromDeck) {
          deckFlightCount += 1;
        }
      }
    }

    ArenaChainManager.appendBatch(state, [
      {
        kind: "REVEAL_CARD",
        card: secondCard,
        actorPlayerId: player.id,
        actorPlayerName: player.name,
        originZone: secondFromDeck ? "DECK" : "DISCARD",
        destinationZone: "HAND",
        destinationPlayerId: player.id,
        actionLabel: bonusCard ? "Black Jack (+1 Bonus)" : "Black Jack Reveal",
      },
    ]);
    secondRevealedInArena = true;

    events.push({
      type: "BLACK_JACK_REVEAL",
      payload: {
        playerId: player.id,
        playerName: player.name,
        card: secondCard,
        effectiveSuit,
        bonusDrawn: Boolean(bonusCard),
      },
      timestamp: Date.now(),
    });
  }

  const willRevealLaw = ctx.allowLawOfTheWest && drawnCards.length >= 2;
  if ((secondRevealedInArena || willRevealLaw) && secondFromDeck) {
    deckFlightCount = Math.max(0, deckFlightCount - 1);
  }

  if (allDrawn.length > 0) {
    pushPhase1DrawEvent(player, allDrawn, events, deckFlightCount);
  }

  if (willRevealLaw) {
    const forcedCard = drawnCards[1];
    player.forcedPlayCardId = forcedCard.id;
    if (!secondRevealedInArena) {
      ArenaChainManager.appendBatch(state, [
        {
          kind: "REVEAL_CARD",
          card: forcedCard,
          actorPlayerId: player.id,
          actorPlayerName: player.name,
          originZone: secondFromDeck ? "DECK" : "DISCARD",
          destinationZone: "HAND",
          destinationPlayerId: player.id,
          actionLabel: "Law of the West",
        },
      ]);
    }
    events.push({
      type: "LAW_OF_THE_WEST_REVEAL",
      payload: {
        playerId: player.id,
        playerName: player.name,
        card: forcedCard,
      },
      timestamp: Date.now(),
    });
  }

  const trainBonusCards: EngineCard[] = [];
  let trainDeckCount = 0;
  for (let i = 0; i < ctx.postDrawBonus; i++) {
    const extra = drawSingleTracked(state, player, events);
    if (extra.card) {
      trainBonusCards.push(extra.card);
      if (extra.fromDeck) {
        trainDeckCount += 1;
      }
      events.push({
        type: "EVENT_TRAIN_ARRIVAL_DRAW",
        payload: {
          playerId: player.id,
          playerName: player.name,
          drawnCount: 1,
        },
        timestamp: Date.now(),
      });
    }
  }
  if (trainBonusCards.length > 0) {
    emitPhase1CardsDrawn(player, trainBonusCards, events, trainDeckCount);
  }

  if (
    ctx.allowRanchExchange &&
    !options?.ranchDone &&
    player.handCards.length > 0
  ) {
    state.currentPhase = 1;
    state.pendingPhase1Choice = {
      playerId: player.id,
      mode: "RANCH_EXCHANGE",
      options: ["DISCARD_AND_DRAW", "SKIP"],
      ranchUsed: true,
    };
    events.push({
      type: "PHASE_CHANGED",
      payload: { phase: 1, mode: "RANCH_EXCHANGE" },
      timestamp: Date.now(),
    });
    return;
  }

  state.pendingPhase1Choice = null;
  state.currentPhase = 2;
  events.push({
    type: "PHASE_CHANGED",
    payload: { phase: 2 },
    timestamp: Date.now(),
  });
}

// Execute Bill Noface or Pixie Pete draw
export function executeSpecialPhase1CountDraw(
  state: SimulationState,
  player: EnginePlayer,
  skill: "Bill Noface" | "Pixie Pete",
  count: number,
  wounds: number,
  events: DomainEvent[]
): void {
  const drawRes = drawMultipleTracked(state, player, count, events);
  const drawn = drawRes.cards;
  events.push({
    type: "ACTIVE_SKILL_USED",
    payload: {
      playerId: player.id,
      playerName: player.name,
      skill,
      detail:
        skill === "Bill Noface"
          ? `drew ${drawn.length} card(s) (${wounds} wound(s))`
          : `drew ${drawn.length} card(s)`,
    },
    timestamp: Date.now(),
  });
  finalizePhase1(state, player, drawn, events, {
    deckDrawnCount: drawRes.deckCount,
  });
}

// Open Kit Carlson preview selection
export function startKitCarlsonPick(
  state: SimulationState,
  player: EnginePlayer,
  events: DomainEvent[]
): void {
  const ctx = EventRuleRegistry.buildDrawContext(state, player);
  const keepCount = Math.max(1, 2 + ctx.drawDelta);
  const previewRes = drawMultipleTracked(state, player, 3, events);
  const previewCards = previewRes.cards;

  if (previewCards.length <= keepCount) {
    state.pendingPhase1Choice = null;
    finalizePhase1(state, player, previewCards, events, {
      deckDrawnCount: previewRes.deckCount,
    });
    return;
  }

  if (previewCards.length > 0) {
    player.handCards.splice(
      player.handCards.length - previewCards.length,
      previewCards.length
    );
  }

  state.currentPhase = 1;
  state.pendingPhase1Choice = {
    playerId: player.id,
    mode: "KIT_CARLSON_PICK",
    options: previewCards.map((c) => c.id),
    neededCount: keepCount,
    previewCards,
    remainingBaseDraws: previewRes.deckCount,
  };
  events.push({
    type: "PHASE_CHANGED",
    payload: { phase: 1, mode: "KIT_CARLSON_PICK" },
    timestamp: Date.now(),
  });
}
