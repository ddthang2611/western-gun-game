import React, { useState } from "react";
import type { PendingLuckyDukePickInfo } from "@core/domain/types";
import { useI18n } from "@core/i18n";
import { Button, CardView, Panel } from "@shared-ui/primitives";
import { DesktopDialog } from "../../../components/DesktopDialog/DesktopDialog";
import "./DesktopLuckyDukeModal.scss";

export interface DesktopLuckyDukeModalProps {
  pick: PendingLuckyDukePickInfo;
  disabled?: boolean;
  onPickCard: (cardId: string) => void;
}

export const DesktopLuckyDukeModal: React.FC<DesktopLuckyDukeModalProps> = ({
  pick,
  disabled = false,
  onPickCard,
}) => {
  const { t } = useI18n();
  const selectionKey = `${pick.reason}:${pick.drawnCards
    .map((c) => c.id)
    .join(",")}`;
  const [selectionState, setSelectionState] = useState<{
    key: string;
    cardId: string | null;
  }>({ key: selectionKey, cardId: null });

  const selectedCardId =
    selectionState.key === selectionKey ? selectionState.cardId : null;

  const reasonLabel = t(
    `modals.luckyDuke.reason.${pick.reason}`,
    undefined,
    pick.reason
  );

  return (
    <DesktopDialog isOpen={true} size="medium">
      <DesktopDialog.Header
        title={t("modals.luckyDuke.title", { reason: reasonLabel })}
        subtitle={t("modals.luckyDuke.subtitle")}
      />

      <DesktopDialog.Body>
        <Panel>
          <div className="lucky-duke-modal__cards">
            {pick.drawnCards.map((card) => {
              const badgeLabel =
                pick.reason === "DYNAMITE"
                  ? card.matches
                    ? t("modals.luckyDuke.safe")
                    : t("modals.luckyDuke.explodes")
                  : card.matches
                  ? t("modals.luckyDuke.pass")
                  : t("modals.luckyDuke.fail");

              return (
                <div key={card.id} className="lucky-duke-modal__option">
                  <CardView
                    card={card}
                    isMini={false}
                    isPlayable={!disabled}
                    isDisabled={disabled}
                    isSelected={!disabled && selectedCardId === card.id}
                    onClick={() => {
                      if (disabled) return;
                      setSelectionState((prev) => ({
                        key: selectionKey,
                        cardId:
                          prev.key === selectionKey && prev.cardId === card.id
                            ? null
                            : card.id,
                      }));
                    }}
                  />
                  <span
                    className={`lucky-duke-modal__badge ${
                      card.matches
                        ? "lucky-duke-modal__badge--pass"
                        : "lucky-duke-modal__badge--fail"
                    }`}
                  >
                    {badgeLabel}
                  </span>
                </div>
              );
            })}
          </div>
        </Panel>
      </DesktopDialog.Body>

      <DesktopDialog.Footer>
        <Button
          variant="primary"
          disabled={disabled || !selectedCardId}
          onClick={() =>
            !disabled && selectedCardId && onPickCard(selectedCardId)
          }
        >
          {t("modals.luckyDuke.confirm")}
        </Button>
      </DesktopDialog.Footer>
    </DesktopDialog>
  );
};
