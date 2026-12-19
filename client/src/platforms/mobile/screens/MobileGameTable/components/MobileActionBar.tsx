import React from "react";
import type {
  Card,
  Character,
  GreenCard,
  PlayerCapabilitySummary,
} from "@core/domain/types";
import { useI18n } from "@core/i18n";
import { useTurnCountdown } from "../useTurnCountdown";
import "./MobileActionBar.scss";

export interface MobileActionBarProps {
  characters?: Character[];
  myCapabilities?: PlayerCapabilitySummary;
  myHp?: number;
  myMaxHp?: number;
  skillsSuppressed?: boolean;
  hasBlockingPrompt?: boolean;
  selectedCard?: Card;
  selectedGreenCard?: GreenCard;
  selectedTargetId: string | null;
  isMock?: boolean;
  currentPhase?: number;
  isMyTurn?: boolean;
  isLocked?: boolean;
  isArenaLocked?: boolean;
  excessCardsCount?: number;
  phase3DiscardCount?: number;
  activeSkillHint?: string | null;
  canConfirmSelection?: boolean;
  isSkillMode?: boolean;
  canConfirmSkill?: boolean;
  canRicochetEquip?: boolean;
  turnTimer?: {
    remainingMs: number;
    durationMs: number;
    isPaused?: boolean;
  } | null;
  stateSeq?: number;
  showTimer?: boolean;
  onPlayCard: () => void;
  onRicochetEquip?: () => void;
  onTriggerSkill?: (characterId: string) => void;
  onConfirmSkill?: () => void;
  onCancel: () => void;
  onEndTurn: () => void;
}

export const MobileActionBar: React.FC<MobileActionBarProps> = ({
  characters = [],
  myCapabilities,
  myHp = 0,
  myMaxHp = 0,
  skillsSuppressed = false,
  hasBlockingPrompt = false,
  selectedCard,
  selectedGreenCard,
  selectedTargetId,
  isMock = false,
  currentPhase = 2,
  isMyTurn = true,
  isLocked = false,
  isArenaLocked = false,
  excessCardsCount = 0,
  phase3DiscardCount = 0,
  activeSkillHint,
  canConfirmSelection,
  isSkillMode = false,
  canConfirmSkill = false,
  canRicochetEquip = false,
  turnTimer,
  stateSeq,
  showTimer = true,
  onPlayCard,
  onRicochetEquip,
  onTriggerSkill,
  onConfirmSkill,
  onCancel,
  onEndTurn,
}) => {
  const { t } = useI18n();
  const countdownSeconds = useTurnCountdown(
    turnTimer,
    stateSeq,
    isLocked,
    isArenaLocked
  );
  const timerSeconds = countdownSeconds ?? (isMock ? 30 : null);
  const timerTone =
    timerSeconds === null
      ? ""
      : timerSeconds <= 5
      ? " m-actionbar__timer--urgent"
      : timerSeconds <= 10
      ? " m-actionbar__timer--warn"
      : "";
  const isBlocked = isLocked || isArenaLocked;
  const isPhase3Discard = !isMock && isMyTurn && currentPhase === 3;
  const isActionPhase = isMock || currentPhase === 2 || isPhase3Discard;
  const canActInTurn = !isBlocked && isMyTurn && isActionPhase;

  const canUseTurnSkill =
    !isBlocked &&
    !skillsSuppressed &&
    isMyTurn &&
    (isMock || currentPhase === 2);
  const canUseSidAnytime =
    !isBlocked &&
    !skillsSuppressed &&
    !hasBlockingPrompt &&
    myHp > 0 &&
    myHp < myMaxHp;

  const activeSkills = characters.filter((c) => c.isActiveSkill);
  const primarySkill = activeSkills[0];
  const primarySkillCap = primarySkill
    ? myCapabilities?.activeSkills.find(
        (s) =>
          s.characterId === primarySkill.id ||
          s.characterName === primarySkill.name
      )
    : undefined;
  const isPrimaryAnytime = primarySkill
    ? primarySkillCap
      ? Boolean(primarySkillCap.allowOutOfTurn)
      : primarySkill.name === "Sid Ketchum"
    : false;
  const isPrimarySkillEnabled = primarySkill
    ? isPrimaryAnytime
      ? canUseSidAnytime
      : canUseTurnSkill
    : false;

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

  return (
    <section className="m-actionbar" aria-label="Action Controls">
      {(isLocked || activeSkillHint || (isPhase3Discard && excessCardsCount > 0)) && (
        <div className="m-actionbar__hint-slot">
          {isLocked ? (
            <span className="m-actionbar__hint m-actionbar__hint--warn">
              {t("table.matchPausedLock")}
            </span>
          ) : activeSkillHint ? (
            <span className="m-actionbar__hint m-actionbar__hint--skill">
              {activeSkillHint}
            </span>
          ) : (
            <span className="m-actionbar__hint m-actionbar__hint--warn">
              {t("table.excessDiscardHint", { count: excessCardsCount })}
            </span>
          )}
        </div>
      )}

      <div className="m-actionbar__row">
        {showTimer && timerSeconds !== null && (
          <span className={`m-actionbar__timer${timerTone}`}>
            {timerSeconds}s
          </span>
        )}

        <div className="m-actionbar__grid">
          {!isSkillMode && canRicochetEquip && onRicochetEquip ? (
            <button
              type="button"
              onClick={onRicochetEquip}
              disabled={!canActInTurn}
              className="m-actionbar__btn m-actionbar__btn--skill"
            >
              {t("table.ricochetEquip")}
            </button>
          ) : primarySkill && onTriggerSkill ? (
            <button
              type="button"
              onClick={() => onTriggerSkill(primarySkill.id)}
              disabled={!isPrimarySkillEnabled}
              className={`m-actionbar__btn m-actionbar__btn--skill${
                isSkillMode ? " m-actionbar__btn--skill-active" : ""
              }`}
              title={t("table.skillLabel", { name: primarySkill.name })}
            >
              {t("table.skillShort", undefined, "Skill")}
            </button>
          ) : (
            <span className="m-actionbar__spacer" aria-hidden="true" />
          )}

          {isSkillMode ? (
            <button
              type="button"
              onClick={onConfirmSkill}
              disabled={!canConfirmSkill}
              className="m-actionbar__btn m-actionbar__btn--skill-confirm"
            >
              {t("table.confirmSkill")}
            </button>
          ) : (
            <button
              type="button"
              onClick={onPlayCard}
              disabled={!canPlayNow}
              className="m-actionbar__btn m-actionbar__btn--primary"
            >
              {primaryLabel}
            </button>
          )}

          <button
            type="button"
            onClick={onCancel}
            disabled={
              isBlocked ||
              (!isSkillMode &&
                (!canActInTurn ||
                  (!selectedCard &&
                    !selectedGreenCard &&
                    !selectedTargetId &&
                    !activeSkillHint &&
                    phase3DiscardCount === 0)))
            }
            className="m-actionbar__btn m-actionbar__btn--secondary"
          >
            {t("common.cancel")}
          </button>

          <button
            type="button"
            onClick={onEndTurn}
            disabled={!canActInTurn || (isPhase3Discard && excessCardsCount > 0)}
            className="m-actionbar__btn m-actionbar__btn--danger"
          >
            {t("table.endTurn")}
          </button>
        </div>
      </div>
    </section>
  );
};
