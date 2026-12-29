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
import { DesktopDialog } from "../../../components/DesktopDialog/DesktopDialog";
import { DesktopPopover } from "../../../components/DesktopPopover/DesktopPopover";
import "./DesktopCharacterSelectModal.scss";

export interface DesktopCharacterSelectModalProps {
  candidates: Character[];
  dualMode?: boolean;
  hpRule?: HpRuleType;
  isSheriff?: boolean;
  myRole?: RoleType;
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

  const effectiveRole = myRole || (isSheriff ? "sheriff" : undefined);
  const roleLabel = effectiveRole ? tRole(effectiveRole).toUpperCase() : undefined;
  const candidateCount = candidates.length;
  const isScrollable = candidateCount > 6;
  const cols =
    candidateCount <= 3
      ? Math.max(1, candidateCount)
      : candidateCount === 4
        ? 2
        : 3;
  const rows =
    candidateCount <= 3
      ? 1
      : candidateCount <= 6
        ? 2
        : Math.ceil(candidateCount / 3);

  return (
    <DesktopDialog isOpen={true} size="medium" onClose={onCancel}>
      <DesktopDialog.Header
        title={t("modals.charSelect.title", {
          selected: selectedIds.length,
          target: targetCount,
        })}
        subtitle={
          roleLabel ? (
            <div className="char-select__role-banner">
              <span className="char-select__role-prefix">
                {t("modals.charSelect.youAre")}
              </span>
              <span
                className={`char-select__role-value char-select__role-value--${effectiveRole}`}
              >
                {roleLabel}
              </span>
            </div>
          ) : undefined
        }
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
        <div className="char-select__layout">
          <Panel
            className={`char-select__grid-panel ${
              isScrollable
                ? "char-select__grid-panel--scrollable"
                : "char-select__grid-panel--fit"
            }`}
          >
            <div
              className={`char-select__grid ${
                isScrollable
                  ? "char-select__grid--scrollable"
                  : "char-select__grid--fit"
              }`}
              style={
                {
                  "--char-cols": cols,
                  "--char-rows": rows,
                } as React.CSSProperties
              }
            >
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
                    delayMs={150}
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

        </div>
      </DesktopDialog.Body>

      <DesktopDialog.Footer
        hint={
          <div className="char-select__hp-summary">
            <span className="char-select__hp-label">
              {t("modals.charSelect.yourHp")}
            </span>
            <div className="char-select__hp-meter">
              {selectedChars.length > 0 ? (
                <BulletMeter
                  currentHp={calculatedHp}
                  maxHp={calculatedHp}
                  size="small"
                  orientation="horizontal"
                  showText={false}
                />
              ) : (
                <span className="char-select__hp-empty">—</span>
              )}
            </div>
          </div>
        }
      >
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
          {t("common.confirm")}
        </Button>
      </DesktopDialog.Footer>
    </DesktopDialog>
  );
};
