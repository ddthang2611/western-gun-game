import React from "react";
import { useI18n } from "../../../../i18n";
import type {
  PendingReactionInfo,
  TableState,
} from "../../../../types/game";
import {
  CardPickerModal,
  DefenseModal,
  LuckyDukeModal,
} from "../../../../components/game";
import type {
  CardPickerConfig,
  DevForcedModalType,
  TableViewModel,
} from "../../utils/tableSelectors";
import type { MockModalHandlers } from "../../types/tableSession";

export interface CombatInteractionModalsProps {
  state: TableState;
  vm: TableViewModel;
  isMock: boolean;
  isWsConnected: boolean;
  discardCostIds: string[];
  cardPickerConfig: CardPickerConfig;
  setCardPickerConfig: (cfg: CardPickerConfig) => void;
  forcedModal: DevForcedModalType;
  onCloseForcedModal?: () => void;
  mockScenarioReaction?: PendingReactionInfo | null;
  onSendLiveCommand: (type: string, payload?: Record<string, unknown>) => boolean;
  onCancelSelection: () => void;
  onShowError: (message: string) => void;
  mockHandlers?: MockModalHandlers;
}

function mapRegionToTargetArea(
  region: string
): "HAND" | "EQUIPMENT" | "GREEN" | "JUDGEMENT" {
  if (region === "equipment") return "EQUIPMENT";
  if (region === "green") return "GREEN";
  if (region === "judgement") return "JUDGEMENT";
  return "HAND";
}

