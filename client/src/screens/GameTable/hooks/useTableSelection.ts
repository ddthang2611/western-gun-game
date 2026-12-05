import { useCallback, useState } from "react";
import type {
  Card,
  CardRuleCatalog,
  Character,
  GreenCard,
  PlayerCapabilitySummary,
} from "../../../types/game";
import { useI18n } from "../../../i18n";
import {
  getPhase3HandLimit,
  isBangCardForCapabilities,
  isGreenDefenseCard,
  requiresExtraHandDiscard,
} from "../utils/cardRules";
import type { SkillModeType } from "../utils/tableSelectors";

export interface UseTableSelectionParams {
  isMock: boolean;
  isMyTurn: boolean;
  isTurnLocked: boolean;
  isArenaLocked: boolean;
  isActionLocked: boolean;
  hasBlockingPrompt: boolean;
  isWsConnected: boolean;
  currentPhase: number;
  activeHand: Card[];
  activeHp: number;
  activeMaxHp: number;
  effectiveSkillHeroes: Character[];
  cardRulesCatalog?: CardRuleCatalog;
  myCapabilities?: PlayerCapabilitySummary;
  isSniperActive: boolean;
  showError: (message: string) => void;
}

// Manage card, target, and skill selection
export function useTableSelection({
  isMock,
  isMyTurn,
  isTurnLocked,
  isArenaLocked,
  isActionLocked,
  hasBlockingPrompt,
  isWsConnected,
  currentPhase,
  activeHand,
  activeHp,
  activeMaxHp,
  effectiveSkillHeroes,
  cardRulesCatalog,
  myCapabilities,
  isSniperActive,
  showError,
}: UseTableSelectionParams) {
  const { t } = useI18n();
  const [selectedHandCardId, setSelectedHandCardId] = useState<string | null>(null);
  const [selectedGreenCardId, setSelectedGreenCardId] = useState<string | null>(null);
  const [discardCostIds, setDiscardCostIds] = useState<string[]>([]);
  const [phase3DiscardIds, setPhase3DiscardIds] = useState<string[]>([]);
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);
  const [skillMode, setSkillMode] = useState<SkillModeType>(null);
  const [skillDiscardIds, setSkillDiscardIds] = useState<string[]>([]);

  const selectedCard = activeHand.find((c) => c.id === selectedHandCardId);
  const handLimit = getPhase3HandLimit(activeHp, myCapabilities, effectiveSkillHeroes);
  const excessCardsCount = Math.max(0, activeHand.length - handLimit);
  const requiresExtraDiscard = Boolean(
    selectedCard &&
      requiresExtraHandDiscard(selectedCard.name, cardRulesCatalog) &&
      currentPhase !== 3
  );
  const isSniperBangSelected = Boolean(
    isSniperActive &&
      selectedCard &&
      isBangCardForCapabilities(selectedCard, myCapabilities, effectiveSkillHeroes) &&
      currentPhase !== 3
  );

  const reconcileHandSelection = useCallback((nextHand: Card[]) => {
    const validIds = new Set(nextHand.map((c) => c.id));
    setSelectedHandCardId((prevId) => (prevId && validIds.has(prevId) ? prevId : null));
    setDiscardCostIds((prevIds) => prevIds.filter((id) => validIds.has(id)));
    setSkillDiscardIds((prevIds) => prevIds.filter((id) => validIds.has(id)));
    setPhase3DiscardIds((prevIds) => prevIds.filter((id) => validIds.has(id)));
  }, []);

  const handleCancelSelection = useCallback(() => {
    setSelectedHandCardId(null);
    setSelectedGreenCardId(null);
    setDiscardCostIds([]);
    setPhase3DiscardIds([]);
    setSelectedTargetId(null);
    setSkillMode(null);
    setSkillDiscardIds([]);
  }, []);

  const clearSkillState = useCallback((clearTarget = false, clearHandCard = false) => {
    setSkillMode(null);
    setSkillDiscardIds([]);
    if (clearTarget) setSelectedTargetId(null);
    if (clearHandCard) setSelectedHandCardId(null);
  }, []);

  const clearSelectionsForSkill = useCallback(() => {
    setSelectedHandCardId(null);
    setSelectedGreenCardId(null);
    setDiscardCostIds([]);
    setPhase3DiscardIds([]);
    setSelectedTargetId(null);
    setSkillDiscardIds([]);
  }, []);

  const handleSelectHandCard = useCallback(
    (card: Card) => {
      if (isTurnLocked || isArenaLocked) return;
      setSelectedGreenCardId(null);

      if (skillMode === "SID_KETCHUM_HEAL" || skillMode === "DOC_HOLYDAY_BANG") {
        setSkillDiscardIds((prev) =>
          prev.includes(card.id)
            ? prev.filter((id) => id !== card.id)
            : prev.length < 2
            ? [...prev, card.id]
            : prev
        );
        return;
      }

      if (!isMock && isMyTurn && currentPhase === 3) {
        const maxDiscard = Math.max(1, excessCardsCount);
        setPhase3DiscardIds((prev) => {
          if (prev.includes(card.id)) {
            return prev.filter((id) => id !== card.id);
          }
          if (prev.length >= maxDiscard) {
            return [...prev.slice(1), card.id];
          }
          return [...prev, card.id];
        });
        return;
      }

      if (skillMode === "JOSE_DELGADO_DRAW") {
        if (card.border !== "blue") {
          showError(t("table.errors.selectBlueJose"));
          return;
        }
        setSkillDiscardIds((prev) => (prev.includes(card.id) ? [] : [card.id]));
        return;
      }

      // Toggle extra discard cost card
      if (requiresExtraDiscard && selectedCard && selectedCard.id !== card.id) {
        const next = discardCostIds.includes(card.id)
          ? discardCostIds.filter((id) => id !== card.id)
          : [card.id];
        setDiscardCostIds(next);
        if (next.length === 0) {
          setSelectedTargetId(null);
        }
        return;
      }

      // Sniper event: optionally pick 2nd BANG!
      if (
        isSniperBangSelected &&
        selectedCard &&
        card.id !== selectedCard.id &&
        isBangCardForCapabilities(card, myCapabilities, effectiveSkillHeroes)
      ) {
        setDiscardCostIds((prev) =>
          prev.includes(card.id) ? prev.filter((id) => id !== card.id) : [card.id]
        );
        return;
      }

      if (selectedHandCardId === card.id) {
        setSelectedHandCardId(null);
        setDiscardCostIds([]);
        setSelectedTargetId(null);
      } else {
        setSelectedHandCardId(card.id);
        setDiscardCostIds([]);
        setSelectedTargetId(null);
      }
    },
    [
      currentPhase,
      discardCostIds,
      effectiveSkillHeroes,
      excessCardsCount,
      isMock,
      isMyTurn,
      isSniperBangSelected,
      isTurnLocked,
      isArenaLocked,
      myCapabilities,
      requiresExtraDiscard,
      selectedCard,
      selectedHandCardId,
      showError,
      skillMode,
      t,
    ]
  );

  const handleTriggerGreenCard = useCallback(
    (gCard: GreenCard) => {
      if (isTurnLocked) {
        showError(
          isWsConnected ? t("table.errors.paused") : t("table.errors.reconnecting")
        );
        return;
      }
      if (isArenaLocked) {
        return;
      }
      if (isActionLocked) {
        showError(t("table.errors.phase2GreenOnly"));
        return;
      }
      if (gCard.isDelay) {
        showError(t("table.errors.greenPending", { card: gCard.card.name }));
        return;
      }
      if (isGreenDefenseCard(gCard.card.name, cardRulesCatalog)) {
        showError(t("table.errors.greenPending", { card: gCard.card.name }));
        return;
      }

      setSelectedHandCardId(null);
      setDiscardCostIds([]);
      setSkillMode(null);
      setSkillDiscardIds([]);
      setSelectedTargetId(null);
      setSelectedGreenCardId((prev) => (prev === gCard.id ? null : gCard.id));
    },
    [cardRulesCatalog, isActionLocked, isArenaLocked, isTurnLocked, isWsConnected, showError, t]
  );

  const handleTriggerSkill = useCallback(
    (heroId: string) => {
      if (isTurnLocked) {
        showError(
          isWsConnected ? t("table.errors.paused") : t("table.errors.reconnecting")
        );
        return;
      }
      if (isArenaLocked) {
        return;
      }

      const hero = effectiveSkillHeroes.find((h) => h.id === heroId);
      if (!hero) return;

      const skillCap = myCapabilities?.activeSkills.find(
        (s) => s.characterId === hero.id || s.characterName === hero.name
      );
      const resolvedSkillCode =
        skillCap?.code ||
        (hero.name === "Sid Ketchum"
          ? "SID_KETCHUM_HEAL"
          : hero.name === "Chuck Wengam"
          ? "CHUCK_WENGAM_SACRIFICE"
          : hero.name === "Jose Delgado"
          ? "JOSE_DELGADO_DRAW"
          : hero.name === "Doc Holyday"
          ? "DOC_HOLYDAY_BANG"
          : "");

      if (resolvedSkillCode === "SID_KETCHUM_HEAL") {
        if (skillMode === "SID_KETCHUM_HEAL") {
          clearSkillState();
          return;
        }
        if (hasBlockingPrompt) {
          return;
        }
        if (activeHp >= activeMaxHp) {
          showError(t("table.errors.skillUnavailable", { hero: hero.name }));
          return;
        }
        const neededCards = skillCap?.handDiscardCost ?? 2;
        if (activeHand.length < neededCards) {
          showError(t("table.errors.select2Sid"));
          return;
        }
        clearSelectionsForSkill();
        setSkillMode("SID_KETCHUM_HEAL");
        return;
      }

      if (isActionLocked) {
        showError(t("table.errors.phase2SkillsOnly"));
        return;
      }

      if (resolvedSkillCode === "CHUCK_WENGAM_SACRIFICE") {
        if (skillMode === "CHUCK_WENGAM_SACRIFICE") {
          clearSkillState();
          return;
        }
        if (isMock && activeHp <= 1) {
          showError(t("table.errors.cannotSacrificeLastHp"));
          return;
        }
        clearSelectionsForSkill();
        setSkillMode("CHUCK_WENGAM_SACRIFICE");
        return;
      }

      if (resolvedSkillCode === "JOSE_DELGADO_DRAW") {
        if (skillMode === "JOSE_DELGADO_DRAW") {
          clearSkillState();
          return;
        }
        const preselectedBlueId =
          selectedCard?.border === "blue" ? selectedCard.id : null;
        clearSelectionsForSkill();
        setSkillDiscardIds(preselectedBlueId ? [preselectedBlueId] : []);
        setSkillMode("JOSE_DELGADO_DRAW");
        return;
      }

      if (resolvedSkillCode === "DOC_HOLYDAY_BANG") {
        if (skillMode === "DOC_HOLYDAY_BANG") {
          clearSkillState(true);
        } else {
          clearSelectionsForSkill();
          setSkillMode("DOC_HOLYDAY_BANG");
        }
        return;
      }

      showError(t("table.errors.skillUnavailable", { hero: hero.name }));
    },
    [
      activeHand.length,
      activeHp,
      activeMaxHp,
      clearSelectionsForSkill,
      clearSkillState,
      effectiveSkillHeroes,
      hasBlockingPrompt,
      isActionLocked,
      isArenaLocked,
      isMock,
      isTurnLocked,
      isWsConnected,
      myCapabilities,
      selectedCard,
      showError,
      skillMode,
      t,
    ]
  );

  return {
    selectedHandCardId,
    selectedGreenCardId,
    discardCostIds,
    phase3DiscardIds,
    selectedTargetId,
    setSelectedTargetId,
    skillMode,
    skillDiscardIds,
    reconcileHandSelection,
    handleSelectHandCard,
    handleTriggerGreenCard,
    handleTriggerSkill,
    handleCancelSelection,
    clearSkillState,
  };
}
