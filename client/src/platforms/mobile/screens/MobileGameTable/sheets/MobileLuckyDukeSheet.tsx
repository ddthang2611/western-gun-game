import React from "react";
import type { PendingLuckyDukePickInfo } from "@core/domain/types";
import { useLuckyDukeModal } from "@core/table/modals/useLuckyDukeModal";
import { Button, LuckyDukeChoiceList, Panel } from "@shared-ui/primitives";
import { MobileBottomSheet } from "../../../components/MobileBottomSheet/MobileBottomSheet";
import "./MobileSheets.scss";

export interface MobileLuckyDukeSheetProps {
  pick: PendingLuckyDukePickInfo;
  disabled?: boolean;
  onPickCard: (cardId: string) => void;
}

const LUCKY_DUKE_CLASSES = {
  container: "m-sheet__cards-center",
  option: "m-sheet__lucky-opt",
  badge: "m-sheet__lucky-badge",
  badgePass: "m-sheet__lucky-badge--pass",
  badgeFail: "m-sheet__lucky-badge--fail",
};

export const MobileLuckyDukeSheet: React.FC<MobileLuckyDukeSheetProps> = ({
  pick,
  disabled = false,
  onPickCard,
}) => {
  const ld = useLuckyDukeModal({ pick, disabled, onPickCard });

  return (
    <MobileBottomSheet isOpen={true} variant="center">
      <MobileBottomSheet.Header title={ld.title} subtitle={ld.subtitle} />
      <MobileBottomSheet.Body>
        <Panel>
          <LuckyDukeChoiceList
            drawnCards={pick.drawnCards}
            selectedCardId={ld.selectedCardId}
            disabled={disabled}
            isMini={true}
            classes={LUCKY_DUKE_CLASSES}
            getBadgeLabel={ld.getBadgeLabel}
            onToggleCard={ld.toggleCard}
          />
        </Panel>
      </MobileBottomSheet.Body>
      <MobileBottomSheet.Footer>
        <Button
          variant="primary"
          disabled={disabled || !ld.selectedCardId}
          onClick={ld.confirmPick}
        >
          {ld.confirmLabel}
        </Button>
      </MobileBottomSheet.Footer>
    </MobileBottomSheet>
  );
};
