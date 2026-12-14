import { useMemo, useState } from "react";
import type {
  Card,
  GameActionPayload,
  PendingPhase1ChoiceInfo,
  PendingTurnStartChoiceInfo,
  Player,
} from "@core/domain/types";
import { getAllEquipments } from "@core/domain/equipments";
import { useI18n } from "@core/i18n";

export interface TurnPromptModalInput {
  turnStartChoice?: PendingTurnStartChoiceInfo | null;
  phase1Choice?: PendingPhase1ChoiceInfo | null;
  players: Player[];
  myHand: Card[];
  myPlayerId: string;
  topDiscard?: Card;
  disabled?: boolean;
  isPickerOpen?: boolean;
  onResolveTurnStart: (payload: GameActionPayload) => void;
  onResolvePhase1: (payload: GameActionPayload) => void;
  onOpenStealPicker?: (
    mode: "JESSE_STEAL_AND_DECK" | "PAT_BRENNAN_STEAL",
    targetPlayer: Player
  ) => void;
}

export interface TablePlayCardItem {
  targetPlayerId: string;
  targetPlayerName: string;
  targetArea: "EQUIPMENT" | "GREEN" | "JUDGEMENT";
  targetCardId: string;
  cardName: string;
}

export interface SelectedPlayItem {
  targetPlayerId: string;
  targetArea: "EQUIPMENT" | "GREEN" | "JUDGEMENT";
  targetCardId: string;
}

export type TurnPromptKind =
  | "NONE"
  | "VERA_CUSTER_COPY"
  | "BLOOD_BROTHERS"
  | "PEYOTE_GUESS"
  | "KIT_CARLSON_PICK"
  | "RANCH_EXCHANGE"
  | "PHASE1_OPTIONS";

export const TURN_PROMPT_OPTION_KEYS: Record<
  string,
  { titleKey: string; descKey: string }
> = {
  PEDRO_DISCARD_AND_DECK: {
    titleKey: "modals.prompt.pedroDiscard",
    descKey: "modals.prompt.pedroDiscardDesc",
  },
  JESSE_STEAL_AND_DECK: {
    titleKey: "modals.prompt.jesseSteal",
    descKey: "modals.prompt.jesseStealDesc",
  },
  PAT_BRENNAN_STEAL: {
    titleKey: "modals.prompt.patSteal",
    descKey: "modals.prompt.patStealDesc",
  },
  KIT_CARLSON: {
    titleKey: "modals.prompt.kitOption",
    descKey: "modals.prompt.kitOptionDesc",
  },
  BILL_NOFACE: {
    titleKey: "modals.prompt.billOption",
    descKey: "modals.prompt.billOptionDesc",
  },
  PIXIE_PETE: {
    titleKey: "modals.prompt.pixieOption",
    descKey: "modals.prompt.pixieOptionDesc",
  },
  SKIP_DRAW_HEAL: {
    titleKey: "modals.prompt.hardLiquor",
    descKey: "modals.prompt.hardLiquorDesc",
  },
  NORMAL_DECK: {
    titleKey: "modals.prompt.drawDeck",
    descKey: "modals.prompt.drawDeckDesc",
  },
  NORMAL_DRAW: {
    titleKey: "modals.prompt.drawDeck",
    descKey: "modals.prompt.drawDeckDesc",
  },
};

