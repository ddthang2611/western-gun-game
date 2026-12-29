import React from "react";
import type { PendingLuckyDukePickInfo } from "@core/domain/types";
import { useLuckyDukeModal } from "@core/table/modals/useLuckyDukeModal";
import { Button, LuckyDukeChoiceList, Panel } from "@shared-ui/primitives";
import { DesktopDialog } from "../../../components/DesktopDialog/DesktopDialog";
import "./DesktopLuckyDukeModal.scss";

export interface DesktopLuckyDukeModalProps {
  pick: PendingLuckyDukePickInfo;
  disabled?: boolean;
  onPickCard: (cardId: string) => void;
}

const LUCKY_DUKE_CLASSES = {
  container: "lucky-duke-modal__cards",
  option: "lucky-duke-modal__option",
  badge: "lucky-duke-modal__badge",
  badgePass: "lucky-duke-modal__badge--pass",
  badgeFail: "lucky-duke-modal__badge--fail",
};

export const DesktopLuckyDukeModal: React.FC<DesktopLuckyDukeModalProps> = ({
  pick,
  disabled = false,
  onPickCard,
}) => {
  const ld = useLuckyDukeModal({ pick, disabled, onPickCard });

  return (
    <DesktopDialog isOpen={true} size="medium">
      <DesktopDialog.Header title={ld.title} subtitle={ld.subtitle} />

      <DesktopDialog.Body>
        <Panel>
          <LuckyDukeChoiceList
            drawnCards={pick.drawnCards}
            selectedCardId={ld.selectedCardId}
            disabled={disabled}
            isMini={false}
            classes={LUCKY_DUKE_CLASSES}
            getBadgeLabel={ld.getBadgeLabel}
            onToggleCard={ld.toggleCard}
          />
        </Panel>
      </DesktopDialog.Body>

      <DesktopDialog.Footer>
        <Button
          variant="primary"
          disabled={disabled || !ld.selectedCardId}
          onClick={ld.confirmPick}
        >
          {ld.confirmLabel}
        </Button>
      </DesktopDialog.Footer>
    </DesktopDialog>
  );
};
