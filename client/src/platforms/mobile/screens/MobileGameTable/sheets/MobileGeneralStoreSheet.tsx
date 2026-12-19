import React, { useState } from "react";
import type { GeneralStoreInfo, Player } from "@core/domain/types";
import { useI18n } from "@core/i18n";
import {
  Button,
  CardView,
  Panel,
  renderWithPlayerHighlights,
} from "@shared-ui/primitives";
import {
  MobileBottomSheet,
  SheetPlayerName,
} from "../../../components/MobileBottomSheet/MobileBottomSheet";
import "./MobileSheets.scss";

export interface MobileGeneralStoreSheetProps {
  store: GeneralStoreInfo;
  myPlayerId: string;
  players: Player[];
  disabled?: boolean;
  onPickCard: (cardId: string) => void;
}

export const MobileGeneralStoreSheet: React.FC<
  MobileGeneralStoreSheetProps
> = ({ store, myPlayerId, players, disabled = false, onPickCard }) => {
  const { t, tCard } = useI18n();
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
  const originName = store.originPlayerName || t("common.player");
  const pickerPlayer = players.find((p) => p.id === store.currentPickerId);
  const currentPickerName =
    store.currentPickerName || pickerPlayer?.name || t("common.unknown");

  const remainingOrderNodes = store.draftOrder
    .slice(store.currentPickerIndex)
    .map((id, idx) => {
      const name = players.find((p) => p.id === id)?.name || id;
      return (
        <React.Fragment key={`${id}-${idx}`}>
          {idx > 0 && " → "}
          <SheetPlayerName name={name} />
        </React.Fragment>
      );
    });

  const headerTitle = isMyPick
    ? tCard({ name: "GENERAL STORE" }).primary.name
    : renderWithPlayerHighlights(
        t("modals.generalStore.title", { name: "__WG_ORIGIN__" }),
        [{ marker: "__WG_ORIGIN__", node: <SheetPlayerName name={originName} /> }]
      );
  const subtitle = isMyPick
    ? renderWithPlayerHighlights(
        t("modals.generalStore.yourPick", { order: "__WG_ORDER__" }),
        [{ marker: "__WG_ORDER__", node: <>{remainingOrderNodes}</> }]
      )
    : renderWithPlayerHighlights(
        t("modals.generalStore.picking", {
          name: "__WG_PICKER__",
          order: "__WG_ORDER__",
        }),
        [
          {
            marker: "__WG_PICKER__",
            node: <SheetPlayerName name={currentPickerName} />,
          },
          { marker: "__WG_ORDER__", node: <>{remainingOrderNodes}</> },
        ]
      );

  return (
    <MobileBottomSheet isOpen={true} variant="center">
      <MobileBottomSheet.Header title={headerTitle} subtitle={subtitle} />
      <MobileBottomSheet.Body>
        <Panel>
          <div className="m-sheet__cards-center">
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
      <MobileBottomSheet.Footer>
        <Button
          variant="primary"
          disabled={!canPick || !selectedCardId}
          onClick={() =>
            canPick && selectedCardId && onPickCard(selectedCardId)
          }
        >
          {isMyPick
            ? t("modals.generalStore.takeCard")
            : t("modals.generalStore.waitingBtn")}
        </Button>
      </MobileBottomSheet.Footer>
    </MobileBottomSheet>
  );
};
