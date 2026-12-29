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
  const {
    isPhase3Discard,
    canActInTurn,
    canPlayNow,
    canCancel,
    primaryLabel,
    activeSkillItems,
  } = useActionBarState({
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
  });

  return (
    <section className="m-actionbar" aria-label="Action Controls">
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
          ) : activeSkillItems.length > 0 && onTriggerSkill ? (
            <ActiveSkillButtons
              items={activeSkillItems}
              isSkillMode={isSkillMode}
              compactLabel={true}
              maxCount={1}
              buttonClassName="m-actionbar__btn m-actionbar__btn--skill"
              activeClassName="m-actionbar__btn--skill-active"
              onTriggerSkill={onTriggerSkill}
            />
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
            disabled={!canCancel}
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
