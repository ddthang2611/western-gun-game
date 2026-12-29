import { useState } from "react";
import type {
  LuckyDukeCardOption,
  PendingLuckyDukePickInfo,
} from "@core/domain/types";
import { useI18n } from "@core/i18n";

export interface UseLuckyDukeModalParams {
  pick: PendingLuckyDukePickInfo;
  disabled?: boolean;
  onPickCard: (cardId: string) => void;
}

// Manage Lucky Duke draw-check selection state
export function useLuckyDukeModal({
  pick,
  disabled = false,
  onPickCard,
}: UseLuckyDukeModalParams) {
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

  const toggleCard = (cardId: string) => {
    if (disabled) return;
    setSelectionState((prev) => ({
      key: selectionKey,
      cardId:
        prev.key === selectionKey && prev.cardId === cardId ? null : cardId,
    }));
  };

  const getBadgeLabel = (card: LuckyDukeCardOption) =>
    pick.reason === "DYNAMITE"
      ? card.matches
        ? t("modals.luckyDuke.safe")
        : t("modals.luckyDuke.explodes")
      : card.matches
      ? t("modals.luckyDuke.pass")
      : t("modals.luckyDuke.fail");

  const confirmPick = () => {
    if (!disabled && selectedCardId) {
      onPickCard(selectedCardId);
    }
  };

  return {
    selectedCardId,
    title: t("modals.luckyDuke.title", { reason: reasonLabel }),
    subtitle: t("modals.luckyDuke.subtitle"),
    confirmLabel: t("modals.luckyDuke.confirm"),
    toggleCard,
    getBadgeLabel,
    confirmPick,
  };
}
