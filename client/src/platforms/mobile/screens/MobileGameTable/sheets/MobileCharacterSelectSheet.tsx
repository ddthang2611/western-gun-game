import React from "react";
import type { Character, RoleType } from "@core/domain/types";
import type { HpRuleType } from "@core/table/modals/types";
import { useCharacterSelectModal } from "@core/table/modals/useCharacterSelectModal";
import { useI18n } from "@core/i18n";
import {
  BulletMeter,
  Button,
  CardTooltipContent,
  CharacterPortrait,
  Panel,
} from "@shared-ui/primitives";
import { MobileBottomSheet } from "../../../components/MobileBottomSheet/MobileBottomSheet";
import { MobileCardPopover } from "../../../components/MobilePopover/MobileCardPopover";
import "./MobileSheets.scss";

export interface MobileCharacterSelectSheetProps {
  candidates: Character[];
  dualMode?: boolean;
  hpRule?: HpRuleType;
  isSheriff?: boolean;
  myRole?: RoleType;
  onConfirm: (selected: Character[]) => void;
  onCancel?: () => void;
}

export const MobileCharacterSelectSheet: React.FC<
  MobileCharacterSelectSheetProps
> = ({
  candidates,
  dualMode = false,
  hpRule = "strict",
  isSheriff = false,
  myRole,
  onConfirm,
  onCancel,
}) => {
  const { t, tChar, tRole } = useI18n();
  const {
    targetCount,
    selectedIds,
    selectedChars,
    timeLeft,
    calculatedHp,
    isComplete,
    toggleSelect,
    handleConfirm,
  } = useCharacterSelectModal({
    candidates,
    dualMode,
    hpRule,
    isSheriff,
    onConfirm,
  });

  const hpBonusLabel = isSheriff
    ? t("modals.charSelect.sheriffBonus")
    : t("modals.charSelect.baseBonus");
  const effectiveRole = myRole || (isSheriff ? "sheriff" : undefined);
  const roleLabel = effectiveRole ? tRole(effectiveRole).toUpperCase() : undefined;
  const candidateCount = candidates.length;
  const isScrollable = candidateCount > 6;
  const cols =
    candidateCount <= 2
      ? Math.max(1, candidateCount)
      : candidateCount <= 4
        ? 2
        : 3;
  const rows =
    candidateCount <= 2
      ? 1
      : candidateCount <= 6
        ? 2
        : Math.ceil(candidateCount / 3);

  return (
    <MobileBottomSheet isOpen={true} variant="center" onClose={onCancel}>
      <MobileBottomSheet.Header
        title={t("modals.charSelect.title", {
          selected: selectedIds.length,
          target: targetCount,
        })}
        subtitle={
          roleLabel ? (
            <div className="m-sheet__role-banner">
              <span className="m-sheet__role-prefix">
                {t("modals.charSelect.youAre")}
              </span>
              <span
                className={`m-sheet__role-value m-sheet__role-value--${effectiveRole}`}
              >
                {roleLabel}
              </span>
            </div>
          ) : undefined
        }
        extra={
          <span
            className={`m-sheet__timer${
              timeLeft <= 5 ? " m-sheet__timer--urgent" : ""
            }`}
          >
            {timeLeft}s
          </span>
        }
      />

      <MobileBottomSheet.Body>
        <div
          className={`m-sheet__char-grid${
            isScrollable
              ? " m-sheet__char-grid--scrollable"
              : " m-sheet__char-grid--fit"
          }`}
          data-candidate-count={candidateCount}
          style={
            {
              "--char-cols": cols,
              "--char-rows": rows,
            } as React.CSSProperties
          }
        >
          {candidates.map((ch) => {
            const loc = tChar(ch);
            const isSelected = selectedIds.includes(ch.id);
            return (
              <MobileCardPopover
                key={ch.id}
                touchMode="hold"
                content={
                  <CardTooltipContent
                    primaryDesc={loc.primary.desc}
                    secondaryDesc={loc.secondary?.desc}
                  />
                }
              >
                <button
                  type="button"
                  aria-label={loc.primary.name || ch.name}
                  aria-pressed={isSelected}
                  onClick={() => toggleSelect(ch)}
                  className={`m-sheet__char-card${
                    isSelected ? " m-sheet__char-card--selected" : ""
                  }`}
                >
                  <CharacterPortrait character={ch} size="modal" />
                </button>
              </MobileCardPopover>
            );
          })}
        </div>

        <Panel className="m-sheet__hp-panel">
          <div className="m-sheet__hp-row">
            <span className="m-sheet__section-label">
              {t("modals.charSelect.maxHp", {
                bonus: hpBonusLabel,
              })}
            </span>
            <div className="m-sheet__hp-meter">
              {selectedChars.length > 0 ? (
                <BulletMeter
                  currentHp={calculatedHp}
                  maxHp={calculatedHp}
                  size="small"
                  orientation="horizontal"
                />
              ) : (
                <span className="m-sheet__hp-empty">—</span>
              )}
            </div>
          </div>
        </Panel>
      </MobileBottomSheet.Body>

      <MobileBottomSheet.Footer>
        {onCancel && (
          <Button variant="secondary" onClick={onCancel}>
            {t("common.cancel")}
          </Button>
        )}
        <Button variant="primary" disabled={!isComplete} onClick={handleConfirm}>
          {t("modals.charSelect.lockIn", {
            selected: selectedIds.length,
            target: targetCount,
          })}
        </Button>
      </MobileBottomSheet.Footer>
    </MobileBottomSheet>
  );
};
