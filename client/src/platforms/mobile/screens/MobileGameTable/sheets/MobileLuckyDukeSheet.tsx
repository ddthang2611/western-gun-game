import React, { useState } from "react";
import type { PendingLuckyDukePickInfo } from "@core/domain/types";
import { useI18n } from "@core/i18n";
import { Button, CardView, Panel } from "@shared-ui/primitives";
import { MobileBottomSheet } from "../../../components/MobileBottomSheet/MobileBottomSheet";
import "./MobileSheets.scss";

export interface MobileLuckyDukeSheetProps {
  pick: PendingLuckyDukePickInfo;
  disabled?: boolean;
  onPickCard: (cardId: string) => void;
}

export const MobileLuckyDukeSheet: React.FC<MobileLuckyDukeSheetProps> = ({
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
    <MobileBottomSheet isOpen={true} variant="center">
      <MobileBottomSheet.Header
        title={t("modals.luckyDuke.title", { reason: reasonLabel })}
        subtitle={t("modals.luckyDuke.subtitle")}
      />
      <MobileBottomSheet.Body>
        <Panel>
          <div className="m-sheet__cards-center">
            {pick.drawnCards.map((card) => {
              const label =
                pick.reason === "DYNAMITE"
                  ? card.matches
                    ? t("modals.luckyDuke.safe")
                    : t("modals.luckyDuke.explodes")
                  : card.matches
                  ? t("modals.luckyDuke.pass")
                  : t("modals.luckyDuke.fail");
              return (
                <div key={card.id} className="m-sheet__lucky-opt">
                  <CardView
                    card={card}
                    isMini={true}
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
                    className={`m-sheet__lucky-badge ${
                      card.matches
                        ? "m-sheet__lucky-badge--pass"
                        : "m-sheet__lucky-badge--fail"
                    }`}
                  >
                    {label}
                  </span>
                </div>
              );
            })}
          </div>
        </Panel>
      </MobileBottomSheet.Body>
      <MobileBottomSheet.Footer>
        <Button
          variant="primary"
          disabled={disabled || !selectedCardId}
          onClick={() =>
            !disabled && selectedCardId && onPickCard(selectedCardId)
          }
        >
          {t("modals.luckyDuke.confirm")}
        </Button>
      </MobileBottomSheet.Footer>
    </MobileBottomSheet>
  );
};
