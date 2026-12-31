import { SimulationState, EnginePlayer } from "../../types/state";
import { EngineCard } from "../../types/cards";
import { DomainEvent } from "../../types/actions";
import { DeckManager } from "../deck/deck_manager";
import { SeatManager } from "../board/seat_manager";
import { SkillHooks } from "../../rules/interact/skill_hooks";
import { VultureSamDualScavenge } from "../../rules/interact/special/vulture_sam_dual_scavenge";
import { WinConditionEvaluator } from "./win_condition";
import { getAllEquippedCards } from "../utils/inventory";

export class EliminationHandler {

  // Discard cards via manager or state
  private static discardCards(
    state: SimulationState,
    cards: EngineCard[],
    deckManager?: DeckManager
  ): void {
    if (cards.length === 0) return;
    DeckManager.discardCardsRespectingMine(state, cards, deckManager);
  }

  // Draw cards via manager or state
  private static drawCards(
    state: SimulationState,
    count: number,
    deckManager?: DeckManager
  ): { cards: EngineCard[]; events: DomainEvent[] } {
    if (deckManager) {
      return deckManager.draw(count);
    }
    return DeckManager.drawCards(state, count);
  }

  // Resolve player elimination and side effects
  public static handleElimination(
    state: SimulationState,
    deadPlayer: EnginePlayer,
    killerPlayer: EnginePlayer | undefined,
    deckManager?: DeckManager
  ): { events: DomainEvent[]; gameOver: boolean } {
    const wasGhost = Boolean(deadPlayer.isGhost);
    deadPlayer.isDead = true;
    deadPlayer.isGhost = false;
    deadPlayer.hp = 0;

    const events: DomainEvent[] = [];

    // Collect hand and table cards
    const victimHandCards: EngineCard[] = [...deadPlayer.handCards];
    const victimTableCards = VultureSamDualScavenge.collectTableCards(deadPlayer);

    deadPlayer.handCards = [];
    deadPlayer.equipments = { extras: [] };
    deadPlayer.greenCards = [];
    deadPlayer.judgements = [];

    // Ghost discards hand, Vulture Sam takes table
    if (wasGhost) {
      if (victimHandCards.length > 0) {
        DeckManager.discardCardsWithRule(
          state,
          victimHandCards,
          "EVENT_CLEANUP",
          deckManager
        );
      }
      VultureSamDualScavenge.distribute(
        state,
        deadPlayer,
        [],
        victimTableCards,
        events,
        { discardReason: "EVENT_CLEANUP", deckManager }
      );
      events.push({
        type: "GHOST_LEFT_PLAY",
        payload: {
          playerId: deadPlayer.id,
          playerName: deadPlayer.name,
          discardedCount: victimHandCards.length + victimTableCards.length,
        },
        timestamp: Date.now(),
      });
      return { events, gameOver: false };
    }

    if (!state.firstEliminatedPlayerId) {
      state.firstEliminatedPlayerId = deadPlayer.id;
    }

    events.push({
      type: "PLAYER_ELIMINATED",
      payload: {
        playerId: deadPlayer.id,
        playerName: deadPlayer.name,
        revealedRole: deadPlayer.role,
        killerId: killerPlayer?.id,
        killerName: killerPlayer?.name,
      },
      timestamp: Date.now(),
    });

    // Vulture Sam scavenges victim cards
    const originId = state.turnPlayerId || deadPlayer.id;
    const aliveOrder = SeatManager.getClockwisePlayers(state, originId, true).filter(
      (p) => !p.isDead && p.id !== deadPlayer.id
    );
    const willTriggerGameOver = WinConditionEvaluator.evaluate(state, {
      killerId: killerPlayer?.id,
      victimRole: deadPlayer.role,
    }).gameOver;
    const isSheriffDeputyKill = Boolean(
      killerPlayer &&
        !killerPlayer.isDead &&
        killerPlayer.isSheriff &&
        deadPlayer.role === "deputy"
    );
    const scavengeRes = VultureSamDualScavenge.distribute(
      state,
      deadPlayer,
      victimHandCards,
      victimTableCards,
      events,
      {
        deckManager,
        deferredSheriffKillerId: isSheriffDeputyKill ? killerPlayer?.id : undefined,
        skipInteractiveIfGameOver: willTriggerGameOver,
      }
    );

    // Outlaw bounty for killer
    if (killerPlayer && !killerPlayer.isDead && deadPlayer.role === "outlaw") {
      const { cards: rewardCards, events: rewardEvents } = this.drawCards(state, 3, deckManager);
      killerPlayer.handCards.push(...rewardCards);
      events.push(...rewardEvents);

      events.push({
        type: "OUTLAW_BOUNTY_REWARD",
        payload: {
          killerId: killerPlayer.id,
          killerName: killerPlayer.name,
          rewardCount: rewardCards.length,
        },
        timestamp: Date.now(),
      });
    }

    // Greg Digger and Herb Hunter reactions
    for (const player of aliveOrder) {
      if (player.isDead || player.id === deadPlayer.id) continue;

      if (!player.isGhost && SkillHooks.hasSkill(player, "Greg Digger", state)) {
        const heal = Math.min(2, player.maxHp - player.hp);
        if (heal > 0) {
          player.hp += heal;
          events.push({
            type: "GREG_DIGGER_HEALED",
            payload: {
              playerId: player.id,
              playerName: player.name,
              healedAmount: heal,
              currentHp: player.hp,
            },
            timestamp: Date.now(),
          });
        }
      }

      if (!player.isGhost && SkillHooks.hasSkill(player, "Herb Hunter", state)) {
        const { cards, events: drawEvents } = this.drawCards(state, 2, deckManager);
        player.handCards.push(...cards);
        events.push(...drawEvents);
        if (cards.length > 0) {
          events.push({
            type: "HERB_HUNTER_DRAW",
            payload: {
              playerId: player.id,
              playerName: player.name,
              drawnCount: cards.length,
            },
            timestamp: Date.now(),
          });
        }
      }
    }

    // Sheriff penalty after elimination draws
    if (
      !scavengeRes.deferredSheriffPenaltyHandled &&
      isSheriffDeputyKill &&
      killerPlayer
    ) {
      const sheriffLoss: EngineCard[] = [
        ...killerPlayer.handCards,
        ...getAllEquippedCards(killerPlayer),
        ...killerPlayer.greenCards.map((g) => g.card),
      ];

      killerPlayer.handCards = [];
      killerPlayer.equipments = { extras: [] };
      killerPlayer.greenCards = [];
      killerPlayer.forcedPlayCardId = null;
      this.discardCards(state, sheriffLoss, deckManager);

      events.push({
        type: "SHERIFF_PENALTY_DISCARD",
        payload: {
          sheriffId: killerPlayer.id,
          sheriffName: killerPlayer.name,
          cardsLostCount: sheriffLoss.length,
        },
        timestamp: Date.now(),
      });
      SkillHooks.checkSuzyLafayette(state, killerPlayer, events);
    }

    // Evaluate win condition
    const winCheck = WinConditionEvaluator.evaluate(state, {
      killerId: killerPlayer?.id,
      victimRole: deadPlayer.role,
    });
    if (winCheck.gameOver) {
      state.gameOver = {
        winner: winCheck.winner,
        message: winCheck.message || "",
        outcomeCode: winCheck.outcomeCode,
        outcomeParams: winCheck.outcomeParams,
      };
      events.push({
        type: "GAME_OVER",
        payload: {
          winner: winCheck.winner,
          message: winCheck.message,
          outcomeCode: winCheck.outcomeCode,
          outcomeParams: winCheck.outcomeParams,
        },
        timestamp: Date.now(),
      });
      return { events, gameOver: true };
    }

    return { events, gameOver: false };
  }
}