// Headless state machine for turn-start and phase-1 prompts
export function useTurnPromptModal({
  turnStartChoice,
  phase1Choice,
  players,
  myPlayerId,
  topDiscard,
  disabled = false,
  isPickerOpen = false,
  onResolveTurnStart,
  onResolvePhase1,
  onOpenStealPicker,
}: TurnPromptModalInput) {
  const { locale, t, tCard, tChar, tSuitSymbol } = useI18n();
  const [selectedCharId, setSelectedCharId] = useState<string | null>(null);
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);
  const [pickedCardIds, setPickedCardIds] = useState<string[]>([]);
  const [selectedPlayItem, setSelectedPlayItem] =
    useState<SelectedPlayItem | null>(null);
  const [pendingOption, setPendingOption] = useState<string | null>(null);

  const activeKind: TurnPromptKind = useMemo(() => {
    if (isPickerOpen) return "NONE";
    if (turnStartChoice && turnStartChoice.playerId === myPlayerId) {
      return turnStartChoice.type === "VERA_CUSTER_COPY"
        ? "VERA_CUSTER_COPY"
        : "BLOOD_BROTHERS";
    }
    if (!phase1Choice || phase1Choice.playerId !== myPlayerId) {
      return "NONE";
    }
    if (phase1Choice.mode === "PEYOTE_GUESS") return "PEYOTE_GUESS";
    if (phase1Choice.mode === "KIT_CARLSON_PICK") return "KIT_CARLSON_PICK";
    if (phase1Choice.mode === "RANCH_EXCHANGE") return "RANCH_EXCHANGE";
    return "PHASE1_OPTIONS";
  }, [isPickerOpen, myPlayerId, phase1Choice, turnStartChoice]);

  const bloodBrothersTargets = useMemo(() => {
    const ids = turnStartChoice?.eligibleTargetIds || [];
    return players.filter((p) => ids.includes(p.id));
  }, [players, turnStartChoice?.eligibleTargetIds]);

  const opponentsWithHand = useMemo(
    () =>
      players.filter(
        (p) => p.id !== myPlayerId && !p.isDead && !p.isGhost && p.handCount > 0
      ),
    [myPlayerId, players]
  );

  const tableCardsInPlay = useMemo<TablePlayCardItem[]>(() => {
    const items: TablePlayCardItem[] = [];
    players.forEach((p) => {
      if (p.id === myPlayerId || p.isDead || p.isGhost) return;
      getAllEquipments(p.equipments).forEach((c) => {
        items.push({
          targetPlayerId: p.id,
          targetPlayerName: p.name,
          targetArea: "EQUIPMENT",
          targetCardId: c.id,
          cardName: c.name,
        });
      });
      (p.greenCards || []).forEach((g) => {
        items.push({
          targetPlayerId: p.id,
          targetPlayerName: p.name,
          targetArea: "GREEN",
          targetCardId: g.card.id,
          cardName: g.card.name,
        });
      });
      (p.judgements || []).forEach((j) => {
        if (j.card) {
          items.push({
            targetPlayerId: p.id,
            targetPlayerName: p.name,
            targetArea: "JUDGEMENT",
            targetCardId: j.card.id,
            cardName: j.card.name,
          });
        }
      });
    });
    return items;
  }, [myPlayerId, players]);

  const patBrennanTargets = useMemo(
    () =>
      players
        .filter(
          (opp) =>
            opp.id !== myPlayerId &&
            !opp.isDead &&
            !opp.isGhost &&
            tableCardsInPlay.some((c) => c.targetPlayerId === opp.id)
        )
        .map((opp) => ({
          player: opp,
          inPlayCount: tableCardsInPlay.filter(
            (c) => c.targetPlayerId === opp.id
          ).length,
        })),
    [myPlayerId, players, tableCardsInPlay]
  );

  const kitPreviewCards = phase1Choice?.previewCards || [];
  const kitNeededCount =
    phase1Choice?.neededCount ?? Math.max(1, kitPreviewCards.length - 1);

  const topDiscardLoc = topDiscard ? tCard(topDiscard) : null;
  const topDiscardSub =
    topDiscardLoc && locale === "vi" && topDiscardLoc.primary.subtitleVi
      ? ` (${topDiscardLoc.primary.subtitleVi})`
      : "";

  const confirmVeraCopy = () => {
    if (!selectedCharId) return;
    onResolveTurnStart({
      characterId: selectedCharId,
      characterIds: [selectedCharId],
    });
    setSelectedCharId(null);
  };

  const skipBloodBrothers = () => {
    onResolveTurnStart({ skip: true });
    setSelectedTargetId(null);
  };

  const confirmBloodBrothers = () => {
    if (!selectedTargetId) return;
    onResolveTurnStart({ targetPlayerId: selectedTargetId });
    setSelectedTargetId(null);
  };

  const guessPeyote = (guess: "RED" | "BLACK") => {
    onResolvePhase1({ guess });
  };

  const toggleKitCard = (cardId: string) => {
    if (disabled) return;
    setPickedCardIds((prev) => {
      if (prev.includes(cardId)) return prev.filter((id) => id !== cardId);
      if (prev.length < kitNeededCount) return [...prev, cardId];
      return [...prev.slice(1), cardId];
    });
  };

  const confirmKitPick = () => {
    onResolvePhase1({ cardIds: pickedCardIds });
    setPickedCardIds([]);
  };

  const toggleRanchCard = (cardId: string) => {
    if (disabled) return;
    setPickedCardIds((prev) =>
      prev.includes(cardId)
        ? prev.filter((id) => id !== cardId)
        : [...prev, cardId]
    );
  };

  const skipRanch = () => {
    onResolvePhase1({ skip: true, discardCardIds: [] });
    setPickedCardIds([]);
  };

  const confirmRanch = () => {
    onResolvePhase1({ discardCardIds: pickedCardIds });
    setPickedCardIds([]);
  };

  const handleOptionClick = (opt: string) => {
    if (disabled) return;
    if (opt === "JESSE_STEAL_AND_DECK" || opt === "PAT_BRENNAN_STEAL") {
      setPendingOption(opt);
      setSelectedTargetId(null);
      setSelectedPlayItem(null);
      return;
    }
    setPendingOption(null);
    onResolvePhase1({ choice: opt });
  };

  const handleSelectJesseTarget = (opp: Player) => {
    if (onOpenStealPicker) {
      setPendingOption(null);
      onOpenStealPicker("JESSE_STEAL_AND_DECK", opp);
    } else {
      setSelectedTargetId(opp.id);
    }
  };

  const handleOpenPatPlayerPicker = (opp: Player) => {
    if (!onOpenStealPicker) return;
    setPendingOption(null);
    onOpenStealPicker("PAT_BRENNAN_STEAL", opp);
  };

  const showFallbackConfirm =
    !onOpenStealPicker &&
    (pendingOption === "JESSE_STEAL_AND_DECK" ||
      pendingOption === "PAT_BRENNAN_STEAL");

  const canConfirmFallbackSteal =
    !disabled &&
    ((pendingOption === "JESSE_STEAL_AND_DECK" && Boolean(selectedTargetId)) ||
      (pendingOption === "PAT_BRENNAN_STEAL" && Boolean(selectedPlayItem)));

  const confirmFallbackSteal = () => {
    if (pendingOption === "JESSE_STEAL_AND_DECK" && selectedTargetId) {
      onResolvePhase1({
        choice: "JESSE_STEAL_AND_DECK",
        targetPlayerId: selectedTargetId,
      });
      setPendingOption(null);
      setSelectedTargetId(null);
    } else if (pendingOption === "PAT_BRENNAN_STEAL" && selectedPlayItem) {
      onResolvePhase1({
        choice: "PAT_BRENNAN_STEAL",
        ...selectedPlayItem,
      });
      setPendingOption(null);
      setSelectedPlayItem(null);
    }
  };

  return {
    t,
    tChar,
    tSuitSymbol,
    activeKind,
    selectedCharId,
    setSelectedCharId,
    selectedTargetId,
    setSelectedTargetId,
    pickedCardIds,
    selectedPlayItem,
    setSelectedPlayItem,
    pendingOption,
    bloodBrothersTargets,
    opponentsWithHand,
    tableCardsInPlay,
    patBrennanTargets,
    kitPreviewCards,
    kitNeededCount,
    topDiscardLoc,
    topDiscardSub,
    showFallbackConfirm,
    canConfirmFallbackSteal,
    confirmVeraCopy,
    skipBloodBrothers,
    confirmBloodBrothers,
    guessPeyote,
    toggleKitCard,
    confirmKitPick,
    toggleRanchCard,
    skipRanch,
    confirmRanch,
    handleOptionClick,
    handleSelectJesseTarget,
    handleOpenPatPlayerPicker,
    confirmFallbackSteal,
  };
}
