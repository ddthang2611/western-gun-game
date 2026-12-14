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
  DesktopDialog,
  ModalPlayerName,
} from "../../../components/DesktopDialog/DesktopDialog";
import "./DesktopGeneralStoreModal.scss";

export interface DesktopGeneralStoreModalProps {
  store: GeneralStoreInfo;
  myPlayerId: string;
  players: Player[];
  disabled?: boolean;
  onPickCard: (cardId: string) => void;
}

export const DesktopGeneralStoreModal: React.FC<
  DesktopGeneralStoreModalProps
> = ({ store, myPlayerId, players, disabled = false, onPickCard }) => {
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
  const originName = store.originPlayerName || t("common.player");
  const pickerPlayer = players.find((p) => p.id === store.currentPickerId);
  const currentPickerName =
    store.currentPickerName || pickerPlayer?.name || t("common.unknown");
  const remainingOrderIds = store.draftOrder.slice(store.currentPickerIndex);
  const remainingOrderNodes = remainingOrderIds.map((id, idx) => {
    const name = players.find((p) => p.id === id)?.name || id;
    return (
      <React.Fragment key={`${id}-${idx}`}>
        {idx > 0 && <span className="general-store__order-arrow">{"->"}</span>}
        <ModalPlayerName name={name} />
      </React.Fragment>
    );
  });

  const ORIGIN_MARKER = "__WG_ORIGIN_PLAYER__";
  const PICKER_MARKER = "__WG_PICKER_PLAYER__";
  const ORDER_MARKER = "__WG_DRAFT_ORDER__";
  const headerTitle = renderWithPlayerHighlights(
    t("modals.generalStore.title", { name: ORIGIN_MARKER }),
    [{ marker: ORIGIN_MARKER, node: <ModalPlayerName name={originName} /> }]
  );
  const pickerLabel = isMyPick
    ? renderWithPlayerHighlights(
        t("modals.generalStore.yourPick", { order: ORDER_MARKER }),
        [{ marker: ORDER_MARKER, node: <>{remainingOrderNodes}</> }]
      )
    : renderWithPlayerHighlights(
        t("modals.generalStore.picking", {
          name: PICKER_MARKER,
          order: ORDER_MARKER,
        }),
        [
          {
            marker: PICKER_MARKER,
            node: <ModalPlayerName name={currentPickerName} />,
          },
          { marker: ORDER_MARKER, node: <>{remainingOrderNodes}</> },
        ]
      );

  return (
    <DesktopDialog isOpen={true} size="medium">
      <DesktopDialog.Header title={headerTitle} subtitle={pickerLabel} />

      <DesktopDialog.Body>
        <Panel>
          <div className="general-store__pool">
            {store.pool.map((card) => (
              <div key={card.id} className="general-store__card">
                <CardView
                  card={card}
                  isMini={false}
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
              </div>
            ))}
          </div>
        </Panel>
      </DesktopDialog.Body>

      <DesktopDialog.Footer>
        <div className="general-store__actions">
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
        </div>
      </DesktopDialog.Footer>
    </DesktopDialog>
  );
};
