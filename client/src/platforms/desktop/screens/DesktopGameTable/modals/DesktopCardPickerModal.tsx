import React from "react";
import type { Card, GreenCard, Player } from "@core/domain/types";
import type {
  CardPickerAction,
  SelectedTargetCard,
} from "@core/table/modals/types";
import { useCardPickerModal } from "@core/table/modals/useCardPickerModal";
import { useI18n } from "@core/i18n";
import {
  Button,
  CardView,
  renderWithPlayerHighlights,
} from "@shared-ui/primitives";
import {
  DesktopDialog,
  ModalPlayerName,
} from "../../../components/DesktopDialog/DesktopDialog";
import "./DesktopCardPickerModal.scss";

export interface DesktopCardPickerModalProps {
  targetPlayer: Player;
  action: CardPickerAction;
  cardName?: string;
  allowHand?: boolean;
  allowInPlay?: boolean;
  onCancel?: () => void;
  onConfirm: (chosen: SelectedTargetCard) => void;
}

export const DesktopCardPickerModal: React.FC<DesktopCardPickerModalProps> = ({
  targetPlayer,
  action,
  cardName,
  allowHand = true,
  allowInPlay = true,
  onCancel,
  onConfirm,
}) => {
  const { t, tCard } = useI18n();
  const { selected, setSelected, equippedCards, judgementEntries } =
    useCardPickerModal(targetPlayer);

  const PLAYER_MARKER = "__WG_PICKER_TARGET__";
  const headerTitle = renderWithPlayerHighlights(
    action === "steal"
      ? t("modals.picker.stealTitle", { name: PLAYER_MARKER })
      : t("modals.picker.destroyTitle", { name: PLAYER_MARKER }),
    [{ marker: PLAYER_MARKER, node: <ModalPlayerName name={targetPlayer.name} /> }]
  );

  const confirmButtonText = selected
    ? action === "steal"
      ? t("modals.picker.confirmSteal", { label: selected.label })
      : t("modals.picker.confirmDestroy", { label: selected.label })
    : action === "steal"
    ? t("modals.picker.pickTargetSteal")
    : t("modals.picker.pickTargetDestroy");

  const hasInPlayTraps =
    (targetPlayer.greenCards?.length ?? 0) > 0 || judgementEntries.length > 0;
  const displayCardName = cardName
    ? tCard({ name: cardName }).primary.name
    : action === "steal"
    ? tCard({ name: "PANIC!" }).primary.name
    : tCard({ name: "CAT BALOU" }).primary.name;

  return (
    <DesktopDialog isOpen={true} size="medium" onClose={onCancel}>
      <DesktopDialog.Header
        title={headerTitle}
        subtitle={renderWithPlayerHighlights(
          t("modals.picker.actionDesc", {
            card: displayCardName,
            action:
              action === "steal"
                ? t("modals.picker.stealVerb")
                : t("modals.picker.destroyVerb"),
            name: PLAYER_MARKER,
          }),
          [
            {
              marker: PLAYER_MARKER,
              node: <ModalPlayerName name={targetPlayer.name} />,
            },
          ]
        )}
      />

      <DesktopDialog.Body>
        <div className="card-picker__zones">
          {allowHand && (
            <div
              className={`card-picker__zone${
                targetPlayer.handCount <= 0 ? " card-picker__zone--empty" : ""
              }`}
              aria-label={t("modals.picker.zoneHand", {
                count: targetPlayer.handCount,
              })}
            >
              <div className="card-picker__zone-title">
                {t("modals.picker.zoneHand", { count: targetPlayer.handCount })}
              </div>
              <div className="card-picker__card-list">
                {Array.from({ length: targetPlayer.handCount }).map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() =>
                      setSelected({
                        region: "hand",
                        handIndex: idx,
                        label: t("modals.picker.blindCardLabel", {
                          num: idx + 1,
                        }),
                      })
                    }
                    aria-pressed={
                      selected?.region === "hand" && selected.handIndex === idx
                    }
                    aria-label={t("modals.picker.blindCardLabel", {
                      num: idx + 1,
                    })}
                    className={`card-picker__hand-card ${
                      selected?.region === "hand" && selected.handIndex === idx
                        ? "card-picker__hand-card--selected"
                        : ""
                    }`.trim()}
                  >
                    <img
                      src="/assets/images/ui/card_back.png"
                      alt=""
                      aria-hidden="true"
                      className="card-picker__hand-card-img"
                    />
                    <span className="card-picker__hand-card-index">
                      #{idx + 1}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {allowInPlay && (
            <div
              className={`card-picker__zone${
                equippedCards.length === 0 ? " card-picker__zone--empty" : ""
              }`}
              aria-label={t("modals.picker.zoneEquipment")}
            >
              <div className="card-picker__zone-title">
                {t("modals.picker.zoneEquipment")}
              </div>
              <div className="card-picker__card-list">
                {equippedCards.map((eq: Card) => {
                  const isCardSelected =
                    selected?.region === "equipment" &&
                    selected.cardId === eq.id;
                  return (
                    <CardView
                      key={eq.id}
                      card={eq}
                      isMini={true}
                      isSelected={isCardSelected}
                      onClick={() =>
                        setSelected({
                          region: "equipment",
                          cardId: eq.id,
                          label: eq.name,
                        })
                      }
                    />
                  );
                })}
              </div>
            </div>
          )}

          {allowInPlay && (
            <div
              className={`card-picker__zone${
                !hasInPlayTraps ? " card-picker__zone--empty" : ""
              }`}
              aria-label={t("modals.picker.zoneInPlayOther")}
            >
              <div className="card-picker__zone-title">
                {t("modals.picker.zoneInPlayOther")}
              </div>
              <div className="card-picker__card-list">
                {targetPlayer.greenCards &&
                  targetPlayer.greenCards.map((gCard: GreenCard) => {
                    const isCardSelected =
                      selected?.region === "green" &&
                      selected.cardId === gCard.id;
                    return (
                      <CardView
                        key={gCard.id}
                        card={gCard.card}
                        isMini={true}
                        isSelected={isCardSelected}
                        onClick={() =>
                          setSelected({
                            region: "green",
                            cardId: gCard.id,
                            label: gCard.card.name,
                          })
                        }
                      />
                    );
                  })}
                {judgementEntries.map((j) => {
                  const trapType = j.type === "JAIL" ? "jail" : "dynamite";
                  const trapCardName =
                    j.type === "JAIL" ? "JAIL" : "DYNAMITE";
                  const loc = tCard({ name: trapCardName });
                  const label = loc.primary.subtitleVi || loc.primary.name;
                  const isTrapSelected =
                    selected?.region === "judgement" && selected.cardId === j.id;
                  return (
                    <button
                      key={j.id}
                      type="button"
                      onClick={() =>
                        setSelected({
                          region: "judgement",
                          cardId: j.id,
                          label,
                        })
                      }
                      className={[
                        "card-picker__judgement-btn",
                        `card-picker__judgement-btn--${trapType}`,
                        isTrapSelected
                          ? "card-picker__judgement-btn--selected"
                          : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </DesktopDialog.Body>

      <DesktopDialog.Footer>
        {onCancel && (
          <Button variant="secondary" onClick={onCancel}>
            {t("common.cancel")}
          </Button>
        )}
        <Button
          variant={action === "destroy" ? "danger" : "info"}
          disabled={!selected}
          onClick={() => selected && onConfirm(selected)}
        >
          {confirmButtonText}
        </Button>
      </DesktopDialog.Footer>
    </DesktopDialog>
  );
};