// Render defense, card picker, and chain modals
export const CombatInteractionModals: React.FC<CombatInteractionModalsProps> = ({
  state,
  vm,
  isMock,
  isWsConnected,
  discardCostIds,
  cardPickerConfig,
  setCardPickerConfig,
  forcedModal,
  onCloseForcedModal,
  mockScenarioReaction,
  onSendLiveCommand,
  onCancelSelection,
  onShowError,
  mockHandlers,
}) => {
  const { t } = useI18n();
  const {
    isTurnLocked,
    isStepAnimating,
    opponents,
    activeHand,
    effectiveSkillCharacters,
    activeGreenCards,
    myBlueCardsInPlay,
    selectedCard,
    selectedGreenCard,
  } = vm;

  const isArenaSettling = state.arenaChain?.status === "SETTLING";
  const isDefenseOpen = !isMock
    ? Boolean(state.myPendingReaction) &&
      !state.pendingBrawlPick &&
      !state.pendingLuckyDukePick &&
      !state.pendingElGringoPick &&
      !isArenaSettling &&
      !isStepAnimating
    : forcedModal === "defense";
  const effectiveDefenseReaction = !isMock
    ? state.myPendingReaction
    : mockScenarioReaction;

  const isCardPickerOpen =
    (cardPickerConfig.isOpen && Boolean(cardPickerConfig.targetPlayer)) ||
    (isMock && forcedModal === "card_picker" && Boolean(opponents[0]));

  const brawlPick = !isMock ? state.pendingBrawlPick : null;
  const brawlTargetPlayer =
    brawlPick && brawlPick.actorPlayerId === state.myPlayerId
      ? state.players.find((p) => p.id === brawlPick.currentTargetId)
      : undefined;
  const isBrawlPickerOpen =
    Boolean(brawlTargetPlayer) &&
    !isCardPickerOpen &&
    !isArenaSettling &&
    !isStepAnimating;

  const luckyDukePick = !isMock ? state.pendingLuckyDukePick : null;
  const isLuckyDukeOpen =
    Boolean(luckyDukePick && luckyDukePick.playerId === state.myPlayerId) &&
    !isCardPickerOpen &&
    !isBrawlPickerOpen &&
    !isArenaSettling &&
    !isStepAnimating;

  const elGringoPick = !isMock ? state.pendingElGringoPick : null;
  const elGringoAttacker =
    elGringoPick && elGringoPick.victimId === state.myPlayerId
      ? state.players.find((p) => p.id === elGringoPick.attackerId)
      : undefined;
  const isElGringoPickerOpen =
    Boolean(elGringoAttacker) &&
    !isCardPickerOpen &&
    !isBrawlPickerOpen &&
    !isLuckyDukeOpen &&
    !isArenaSettling &&
    !isStepAnimating;

  return (
    <>
      {isDefenseOpen && effectiveDefenseReaction && (
        <DefenseModal
          reaction={effectiveDefenseReaction}
          myHand={activeHand}
          characters={effectiveSkillCharacters}
          myGreenCards={activeGreenCards}
          myBlueCardsInPlay={myBlueCardsInPlay}
          myHp={vm.activeHp}
          cardRulesCatalog={state.cardRulesCatalog}
          myCapabilities={state.myCapabilities}
          disabled={isTurnLocked}
          onDrawCheck={(source) => {
            if (!isMock) {
              if (isTurnLocked) return;
              onSendLiveCommand("RESOLVE_REACTION", {
                checkSource: source,
                payload: { action: "BARREL_CHECK", checkSource: source },
              });
            } else {
              mockHandlers?.resolveMockDrawCheck(source);
              onCloseForcedModal?.();
            }
          }}
          onPlayCard={(cardId) => {
            if (!isMock) {
              if (isTurnLocked) return;
              onSendLiveCommand("RESOLVE_REACTION", { cardId });
            } else {
              mockHandlers?.resolveMockDefensePlayCard(cardId);
              onCloseForcedModal?.();
            }
          }}
          onUseGreenDefense={(greenId) => {
            if (!isMock) {
              if (isTurnLocked) return;
              onSendLiveCommand("RESOLVE_REACTION", {
                cardId: greenId,
                greenCardId: greenId,
                payload: { action: "USE_GREEN_DEFENSE", greenCardId: greenId },
              });
            } else {
              mockHandlers?.resolveMockDefenseGreen(greenId);
              onCloseForcedModal?.();
            }
          }}
          onDiscardBlueEquip={(cardId) => {
            if (!isMock && !isTurnLocked) {
              onSendLiveCommand("RESOLVE_REACTION", { targetCardId: cardId });
            }
          }}
          onSidRescue={(discardIds) => {
            if (!isMock && !isTurnLocked) {
              onSendLiveCommand("RESOLVE_REACTION", {
                discardCardIds: discardIds,
              });
            }
          }}
          onTakeDamage={() => {
            if (!isMock) {
              if (isTurnLocked) return;
              onSendLiveCommand("RESOLVE_REACTION", {
                payload: { action: "TAKE_DAMAGE" },
              });
            } else {
              mockHandlers?.resolveMockDefenseTakeDamage();
              onCloseForcedModal?.();
            }
          }}
        />
      )}

      {isCardPickerOpen && (
        <CardPickerModal
          targetPlayer={(cardPickerConfig.targetPlayer || opponents[0])!}
          action={cardPickerConfig.action}
          cardName={cardPickerConfig.cardName || "CAT BALOU"}
          allowHand={cardPickerConfig.allowHand ?? true}
          allowInPlay={cardPickerConfig.allowInPlay ?? true}
          onCancel={() => {
            if (!cardPickerConfig.stealContext) {
              onCancelSelection();
            }
            setCardPickerConfig({ isOpen: false, action: "destroy" });
            onCloseForcedModal?.();
          }}
          onConfirm={(chosen) => {
            if (!isMock && isTurnLocked) {
              onShowError(
                isWsConnected
                  ? "Match is paused. Actions are locked."
                  : "Connection lost. Reconnecting..."
              );
              return;
            }
            const target = (cardPickerConfig.targetPlayer || opponents[0])!;
            const stealCtx = cardPickerConfig.stealContext;
            if (stealCtx) {
              if (stealCtx.mode === "JESSE_STEAL_AND_DECK") {
                onSendLiveCommand("RESOLVE_PHASE_1", {
                  targetPlayerId: target.id,
                  payload: {
                    choice: "JESSE_STEAL_AND_DECK",
                    targetPlayerId: target.id,
                  },
                });
              } else {
                const targetArea =
                  chosen.region === "green"
                    ? "GREEN"
                    : chosen.region === "judgement"
                    ? "JUDGEMENT"
                    : "EQUIPMENT";
                const targetCardId = chosen.cardId;
                onSendLiveCommand("RESOLVE_PHASE_1", {
                  targetPlayerId: target.id,
                  targetArea,
                  targetCardId,
                  payload: {
                    choice: "PAT_BRENNAN_STEAL",
                    targetPlayerId: target.id,
                    targetArea,
                    targetCardId,
                  },
                });
              }
              setCardPickerConfig({ isOpen: false, action: "destroy" });
              return;
            }

            const activeCard = selectedCard || selectedGreenCard?.card;
            if (!isMock && activeCard) {
              const targetArea = mapRegionToTargetArea(chosen.region);
              onSendLiveCommand(
                cardPickerConfig.sourceGreenCardId
                  ? "ACTIVATE_GREEN_CARD"
                  : "PLAY_CARD",
                {
                  cardId: activeCard.id,
                  greenCardId: cardPickerConfig.sourceGreenCardId,
                  targetPlayerId: target.id,
                  targetArea,
                  targetCardId: chosen.cardId,
                  discardCardIds:
                    discardCostIds.length > 0 ? discardCostIds : undefined,
                }
              );
            } else if (isMock) {
              const isSteal = cardPickerConfig.action === "steal";
              mockHandlers?.confirmMockManipulationPicker(
                target.id,
                chosen,
                isSteal,
                cardPickerConfig.cardName || (isSteal ? "PANIC!" : "CAT BALOU"),
                selectedCard?.id,
                discardCostIds,
                cardPickerConfig.sourceGreenCardId
              );
            }
            onCancelSelection();
            setCardPickerConfig({ isOpen: false, action: "destroy" });
            onCloseForcedModal?.();
          }}
        />
      )}

      {isBrawlPickerOpen && brawlTargetPlayer && brawlPick && (
        <CardPickerModal
          key={`brawl-${brawlTargetPlayer.id}-${brawlPick.remainingCount}`}
          targetPlayer={brawlTargetPlayer}
          action="destroy"
          cardName={brawlPick.sourceCard?.name || "BRAWL"}
          allowHand={true}
          allowInPlay={true}
          onCancel={undefined}
          onConfirm={(chosen) => {
            if (isTurnLocked) {
              onShowError(
                isWsConnected
                  ? t("table.errors.paused")
                  : t("table.errors.reconnecting")
              );
              return;
            }
            onSendLiveCommand("SELECT_STOLEN_CARD", {
              targetPlayerId: brawlTargetPlayer.id,
              targetArea: mapRegionToTargetArea(chosen.region),
              targetCardId: chosen.cardId,
            });
          }}
        />
      )}

      {isLuckyDukeOpen && luckyDukePick && (
        <LuckyDukeModal
          pick={luckyDukePick}
          disabled={isTurnLocked}
          onPickCard={(cardId) => {
            if (isTurnLocked) {
              onShowError(
                isWsConnected
                  ? t("table.errors.paused")
                  : t("table.errors.reconnecting")
              );
              return;
            }
            onSendLiveCommand("SELECT_STOLEN_CARD", { cardId });
          }}
        />
      )}

      {isElGringoPickerOpen && elGringoAttacker && elGringoPick && (
        <CardPickerModal
          key={`el-gringo-${elGringoAttacker.id}-${elGringoPick.remainingSteals}`}
          targetPlayer={elGringoAttacker}
          action="steal"
          cardName="EL GRINGO"
          allowHand={true}
          allowInPlay={false}
          onCancel={undefined}
          onConfirm={() => {
            if (isTurnLocked) {
              onShowError(
                isWsConnected
                  ? t("table.errors.paused")
                  : t("table.errors.reconnecting")
              );
              return;
            }
            onSendLiveCommand("SELECT_STOLEN_CARD", {
              targetPlayerId: elGringoAttacker.id,
              targetArea: "HAND",
            });
          }}
        />
      )}
    </>
  );
};
