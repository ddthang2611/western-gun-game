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
import {
  CardView,
  DefenseActionFooter,
  DefenseCardGrid,
  Panel,
} from "@shared-ui/primitives";
import {
  MobileBottomSheet,
  SheetPlayerName,
} from "../../../components/MobileBottomSheet/MobileBottomSheet";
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
  const { reaction, disabled = false } = props;
  const dm = useDefenseModal(props);

  return (
    <MobileBottomSheet isOpen={true} variant="center">
      <MobileBottomSheet.Header
        title={
          <>
            {dm.actionLabel} —{" "}
            <SheetPlayerName
              name={
                reaction.sourcePlayerName ||
                dm.t("common.opponent", undefined, "Opponent")
              }
            />
          </>
        }
        subtitle={dm.headerSubtitle}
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
                <div className="m-sheet__source-desc">
                  {dm.t("modals.defense.ricochetHint")}
                </div>
              </div>
            </div>
          </Panel>
        )}

        <Panel>
          {dm.isDaltonsDiscard ? (
            <DefenseCardGrid
              items={dm.blueItems}
              selectedIds={dm.selectedBlueCardId ? [dm.selectedBlueCardId] : []}
              disabled={disabled}
              listClassName="m-sheet__cards-wrap"
              onSelect={dm.selectBlueCard}
            />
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
              <DefenseCardGrid
                items={dm.handItems}
                selectedIds={
                  dm.isNearDeathRescue && dm.canSidRescue
                    ? dm.rescueIds
                    : dm.selectedCardId
                    ? [dm.selectedCardId]
                    : []
                }
                disabled={disabled}
                emptyText={dm.t("modals.defense.emptyHand")}
                listClassName="m-sheet__cards-wrap"
                emptyClassName="m-sheet__empty"
                onSelect={
                  dm.isNearDeathRescue && dm.canSidRescue
                    ? dm.toggleRescueCard
                    : dm.selectHandCard
                }
              />
            </>
          )}
        </Panel>

        {dm.greenItems.length > 0 && (
          <Panel>
            <div className="m-sheet__section-label">
              {dm.t("modals.defense.readyGreenTitle")}
            </div>
            <DefenseCardGrid
              items={dm.greenItems}
              selectedIds={dm.selectedGreenId ? [dm.selectedGreenId] : []}
              disabled={disabled}
              listClassName="m-sheet__cards-wrap"
              onSelect={dm.selectGreenCard}
            />
          </Panel>
        )}
      </MobileBottomSheet.Body>

      <MobileBottomSheet.Footer
        hint={dm.isNearDeathRescue ? dm.rescueHint : undefined}
      >
        <DefenseActionFooter dm={dm} disabled={disabled} />
      </MobileBottomSheet.Footer>
    </MobileBottomSheet>
  );
};
