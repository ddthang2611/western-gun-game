import React from "react";
import type {
  Card,
  CardRuleCatalog,
  Character,
  GreenCard,
  PendingReactionInfo,
  PlayerCapabilitySummary,
} from "@core/domain/types";
import type { BlueCardInPlayItem } from "@core/table/modals/types";
import { useDefenseModal } from "@core/table/modals/useDefenseModal";
import { Button, CardView, Panel } from "@shared-ui/primitives";
import {
  MobileBottomSheet,
  SheetPlayerName,
} from "../../../components/MobileBottomSheet/MobileBottomSheet";
import { MobileCountdown } from "../../../components/MobileCountdown/MobileCountdown";
import "./MobileSheets.scss";

export interface MobileDefenseSheetProps {
  reaction: PendingReactionInfo;
  myHand: Card[];
  characters: Character[];
  myGreenCards?: GreenCard[];
  myBlueCardsInPlay?: BlueCardInPlayItem[];
  myHp?: number;
  cardRulesCatalog?: CardRuleCatalog;
  myCapabilities?: PlayerCapabilitySummary;
  disabled?: boolean;
  turnTimer?: {
    remainingMs: number;
    durationMs: number;
    isPaused?: boolean;
  } | null;
  stateSeq?: number;
  onDrawCheck?: (source: "BARREL" | "JOURDONNAIS") => void;
  onBarrelCheck?: () => void;
  onJourdonnaisCheck?: () => void;
  onPlayCard: (cardId: string) => void;
  onUseGreenDefense?: (greenCardId: string) => void;
  onDiscardBlueEquip?: (cardId: string) => void;
  onSidRescue?: (discardCardIds: string[]) => void;
  onTakeDamage: () => void;
}

