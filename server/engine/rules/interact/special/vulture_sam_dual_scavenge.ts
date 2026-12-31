import crypto from "crypto";
import type { DiscardReason, EnginePlayer, SimulationState } from "../../../types/state";
import type { EngineCard } from "../../../types/cards";
import type { CommandResult, DomainEvent, PlayerCommand } from "../../../types/actions";
import type {
  VultureSamBufferCard,
  VultureSamDualScavengeState,
} from "../../../types/interactions";
import { DeckManager } from "../../../core/deck/deck_manager";
import { SeatManager } from "../../../core/board/seat_manager";
import { getAllEquippedCards } from "../../../core/utils/inventory";
import { SkillHooks } from "../skill_hooks";

export interface VultureSamDistributeOptions {
  discardReason?: DiscardReason;
  deckManager?: DeckManager;
  deferredSheriffKillerId?: string;
  skipInteractiveIfGameOver?: boolean;
}

export interface VultureSamDistributeResult {
  pendingInteractive: boolean;
  deferredSheriffPenaltyHandled: boolean;
}

export interface VultureSamDualScavengeSnapshot {
  victimId: string;
  victimName: string;
  currentPickerId: string | null;
  pickerOrder: string[];
  handCount: number;
  tableCards: VultureSamBufferCard[];
  remainingCount: number;
}

// Isolated dual Vulture Sam buffer-zone handler
export class VultureSamDualScavenge {
  // Collect open table cards from victim
  public static collectTableCards(player: EnginePlayer): VultureSamBufferCard[] {
    const tableCards: VultureSamBufferCard[] = [];
    for (const card of getAllEquippedCards(player)) {
      tableCards.push({ area: "EQUIPMENT", card });
    }
    for (const entry of player.greenCards) {
      tableCards.push({ area: "GREEN", card: entry.card });
    }
    for (const entry of player.judgements) {
      tableCards.push({
        area: "JUDGEMENT",
        card: entry.card,
        judgementType: entry.type,
      });
    }
    return tableCards;
  }

  // Distribute victim cards across Vulture Sam owners
  public static distribute(
    state: SimulationState,
    victim: EnginePlayer,
    handCards: EngineCard[],
    tableCards: VultureSamBufferCard[],
    events: DomainEvent[],
    options?: VultureSamDistributeOptions
  ): VultureSamDistributeResult {
    const totalCount = handCards.length + tableCards.length;
    if (totalCount === 0) {
      return { pendingInteractive: false, deferredSheriffPenaltyHandled: false };
    }

    const scavengers = SeatManager.getClockwisePlayers(state, victim.id, false, {
      includeGhosts: false,
    }).filter((p) => SkillHooks.hasSkill(p, "Vulture Sam", state));

    if (scavengers.length === 0) {
      const allCards = [...handCards, ...tableCards.map((entry) => entry.card)];
      this.discardAll(state, allCards, options?.discardReason, options?.deckManager);
      return { pendingInteractive: false, deferredSheriffPenaltyHandled: false };
    }

    if (scavengers.length === 1) {
      const target = scavengers[0];
      const allCards = [...handCards, ...tableCards.map((entry) => entry.card)];
      target.handCards.push(...allCards);
      this.emitScavengedEvent(events, target, victim.id, victim.name, allCards.length);
      return { pendingInteractive: false, deferredSheriffPenaltyHandled: false };
    }

    const canAutoResolve =
      totalCount === 1 ||
      tableCards.length === 0 ||
      Boolean(options?.skipInteractiveIfGameOver);

    if (canAutoResolve) {
      const pickerOrder = scavengers.map((p) => p.id);
      const claimedCounts: Record<string, number> = {};
      this.autoDistributeRemaining(
        state,
        [...handCards],
        [...tableCards],
        pickerOrder,
        0,
        claimedCounts
      );
      this.emitSummaryEvents(state, events, pickerOrder, claimedCounts, victim.id, victim.name);
      return { pendingInteractive: false, deferredSheriffPenaltyHandled: false };
    }

    const splitState: VultureSamDualScavengeState = {
      type: "VULTURE_SAM_DUAL_SCAVENGE",
      victimId: victim.id,
      victimName: victim.name,
      handPool: [...handCards],
      tablePool: [...tableCards],
      pickerOrder: scavengers.map((p) => p.id),
      currentPickerIndex: 0,
      claimedCounts: {},
      deferredSheriffPenalty: options?.deferredSheriffKillerId
        ? { killerId: options.deferredSheriffKillerId }
        : undefined,
    };

    state.activeChain.unshift(splitState);
    return {
      pendingInteractive: true,
      deferredSheriffPenaltyHandled: Boolean(options?.deferredSheriffKillerId),
    };
  }

