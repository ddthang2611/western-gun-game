import React, { useState } from "react";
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
  const { t, tChar, tRole, bilingualCards } = useI18n();
  const [inspectedCharId, setInspectedCharId] = useState<string | null>(null);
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

  const activeCandidate =
    candidates.find((c) => c.id === inspectedCharId) ??
    selectedChars[selectedChars.length - 1] ??
    null;
  const activeLoc = activeCandidate ? tChar(activeCandidate) : null;
  const hpBonusLabel = isSheriff
    ? t("modals.charSelect.sheriffBonus")
    : t("modals.charSelect.baseBonus");
  const effectiveRole = myRole || (isSheriff ? "sheriff" : undefined);
  const roleLabel = effectiveRole ? tRole(effectiveRole).toUpperCase() : undefined;

  return (
    <DesktopDialog isOpen={true} size="large" onClose={onCancel}>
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
          <Panel className="char-select__grid-panel">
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
                    delayMs={150}
                  >
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onMouseEnter={() => setInspectedCharId(char.id)}
                      onFocus={() => setInspectedCharId(char.id)}
                      onClick={() => {
                        setInspectedCharId(char.id);
                        toggleSelect(char);
                      }}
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
            className="char-select__preview-panel"
            headerExtra={
              <div className="char-select__preview-hp">
                <span className="char-select__preview-hp-label">
                  {t("modals.charSelect.maxHp", {
                    bonus: hpBonusLabel,
                  })}
                </span>
                <div className="char-select__preview-hp-meter">
                  {selectedChars.length > 0 ? (
                    <BulletMeter
                      currentHp={calculatedHp}
                      maxHp={calculatedHp}
                      size="small"
                      orientation="horizontal"
                      showText={false}
                    />
                  ) : (
                    <span className="char-select__preview-hp-empty">—</span>
                  )}
                </div>
              </div>
            }
          >
            {!activeCandidate || !activeLoc ? (
              <div className="char-select__preview-empty">
                {t("modals.charSelect.emptyPreview")}
              </div>
            ) : (
              <div className="char-select__preview-detail">
                <div className="char-select__preview-top">
                  <div className="char-select__preview-card">
                    <CharacterPortrait character={activeCandidate} size="modal" />
                  </div>
                  <div className="char-select__preview-meta">
                    <h4 className="char-select__preview-name">
                      {activeLoc.primary.name}
                    </h4>
                    {activeCandidate.isActiveSkill && (
                      <span className="char-select__preview-skill">
                        {activeCandidate.skillName ||
                          t("popover.type.character")}
                      </span>
                    )}
                    <p className="char-select__preview-desc">
                      {activeLoc.primary.desc}
                    </p>
                    {bilingualCards && activeLoc.secondary?.desc && (
                      <p className="char-select__preview-desc char-select__preview-desc--secondary">
                        {activeLoc.secondary.desc}
                      </p>
                    )}
                  </div>
                </div>

                {selectedChars.length > 0 && (
                  <div className="char-select__selected-strip">
                    {selectedChars.map((c) => (
                      <span key={c.id} className="char-select__selected-chip">
                        {tChar(c).primary.name}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </Panel>
        </div>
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
          {t("modals.charSelect.lockIn", {
            selected: selectedIds.length,
            target: targetCount,
          })}
        </Button>
      </DesktopDialog.Footer>
    </DesktopDialog>
  );
};
