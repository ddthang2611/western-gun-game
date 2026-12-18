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
  Panel,
  renderWithPlayerHighlights,
} from "@shared-ui/primitives";
import {
  MobileBottomSheet,
  SheetPlayerName,
} from "../../../components/MobileBottomSheet/MobileBottomSheet";
import "./MobileSheets.scss";

export interface MobileCardPickerSheetProps {
  targetPlayer: Player;
  action: CardPickerAction;
  cardName?: string;
  allowHand?: boolean;
  allowInPlay?: boolean;
  onCancel?: () => void;
  onConfirm: (chosen: SelectedTargetCard) => void;
}

export const MobileCardPickerSheet: React.FC<MobileCardPickerSheetProps> = ({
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
    [{ marker: PLAYER_MARKER, node: <SheetPlayerName name={targetPlayer.name} /> }]
  );

  const confirmText = selected
    ? action === "steal"
      ? t("modals.picker.confirmSteal", { label: selected.label })
      : t("mobile.picker.confirmDestroy", { label: selected.label })
    : action === "steal"
    ? t("modals.picker.pickTargetSteal")
    : t("mobile.picker.pickTargetDestroy");

  const otherInPlayCount =
    (targetPlayer.greenCards?.length ?? 0) + judgementEntries.length;
  const showHand = allowHand && targetPlayer.handCount > 0;
  const showEquipment = allowInPlay && equippedCards.length > 0;
  const showOtherInPlay = allowInPlay && otherInPlayCount > 0;

  const displayCardName = cardName
    ? tCard({ name: cardName }).primary.name
    : action === "steal"
    ? tCard({ name: "PANIC!" }).primary.name
    : tCard({ name: "CAT BALOU" }).primary.name;

  return (
    <MobileBottomSheet isOpen={true} variant="center" onClose={onCancel}>
      <MobileBottomSheet.Header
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
              node: <SheetPlayerName name={targetPlayer.name} />,
            },
          ]
        )}
      />

      <MobileBottomSheet.Body>
        {showHand && (
          <Panel>
            <div className="m-sheet__section-label">
              {t("modals.picker.zoneHand", { count: targetPlayer.handCount })}
            </div>
            <div className="m-sheet__cards-wrap">
              {Array.from({ length: targetPlayer.handCount }).map((_, idx) => {
                const isSel =
                  selected?.region === "hand" && selected.handIndex === idx;
                return (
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
                    className={`m-sheet__blind-card${
                      isSel ? " m-sheet__blind-card--selected" : ""
                    }`}
                  >
                    <img src="/assets/images/ui/card_back.png" alt="" />
                    <span>#{idx + 1}</span>
                  </button>
                );
              })}
            </div>
          </Panel>
        )}

        {showEquipment && (
          <Panel>
            <div className="m-sheet__section-label">
              {t("modals.picker.zoneEquipment")}
            </div>
            <div className="m-sheet__cards-wrap">
              {equippedCards.map((eq: Card) => (
                <CardView
                  key={eq.id}
                  card={eq}
                  isMini={true}
                  isSelected={
                    selected?.region === "equipment" && selected.cardId === eq.id
                  }
                  onClick={() =>
                    setSelected({
                      region: "equipment",
                      cardId: eq.id,
                      label: eq.name,
                    })
                  }
                />
              ))}
            </div>
          </Panel>
        )}

        {showOtherInPlay && (
          <Panel>
            <div className="m-sheet__section-label">
              {t("modals.picker.zoneInPlayOther")}
            </div>
            <div className="m-sheet__cards-wrap">
              {(targetPlayer.greenCards || []).map((gCard: GreenCard) => (
                <CardView
                  key={gCard.id}
                  card={gCard.card}
                  isMini={true}
                  isSelected={
                    selected?.region === "green" && selected.cardId === gCard.id
                  }
                  onClick={() =>
                    setSelected({
                      region: "green",
                      cardId: gCard.id,
                      label: gCard.card.name,
                    })
                  }
                />
              ))}
              {judgementEntries.map((j) => {
                const trapType = j.type === "JAIL" ? "jail" : "dynamite";
                const loc = tCard({
                  name: j.type === "JAIL" ? "JAIL" : "DYNAMITE",
                });
                const label = loc.primary.subtitleVi || loc.primary.name;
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
                    className={`m-sheet__trap-btn m-sheet__trap-btn--${trapType}${
                      selected?.region === "judgement" &&
                      selected.cardId === j.id
                        ? " m-sheet__trap-btn--selected"
                        : ""
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </Panel>
        )}
      </MobileBottomSheet.Body>

      <MobileBottomSheet.Footer>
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
          {confirmText}
        </Button>
      </MobileBottomSheet.Footer>
    </MobileBottomSheet>
  );
};
