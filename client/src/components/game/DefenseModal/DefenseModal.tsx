import React, { useState } from "react";
import type {
  Card,
  CardRuleCatalog,
  Character,
  GreenCard,
  PendingReactionInfo,
  PlayerCapabilitySummary,
} from "../../../types/game";
import { useI18n } from "../../../i18n";
import { Modal } from "../../ui/Modal/Modal";
import { Panel } from "../../ui/Panel/Panel";
import { Button } from "../../ui/Button/Button";
import { CardView } from "../CardView/CardView";
import { DefenseCardSection, type DefenseCardItem } from "./DefenseCardSection";
import "./DefenseModal.scss";

export interface BlueCardInPlayItem {
  id: string;
  label: string;
  card: Card;
}

export interface DefenseModalProps {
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

const GREEN_MISSED_NAMES = new Set(["SOMBRERO", "IRON PLATE", "TEN GALLON HAT", "BIBLE"]);

function isGreenMissedCard(cardName: string, catalog?: CardRuleCatalog): boolean {
  const meta = catalog?.[cardName.trim().toUpperCase()];
  if (meta) {
    return meta.zone === "EQUIP_GREEN" && meta.greenKind === "DEFENSE";
  }
  return GREEN_MISSED_NAMES.has(cardName);
}

function isCardEligible(
  card: Card,
  requiredCard: PendingReactionInfo["requiredCard"],
  characters: Character[],
  myCapabilities?: PlayerCapabilitySummary
): boolean {
  const canAnyAsMissed = myCapabilities
    ? myCapabilities.canPlayAnyHandAsMissed
    : characters.some((c) => c.name === "Elena Fuente");
  const canBangAsMissed = myCapabilities
    ? myCapabilities.canPlayBangAsMissed
    : characters.some((c) => c.name === "Calamity Janet");
  const canMissedAsBang = myCapabilities
    ? myCapabilities.canPlayMissedAsBang
    : characters.some((c) => c.name === "Calamity Janet");

  if (requiredCard === "ANY_HAND") return true;
  if (requiredCard === "MISSED") {
    return (
      card.name === "MISSED!" ||
      card.name === "DODGE" ||
      canAnyAsMissed ||
      (canBangAsMissed && card.name === "BANG!")
    );
  }
  if (requiredCard === "BANG") {
    return card.name === "BANG!" || (canMissedAsBang && card.name === "MISSED!");
  }
  return false;
}

function resolveRicochetTargetCard(
  reaction: PendingReactionInfo,
  myBlueCardsInPlay: BlueCardInPlayItem[],
  myGreenCards: GreenCard[]
): Card | undefined {
  if (reaction.targetCard) return reaction.targetCard;
  const targetId = reaction.ricochetTargetCardId;
  if (!targetId) return undefined;

  const blueMatch = myBlueCardsInPlay.find(
    (item) => item.id === targetId || item.card.id === targetId
  );
  if (blueMatch) return blueMatch.card;

  const greenMatch = myGreenCards.find(
    (g) => g.id === targetId || g.card.id === targetId
  );
  return greenMatch?.card;
}

export const DefenseModal: React.FC<DefenseModalProps> = ({
  reaction,
  myHand,
  characters,
  myGreenCards = [],
  myBlueCardsInPlay = [],
  myHp,
  cardRulesCatalog,
  myCapabilities,
  disabled = false,
  onDrawCheck,
  onBarrelCheck,
  onJourdonnaisCheck,
  onPlayCard,
  onUseGreenDefense,
  onDiscardBlueEquip,
  onSidRescue,
  onTakeDamage,
}) => {
  const { locale, t, tCard, tSuitSymbol } = useI18n();
  const selectionKey = `${reaction.id}:${reaction.currentCount}:${myHp ?? 0}:${myHand.length}:${myGreenCards.length}:${myBlueCardsInPlay.length}`;
  const [selectionState, setSelectionState] = useState<{
    key: string;
    cardId: string | null;
    greenId: string | null;
    blueCardId: string | null;
    rescueIds: string[];
  }>({ key: selectionKey, cardId: null, greenId: null, blueCardId: null, rescueIds: [] });

  const selectedCardId = selectionState.key === selectionKey ? selectionState.cardId : null;
  const selectedGreenId = selectionState.key === selectionKey ? selectionState.greenId : null;
  const selectedBlueCardId = selectionState.key === selectionKey ? selectionState.blueCardId : null;
  const rescueIds = selectionState.key === selectionKey ? selectionState.rescueIds : [];

  const isNearDeathRescue =
    reaction.requiredCard === "SID_RESCUE" || reaction.type === "NEAR_DEATH_RESCUE";
  const canBeerRescue = isNearDeathRescue && Boolean(reaction.canUseBeer);
  const canSidRescue =
    isNearDeathRescue &&
    (reaction.canUseSidKetchum !== undefined
      ? reaction.canUseSidKetchum
      : myCapabilities?.canSidKetchumRescue !== undefined
      ? myCapabilities.canSidKetchumRescue
      : characters.some((c) => c.name === "Sid Ketchum"));
  const isDaltonsDiscard =
    reaction.requiredCard === "BLUE_EQUIP" || reaction.type === "EVENT_DALTONS_DISCARD";
  const isRussianRoulette = reaction.type === "EVENT_RUSSIAN_ROULETTE";
  const isRicochet =
    reaction.type === "EVENT_RICOCHET_DEFENSE" || reaction.type === "RICOCHET_HIT";

  const showBarrelButton = !isRussianRoulette && reaction.canUseBarrel && !reaction.barrelChecked;
  const showJourdonnaisButton =
    !isRussianRoulette && reaction.canUseJourdonnais && !reaction.jourdonnaisChecked;

  const readyGreenDefenses =
    reaction.requiredCard === "MISSED" && !isRussianRoulette && onUseGreenDefense
      ? myGreenCards.filter(
          (g) => !g.isDelay && isGreenMissedCard(g.card.name, cardRulesCatalog)
        )
      : [];

  const deficit =
    reaction.pendingDamage && reaction.pendingDamage > 0
      ? reaction.pendingDamage
      : myHp !== undefined && myHp <= 0
      ? Math.abs(myHp) + 1
      : 1;
  const cardsNeeded = deficit * 2;
  const rescueHint =
    canBeerRescue && canSidRescue
      ? t("modals.defense.nearDeathBothHint", { deficit })
      : canBeerRescue
      ? t("modals.defense.beerHint", { deficit })
      : t("modals.defense.sidHint", { cardsNeeded, deficit });

  const ricochetTargetCard = isRicochet
    ? resolveRicochetTargetCard(reaction, myBlueCardsInPlay, myGreenCards)
    : undefined;
  const ricochetAreaLabel = reaction.ricochetTargetArea
    ? t(`modals.defense.area.${reaction.ricochetTargetArea}`, undefined, reaction.ricochetTargetArea)
    : t("modals.defense.area.EQUIPMENT");

  const actionLabel =
    isNearDeathRescue
      ? canBeerRescue && canSidRescue
        ? t("modals.defense.nearDeathTitle")
        : canBeerRescue
        ? t("modals.defense.beerTitle")
        : t("modals.defense.sidTitle")
      : isDaltonsDiscard
      ? t("modals.defense.daltonsTitle")
      : isRussianRoulette
      ? t("modals.defense.russianRouletteTitle")
      : isRicochet
      ? t("modals.defense.ricochetTitle")
      : reaction.type === "DUEL_RESPONSE"
      ? t("modals.defense.duelTitle")
      : reaction.type === "INDIANS_DEFENSE"
      ? t("modals.defense.indiansTitle")
      : reaction.type === "GATLING_DEFENSE"
      ? reaction.sourceCard?.name === "HOWITZER"
        ? t("modals.defense.howitzerTitle")
        : t("modals.defense.gatlingTitle")
      : t("modals.defense.title");

  const sourceCardLoc = tCard(reaction.sourceCard);
  const ricochetLoc = ricochetTargetCard ? tCard(ricochetTargetCard) : null;
  const sourceSub =
    locale === "vi" && sourceCardLoc.primary.subtitleVi
      ? ` (${sourceCardLoc.primary.subtitleVi})`
      : "";

  const remainingNeeded = Math.max(1, reaction.requiredCount - reaction.currentCount);
  const headerSubtitle =
    isNearDeathRescue || isDaltonsDiscard
      ? undefined
      : `${remainingNeeded}x ${reaction.requiredCard} (${reaction.currentCount}/${reaction.requiredCount})`;

  const handleDrawCheck = (source: "BARREL" | "JOURDONNAIS") => {
    if (disabled) return;
    if (onDrawCheck) {
      onDrawCheck(source);
      return;
    }
    if (source === "JOURDONNAIS") {
      (onJourdonnaisCheck || onBarrelCheck)?.();
    } else {
      onBarrelCheck?.();
    }
  };

  const handItems: DefenseCardItem[] = myHand.map((card) => ({
    id: card.id,
    card,
    eligible: isNearDeathRescue
      ? canSidRescue || (canBeerRescue && card.name === "BEER")
      : isCardEligible(card, reaction.requiredCard, characters, myCapabilities),
  }));

  const singleSelectedBeer = canBeerRescue
    ? myHand.find(
        (c) =>
          c.id === (canSidRescue ? (rescueIds.length === 1 ? rescueIds[0] : null) : selectedCardId) &&
          c.name === "BEER"
      )
    : undefined;

  const blueItems: DefenseCardItem[] = myBlueCardsInPlay.map((item) => ({
    id: item.id,
    card: item.card,
  }));

  const greenItems: DefenseCardItem[] = readyGreenDefenses.map((g) => ({
    id: g.id,
    card: g.card,
  }));

  return (
    <Modal isOpen={true} size="medium">
      <Modal.Header
        title={
          <>
            {actionLabel} —{" "}
            <span className="ui-modal__player-name">
              {reaction.sourcePlayerName || "Opponent"}
            </span>
          </>
        }
        subtitle={headerSubtitle}
      />

      <Modal.Body>
        <Panel>
          <div className="defense-modal__source">
            <CardView card={reaction.sourceCard} isMini={true} isPlayable={false} />
            <div className="defense-modal__source-meta">
              <strong>
                {sourceCardLoc.primary.name}
                {sourceSub}
              </strong>{" "}
              ({reaction.sourceCard.rank}
              {tSuitSymbol(reaction.sourceCard.suit)})
              {(sourceCardLoc.primary.desc || reaction.sourceCard.desc) && (
                <div className="defense-modal__source-desc">
                  {sourceCardLoc.primary.desc || reaction.sourceCard.desc}
                </div>
              )}
            </div>
          </div>
        </Panel>

        {isRicochet && (
          <Panel>
            <div className="defense-modal__ricochet-target">
              {ricochetTargetCard && (
                <CardView card={ricochetTargetCard} isMini={true} isPlayable={false} />
              )}
              <div className="defense-modal__ricochet-meta">
                <span className="defense-modal__ricochet-area">
                  {t("modals.defense.ricochetTarget", { area: ricochetAreaLabel })}
                </span>
                <strong>
                  {ricochetTargetCard
                    ? `${ricochetLoc?.primary.name || ricochetTargetCard.name} (${
                        ricochetTargetCard.rank
                      }${tSuitSymbol(ricochetTargetCard.suit)})`
                    : reaction.ricochetTargetCardId || t("modals.defense.area.EQUIPMENT")}
                </strong>
                <span className="defense-modal__source-desc">
                  {t("modals.defense.ricochetHint")}
                </span>
              </div>
            </div>
          </Panel>
        )}

        {isDaltonsDiscard ? (
          <DefenseCardSection
            items={blueItems}
            selectedIds={selectedBlueCardId ? [selectedBlueCardId] : []}
            disabled={disabled}
            onSelect={(id) =>
              setSelectionState((prev) => ({
                key: selectionKey,
                cardId: null,
                greenId: null,
                blueCardId: prev.key === selectionKey && prev.blueCardId === id ? null : id,
                rescueIds: [],
              }))
            }
          />
        ) : isNearDeathRescue ? (
          canSidRescue ? (
            <DefenseCardSection
              hint={t("modals.defense.sidSelectedHint", {
                hint: rescueHint,
                count: rescueIds.length,
              })}
              items={handItems}
              selectedIds={rescueIds}
              disabled={disabled}
              onSelect={(id) =>
                setSelectionState((prev) => {
                  const base = prev.key === selectionKey ? prev.rescueIds : [];
                  const next = base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
                  return {
                    key: selectionKey,
                    cardId: null,
                    greenId: null,
                    blueCardId: null,
                    rescueIds: next,
                  };
                })
              }
            />
          ) : (
            <DefenseCardSection
              hint={rescueHint}
              items={handItems}
              emptyText={t("modals.defense.emptyHand")}
              selectedIds={selectedCardId ? [selectedCardId] : []}
              disabled={disabled}
              onSelect={(id) =>
                setSelectionState((prev) => ({
                  key: selectionKey,
                  cardId: prev.key === selectionKey && prev.cardId === id ? null : id,
                  greenId: null,
                  blueCardId: null,
                  rescueIds: [],
                }))
              }
            />
          )
        ) : (
          <DefenseCardSection
            items={handItems}
            emptyText={t("modals.defense.emptyHand")}
            selectedIds={selectedCardId ? [selectedCardId] : []}
            disabled={disabled}
            onSelect={(id) =>
              setSelectionState((prev) => ({
                key: selectionKey,
                cardId: prev.key === selectionKey && prev.cardId === id ? null : id,
                greenId: null,
                blueCardId: null,
                rescueIds: [],
              }))
            }
          />
        )}

        {greenItems.length > 0 && (
          <DefenseCardSection
            title={t("modals.defense.readyGreenTitle")}
            items={greenItems}
            selectedIds={selectedGreenId ? [selectedGreenId] : []}
            disabled={disabled}
            onSelect={(id) =>
              setSelectionState((prev) => ({
                key: selectionKey,
                cardId: null,
                greenId: prev.key === selectionKey && prev.greenId === id ? null : id,
                blueCardId: null,
                rescueIds: [],
              }))
            }
          />
        )}
      </Modal.Body>

      <Modal.Footer hint={isNearDeathRescue ? rescueHint : undefined}>
        {showBarrelButton && (
          <Button variant="info" disabled={disabled} onClick={() => handleDrawCheck("BARREL")}>
            {t("modals.defense.checkBarrel")}
          </Button>
        )}
        {showJourdonnaisButton && (
          <Button variant="info" disabled={disabled} onClick={() => handleDrawCheck("JOURDONNAIS")}>
            {t("modals.defense.checkJourdonnais")}
          </Button>
        )}
        {isDaltonsDiscard ? (
          <Button
            variant="primary"
            disabled={disabled || !selectedBlueCardId}
            onClick={() => {
              if (!disabled && selectedBlueCardId && onDiscardBlueEquip) {
                onDiscardBlueEquip(selectedBlueCardId);
              }
            }}
          >
            {t("modals.defense.confirmBlueRemove")}
          </Button>
        ) : isNearDeathRescue ? (
          <>
            {canBeerRescue && (
              <Button
                variant="primary"
                disabled={disabled || !singleSelectedBeer}
                onClick={() => {
                  if (!disabled && singleSelectedBeer) {
                    onPlayCard(singleSelectedBeer.id);
                  }
                }}
              >
                {t("modals.defense.useBeerButton")}
              </Button>
            )}
            {canSidRescue && (
              <Button
                variant="primary"
                disabled={disabled || rescueIds.length < 2 || rescueIds.length % 2 !== 0}
                onClick={() => {
                  if (!disabled && onSidRescue) {
                    onSidRescue(rescueIds);
                  }
                }}
              >
                {t("modals.defense.sidHealButton", {
                  hp: Math.floor(rescueIds.length / 2),
                })}
              </Button>
            )}
          </>
        ) : (
          <Button
            variant="primary"
            disabled={disabled || (!selectedCardId && !selectedGreenId)}
            onClick={() => {
              if (disabled) return;
              if (selectedCardId) {
                onPlayCard(selectedCardId);
              } else if (selectedGreenId && onUseGreenDefense) {
                onUseGreenDefense(selectedGreenId);
              }
            }}
          >
            {t("modals.defense.playDefense")}
          </Button>
        )}
        {!isDaltonsDiscard && (
          <Button
            variant="danger"
            disabled={disabled}
            onClick={() => {
              if (!disabled) onTakeDamage();
            }}
          >
            {isNearDeathRescue
              ? t("modals.defense.acceptElimination")
              : isRicochet
              ? t("modals.defense.allowRemove")
              : isRussianRoulette
              ? t("modals.defense.takeDamageN", { damage: 2 })
              : t("modals.defense.takeDamage")}
          </Button>
        )}
      </Modal.Footer>
    </Modal>
  );
};
