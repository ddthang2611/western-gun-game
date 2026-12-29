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
import {
  useDefenseModal,
  type DefenseCardItem,
} from "@core/table/modals/useDefenseModal";
import {
  CardView,
  DefenseActionFooter,
  DefenseCardGrid,
  Panel,
} from "@shared-ui/primitives";
import {
  DesktopDialog,
  ModalPlayerName,
} from "../../../components/DesktopDialog/DesktopDialog";
import "./DesktopDefenseModal.scss";

export interface DesktopDefenseModalProps {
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

const DefenseCardSection: React.FC<{
  title?: string;
  hint?: string;
  emptyText?: string;
  items: DefenseCardItem[];
  selectedIds: string[];
  disabled?: boolean;
  onSelect: (id: string) => void;
}> = ({
  title,
  hint,
  emptyText,
  items,
  selectedIds,
  disabled = false,
  onSelect,
}) => (
  <Panel>
    {title && <div className="defense-modal__section-label">{title}</div>}
    {hint && <div className="defense-modal__hint">{hint}</div>}
    <DefenseCardGrid
      items={items}
      selectedIds={selectedIds}
      disabled={disabled}
      emptyText={emptyText}
      listClassName="defense-modal__card-list"
      emptyClassName="defense-modal__empty"
      onSelect={onSelect}
    />
  </Panel>
);

export const DesktopDefenseModal: React.FC<DesktopDefenseModalProps> = (
  props
) => {
  const { reaction, disabled = false } = props;
  const dm = useDefenseModal(props);

  return (
    <DesktopDialog isOpen={true} size="medium">
      <DesktopDialog.Header
        title={
          <>
            {dm.actionLabel} —{" "}
            <ModalPlayerName
              name={
                reaction.sourcePlayerName ||
                dm.t("common.opponent", undefined, "Opponent")
              }
            />
          </>
        }
        subtitle={dm.headerSubtitle}
      />

      <DesktopDialog.Body>
        <Panel>
          <div className="defense-modal__source">
            <CardView
              card={reaction.sourceCard}
              isMini={true}
              isPlayable={false}
            />
            <div className="defense-modal__source-meta">
              <strong>
                {dm.sourceCardLoc.primary.name}
                {dm.sourceSub}
              </strong>{" "}
              ({reaction.sourceCard.rank}
              {dm.tSuitSymbol(reaction.sourceCard.suit)})
              {(dm.sourceCardLoc.primary.desc || reaction.sourceCard.desc) && (
                <div className="defense-modal__source-desc">
                  {dm.sourceCardLoc.primary.desc || reaction.sourceCard.desc}
                </div>
              )}
            </div>
          </div>
        </Panel>

        {dm.isRicochet && (
          <Panel>
            <div className="defense-modal__ricochet-target">
              {dm.ricochetTargetCard && (
                <CardView
                  card={dm.ricochetTargetCard}
                  isMini={true}
                  isPlayable={false}
                />
              )}
              <div className="defense-modal__ricochet-meta">
                <span className="defense-modal__ricochet-area">
                  {dm.t("modals.defense.ricochetTarget", {
                    area: dm.ricochetAreaLabel,
                  })}
                </span>
                <strong>
                  {dm.ricochetTargetCard
                    ? `${dm.ricochetLoc?.primary.name || dm.ricochetTargetCard.name} (${
                        dm.ricochetTargetCard.rank
                      }${dm.tSuitSymbol(dm.ricochetTargetCard.suit)})`
                    : reaction.ricochetTargetCardId ||
                      dm.t("modals.defense.area.EQUIPMENT")}
                </strong>
                <span className="defense-modal__source-desc">
                  {dm.t("modals.defense.ricochetHint")}
                </span>
              </div>
            </div>
          </Panel>
        )}

        {dm.isDaltonsDiscard ? (
          <DefenseCardSection
            items={dm.blueItems}
            selectedIds={dm.selectedBlueCardId ? [dm.selectedBlueCardId] : []}
            disabled={disabled}
            onSelect={dm.selectBlueCard}
          />
        ) : dm.isNearDeathRescue ? (
          dm.canSidRescue ? (
            <DefenseCardSection
              hint={dm.t("modals.defense.sidSelectedHint", {
                hint: dm.rescueHint,
                count: dm.rescueIds.length,
              })}
              items={dm.handItems}
              selectedIds={dm.rescueIds}
              disabled={disabled}
              onSelect={dm.toggleRescueCard}
            />
          ) : (
            <DefenseCardSection
              hint={dm.rescueHint}
              items={dm.handItems}
              emptyText={dm.t("modals.defense.emptyHand")}
              selectedIds={dm.selectedCardId ? [dm.selectedCardId] : []}
              disabled={disabled}
              onSelect={dm.selectHandCard}
            />
          )
        ) : (
          <DefenseCardSection
            items={dm.handItems}
            emptyText={dm.t("modals.defense.emptyHand")}
            selectedIds={dm.selectedCardId ? [dm.selectedCardId] : []}
            disabled={disabled}
            onSelect={dm.selectHandCard}
          />
        )}

        {dm.greenItems.length > 0 && (
          <DefenseCardSection
            title={dm.t("modals.defense.readyGreenTitle")}
            items={dm.greenItems}
            selectedIds={dm.selectedGreenId ? [dm.selectedGreenId] : []}
            disabled={disabled}
            onSelect={dm.selectGreenCard}
          />
        )}
      </DesktopDialog.Body>

      <DesktopDialog.Footer
        hint={dm.isNearDeathRescue ? dm.rescueHint : undefined}
      >
        <DefenseActionFooter dm={dm} disabled={disabled} />
      </DesktopDialog.Footer>
    </DesktopDialog>
  );
};
