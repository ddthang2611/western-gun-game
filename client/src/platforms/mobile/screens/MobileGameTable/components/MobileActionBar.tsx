import React, { useEffect, useState } from "react";
import type { Card, GreenCard } from "@core/domain/types";
import { useI18n } from "@core/i18n";
import "./MobileActionBar.scss";

export interface MobileActionBarProps {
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
  onPlayCard: () => void;
  onRicochetEquip?: () => void;
  onConfirmSkill?: () => void;
  onCancel: () => void;
  onEndTurn: () => void;
}

export const MobileActionBar: React.FC<MobileActionBarProps> = ({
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
  onPlayCard,
  onRicochetEquip,
  onConfirmSkill,
  onCancel,
  onEndTurn,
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
      setLiveRemainingMs(Math.max(0, initialMs - (Date.now() - syncedAt)));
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
      ? " m-actionbar__timer--urgent"
      : timerSeconds <= 10
      ? " m-actionbar__timer--warn"
      : "";
  const isBlocked = isLocked || isArenaLocked;
  const isPhase3Discard = !isMock && isMyTurn && currentPhase === 3;
  const isActionPhase = isMock || currentPhase === 2 || isPhase3Discard;
  const canActInTurn = !isBlocked && isMyTurn && isActionPhase;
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
      <div className="m-actionbar__hint-slot">
        {isLocked ? (
          <span className="m-actionbar__hint m-actionbar__hint--warn">
            {t("table.matchPausedLock")}
          </span>
        ) : activeSkillHint ? (
          <span className="m-actionbar__hint m-actionbar__hint--skill">
            {activeSkillHint}
          </span>
        ) : isPhase3Discard && excessCardsCount > 0 ? (
          <span className="m-actionbar__hint m-actionbar__hint--warn">
            {t("table.excessDiscardHint", { count: excessCardsCount })}
          </span>
        ) : null}
      </div>

      <div className="m-actionbar__row">
        {timerSeconds !== null && (
          <span className={`m-actionbar__timer${timerTone}`}>
            {timerSeconds}s
          </span>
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

        {!isSkillMode && canRicochetEquip && onRicochetEquip && (
          <button
            type="button"
            onClick={onRicochetEquip}
            disabled={!canActInTurn}
            className="m-actionbar__btn m-actionbar__btn--skill"
          >
            {t("table.ricochetEquip")}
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
    </section>
  );
};
