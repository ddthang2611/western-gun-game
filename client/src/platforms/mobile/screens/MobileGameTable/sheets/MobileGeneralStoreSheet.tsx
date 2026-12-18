import React, { useState } from "react";
import type { GeneralStoreInfo, Player } from "@core/domain/types";
import { useI18n } from "@core/i18n";
import { Button, CardView, Panel } from "@shared-ui/primitives";
import { MobileBottomSheet } from "../../../components/MobileBottomSheet/MobileBottomSheet";
import { MobileCountdown } from "../../../components/MobileCountdown/MobileCountdown";
import "./MobileSheets.scss";

export interface MobileGeneralStoreSheetProps {
  store: GeneralStoreInfo;
  myPlayerId: string;
  players: Player[];
  disabled?: boolean;
  turnTimer?: {
    remainingMs: number;
    durationMs: number;
    isPaused?: boolean;
  } | null;
  stateSeq?: number;
  onPickCard: (cardId: string) => void;
}

export const MobileGeneralStoreSheet: React.FC<
  MobileGeneralStoreSheetProps
> = ({
  store,
  myPlayerId,
  players,
  disabled = false,
  turnTimer,
  stateSeq,
  onPickCard,
}) => {
  const { t } = useI18n();
  const isMyPick = store.currentPickerId === myPlayerId;
  const canPick = isMyPick && !disabled;
  const defaultCardId =
    isMyPick && store.pool.length === 1 ? store.pool[0].id : null;
  const selectionKey = `${store.currentPickerId}:${store.pool.length}`;
  const [selectionState, setSelectionState] = useState<{
    key: string;
    cardId: string | null;
  }>({ key: selectionKey, cardId: defaultCardId });

  const selectedCardId =
    selectionState.key === selectionKey
      ? selectionState.cardId
      : defaultCardId;
  const pickerPlayer = players.find((p) => p.id === store.currentPickerId);
  const currentPickerName =
    store.currentPickerName || pickerPlayer?.name || t("common.unknown");

  const orderEntries = store.draftOrder
    .slice(store.currentPickerIndex)
    .map((id, idx) => ({
      key: `${id}-${idx}`,
      name:
        id === myPlayerId
          ? t("common.you", undefined, "You")
          : players.find((p) => p.id === id)?.name || id,
      isCurrent: idx === 0,
      isMe: id === myPlayerId,
    }));

  return (
    <MobileBottomSheet isOpen={true} variant={isMyPick ? "center" : "peek"}>
      <MobileBottomSheet.Header
        title={t("mobile.generalStore.title")}
        subtitle={
          <span
            className={`m-sheet__store-status${
              isMyPick ? " m-sheet__store-status--mine" : ""
            }`}
          >
            {isMyPick
              ? t("mobile.generalStore.yourPick")
              : t("mobile.generalStore.picking", { name: currentPickerName })}
          </span>
        }
        extra={
          <MobileCountdown
            turnTimer={turnTimer}
            stateSeq={stateSeq}
            isPaused={disabled}
          />
        }
      />
      <MobileBottomSheet.Body>
        <ol className="m-sheet__store-order">
          {orderEntries.map((entry) => (
            <li
              key={entry.key}
              className={[
                "m-sheet__store-order-item",
                entry.isCurrent ? "m-sheet__store-order-item--current" : "",
                entry.isMe ? "m-sheet__store-order-item--me" : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {entry.name}
            </li>
          ))}
        </ol>
        <Panel>
          <div
            className={`m-sheet__cards-center${
              canPick ? " m-sheet__cards-wrap--defense" : ""
            }`}
          >
            {store.pool.map((card) => (
              <CardView
                key={card.id}
                card={card}
                isMini={true}
                isPlayable={canPick}
                isDisabled={!canPick}
                isSelected={canPick && selectedCardId === card.id}
                onClick={() => {
                  if (!canPick) return;
                  setSelectionState((prev) => ({
                    key: selectionKey,
                    cardId:
                      prev.key === selectionKey && prev.cardId === card.id
                        ? null
                        : card.id,
                  }));
                }}
              />
            ))}
          </div>
        </Panel>
      </MobileBottomSheet.Body>
      {isMyPick && (
        <MobileBottomSheet.Footer>
          <Button
            variant="primary"
            disabled={!canPick || !selectedCardId}
            onClick={() =>
              canPick && selectedCardId && onPickCard(selectedCardId)
            }
          >
            {t("modals.generalStore.takeCard")}
          </Button>
        </MobileBottomSheet.Footer>
      )}
    </MobileBottomSheet>
  );
};
