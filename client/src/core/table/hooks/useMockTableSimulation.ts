import { useCallback, useEffect, useRef, useState } from "react";
import type {
  Card,
  Character,
  EquipmentSlot,
  GeneralStoreInfo,
  GreenCard,
  TableState,
} from "@core/domain/types";
import { buildMockDrawCheckDrafts } from "@core/mock/mockDevScenarios";
import {
  createMockTableState,
  initialMyCharacters,
  initialMyEquipments,
  initialMyGreenCards,
  initialMyHand,
  type MockPlayerCount,
} from "@core/mock/mockGameTable";
import {
  IDLE_ARENA,
  applyManipulationToPlayers,
  buildArenaEntries,
  buildDefenseCardDraft,
  computeInitialHp,
  resolveMockEndTurnTransition,
  resolveMockGreenCardTransition,
  resolveMockHandCardTransition,
  resolveMockSkillTransition,
  type MockArenaEntryDraft,
  type MockTransitionEffect,
} from "@core/mock/mockSimulationHelpers";
import type { SelectedTargetCard } from "../modals/types";
import type { SkillModeType } from "../selectors/tableViewModel";

export interface UseMockTableSimulationParams {
  externalCharacters?: Character[];
  playerCount?: MockPlayerCount;
  showError: (message: string) => void;
}

