import React from "react";
import type {
  Card,
  GameActionPayload,
  PendingPhase1ChoiceInfo,
  PendingTurnStartChoiceInfo,
  Player,
} from "@core/domain/types";
import {
  TURN_PROMPT_OPTION_KEYS,
  type TurnPromptKind,
  type useTurnPromptModal,
} from "@core/table/modals/useTurnPromptModal";
import { Button } from "../Button/Button";
import { CardView } from "../CardView/CardView";
import { Panel } from "../Panel/Panel";
import { renderWithPlayerHighlights } from "../textHighlights";

export interface SkillPromptClasses {
  list: string;
  option: string;
  optionSelected: string;
  optionTitle: string;
  optionDesc: string;
  cardsRow: string;
}

export interface ResolveSkillPromptViewParams {
  prompt: ReturnType<typeof useTurnPromptModal>;
  turnStartChoice?: PendingTurnStartChoiceInfo | null;
  phase1Choice?: PendingPhase1ChoiceInfo | null;
  myHand: Card[];
  topDiscard?: Card;
  disabled?: boolean;
  onOpenStealPicker?: (
    mode: "JESSE_STEAL_AND_DECK" | "PAT_BRENNAN_STEAL",
    targetPlayer: Player
  ) => void;
  PlayerName: React.ComponentType<{ name: string }>;
  classes: SkillPromptClasses;
  onResolveTurnStart?: (payload: GameActionPayload) => void;
}

export interface SkillPromptView {
  title: string;
  body: React.ReactNode;
  footer?: React.ReactNode;
}

function renderSkillOptionButton(params: {
  key: React.Key;
  selected?: boolean;
  disabled?: boolean;
  classes: SkillPromptClasses;
  onClick: () => void;
  title: React.ReactNode;
  desc?: React.ReactNode;
}): React.ReactElement {
  const { key, selected = false, disabled = false, classes, onClick, title, desc } = params;
  return (
    <button
      key={key}
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`${classes.option} ${selected ? classes.optionSelected : ""}`}
    >
      <div className={classes.optionTitle}>{title}</div>
      {desc && <div className={classes.optionDesc}>{desc}</div>}
    </button>
  );
}

