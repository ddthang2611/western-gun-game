import React from "react";
import type { Character } from "@core/domain/types";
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
import { DesktopDialog } from "../../../components/DesktopDialog/DesktopDialog";
import { DesktopPopover } from "../../../components/DesktopPopover/DesktopPopover";
import "./DesktopCharacterSelectModal.scss";

export interface DesktopCharacterSelectModalProps {
  candidates: Character[];
  dualMode?: boolean;
  hpRule?: HpRuleType;
  isSheriff?: boolean;
  onConfirm: (selected: Character[]) => void;
  onCancel?: () => void;
}

export const DesktopCharacterSelectModal: React.FC<
  DesktopCharacterSelectModalProps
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
    <DesktopDialog isOpen={true} size="large" onClose={onCancel}>
      <DesktopDialog.Header
        title={t("modals.charSelect.title", {
          selected: selectedIds.length,
          total: targetCount,
        })}
        extra={
          <div
            className={`char-select__timer ${
              timeLeft <= 5 ? "char-select__timer--urgent" : ""
            }`.trim()}
          >
            {timeLeft}s
          </div>
        }
      />

      <DesktopDialog.Body>
        <Panel>
          <div className="char-select__grid">
            {candidates.map((char) => {
              const charLoc = tChar(char);
              const isSelected = selectedIds.includes(char.id);
              return (
                <DesktopPopover
                  key={char.id}
                  content={
                    <CardTooltipContent
                      primaryDesc={charLoc.primary.desc}
                      secondaryDesc={charLoc.secondary?.desc}
                    />
                  }
                  delayMs={200}
                >
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => toggleSelect(char)}
                    className={`char-select__candidate-card ${
                      isSelected ? "char-select__candidate-card--selected" : ""
                    }`.trim()}
                  >
                    <CharacterPortrait character={char} size="modal" />
                  </button>
                </DesktopPopover>
              );
            })}
          </div>
        </Panel>

        <Panel
          headerExtra={
            selectedChars.length > 0 ? (
              <div className="char-select__preview-hp">
                <span className="char-select__preview-hp-label">
                  {t("modals.charSelect.maxHp", {
                    rule: t(`modals.charSelect.rule.${hpRule}`),
                  })}
                </span>
                <BulletMeter
                  currentHp={calculatedHp}
                  maxHp={calculatedHp}
                  size="small"
                  orientation="horizontal"
                  showText={false}
                />
              </div>
            ) : undefined
          }
        >
          <div className="char-select__preview-list">
            {selectedChars.length === 0 ? (
              <span className="char-select__preview-empty">
                {t("modals.charSelect.emptyPreview", { total: targetCount })}
              </span>
            ) : (
              selectedChars.map((c) => (
                <div key={c.id} className="char-select__preview-card">
                  <CharacterPortrait character={c} size="modal" />
                </div>
              ))
            )}
          </div>
        </Panel>
      </DesktopDialog.Body>

      <DesktopDialog.Footer>
        {onCancel && (
          <Button variant="secondary" onClick={onCancel}>
            {t("common.cancel")}
          </Button>
        )}
        <Button
          variant="primary"
          disabled={!isComplete}
          onClick={handleConfirm}
        >
          {t("modals.charSelect.confirmBtn", {
            selected: selectedIds.length,
            total: targetCount,
          })}
        </Button>
      </DesktopDialog.Footer>
    </DesktopDialog>
  );
};
