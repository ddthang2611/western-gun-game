import React, { useEffect, useState } from "react";
import type {
  Card,
  Character,
  GreenCard,
  PlayerCapabilitySummary,
} from "@core/domain/types";
import { useI18n } from "@core/i18n";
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
  const [liveRemainingMs, setLiveRemainingMs] = useState<number | null>(
    turnTimer ? turnTimer.remainingMs : null
  );

  useEffect(() => {
    if (!turnTimer) {
      const clearId = window.setTimeout(() => setLiveRemainingMs(null), 0);
      return () => window.clearTimeout(clearId);
    }

    const syncedAt = Date.now();
    const initialMs = turnTimer.remainingMs;
    const syncId = window.setTimeout(() => setLiveRemainingMs(initialMs), 0);

    if (turnTimer.isPaused || isLocked || isArenaLocked) {
      return () => window.clearTimeout(syncId);
    }

    const intervalId = window.setInterval(() => {
      const elapsed = Date.now() - syncedAt;
      setLiveRemainingMs(Math.max(0, initialMs - elapsed));
    }, 250);

    return () => {
      window.clearTimeout(syncId);
      window.clearInterval(intervalId);
    };
  }, [turnTimer, stateSeq, isLocked, isArenaLocked]);

  const timerMs = turnTimer
    ? liveRemainingMs ?? turnTimer.remainingMs
    : isMock
    ? 30_000
    : null;
  const timerSeconds =
    timerMs !== null ? Math.max(0, Math.ceil(timerMs / 1000)) : null;
  const timerTone =
    timerSeconds === null
      ? ""
      : timerSeconds <= 5
      ? " game-table__turn-timer--urgent"
      : timerSeconds <= 10
      ? " game-table__turn-timer--warn"
      : "";
  const isInteractionBlocked = isLocked || isArenaLocked;
  const isPhase3Discard = !isMock && isMyTurn && currentPhase === 3;
  const isActionPhase = isMock || currentPhase === 2 || isPhase3Discard;
  const canActInTurn = !isInteractionBlocked && isMyTurn && isActionPhase;
  const canUseSkill =
    !isInteractionBlocked &&
    !skillsSuppressed &&
    isMyTurn &&
    (isMock || currentPhase === 2);
  const canUseSidAnytime =
    !isInteractionBlocked &&
    !skillsSuppressed &&
    !hasBlockingPrompt &&
    (myHp ?? 0) > 0 &&
    (myHp ?? 0) < (myMaxHp ?? 0);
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
  const activeSkillCharacters = characters.filter(
    (character) => character.isActiveSkill
  );

  return (
    <section
      className={`game-table__action-bar${
        isInteractionBlocked ? " game-table__action-bar--locked" : ""
      }`}
    >
      <div className="game-table__action-left">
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
          {onTriggerSkill &&
            activeSkillCharacters.map((character) => {
              const skillCap = myCapabilities?.activeSkills.find(
                (s) =>
                  s.characterId === character.id ||
                  s.characterName === character.name
              );
              const isAnytimeSkill = skillCap
                ? Boolean(skillCap.allowOutOfTurn)
                : character.name === "Sid Ketchum";
              const characterCanUse = isAnytimeSkill
                ? canUseSidAnytime
                : canUseSkill;
              return (
                <button
                  key={character.id}
                  type="button"
                  onClick={() => onTriggerSkill(character.id)}
                  disabled={!characterCanUse}
                  className={`game-table__btn game-table__btn--skill${
                    isSkillMode ? " game-table__btn--skill-active" : ""
                  }`}
                >
                  {t("table.skillLabel", { name: character.name })}
                </button>
              );
            })}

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
            disabled={
              isInteractionBlocked ||
              (!isSkillMode &&
                (!canActInTurn ||
                  (!selectedCard &&
                    !selectedGreenCard &&
                    !selectedTargetId &&
                    !activeSkillHint &&
                    phase3DiscardCount === 0)))
            }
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
