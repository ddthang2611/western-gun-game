import React from "react";
import {
  TURN_PROMPT_OPTION_KEYS,
  useTurnPromptModal,
  type TurnPromptModalInput,
} from "@core/table/modals/useTurnPromptModal";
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
import "./DesktopTurnPromptModal.scss";

export type DesktopTurnPromptModalProps = TurnPromptModalInput;

export const DesktopTurnPromptModal: React.FC<DesktopTurnPromptModalProps> = (
  props
) => {
  const {
    turnStartChoice,
    phase1Choice,
    myHand,
    topDiscard,
    disabled = false,
    onOpenStealPicker,
  } = props;
  const p = useTurnPromptModal(props);
  const { t, tChar, tSuitSymbol } = p;

  if (p.activeKind === "NONE") return null;

  if (p.activeKind === "VERA_CUSTER_COPY" && turnStartChoice) {
    const available = turnStartChoice.availableCharacters || [];
    return (
      <DesktopDialog isOpen={true} size="medium">
        <DesktopDialog.Header title={t("modals.prompt.veraTitle")} />
        <DesktopDialog.Body>
          <div className="turn-prompt__list">
            {available.map((entry) => {
              const picked = p.selectedCharId === entry.character.id;
              const charLoc = tChar(entry.character);
              return (
                <button
                  key={`${entry.ownerPlayerId}_${entry.character.id}`}
                  type="button"
                  disabled={disabled}
                  onClick={() => p.setSelectedCharId(entry.character.id)}
                  className={`turn-prompt__option ${
                    picked ? "turn-prompt__option--selected" : ""
                  }`}
                >
                  <div className="turn-prompt__option-title">
                    {charLoc.primary.name} (
                    <ModalPlayerName name={entry.ownerName} />)
                  </div>
                  <div className="turn-prompt__option-desc">
                    {charLoc.primary.desc}
                  </div>
                </button>
              );
            })}
          </div>
        </DesktopDialog.Body>
        <DesktopDialog.Footer>
          <Button
            variant="primary"
            disabled={disabled || !p.selectedCharId}
            onClick={p.confirmVeraCopy}
          >
            {t("modals.prompt.confirmCopy")}
          </Button>
        </DesktopDialog.Footer>
      </DesktopDialog>
    );
  }

  if (p.activeKind === "BLOOD_BROTHERS") {
    return (
      <DesktopDialog isOpen={true} size="medium">
        <DesktopDialog.Header title={t("modals.prompt.bloodBrothersTitle")} />
        <DesktopDialog.Body>
          <div className="turn-prompt__list">
            {p.bloodBrothersTargets.map((target) => (
              <button
                key={target.id}
                type="button"
                disabled={disabled}
                onClick={() => p.setSelectedTargetId(target.id)}
                className={`turn-prompt__option ${
                  p.selectedTargetId === target.id
                    ? "turn-prompt__option--selected"
                    : ""
                }`}
              >
                <div className="turn-prompt__option-title">
                  <ModalPlayerName name={target.name} /> ({target.hp}/
                  {target.maxHp} HP)
                </div>
              </button>
            ))}
          </div>
        </DesktopDialog.Body>
        <DesktopDialog.Footer>
          <Button
            variant="secondary"
            disabled={disabled}
            onClick={p.skipBloodBrothers}
          >
            {t("modals.prompt.skipTransfer")}
          </Button>
          <Button
            variant="primary"
            disabled={disabled || !p.selectedTargetId}
            onClick={p.confirmBloodBrothers}
          >
            {t("modals.prompt.giveHp")}
          </Button>
        </DesktopDialog.Footer>
      </DesktopDialog>
    );
  }

  if (p.activeKind === "PEYOTE_GUESS" && phase1Choice) {
    return (
      <DesktopDialog isOpen={true} size="medium">
        <DesktopDialog.Header title={t("modals.prompt.peyoteTitle")} />
        <DesktopDialog.Body>
          {phase1Choice.drawnSoFar && phase1Choice.drawnSoFar.length > 0 && (
            <Panel>
              <div className="turn-prompt__cards-row">
                {phase1Choice.drawnSoFar.map((card) => (
                  <CardView
                    key={card.id}
                    card={card}
                    isMini={true}
                    isPlayable={false}
                  />
                ))}
              </div>
            </Panel>
          )}
        </DesktopDialog.Body>
        <DesktopDialog.Footer>
          <Button
            variant="danger"
            disabled={disabled}
            onClick={() => p.guessPeyote("RED")}
          >
            {t("modals.prompt.guessRed")}
          </Button>
          <Button
            variant="secondary"
            disabled={disabled}
            onClick={() => p.guessPeyote("BLACK")}
          >
            {t("modals.prompt.guessBlack")}
          </Button>
        </DesktopDialog.Footer>
      </DesktopDialog>
    );
  }

  if (p.activeKind === "KIT_CARLSON_PICK") {
    return (
      <DesktopDialog isOpen={true} size="medium">
        <DesktopDialog.Header
          title={t("modals.prompt.kitTitle", { count: p.kitNeededCount })}
        />
        <DesktopDialog.Body>
          <div className="turn-prompt__cards-row">
            {p.kitPreviewCards.map((card) => (
              <CardView
                key={card.id}
                card={card}
                isSelected={p.pickedCardIds.includes(card.id)}
                isPlayable={!disabled}
                onClick={() => p.toggleKitCard(card.id)}
              />
            ))}
          </div>
        </DesktopDialog.Body>
        <DesktopDialog.Footer>
          <Button
            variant="primary"
            disabled={disabled || p.pickedCardIds.length !== p.kitNeededCount}
            onClick={p.confirmKitPick}
          >
            {t("modals.prompt.confirmKit", {
              picked: p.pickedCardIds.length,
              needed: p.kitNeededCount,
            })}
          </Button>
        </DesktopDialog.Footer>
      </DesktopDialog>
    );
  }

  if (p.activeKind === "RANCH_EXCHANGE") {
    return (
      <DesktopDialog isOpen={true} size="medium">
        <DesktopDialog.Header title={t("modals.prompt.ranchTitle")} />
        <DesktopDialog.Body>
          <div className="turn-prompt__cards-row">
            {myHand.map((card) => (
              <CardView
                key={card.id}
                card={card}
                isMini={true}
                isSelected={p.pickedCardIds.includes(card.id)}
                isPlayable={!disabled}
                onClick={() => p.toggleRanchCard(card.id)}
              />
            ))}
          </div>
        </DesktopDialog.Body>
        <DesktopDialog.Footer>
          <Button variant="secondary" disabled={disabled} onClick={p.skipRanch}>
            {t("modals.prompt.skipTransfer")}
          </Button>
          <Button variant="primary" disabled={disabled} onClick={p.confirmRanch}>
            {t("modals.prompt.confirmRanch", {
              count: p.pickedCardIds.length,
            })}
          </Button>
        </DesktopDialog.Footer>
      </DesktopDialog>
    );
  }

  if (!phase1Choice) return null;

  return (
    <DesktopDialog isOpen={true} size="medium">
      <DesktopDialog.Header title={t("modals.prompt.drawTitle")} />
      <DesktopDialog.Body>
        {phase1Choice.options.includes("PEDRO_DISCARD_AND_DECK") &&
          topDiscard &&
          p.topDiscardLoc && (
            <Panel>
              <div className="turn-prompt__cards-row">
                <CardView card={topDiscard} isMini={true} isPlayable={false} />
                <div className="turn-prompt__option-desc">
                  <strong>
                    {p.topDiscardLoc.primary.name}
                    {p.topDiscardSub}
                  </strong>{" "}
                  ({topDiscard.rank}
                  {tSuitSymbol(topDiscard.suit)})
                </div>
              </div>
            </Panel>
          )}

        <div className="turn-prompt__list">
          {phase1Choice.options.map((opt) => {
            const keys = TURN_PROMPT_OPTION_KEYS[opt];
            const title = keys ? t(keys.titleKey) : opt;
            const desc = keys ? t(keys.descKey) : "";
            return (
              <button
                key={opt}
                type="button"
                disabled={disabled}
                onClick={() => p.handleOptionClick(opt)}
                className={`turn-prompt__option ${
                  p.pendingOption === opt ? "turn-prompt__option--selected" : ""
                }`}
              >
                <div className="turn-prompt__option-title">{title}</div>
                {desc && <div className="turn-prompt__option-desc">{desc}</div>}
              </button>
            );
          })}
        </div>

        {p.pendingOption === "JESSE_STEAL_AND_DECK" && (
          <Panel>
            <div className="turn-prompt__list">
              {p.opponentsWithHand.map((opp) => (
                <button
                  key={opp.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => p.handleSelectJesseTarget(opp)}
                  className={`turn-prompt__option ${
                    p.selectedTargetId === opp.id
                      ? "turn-prompt__option--selected"
                      : ""
                  }`}
                >
                  <div className="turn-prompt__option-title">
                    <ModalPlayerName name={opp.name} /> ({opp.handCount})
                  </div>
                </button>
              ))}
            </div>
          </Panel>
        )}

        {p.pendingOption === "PAT_BRENNAN_STEAL" && (
          <Panel>
            <div className="turn-prompt__list">
              {onOpenStealPicker
                ? p.patBrennanTargets.map(({ player: opp, inPlayCount }) => (
                    <button
                      key={opp.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => p.handleOpenPatPlayerPicker(opp)}
                      className="turn-prompt__option"
                    >
                      <div className="turn-prompt__option-title">
                        {renderWithPlayerHighlights(
                          t("modals.prompt.cardsInPlayCount", {
                            name: "__WG_PAT_TARGET__",
                            count: inPlayCount,
                          }),
                          [
                            {
                              marker: "__WG_PAT_TARGET__",
                              node: <ModalPlayerName name={opp.name} />,
                            },
                          ]
                        )}
                      </div>
                    </button>
                  ))
                : p.tableCardsInPlay.map((item) => {
                    const isSelected =
                      p.selectedPlayItem?.targetCardId === item.targetCardId;
                    const areaLabel = t(
                      `modals.defense.area.${item.targetArea}`,
                      undefined,
                      item.targetArea
                    );
                    return (
                      <button
                        key={`${item.targetPlayerId}_${item.targetCardId}`}
                        type="button"
                        disabled={disabled}
                        onClick={() =>
                          p.setSelectedPlayItem({
                            targetPlayerId: item.targetPlayerId,
                            targetArea: item.targetArea,
                            targetCardId: item.targetCardId,
                          })
                        }
                        className={`turn-prompt__option ${
                          isSelected ? "turn-prompt__option--selected" : ""
                        }`}
                      >
                        <div className="turn-prompt__option-title">
                          {item.cardName} (
                          <ModalPlayerName name={item.targetPlayerName} /> -{" "}
                          {areaLabel})
                        </div>
                      </button>
                    );
                  })}
            </div>
          </Panel>
        )}
      </DesktopDialog.Body>
      {p.showFallbackConfirm && (
        <DesktopDialog.Footer>
          <Button
            variant="primary"
            disabled={!p.canConfirmFallbackSteal}
            onClick={p.confirmFallbackSteal}
          >
            {t("modals.prompt.confirmSelection")}
          </Button>
        </DesktopDialog.Footer>
      )}
    </DesktopDialog>
  );
};
