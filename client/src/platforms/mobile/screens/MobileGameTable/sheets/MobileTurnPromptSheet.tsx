import React from "react";
import {
  useTurnPromptModal,
  type TurnPromptModalInput,
} from "@core/table/modals/useTurnPromptModal";
import {
  resolveSkillPromptView,
  type SkillPromptClasses,
} from "@shared-ui/primitives";
import {
  MobileBottomSheet,
  SheetPlayerName,
} from "../../../components/MobileBottomSheet/MobileBottomSheet";
import "./MobileSheets.scss";

export type MobileTurnPromptSheetProps = TurnPromptModalInput;

const PROMPT_CLASSES: SkillPromptClasses = {
  list: "m-sheet__list",
  option: "m-sheet__option",
  optionSelected: "m-sheet__option--selected",
  optionTitle: "m-sheet__option-title",
  optionDesc: "m-sheet__option-desc",
  cardsRow: "m-sheet__cards-row",
};

export const MobileTurnPromptSheet: React.FC<MobileTurnPromptSheetProps> = (
  props
) => {
  const prompt = useTurnPromptModal(props);
  const view = resolveSkillPromptView({
    prompt,
    turnStartChoice: props.turnStartChoice,
    phase1Choice: props.phase1Choice,
    myHand: props.myHand,
    topDiscard: props.topDiscard,
    disabled: props.disabled,
    onOpenStealPicker: props.onOpenStealPicker,
    PlayerName: SheetPlayerName,
    classes: PROMPT_CLASSES,
  });

  if (!view) return null;

  return (
    <MobileBottomSheet isOpen={true} variant="center">
      <MobileBottomSheet.Header title={view.title} />
      <MobileBottomSheet.Body>{view.body}</MobileBottomSheet.Body>
      {view.footer && (
        <MobileBottomSheet.Footer>{view.footer}</MobileBottomSheet.Footer>
      )}
    </MobileBottomSheet>
  );
};
