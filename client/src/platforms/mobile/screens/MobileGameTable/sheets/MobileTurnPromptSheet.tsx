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
  MobileBottomSheet,
  SheetPlayerName,
} from "../../../components/MobileBottomSheet/MobileBottomSheet";
import "./MobileSheets.scss";

export type MobileTurnPromptSheetProps = TurnPromptModalInput;

export const MobileTurnPromptSheet: React.FC<MobileTurnPromptSheetProps> = (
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
      <MobileBottomSheet isOpen={true} variant="center">
        <MobileBottomSheet.Header title={t("modals.prompt.veraTitle")} />
        <MobileBottomSheet.Body>
          <div className="m-sheet__list">
            {available.map((entry) => {
              const picked = p.selectedCharId === entry.character.id;
              const charLoc = tChar(entry.character);
              return (
                <button
                  key={`${entry.ownerPlayerId}_${entry.character.id}`}
                  type="button"
                  disabled={disabled}
                  onClick={() => p.setSelectedCharId(entry.character.id)}
                  className={`m-sheet__option ${
                    picked ? "m-sheet__option--selected" : ""
                  }`}
                >
                  <div className="m-sheet__option-title">
                    {charLoc.primary.name} (
                    <SheetPlayerName name={entry.ownerName} />)
                  </div>
                  <div className="m-sheet__option-desc">
                    {charLoc.primary.desc}
                  </div>
                </button>
              );
            })}
          </div>
        </MobileBottomSheet.Body>
        <MobileBottomSheet.Footer>
          <Button
            variant="primary"
            disabled={disabled || !p.selectedCharId}
            onClick={p.confirmVeraCopy}
          >
            {t("modals.prompt.confirmCopy")}
          </Button>
        </MobileBottomSheet.Footer>
      </MobileBottomSheet>
    );
  }

  if (p.activeKind === "BLOOD_BROTHERS") {
    return (
      <MobileBottomSheet isOpen={true} variant="center">
        <MobileBottomSheet.Header
          title={t("modals.prompt.bloodBrothersTitle")}
        />
        <MobileBottomSheet.Body>
          <div className="m-sheet__list">
            {p.bloodBrothersTargets.map((target) => (
              <button
                key={target.id}
                type="button"
                disabled={disabled}
                onClick={() => p.setSelectedTargetId(target.id)}
                className={`m-sheet__option ${
                  p.selectedTargetId === target.id
                    ? "m-sheet__option--selected"
                    : ""
                }`}
              >
                <div className="m-sheet__option-title">
                  <SheetPlayerName name={target.name} /> ({target.hp}/
                  {target.maxHp} HP)
                </div>
              </button>
            ))}
          </div>
        </MobileBottomSheet.Body>
        <MobileBottomSheet.Footer>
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
        </MobileBottomSheet.Footer>
      </MobileBottomSheet>
    );
  }

  if (p.activeKind === "PEYOTE_GUESS" && phase1Choice) {
    return (
      <MobileBottomSheet isOpen={true} variant="center">
        <MobileBottomSheet.Header title={t("modals.prompt.peyoteTitle")} />
        <MobileBottomSheet.Body>
          {phase1Choice.drawnSoFar && phase1Choice.drawnSoFar.length > 0 && (
            <Panel>
              <div className="m-sheet__cards-row">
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
        </MobileBottomSheet.Body>
        <MobileBottomSheet.Footer>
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
        </MobileBottomSheet.Footer>
      </MobileBottomSheet>
    );
  }

  if (p.activeKind === "KIT_CARLSON_PICK") {
    return (
      <MobileBottomSheet isOpen={true} variant="center">
        <MobileBottomSheet.Header
          title={t("modals.prompt.kitTitle", { count: p.kitNeededCount })}
        />
        <MobileBottomSheet.Body>
          <div className="m-sheet__cards-row">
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
        </MobileBottomSheet.Body>
        <MobileBottomSheet.Footer>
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
        </MobileBottomSheet.Footer>
      </MobileBottomSheet>
    );
  }

  if (p.activeKind === "RANCH_EXCHANGE") {
    return (
      <MobileBottomSheet isOpen={true} variant="center">
        <MobileBottomSheet.Header title={t("modals.prompt.ranchTitle")} />
        <MobileBottomSheet.Body>
          <div className="m-sheet__cards-row">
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
        </MobileBottomSheet.Body>
        <MobileBottomSheet.Footer>
          <Button variant="secondary" disabled={disabled} onClick={p.skipRanch}>
            {t("modals.prompt.skipTransfer")}
          </Button>
          <Button variant="primary" disabled={disabled} onClick={p.confirmRanch}>
            {t("modals.prompt.confirmRanch", {
              count: p.pickedCardIds.length,
            })}
          </Button>
        </MobileBottomSheet.Footer>
      </MobileBottomSheet>
    );
  }

  if (!phase1Choice) return null;

  return (
    <MobileBottomSheet isOpen={true} variant="center">
      <MobileBottomSheet.Header title={t("modals.prompt.drawTitle")} />
      <MobileBottomSheet.Body>
        {phase1Choice.options.includes("PEDRO_DISCARD_AND_DECK") &&
          topDiscard &&
          p.topDiscardLoc && (
            <Panel>
              <div className="m-sheet__cards-row">
                <CardView card={topDiscard} isMini={true} isPlayable={false} />
                <div className="m-sheet__option-desc">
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

        <div className="m-sheet__list">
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
                className={`m-sheet__option ${
                  p.pendingOption === opt ? "m-sheet__option--selected" : ""
                }`}
              >
                <div className="m-sheet__option-title">{title}</div>
                {desc && <div className="m-sheet__option-desc">{desc}</div>}
              </button>
            );
          })}
        </div>

        {p.pendingOption === "JESSE_STEAL_AND_DECK" && (
          <Panel>
            <div className="m-sheet__list">
              {p.opponentsWithHand.map((opp) => (
                <button
                  key={opp.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => p.handleSelectJesseTarget(opp)}
                  className={`m-sheet__option ${
                    p.selectedTargetId === opp.id
                      ? "m-sheet__option--selected"
                      : ""
                  }`}
                >
                  <div className="m-sheet__option-title">
                    <SheetPlayerName name={opp.name} /> ({opp.handCount})
                  </div>
                </button>
              ))}
            </div>
          </Panel>
        )}

        {p.pendingOption === "PAT_BRENNAN_STEAL" && (
          <Panel>
            <div className="m-sheet__list">
              {onOpenStealPicker
                ? p.patBrennanTargets.map(({ player: opp, inPlayCount }) => (
                    <button
                      key={opp.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => p.handleOpenPatPlayerPicker(opp)}
                      className="m-sheet__option"
                    >
                      <div className="m-sheet__option-title">
                        {renderWithPlayerHighlights(
                          t("modals.prompt.cardsInPlayCount", {
                            name: "__WG_PAT_TARGET__",
                            count: inPlayCount,
                          }),
                          [
                            {
                              marker: "__WG_PAT_TARGET__",
                              node: <SheetPlayerName name={opp.name} />,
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
                        className={`m-sheet__option ${
                          isSelected ? "m-sheet__option--selected" : ""
                        }`}
                      >
                        <div className="m-sheet__option-title">
                          {item.cardName} (
                          <SheetPlayerName name={item.targetPlayerName} /> -{" "}
                          {areaLabel})
                        </div>
                      </button>
                    );
                  })}
            </div>
          </Panel>
        )}
      </MobileBottomSheet.Body>
      {p.showFallbackConfirm && (
        <MobileBottomSheet.Footer>
          <Button
            variant="primary"
            disabled={!p.canConfirmFallbackSteal}
            onClick={p.confirmFallbackSteal}
          >
            {t("modals.prompt.confirmSelection")}
          </Button>
        </MobileBottomSheet.Footer>
      )}
    </MobileBottomSheet>
  );
};