// Build shared turn-start and phase-1 skill prompt views
export function resolveSkillPromptView({
  prompt: p,
  turnStartChoice,
  phase1Choice,
  myHand,
  topDiscard,
  disabled = false,
  onOpenStealPicker,
  PlayerName,
  classes,
}: ResolveSkillPromptViewParams): SkillPromptView | null {
  if (p.activeKind === "NONE") return null;
  const { t, tChar, tSuitSymbol } = p;

  const builders: Record<
    Exclude<TurnPromptKind, "NONE">,
    () => SkillPromptView | null
  > = {
    VERA_CUSTER_COPY: () => {
      if (!turnStartChoice) return null;
      const available = turnStartChoice.availableCharacters || [];
      return {
        title: t("modals.prompt.veraTitle"),
        body: (
          <div className={classes.list}>
            {available.map((entry) => {
              const charLoc = tChar(entry.character);
              return renderSkillOptionButton({
                key: `${entry.ownerPlayerId}_${entry.character.id}`,
                selected: p.selectedCharId === entry.character.id,
                disabled,
                classes,
                onClick: () => p.setSelectedCharId(entry.character.id),
                title: (
                  <>
                    {charLoc.primary.name} (
                    <PlayerName name={entry.ownerName} />)
                  </>
                ),
                desc: charLoc.primary.desc,
              });
            })}
          </div>
        ),
        footer: (
          <Button
            variant="primary"
            disabled={disabled || !p.selectedCharId}
            onClick={p.confirmVeraCopy}
          >
            {t("modals.prompt.confirmCopy")}
          </Button>
        ),
      };
    },

    BLOOD_BROTHERS: () => ({
      title: t("modals.prompt.bloodBrothersTitle"),
      body: (
        <div className={classes.list}>
          {p.bloodBrothersTargets.map((target) =>
            renderSkillOptionButton({
              key: target.id,
              selected: p.selectedTargetId === target.id,
              disabled,
              classes,
              onClick: () => p.setSelectedTargetId(target.id),
              title: (
                <>
                  <PlayerName name={target.name} /> ({target.hp}/{target.maxHp}{" "}
                  HP)
                </>
              ),
            })
          )}
        </div>
      ),
      footer: (
        <>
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
        </>
      ),
    }),

    PEYOTE_GUESS: () => {
      if (!phase1Choice) return null;
      return {
        title: t("modals.prompt.peyoteTitle"),
        body:
          phase1Choice.drawnSoFar && phase1Choice.drawnSoFar.length > 0 ? (
            <Panel>
              <div className={classes.cardsRow}>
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
          ) : null,
        footer: (
          <>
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
          </>
        ),
      };
    },

    KIT_CARLSON_PICK: () => ({
      title: t("modals.prompt.kitTitle", { count: p.kitNeededCount }),
      body: (
        <div className={classes.cardsRow}>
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
      ),
      footer: (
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
      ),
    }),

    RANCH_EXCHANGE: () => ({
      title: t("modals.prompt.ranchTitle"),
      body: (
        <div className={classes.cardsRow}>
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
      ),
      footer: (
        <>
          <Button variant="secondary" disabled={disabled} onClick={p.skipRanch}>
            {t("modals.prompt.skipTransfer")}
          </Button>
          <Button variant="primary" disabled={disabled} onClick={p.confirmRanch}>
            {t("modals.prompt.confirmRanch", {
              count: p.pickedCardIds.length,
            })}
          </Button>
        </>
      ),
    }),

    PHASE1_OPTIONS: () => {
      if (!phase1Choice) return null;
      return {
        title: t("modals.prompt.drawTitle"),
        body: (
          <>
            {phase1Choice.options.includes("PEDRO_DISCARD_AND_DECK") &&
              topDiscard &&
              p.topDiscardLoc && (
                <Panel>
                  <div className={classes.cardsRow}>
                    <CardView
                      card={topDiscard}
                      isMini={true}
                      isPlayable={false}
                    />
                    <div className={classes.optionDesc}>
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

            <div className={classes.list}>
              {phase1Choice.options.map((opt) => {
                const keys = TURN_PROMPT_OPTION_KEYS[opt];
                const title = keys ? t(keys.titleKey) : opt;
                const desc = keys ? t(keys.descKey) : "";
                return renderSkillOptionButton({
                  key: opt,
                  selected: p.pendingOption === opt,
                  disabled,
                  classes,
                  onClick: () => p.handleOptionClick(opt),
                  title,
                  desc: desc || undefined,
                });
              })}
            </div>

            {p.pendingOption === "JESSE_STEAL_AND_DECK" && (
              <Panel>
                <div className={classes.list}>
                  {p.opponentsWithHand.map((opp) =>
                    renderSkillOptionButton({
                      key: opp.id,
                      selected: p.selectedTargetId === opp.id,
                      disabled,
                      classes,
                      onClick: () => p.handleSelectJesseTarget(opp),
                      title: (
                        <>
                          <PlayerName name={opp.name} /> ({opp.handCount})
                        </>
                      ),
                    })
                  )}
                </div>
              </Panel>
            )}

            {p.pendingOption === "PAT_BRENNAN_STEAL" && (
              <Panel>
                <div className={classes.list}>
                  {onOpenStealPicker
                    ? p.patBrennanTargets.map(({ player: opp, inPlayCount }) =>
                        renderSkillOptionButton({
                          key: opp.id,
                          disabled,
                          classes,
                          onClick: () => p.handleOpenPatPlayerPicker(opp),
                          title: renderWithPlayerHighlights(
                            t("modals.prompt.cardsInPlayCount", {
                              name: "__WG_PAT_TARGET__",
                              count: inPlayCount,
                            }),
                            [
                              {
                                marker: "__WG_PAT_TARGET__",
                                node: <PlayerName name={opp.name} />,
                              },
                            ]
                          ),
                        })
                      )
                    : p.tableCardsInPlay.map((item) => {
                        const areaLabel = t(
                          `modals.defense.area.${item.targetArea}`,
                          undefined,
                          item.targetArea
                        );
                        return renderSkillOptionButton({
                          key: `${item.targetPlayerId}_${item.targetCardId}`,
                          selected:
                            p.selectedPlayItem?.targetCardId ===
                            item.targetCardId,
                          disabled,
                          classes,
                          onClick: () =>
                            p.setSelectedPlayItem({
                              targetPlayerId: item.targetPlayerId,
                              targetArea: item.targetArea,
                              targetCardId: item.targetCardId,
                            }),
                          title: (
                            <>
                              {item.cardName} (
                              <PlayerName name={item.targetPlayerName} /> -{" "}
                              {areaLabel})
                            </>
                          ),
                        });
                      })}
                </div>
              </Panel>
            )}
          </>
        ),
        footer: p.showFallbackConfirm ? (
          <Button
            variant="primary"
            disabled={!p.canConfirmFallbackSteal}
            onClick={p.confirmFallbackSteal}
          >
            {t("modals.prompt.confirmSelection")}
          </Button>
        ) : undefined,
      };
    },
  };

  return builders[p.activeKind]();
}
