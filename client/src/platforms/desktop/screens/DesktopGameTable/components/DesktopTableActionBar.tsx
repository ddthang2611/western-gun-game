import React from "react";
import type {
  Card,
  Character,
  GreenCard,
  PlayerCapabilitySummary,
} from "@core/domain/types";
import { useI18n } from "@core/i18n";
import { useActionBarState } from "@core/table/hooks/useActionBarState";
import { useTurnCountdown } from "@core/table/hooks/useTurnCountdown";
import { ActiveSkillButtons } from "@shared-ui/primitives";
import "./DesktopTableActionBar.scss";

export interface DesktopTableActionBarProps {
  myJudgements: { hasJail: boolean; hasDynamite: boolean };
  characters?: Character[];
  myCapabilities?: PlayerCapabilitySummary;
  myHp?: number;
  myMaxHp?: number;
  selectedCard?: Card;
  selectedGreenCard?: GreenCard;
  selectedTargetId: string | null;
  isMock?: boolean;
  currentPhase?: number;
  isMyTurn?: boolean;
  isLocked?: boolean;
  isArenaLocked?: boolean;
  skillsSuppressed?: boolean;
  hasBlockingPrompt?: boolean;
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
  onPlayCard: () => void;
  onRicochetEquip?: () => void;
  onConfirmSkill?: () => void;
  onCancel: () => void;
  onEndTurn: () => void;
  onTriggerSkill?: (characterId: string) => void;
}

export const DesktopTableActionBar: React.FC<DesktopTableActionBarProps> = ({
  myJudgements,
  characters = [],
  myCapabilities,
  myHp,
  myMaxHp,
  selectedCard,
  selectedGreenCard,
  selectedTargetId,
  isMock = true,
  currentPhase = 2,
  isMyTurn = true,
  isLocked = false,
  isArenaLocked = false,
  skillsSuppressed = false,
  hasBlockingPrompt = false,
  excessCardsCount = 0,
  phase3DiscardCount = 0,
  activeSkillHint,
  canConfirmSelection,
  isSkillMode = false,
  canConfirmSkill = false,
  canRicochetEquip = false,
  turnTimer,
  stateSeq,
  onPlayCard,
  onRicochetEquip,
  onConfirmSkill,
  onCancel,
  onEndTurn,
  onTriggerSkill,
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
      ? " game-table__turn-timer--urgent"
      : timerSeconds <= 10
      ? " game-table__turn-timer--warn"
      : "";
  const {
    isBlocked: isInteractionBlocked,
    isPhase3Discard,
    canActInTurn,
    canPlayNow,
    canCancel,
    primaryLabel,
    activeSkillItems,
  } = useActionBarState({
    characters,
    myCapabilities,
    myHp: myHp ?? 0,
    myMaxHp: myMaxHp ?? 0,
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
  });

  return (
    <section
      className={`game-table__action-bar${
        isInteractionBlocked ? " game-table__action-bar--locked" : ""
      }`}
    >
      <div className="game-table__action-left">
        {timerSeconds !== null && (
          <span
            className={`game-table__turn-timer${timerTone}${
              turnTimer?.isPaused ? " game-table__turn-timer--paused" : ""
            }`}
            aria-label={`Turn timer ${timerSeconds}s`}
          >
            {timerSeconds}s
          </span>
        )}
        <div
          className="game-table__judgement-tags"
          data-flight-anchor="my-judgements"
        >
          {myJudgements.hasJail && (
            <span className="game-table__judgement-tag game-table__judgement-tag--jail">
              {t("table.jailTag")}
            </span>
          )}
          {myJudgements.hasDynamite && (
            <span className="game-table__judgement-tag game-table__judgement-tag--dynamite">
              {t("table.dynamiteTag")}
            </span>
          )}
        </div>
      </div>

      <div className="game-table__action-center">
        <div className="game-table__hint-slot">
          {isLocked ? (
            <span className="game-table__hint game-table__hint--warning">
              {t("table.matchPausedLock")}
            </span>
          ) : activeSkillHint ? (
            <span className="game-table__hint game-table__hint--skill">
              {activeSkillHint}
            </span>
          ) : isPhase3Discard && excessCardsCount > 0 ? (
            <span className="game-table__hint game-table__hint--warning">
              {t("table.excessDiscardHint", { count: excessCardsCount })}
            </span>
          ) : null}
        </div>

        <div className="game-table__action-buttons">
          {onTriggerSkill && (
            <ActiveSkillButtons
              items={activeSkillItems}
              isSkillMode={isSkillMode}
              buttonClassName="game-table__btn game-table__btn--skill"
              activeClassName="game-table__btn--skill-active"
              onTriggerSkill={onTriggerSkill}
            />
          )}

          {isSkillMode ? (
            <button
              type="button"
              onClick={onConfirmSkill}
              disabled={!canConfirmSkill}
              className="game-table__btn game-table__btn--skill-confirm"
            >
              {t("table.confirmSkill")}
            </button>
          ) : (
            <button
              type="button"
              onClick={onPlayCard}
              disabled={!canPlayNow}
              className="game-table__btn game-table__btn--primary"
            >
              {primaryLabel}
            </button>
          )}
          {!isSkillMode && canRicochetEquip && onRicochetEquip && (
            <button
              type="button"
              onClick={onRicochetEquip}
              disabled={!canActInTurn}
              className="game-table__btn game-table__btn--skill"
            >
              {t("table.ricochetEquip")}
            </button>
          )}
          <button
            type="button"
            onClick={onCancel}
            disabled={!canCancel}
            className="game-table__btn game-table__btn--secondary"
          >
            {t("common.cancel")}
          </button>
          <button
            type="button"
            onClick={onEndTurn}
            disabled={!canActInTurn || (isPhase3Discard && excessCardsCount > 0)}
            className="game-table__btn game-table__btn--danger"
          >
            {t("table.endTurn")}
          </button>
        </div>
      </div>
    </section>
  );
};
