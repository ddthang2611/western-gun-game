import type {
  Card,
  Character,
  GreenCard,
  PlayerCapabilitySummary,
} from "@core/domain/types";

export interface ActiveSkillItem {
  character: Character;
  enabled: boolean;
  isAnytime: boolean;
  fullLabel: string;
  shortLabel: string;
}

export interface UseActionBarStateParams {
  characters: Character[];
  myCapabilities?: PlayerCapabilitySummary;
  myHp: number;
  myMaxHp: number;
  skillsSuppressed: boolean;
  hasBlockingPrompt: boolean;
  selectedCard?: Card;
  selectedGreenCard?: GreenCard;
  selectedTargetId: string | null;
  isMock: boolean;
  currentPhase: number;
  isMyTurn: boolean;
  isLocked: boolean;
  isArenaLocked: boolean;
  phase3DiscardCount: number;
  activeSkillHint?: string | null;
  canConfirmSelection?: boolean;
  isSkillMode: boolean;
  t: (
    key: string,
    params?: Record<string, string | number>,
    fallback?: string
  ) => string;
}

// Compute shared action bar and skill states
export function useActionBarState({
  characters,
  myCapabilities,
  myHp,
  myMaxHp,
  skillsSuppressed,
  hasBlockingPrompt,
  selectedCard,
  selectedGreenCard,
  selectedTargetId,
  isMock,
  currentPhase,
  isMyTurn,
  isLocked,
  isArenaLocked,
  phase3DiscardCount,
  activeSkillHint,
  canConfirmSelection,
  isSkillMode,
  t,
}: UseActionBarStateParams) {
  const isBlocked = isLocked || isArenaLocked;
  const isPhase3Discard = !isMock && isMyTurn && currentPhase === 3;
  const isActionPhase = isMock || currentPhase === 2 || isPhase3Discard;
  const canActInTurn = !isBlocked && isMyTurn && isActionPhase;

  const canUseTurnSkill =
    !isBlocked &&
    !skillsSuppressed &&
    isMyTurn &&
    (isMock || currentPhase === 2);
  const canUseAnytimeSkill =
    !isBlocked &&
    !skillsSuppressed &&
    !hasBlockingPrompt &&
    myHp > 0 &&
    myHp < myMaxHp;

  const shortSkillLabel = t("table.skillShort", undefined, "Skill");
  const activeSkillItems: ActiveSkillItem[] = characters
    .filter((character) => character.isActiveSkill)
    .map((character) => {
      const skillCap = myCapabilities?.activeSkills.find(
        (s) =>
          s.characterId === character.id || s.characterName === character.name
      );
      const isAnytime = skillCap
        ? Boolean(skillCap.allowOutOfTurn)
        : character.name === "Sid Ketchum";
      return {
        character,
        enabled: isAnytime ? canUseAnytimeSkill : canUseTurnSkill,
        isAnytime,
        fullLabel: t("table.skillLabel", { name: character.name }),
        shortLabel: shortSkillLabel,
      };
    });

  const primaryLabel = isPhase3Discard
    ? phase3DiscardCount > 0
      ? t("table.discardSelected", { count: phase3DiscardCount })
      : t("table.discardBtn")
    : selectedGreenCard
    ? t("table.activateGreen")
    : t("table.playBtn");
  const hasSelection = Boolean(selectedCard || selectedGreenCard);
  const canPlayNow =
    canActInTurn &&
    (canConfirmSelection !== undefined ? canConfirmSelection : hasSelection);
  const canCancel =
    !isBlocked &&
    (isSkillMode ||
      (canActInTurn &&
        Boolean(
          selectedCard ||
            selectedGreenCard ||
            selectedTargetId ||
            activeSkillHint ||
            phase3DiscardCount > 0
        )));

  return {
    isBlocked,
    isPhase3Discard,
    canActInTurn,
    canPlayNow,
    canCancel,
    primaryLabel,
    activeSkillItems,
  };
}
