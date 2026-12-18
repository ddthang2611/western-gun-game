import { useMemo, useState } from "react";
import type {
  Card,
  CardRuleCatalog,
  Character,
  GreenCard,
  PendingReactionInfo,
  PlayerCapabilitySummary,
} from "@core/domain/types";
import { useI18n } from "@core/i18n";
import type { BlueCardInPlayItem } from "./types";

export interface DefenseCardItem {
  id: string;
  card: Card;
  eligible?: boolean;
}

export interface UseDefenseModalParams {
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

const GREEN_MISSED_NAMES = new Set([
  "SOMBRERO",
  "IRON PLATE",
  "TEN GALLON HAT",
  "BIBLE",
]);

// Match green missed equipment cards
export function isGreenMissedCard(
  cardName: string,
  catalog?: CardRuleCatalog
): boolean {
  const meta = catalog?.[cardName.trim().toUpperCase()];
  if (meta) {
    return meta.zone === "EQUIP_GREEN" && meta.greenKind === "DEFENSE";
  }
  return GREEN_MISSED_NAMES.has(cardName);
}

// Check defense card playability rules
export function isDefenseCardEligible(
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
    return (
      card.name === "BANG!" || (canMissedAsBang && card.name === "MISSED!")
    );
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

// Headless state for defense & rescue prompts
export function useDefenseModal({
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
}: UseDefenseModalParams) {
  const { locale, t, tCard, tSuitSymbol } = useI18n();
  const selectionKey = `${reaction.id}:${reaction.currentCount}:${myHp ?? 0}:${myHand.length}:${myGreenCards.length}:${myBlueCardsInPlay.length}`;

  const [selectionState, setSelectionState] = useState<{
    key: string;
    cardId: string | null;
    greenId: string | null;
    blueCardId: string | null;
    rescueIds: string[];
  }>({
    key: selectionKey,
    cardId: null,
    greenId: null,
    blueCardId: null,
    rescueIds: [],
  });

  const selectedCardId =
    selectionState.key === selectionKey ? selectionState.cardId : null;
  const selectedGreenId =
    selectionState.key === selectionKey ? selectionState.greenId : null;
  const selectedBlueCardId =
    selectionState.key === selectionKey ? selectionState.blueCardId : null;
  const rescueIds = useMemo(
    () => (selectionState.key === selectionKey ? selectionState.rescueIds : []),
    [selectionKey, selectionState.key, selectionState.rescueIds]
  );

  const isNearDeathRescue =
    reaction.requiredCard === "SID_RESCUE" ||
    reaction.type === "NEAR_DEATH_RESCUE";
  const canBeerRescue = isNearDeathRescue && Boolean(reaction.canUseBeer);
  const canSidRescue =
    isNearDeathRescue &&
    (reaction.canUseSidKetchum !== undefined
      ? reaction.canUseSidKetchum
      : myCapabilities?.canSidKetchumRescue !== undefined
      ? myCapabilities.canSidKetchumRescue
      : characters.some((c) => c.name === "Sid Ketchum"));
  const isDaltonsDiscard =
    reaction.requiredCard === "BLUE_EQUIP" ||
    reaction.type === "EVENT_DALTONS_DISCARD";
  const isRussianRoulette = reaction.type === "EVENT_RUSSIAN_ROULETTE";
  const isRicochet =
    reaction.type === "EVENT_RICOCHET_DEFENSE" ||
    reaction.type === "RICOCHET_HIT";

  const showBarrelButton =
    !isRussianRoulette && reaction.canUseBarrel && !reaction.barrelChecked;
  const showJourdonnaisButton =
    !isRussianRoulette &&
    reaction.canUseJourdonnais &&
    !reaction.jourdonnaisChecked;

  const readyGreenDefenses = useMemo(
    () =>
      reaction.requiredCard === "MISSED" &&
      !isRussianRoulette &&
      onUseGreenDefense
        ? myGreenCards.filter(
            (g) => !g.isDelay && isGreenMissedCard(g.card.name, cardRulesCatalog)
          )
        : [],
    [cardRulesCatalog, isRussianRoulette, myGreenCards, onUseGreenDefense, reaction.requiredCard]
  );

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

  const ricochetTargetCard = useMemo(
    () =>
      isRicochet
        ? resolveRicochetTargetCard(reaction, myBlueCardsInPlay, myGreenCards)
        : undefined,
    [isRicochet, myBlueCardsInPlay, myGreenCards, reaction]
  );

  const ricochetAreaLabel = reaction.ricochetTargetArea
    ? t(
        `modals.defense.area.${reaction.ricochetTargetArea}`,
        undefined,
        reaction.ricochetTargetArea
      )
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

  const remainingNeeded = Math.max(
    1,
    reaction.requiredCount - reaction.currentCount
  );
  const selectedPendingCount = selectedCardId || selectedGreenId ? 1 : 0;
  const displayedProgress = Math.min(
    reaction.requiredCount,
    reaction.currentCount + selectedPendingCount
  );
  const requiredActionText =
    reaction.requiredCard === "MISSED"
      ? t("modals.defense.requireMissed")
      : reaction.requiredCard === "BANG"
      ? t("modals.defense.requireBang")
      : reaction.requiredCard === "ANY_HAND"
      ? t("modals.defense.requireAnyHand")
      : reaction.requiredCard === "BLUE_EQUIP"
      ? t("modals.defense.requireBlueEquip")
      : reaction.requiredCard;
  const headerSubtitle =
    isNearDeathRescue || isDaltonsDiscard
      ? undefined
      : reaction.requiredCount > 1
      ? `${t("modals.defense.progress", {
          current: displayedProgress,
          required: reaction.requiredCount,
        })} · ${requiredActionText}`
      : requiredActionText;

  const handItems: DefenseCardItem[] = useMemo(
    () =>
      myHand.map((card) => ({
        id: card.id,
        card,
        eligible: isNearDeathRescue
          ? canSidRescue || (canBeerRescue && card.name === "BEER")
          : isDefenseCardEligible(
              card,
              reaction.requiredCard,
              characters,
              myCapabilities
            ),
      })),
    [
      canBeerRescue,
      canSidRescue,
      characters,
      isNearDeathRescue,
      myCapabilities,
      myHand,
      reaction.requiredCard,
    ]
  );

  const singleSelectedBeer = useMemo(
    () =>
      canBeerRescue
        ? myHand.find(
            (c) =>
              c.id ===
                (canSidRescue
                  ? rescueIds.length === 1
                    ? rescueIds[0]
                    : null
                  : selectedCardId) && c.name === "BEER"
          )
        : undefined,
    [canBeerRescue, canSidRescue, myHand, rescueIds, selectedCardId]
  );

  const blueItems: DefenseCardItem[] = useMemo(
    () =>
      myBlueCardsInPlay.map((item) => ({
        id: item.id,
        card: item.card,
      })),
    [myBlueCardsInPlay]
  );

  const greenItems: DefenseCardItem[] = useMemo(
    () =>
      readyGreenDefenses.map((g) => ({
        id: g.id,
        card: g.card,
      })),
    [readyGreenDefenses]
  );

  const selectHandCard = (id: string) => {
    setSelectionState((prev) => ({
      key: selectionKey,
      cardId: prev.key === selectionKey && prev.cardId === id ? null : id,
      greenId: null,
      blueCardId: null,
      rescueIds: [],
    }));
  };

  const toggleRescueCard = (id: string) => {
    setSelectionState((prev) => {
      const base = prev.key === selectionKey ? prev.rescueIds : [];
      const next = base.includes(id)
        ? base.filter((x) => x !== id)
        : [...base, id];
      return {
        key: selectionKey,
        cardId: null,
        greenId: null,
        blueCardId: null,
        rescueIds: next,
      };
    });
  };

  const selectGreenCard = (id: string) => {
    setSelectionState((prev) => ({
      key: selectionKey,
      cardId: null,
      greenId: prev.key === selectionKey && prev.greenId === id ? null : id,
      blueCardId: null,
      rescueIds: [],
    }));
  };

  const selectBlueCard = (id: string) => {
    setSelectionState((prev) => ({
      key: selectionKey,
      cardId: null,
      greenId: null,
      blueCardId:
        prev.key === selectionKey && prev.blueCardId === id ? null : id,
      rescueIds: [],
    }));
  };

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

  const submitBeerRescue = () => {
    if (!disabled && singleSelectedBeer) {
      onPlayCard(singleSelectedBeer.id);
    }
  };

  const submitSidRescue = () => {
    if (
      !disabled &&
      rescueIds.length >= 2 &&
      rescueIds.length % 2 === 0 &&
      onSidRescue
    ) {
      onSidRescue(rescueIds);
    }
  };

  const submitDaltonsDiscard = () => {
    if (!disabled && selectedBlueCardId && onDiscardBlueEquip) {
      onDiscardBlueEquip(selectedBlueCardId);
    }
  };

  const submitDefenseCard = () => {
    if (disabled) return;
    if (selectedCardId) {
      onPlayCard(selectedCardId);
    } else if (selectedGreenId && onUseGreenDefense) {
      onUseGreenDefense(selectedGreenId);
    }
  };

  const submitTakeDamage = () => {
    if (!disabled) {
      onTakeDamage();
    }
  };

  const takeDamageLabel = isNearDeathRescue
    ? t("modals.defense.acceptElimination")
    : isRicochet
    ? t("modals.defense.allowRemove")
    : isRussianRoulette
    ? t("modals.defense.takeDamageN", { damage: 2 })
    : t("modals.defense.takeDamage");

  return {
    locale,
    t,
    tSuitSymbol,
    isNearDeathRescue,
    canBeerRescue,
    canSidRescue,
    isDaltonsDiscard,
    isRussianRoulette,
    isRicochet,
    showBarrelButton,
    showJourdonnaisButton,
    deficit,
    cardsNeeded,
    rescueHint,
    ricochetTargetCard,
    ricochetAreaLabel,
    actionLabel,
    headerSubtitle,
    remainingNeeded,
    sourceCardLoc,
    sourceSub,
    ricochetLoc,
    handItems,
    blueItems,
    greenItems,
    singleSelectedBeer,
    selectedCardId,
    selectedGreenId,
    selectedBlueCardId,
    rescueIds,
    takeDamageLabel,
    selectHandCard,
    toggleRescueCard,
    selectGreenCard,
    selectBlueCard,
    handleDrawCheck,
    submitBeerRescue,
    submitSidRescue,
    submitDaltonsDiscard,
    submitDefenseCard,
    submitTakeDamage,
  };
}