export const MobileDefenseSheet: React.FC<MobileDefenseSheetProps> = (props) => {
  const { reaction, disabled = false, turnTimer, stateSeq } = props;
  const dm = useDefenseModal(props);

  return (
    <MobileBottomSheet isOpen={true} variant="center">
      <MobileBottomSheet.Header
        title={
          <>
            {dm.actionLabel} —{" "}
            <SheetPlayerName name={reaction.sourcePlayerName || "Opponent"} />
          </>
        }
        subtitle={dm.headerSubtitle}
        extra={
          <MobileCountdown
            turnTimer={turnTimer}
            stateSeq={stateSeq}
            isPaused={disabled}
          />
        }
      />

      <MobileBottomSheet.Body>
        <Panel>
          <div className="m-sheet__source">
            <CardView
              card={reaction.sourceCard}
              isMini={true}
              isPlayable={false}
            />
            <div className="m-sheet__source-meta">
              <strong>
                {dm.sourceCardLoc.primary.name}
                {dm.sourceSub}
              </strong>{" "}
              ({reaction.sourceCard.rank}
              {dm.tSuitSymbol(reaction.sourceCard.suit)})
            </div>
          </div>
        </Panel>

        {dm.isRicochet && (
          <Panel>
            <div className="m-sheet__source">
              {dm.ricochetTargetCard && (
                <CardView
                  card={dm.ricochetTargetCard}
                  isMini={true}
                  isPlayable={false}
                />
              )}
              <div className="m-sheet__source-meta">
                <div className="m-sheet__section-label">
                  {dm.t("modals.defense.ricochetTarget", {
                    area: dm.ricochetAreaLabel,
                  })}
                </div>
                <strong>
                  {dm.ricochetTargetCard
                    ? `${dm.ricochetLoc?.primary.name || dm.ricochetTargetCard.name} (${
                        dm.ricochetTargetCard.rank
                      }${dm.tSuitSymbol(dm.ricochetTargetCard.suit)})`
                    : reaction.ricochetTargetCardId ||
                      dm.t("modals.defense.area.EQUIPMENT")}
                </strong>
                <div className="m-sheet__hint">
                  {dm.t("modals.defense.ricochetHint")}
                </div>
              </div>
            </div>
          </Panel>
        )}

        {dm.greenItems.length > 0 && (
          <Panel>
            <div className="m-sheet__section-label">
              {dm.t("modals.defense.readyGreenTitle")}
            </div>
            <div className="m-sheet__cards-wrap m-sheet__cards-wrap--defense">
              {dm.greenItems.map((item) => (
                <CardView
                  key={item.id}
                  card={item.card}
                  isMini={true}
                  isPlayable={!disabled}
                  isDisabled={disabled}
                  isSelected={dm.selectedGreenId === item.id}
                  onClick={() => !disabled && dm.selectGreenCard(item.id)}
                />
              ))}
            </div>
          </Panel>
        )}
        <Panel>
          {dm.isDaltonsDiscard ? (
            <div className="m-sheet__cards-wrap">
              {dm.blueItems.map((item) => (
                <CardView
                  key={item.id}
                  card={item.card}
                  isMini={true}
                  isPlayable={!disabled}
                  isDisabled={disabled}
                  isSelected={dm.selectedBlueCardId === item.id}
                  onClick={() => !disabled && dm.selectBlueCard(item.id)}
                />
              ))}
            </div>
          ) : (
            <>
              {dm.isNearDeathRescue && (
                <div className="m-sheet__hint">
                  {dm.canSidRescue
                    ? dm.t("modals.defense.sidSelectedHint", {
                        hint: dm.rescueHint,
                        count: dm.rescueIds.length,
                      })
                    : dm.rescueHint}
                </div>
              )}
              <div className="m-sheet__cards-wrap m-sheet__cards-wrap--defense">
                {dm.handItems.length === 0 ? (
                  <div className="m-sheet__empty">
                    {dm.t("modals.defense.emptyHand")}
                  </div>
                ) : (
                  dm.handItems.map((item) => {
                    const eligible = item.eligible ?? true;
                    const selected =
                      dm.isNearDeathRescue && dm.canSidRescue
                        ? dm.rescueIds.includes(item.id)
                        : dm.selectedCardId === item.id;
                    return (
                      <CardView
                        key={item.id}
                        card={item.card}
                        isMini={true}
                        isPlayable={!disabled && eligible}
                        isDisabled={disabled || !eligible}
                        isSelected={selected}
                        onClick={() => {
                          if (disabled || !eligible) return;
                          if (dm.isNearDeathRescue && dm.canSidRescue) {
                            dm.toggleRescueCard(item.id);
                          } else {
                            dm.selectHandCard(item.id);
                          }
                        }}
                      />
                    );
                  })
                )}
              </div>
            </>
          )}
        </Panel>

      </MobileBottomSheet.Body>

      <MobileBottomSheet.Footer
        hint={dm.isNearDeathRescue ? dm.rescueHint : undefined}
      >
        {dm.showBarrelButton && (
          <Button
            variant="info"
            disabled={disabled}
            onClick={() => dm.handleDrawCheck("BARREL")}
          >
            {dm.t("modals.defense.checkBarrel")}
          </Button>
        )}
        {dm.showJourdonnaisButton && (
          <Button
            variant="info"
            disabled={disabled}
            onClick={() => dm.handleDrawCheck("JOURDONNAIS")}
          >
            {dm.t("modals.defense.checkJourdonnais")}
          </Button>
        )}
        {dm.isDaltonsDiscard ? (
          <Button
            variant="primary"
            disabled={disabled || !dm.selectedBlueCardId}
            onClick={dm.submitDaltonsDiscard}
          >
            {dm.t("modals.defense.confirmBlueRemove")}
          </Button>
        ) : dm.isNearDeathRescue ? (
          <>
            {dm.canBeerRescue && (
              <Button
                variant="primary"
                disabled={disabled || !dm.singleSelectedBeer}
                onClick={dm.submitBeerRescue}
              >
                {dm.t("modals.defense.useBeerButton")}
              </Button>
            )}
            {dm.canSidRescue && (
              <Button
                variant="primary"
                disabled={
                  disabled ||
                  dm.rescueIds.length < 2 ||
                  dm.rescueIds.length % 2 !== 0
                }
                onClick={dm.submitSidRescue}
              >
                {dm.t("modals.defense.sidHealButton", {
                  hp: Math.floor(dm.rescueIds.length / 2),
                })}
              </Button>
            )}
          </>
        ) : (
          <Button
            variant="primary"
            disabled={disabled || (!dm.selectedCardId && !dm.selectedGreenId)}
            onClick={dm.submitDefenseCard}
          >
            {dm.t("modals.defense.playDefense")}
          </Button>
        )}
        {!dm.isDaltonsDiscard && (
          <Button
            variant="secondary"
            className="m-sheet__btn-take-damage"
            disabled={disabled}
            onClick={dm.submitTakeDamage}
          >
            {dm.takeDamageLabel}
          </Button>
        )}
      </MobileBottomSheet.Footer>
    </MobileBottomSheet>
  );
};