  // Handle one alternating pick from buffers
  public static handleSelect(
    state: SimulationState,
    player: EnginePlayer,
    command: PlayerCommand,
    deckManager?: DeckManager
  ): CommandResult {
    const head = state.activeChain?.[0];
    if (!head || head.type !== "VULTURE_SAM_DUAL_SCAVENGE") {
      return { success: false, message: "No active Vulture Sam card split." };
    }

    const expectedPickerId = head.pickerOrder[head.currentPickerIndex];
    if (player.id !== expectedPickerId) {
      return { success: false, message: "Not your turn to pick a scavenged card." };
    }

    const events: DomainEvent[] = [];
    const targetArea = command.targetArea;
    let pickedCard: EngineCard | null = null;

    if (targetArea === "HAND") {
      if (head.handPool.length === 0) {
        return { success: false, message: "No hand cards left to pick." };
      }
      const idx = crypto.randomInt(0, head.handPool.length);
      pickedCard = head.handPool.splice(idx, 1)[0] || null;
    } else if (
      targetArea === "EQUIPMENT" ||
      targetArea === "GREEN" ||
      targetArea === "JUDGEMENT"
    ) {
      const targetCardId = command.targetCardId || command.cardId;
      if (!targetCardId) {
        return { success: false, message: "Card ID required to pick a table card." };
      }
      const idx = head.tablePool.findIndex(
        (entry) => entry.area === targetArea && entry.card.id === targetCardId
      );
      if (idx === -1) {
        return { success: false, message: "Selected table card is not available." };
      }
      pickedCard = head.tablePool.splice(idx, 1)[0].card;
    } else {
      return { success: false, message: "Invalid scavenged card zone." };
    }

    if (!pickedCard) {
      return { success: false, message: "Failed to claim selected card." };
    }

    player.handCards.push(pickedCard);
    head.claimedCounts[player.id] = (head.claimedCounts[player.id] || 0) + 1;

    if (head.pickerOrder.length > 0) {
      head.currentPickerIndex = (head.currentPickerIndex + 1) % head.pickerOrder.length;
    }

    const remainingTotal = head.handPool.length + head.tablePool.length;
    if (remainingTotal <= 1 || head.tablePool.length === 0) {
      this.autoDistributeRemaining(
        state,
        head.handPool,
        head.tablePool,
        head.pickerOrder,
        head.currentPickerIndex,
        head.claimedCounts
      );
      this.finishSplit(state, head, events, deckManager);
    }

    return { success: true, events };
  }

  // Prune dead pickers or auto-finish split
  public static pruneOrAutoResolve(
    state: SimulationState,
    head: VultureSamDualScavengeState,
    events?: DomainEvent[]
  ): boolean {
    const aliveOrder = head.pickerOrder.filter((id) => {
      const p = state.players.get(id);
      return Boolean(p && !p.isDead && !p.isGhost);
    });

    if (aliveOrder.length === 0) {
      const leftovers = [
        ...head.handPool.splice(0),
        ...head.tablePool.splice(0).map((entry) => entry.card),
      ];
      if (leftovers.length > 0) {
        DeckManager.discardCardsRespectingMine(state, leftovers);
      }
      if (events) {
        this.emitSummaryEvents(
          state,
          events,
          head.pickerOrder,
          head.claimedCounts,
          head.victimId,
          head.victimName
        );
      }
      state.activeChain.shift();
      return true;
    }

    const currentPickerId = head.pickerOrder[head.currentPickerIndex];
    head.pickerOrder = aliveOrder;
    const nextIdx = aliveOrder.indexOf(currentPickerId);
    head.currentPickerIndex = nextIdx === -1 ? head.currentPickerIndex % aliveOrder.length : nextIdx;

    const remainingTotal = head.handPool.length + head.tablePool.length;
    if (aliveOrder.length <= 1 || remainingTotal <= 1 || head.tablePool.length === 0) {
      this.autoDistributeRemaining(
        state,
        head.handPool,
        head.tablePool,
        head.pickerOrder,
        head.currentPickerIndex,
        head.claimedCounts
      );
      this.finishSplit(state, head, events || []);
      return true;
    }

    return false;
  }

  // Build default fallback command on timeout
  public static buildTimeoutCommand(head: VultureSamDualScavengeState): PlayerCommand | null {
    const pickerId = head.pickerOrder[head.currentPickerIndex];
    if (!pickerId) return null;
    if (head.tablePool.length > 0) {
      const entry = head.tablePool[0];
      return {
        playerId: pickerId,
        type: "SELECT_STOLEN_CARD",
        targetPlayerId: head.victimId,
        targetArea: entry.area,
        targetCardId: entry.card.id,
      };
    }
    if (head.handPool.length > 0) {
      return {
        playerId: pickerId,
        type: "SELECT_STOLEN_CARD",
        targetPlayerId: head.victimId,
        targetArea: "HAND",
      };
    }
    return null;
  }

