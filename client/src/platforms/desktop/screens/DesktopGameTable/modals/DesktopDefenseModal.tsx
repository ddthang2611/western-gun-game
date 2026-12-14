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
import { Button, CardView, Panel } from "@shared-ui/primitives";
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
    <div className="defense-modal__card-list">
      {items.length === 0 && emptyText ? (
        <div className="defense-modal__empty">{emptyText}</div>
      ) : (
        items.map((item) => {
          const eligible = item.eligible ?? true;
          return (
            <CardView
              key={item.id}
              card={item.card}
              isMini={true}
              isPlayable={!disabled && eligible}
              isDisabled={disabled || !eligible}
              isSelected={selectedIds.includes(item.id)}
              onClick={() => {
                if (!disabled && eligible) onSelect(item.id);
              }}
            />
          );
        })
      )}
    </div>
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
            <ModalPlayerName name={reaction.sourcePlayerName || "Opponent"} />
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
            variant="danger"
            disabled={disabled}
            onClick={dm.submitTakeDamage}
          >
            {dm.takeDamageLabel}
          </Button>
        )}
      </DesktopDialog.Footer>
    </DesktopDialog>
  );
};