// Isolate offline /dev-test mock simulation on ArenaChain pipeline
export function useMockTableSimulation({
  externalCharacters,
  playerCount = 4,
  showError,
}: UseMockTableSimulationParams) {
  const [state, setState] = useState<TableState>(() => ({
    ...createMockTableState(playerCount),
    arenaChain: IDLE_ARENA,
  }));
  const [myHand, setMyHand] = useState<Card[]>(initialMyHand);
  const [myCharacters, setMyCharacters] = useState<Character[]>(
    () => externalCharacters || initialMyCharacters
  );
  const [myHp, setMyHp] = useState(() => computeInitialHp(externalCharacters));
  const [myMaxHp, setMyMaxHp] = useState(() =>
    computeInitialHp(externalCharacters)
  );
  const [myEquipments, setMyEquipments] =
    useState<EquipmentSlot>(initialMyEquipments);
  const [myGreenCards, setMyGreenCards] =
    useState<GreenCard[]>(initialMyGreenCards);
  const [myJudgements, setMyJudgements] = useState({
    hasJail: false,
    hasDynamite: false,
  });

  const chainSeqRef = useRef(0);
  const settleTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
      }
    };
  }, []);

  const showMockArenaChain = useCallback(
    (
      drafts: MockArenaEntryDraft[],
      holdMs = 1350,
      onCleared?: () => void
    ) => {
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
      chainSeqRef.current += 1;
      const chainId = `mock_chain_${chainSeqRef.current}`;
      const entries = buildArenaEntries(chainId, drafts, Date.now());
      setState((prev) => ({
        ...prev,
        arenaChain: {
          chainId,
          status: "SETTLING",
          entries,
          settleRemainingMs: holdMs,
        },
      }));
      settleTimerRef.current = window.setTimeout(() => {
        settleTimerRef.current = null;
        setState((prev) => ({ ...prev, arenaChain: IDLE_ARENA }));
        onCleared?.();
      }, holdMs);
    },
    []
  );

  const commitTransition = useCallback(
    (effect: MockTransitionEffect) => {
      if (effect.nextHp !== undefined) setMyHp(effect.nextHp);
      if (effect.nextHand !== undefined) setMyHand(effect.nextHand);
      if (effect.nextGreenCards !== undefined) {
        setMyGreenCards(effect.nextGreenCards);
      }
      if (effect.nextEquipments !== undefined) {
        setMyEquipments(effect.nextEquipments);
      }
      if (effect.drafts && effect.drafts.length > 0) {
        const discardCard = effect.discardOnClear;
        showMockArenaChain(
          effect.drafts,
          effect.holdMs ?? 1450,
          discardCard
            ? () => {
                setState((prev) => ({
                  ...prev,
                  discardCount: prev.discardCount + 1,
                  topDiscard: discardCard,
                }));
              }
            : undefined
        );
      }
      setState((prev) => ({
        ...prev,
        players: effect.nextPlayers ?? prev.players,
        combatLog: [effect.logLine, ...prev.combatLog],
      }));
    },
    [showMockArenaChain]
  );

  const confirmMockManipulationPicker = useCallback(
    (
      targetId: string,
      chosen: SelectedTargetCard,
      isSteal: boolean,
      cardName: string,
      selectedCardId?: string,
      discardCostIds: string[] = [],
      sourceGreenCardId?: string
    ) => {
      const playedCard = selectedCardId
        ? myHand.find((c) => c.id === selectedCardId)
        : myGreenCards.find((g) => g.id === sourceGreenCardId)?.card;
      const targetPlayer = state.players.find((p) => p.id === targetId);

      setState((prev) => ({
        ...prev,
        players: applyManipulationToPlayers(prev.players, targetId, chosen),
        combatLog: [
          `${cardName}: ${isSteal ? "Steal" : "Discard"} ${chosen.label}`,
          ...prev.combatLog,
        ],
      }));
      if (selectedCardId) {
        const removed = new Set([selectedCardId, ...discardCostIds]);
        setMyHand((prev) => prev.filter((c) => !removed.has(c.id)));
      }
      if (sourceGreenCardId) {
        setMyGreenCards((prev) => prev.filter((g) => g.id !== sourceGreenCardId));
      }
      if (playedCard) {
        showMockArenaChain(
          [
            {
              kind: "PLAYED_CARD",
              card: playedCard,
              actorPlayerId: state.myPlayerId,
              actorPlayerName: "You",
              targetPlayerId: targetId,
              targetPlayerName: targetPlayer?.name,
              originZone: sourceGreenCardId ? "GREEN" : "HAND",
              destinationZone: "DISCARD",
              actionLabel: `${cardName} -> ${targetPlayer?.name || "Target"}`,
            },
          ],
          1400
        );
      }
    },
    [myGreenCards, myHand, showMockArenaChain, state.myPlayerId, state.players]
  );

  const confirmMockSkill = useCallback(
    (
      skillMode: SkillModeType,
      skillDiscardIds: string[],
      selectedTargetId: string | null
    ): boolean => {
      const result = resolveMockSkillTransition({
        skillMode,
        skillDiscardIds,
        selectedTargetId,
        myHand,
        myHp,
        myMaxHp,
        myPlayerId: state.myPlayerId,
        players: state.players,
      });
      if (!result.ok || !result.effect) {
        if (result.error) showError(result.error);
        return false;
      }
      commitTransition(result.effect);
      return true;
    },
    [commitTransition, myHand, myHp, myMaxHp, showError, state.myPlayerId, state.players]
  );

  const playMockGreenCard = useCallback(
    (selectedGreenCard: GreenCard, selectedTargetId: string | null) => {
      const effect = resolveMockGreenCardTransition({
        selectedGreenCard,
        selectedTargetId,
        myGreenCards,
        myHp,
        myMaxHp,
        myPlayerId: state.myPlayerId,
        players: state.players,
      });
      commitTransition(effect);
    },
    [commitTransition, myGreenCards, myHp, myMaxHp, state.myPlayerId, state.players]
  );

  const playMockHandCard = useCallback(
    (
      selectedCard: Card,
      discardCostIds: string[],
      selectedTargetId: string | null
    ): boolean => {
      const result = resolveMockHandCardTransition({
        selectedCard,
        discardCostIds,
        selectedTargetId,
        myHand,
        myGreenCards,
        myEquipments,
        myHp,
        myMaxHp,
        myPlayerId: state.myPlayerId,
        players: state.players,
      });
      if (!result.ok || !result.effect) {
        if (result.error) showError(result.error);
        return false;
      }
      commitTransition(result.effect);
      return true;
    },
    [
      commitTransition,
      myEquipments,
      myGreenCards,
      myHand,
      myHp,
      myMaxHp,
      showError,
      state.myPlayerId,
      state.players,
    ]
  );

  const endMockTurn = useCallback(() => {
    const { judgeDrafts, dynamiteExploded, clearJail } =
      resolveMockEndTurnTransition(state.myPlayerId, myJudgements);
    if (dynamiteExploded) {
      setMyHp((h) => Math.max(0, h - 3));
      setMyJudgements((j) => ({ ...j, hasDynamite: false }));
    }
    if (clearJail) {
      setMyJudgements((j) => ({ ...j, hasJail: false }));
    }
    setState((prev) => ({
      ...prev,
      currentPhase: 2,
      combatLog: ["End Turn", ...prev.combatLog],
    }));
    if (judgeDrafts.length > 0) {
      showMockArenaChain(judgeDrafts, 2200);
    }
    setMyGreenCards((prev) => prev.map((g) => ({ ...g, isDelay: false })));
  }, [myJudgements, showMockArenaChain, state.myPlayerId]);

  const resetMockWithCharacters = useCallback(
    (selectedCharacters: Character[]) => {
      if (selectedCharacters.length === 0) return;
      const minBaseHp = computeInitialHp(selectedCharacters);
      setMyCharacters(selectedCharacters);
      setMyHp(minBaseHp);
      setMyMaxHp(minBaseHp);
      setMyHand(initialMyHand);
      setMyEquipments(initialMyEquipments);
      setMyGreenCards(initialMyGreenCards);
      setState((prev) => ({
        ...prev,
        inFlightCards: [],
        arenaChain: IDLE_ARENA,
        combatLog: [
          `[${new Date().toLocaleTimeString()}] Reset mock data with characters: ${selectedCharacters
            .map((c) => c.name)
            .join(" & ")}.`,
          ...prev.combatLog,
        ],
      }));
    },
    []
  );

  const resolveMockDrawCheck = useCallback(
    (source: "BARREL" | "JOURDONNAIS") => {
      const isSuccess = Math.random() < 0.4;
      const { checkCard, drafts } = buildMockDrawCheckDrafts(
        state.myPlayerId,
        source,
        isSuccess,
        myEquipments.barrel
      );
      showMockArenaChain(drafts, 2100, () => {
        setState((prev) => ({
          ...prev,
          discardCount: prev.discardCount + 1,
          topDiscard: checkCard,
        }));
      });
      setState((prev) => ({
        ...prev,
        combatLog: [
          `[${new Date().toLocaleTimeString()}] ${source} Check: ${checkCard.rank} of ${checkCard.suit} -> ${
            isSuccess ? "DODGED" : "FAILED"
          }.`,
          ...prev.combatLog,
        ],
      }));
    },
    [myEquipments.barrel, showMockArenaChain, state.myPlayerId]
  );

  const resolveMockDefensePlayCard = useCallback(
    (cardId: string) => {
      const card = myHand.find((c) => c.id === cardId);
      setMyHand((prev) => prev.filter((c) => c.id !== cardId));
      if (card) {
        showMockArenaChain(
          [buildDefenseCardDraft(card, state.myPlayerId, "HAND", card.name)],
          1500
        );
      }
      setState((prev) => ({
        ...prev,
        combatLog: [
          `[${new Date().toLocaleTimeString()}] [Mock] Defended using hand card.`,
          ...prev.combatLog,
        ],
      }));
    },
    [myHand, showMockArenaChain, state.myPlayerId]
  );

  const resolveMockDefenseGreen = useCallback(
    (greenId: string) => {
      const entry = myGreenCards.find((g) => g.id === greenId);
      setMyGreenCards((prev) => prev.filter((g) => g.id !== greenId));
      if (entry) {
        showMockArenaChain(
          [
            buildDefenseCardDraft(
              entry.card,
              state.myPlayerId,
              "GREEN",
              `${entry.card.name} (Missed!)`
            ),
          ],
          1500
        );
      }
      setState((prev) => ({
        ...prev,
        combatLog: [
          `[${new Date().toLocaleTimeString()}] [Mock] Defended using ready green card.`,
          ...prev.combatLog,
        ],
      }));
    },
    [myGreenCards, showMockArenaChain, state.myPlayerId]
  );

  const resolveMockDefenseTakeDamage = useCallback(() => {
    setMyHp((prev) => Math.max(0, prev - 1));
    setState((prev) => ({
      ...prev,
      combatLog: [
        `[${new Date().toLocaleTimeString()}] [Mock] Took 1 damage from reaction.`,
        ...prev.combatLog,
      ],
    }));
  }, []);

  const pickMockGeneralStoreCard = useCallback(
    (cardId: string, store: GeneralStoreInfo) => {
      const picked = store.pool.find((c) => c.id === cardId);
      if (picked) {
        setMyHand((prev) => [...prev, picked]);
      }
    },
    []
  );

  return {
    state,
    myHand,
    myCharacters,
    myHp,
    myMaxHp,
    myEquipments,
    myGreenCards,
    myJudgements,
    confirmMockManipulationPicker,
    confirmMockSkill,
    playMockGreenCard,
    playMockHandCard,
    endMockTurn,
    resetMockWithCharacters,
    resolveMockDrawCheck,
    resolveMockDefensePlayCard,
    resolveMockDefenseGreen,
    resolveMockDefenseTakeDamage,
    pickMockGeneralStoreCard,
  };
}
