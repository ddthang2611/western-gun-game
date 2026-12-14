import React from "react";
import type { Character } from "@core/domain/types";
import type { HpRuleType } from "@core/table/modals/types";
import { useCharacterSelectModal } from "@core/table/modals/useCharacterSelectModal";
import { useI18n } from "@core/i18n";
import {
  BulletMeter,
  Button,
  CharacterPortrait,
  Panel,
} from "@shared-ui/primitives";
import { MobileBottomSheet } from "../../../components/MobileBottomSheet/MobileBottomSheet";
import "./MobileSheets.scss";

export interface MobileCharacterSelectSheetProps {
  candidates: Character[];
  dualMode?: boolean;
  hpRule?: HpRuleType;
  isSheriff?: boolean;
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
  onConfirm,
  onCancel,
}) => {
  const { t, tChar } = useI18n();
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

  return (
    <MobileBottomSheet isOpen={true} onClose={onCancel}>
      <MobileBottomSheet.Header
        title={t("modals.charSelect.title", {
          selected: selectedIds.length,
          total: targetCount,
        })}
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
        <div className="m-sheet__char-grid">
          {candidates.map((ch) => {
            const loc = tChar(ch);
            const isSelected = selectedIds.includes(ch.id);
            return (
              <button
                key={ch.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => toggleSelect(ch)}
                className={`m-sheet__char-card${
                  isSelected ? " m-sheet__char-card--selected" : ""
                }`}
              >
                <CharacterPortrait character={ch} size="modal" />
                <div className="m-sheet__char-name">
                  {loc.primary.name || ch.name}
                </div>
                <div className="m-sheet__char-desc">
                  {loc.primary.desc || ch.desc}
                </div>
              </button>
            );
          })}
        </div>

        {selectedChars.length > 0 && (
          <Panel>
            <div className="m-sheet__hp-row">
              <span className="m-sheet__section-label">
                {t("modals.charSelect.maxHp", {
                  rule: t(`modals.charSelect.rule.${hpRule}`),
                })}
              </span>
              <BulletMeter
                currentHp={calculatedHp}
                maxHp={calculatedHp}
                size="small"
                orientation="horizontal"
              />
            </div>
          </Panel>
        )}
      </MobileBottomSheet.Body>

      <MobileBottomSheet.Footer>
        {onCancel && (
          <Button variant="secondary" onClick={onCancel}>
            {t("common.cancel")}
          </Button>
        )}
        <Button variant="primary" disabled={!isComplete} onClick={handleConfirm}>
          {t("modals.charSelect.confirmBtn", {
            selected: selectedIds.length,
            total: targetCount,
          })}
        </Button>
      </MobileBottomSheet.Footer>
    </MobileBottomSheet>
  );
};