  // Project Fog-of-War safe buffer snapshot
  public static projectSnapshot(
    head: VultureSamDualScavengeState
  ): VultureSamDualScavengeSnapshot {
    return {
      victimId: head.victimId,
      victimName: head.victimName,
      currentPickerId: head.pickerOrder[head.currentPickerIndex] || null,
      pickerOrder: [...head.pickerOrder],
      handCount: head.handPool.length,
      tableCards: head.tablePool.map((entry) => ({
        area: entry.area,
        card: { ...entry.card },
        judgementType: entry.judgementType,
      })),
      remainingCount: head.handPool.length + head.tablePool.length,
    };
  }

  private static autoDistributeRemaining(
    state: SimulationState,
    handPool: EngineCard[],
    tablePool: VultureSamBufferCard[],
    pickerOrder: string[],
    startIndex: number,
    claimedCounts: Record<string, number>
  ): void {
    if (pickerOrder.length === 0) return;
    let idx = startIndex % pickerOrder.length;

    while (handPool.length > 0) {
      const pickIdx = crypto.randomInt(0, handPool.length);
      const card = handPool.splice(pickIdx, 1)[0];
      const pickerId = pickerOrder[idx % pickerOrder.length];
      const picker = state.players.get(pickerId);
      if (picker && card) {
        picker.handCards.push(card);
        claimedCounts[picker.id] = (claimedCounts[picker.id] || 0) + 1;
      }
      idx += 1;
    }

    while (tablePool.length > 0) {
      const entry = tablePool.shift();
      const pickerId = pickerOrder[idx % pickerOrder.length];
      const picker = state.players.get(pickerId);
      if (picker && entry) {
        picker.handCards.push(entry.card);
        claimedCounts[picker.id] = (claimedCounts[picker.id] || 0) + 1;
      }
      idx += 1;
    }
  }

  private static finishSplit(
    state: SimulationState,
    head: VultureSamDualScavengeState,
    events: DomainEvent[],
    deckManager?: DeckManager
  ): void {
    state.activeChain.shift();
    this.emitSummaryEvents(
      state,
      events,
      head.pickerOrder,
      head.claimedCounts,
      head.victimId,
      head.victimName
    );

    if (head.deferredSheriffPenalty) {
      const killer = state.players.get(head.deferredSheriffPenalty.killerId);
      if (killer && !killer.isDead && killer.isSheriff) {
        const sheriffLoss: EngineCard[] = [
          ...killer.handCards,
          ...getAllEquippedCards(killer),
          ...killer.greenCards.map((g) => g.card),
        ];
        killer.handCards = [];
        killer.equipments = { extras: [] };
        killer.greenCards = [];
        killer.forcedPlayCardId = null;
        if (sheriffLoss.length > 0) {
          DeckManager.discardCardsRespectingMine(state, sheriffLoss, deckManager);
        }
        events.push({
          type: "SHERIFF_PENALTY_DISCARD",
          payload: {
            sheriffId: killer.id,
            sheriffName: killer.name,
            cardsLostCount: sheriffLoss.length,
          },
          timestamp: Date.now(),
        });
        SkillHooks.checkSuzyLafayette(state, killer, events);
      }
    }
  }

  private static discardAll(
    state: SimulationState,
    cards: EngineCard[],
    discardReason?: DiscardReason,
    deckManager?: DeckManager
  ): void {
    if (cards.length === 0) return;
    if (discardReason) {
      DeckManager.discardCardsWithRule(state, cards, discardReason, deckManager);
    } else {
      DeckManager.discardCardsRespectingMine(state, cards, deckManager);
    }
  }

  private static emitSummaryEvents(
    state: SimulationState,
    events: DomainEvent[],
    pickerOrder: string[],
    claimedCounts: Record<string, number>,
    victimId: string,
    victimName: string
  ): void {
    for (const pickerId of pickerOrder) {
      const count = claimedCounts[pickerId] || 0;
      if (count <= 0) continue;
      const picker = state.players.get(pickerId);
      if (!picker) continue;
      this.emitScavengedEvent(events, picker, victimId, victimName, count);
    }
  }

  private static emitScavengedEvent(
    events: DomainEvent[],
    scavenger: EnginePlayer,
    victimId: string,
    victimName: string,
    count: number
  ): void {
    events.push({
      type: "VULTURE_SAM_SCAVENGED",
      payload: {
        scavengerId: scavenger.id,
        scavengerName: scavenger.name,
        victimId,
        victimName,
        cardCount: count,
        cardsCount: count,
      },
      timestamp: Date.now(),
    });
  }
}
