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
  DesktopDialog,
  ModalPlayerName,
} from "../../../components/DesktopDialog/DesktopDialog";
import "./DesktopTurnPromptModal.scss";

export type DesktopTurnPromptModalProps = TurnPromptModalInput;

const PROMPT_CLASSES: SkillPromptClasses = {
  list: "turn-prompt__list",
  option: "turn-prompt__option",
  optionSelected: "turn-prompt__option--selected",
  optionTitle: "turn-prompt__option-title",
  optionDesc: "turn-prompt__option-desc",
  cardsRow: "turn-prompt__cards-row",
};

export const DesktopTurnPromptModal: React.FC<DesktopTurnPromptModalProps> = (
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
    PlayerName: ModalPlayerName,
    classes: PROMPT_CLASSES,
  });

  if (!view) return null;

  return (
    <DesktopDialog isOpen={true} size="medium">
      <DesktopDialog.Header title={view.title} />
      <DesktopDialog.Body>{view.body}</DesktopDialog.Body>
      {view.footer && <DesktopDialog.Footer>{view.footer}</DesktopDialog.Footer>}
    </DesktopDialog>
  );
};
