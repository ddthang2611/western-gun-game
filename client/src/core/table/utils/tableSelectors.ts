import type {
  Card,
  Character,
  EquipmentSlot,
  EventCapabilities,
  GreenCard,
  InFlightCard,
  Player,
  PlayerCapabilitySummary,
  TableState,
} from "@core/domain/types";
import { getAllEquipments } from "@core/domain/equipments";
import type {
  BlueCardInPlayItem,
  CardPickerConfig,
  DevForcedModalType,
} from "../modals/types";
import {
  countInPlayCards,
  getPhase3HandLimit,
  isBangCardForCapabilities,
  isManipulationCard,
  isTargetedSingleCard,
  requiresExtraHandDiscard,
} from "./cardRules";
import {
  computeActionHint,
  type ComputeActionHintParams,
  type SkillModeType,
} from "./actionHints";

export { computeActionHint };
export type {
  CardPickerConfig,
  ComputeActionHintParams,
  DevForcedModalType,
  SkillModeType,
};

export const EMPTY_LIVE_TABLE: TableState = {
  roomId: "...",
  hostInfo: "",
  roundNumber: 1,
  myPlayerId: "",
  players: [],
  activePlayerId: "",
  currentPhase: 0,
  deckCount: 0,
  discardCount: 0,
  inFlightCards: [],
  combatLog: [],
  roleCounts: { police: 0, outlaw: 0, renegade: 0 },
  myRole: undefined,
  myPendingReaction: null,
  pendingReactions: [],
  generalStore: null,
  pendingBrawlPick: null,
  pendingLuckyDukePick: null,
  pendingElGringoPick: null,
  gameOver: null,
  activeEvent: null,
  matchPaused: false,
  turnTimer: null,
};

export interface ComputeTableViewModelParams {
  state: TableState;
  isMock: boolean;
  isWsConnected: boolean;
  myHand: Card[];
  myCharacters: Character[];
  myHp: number;
  myMaxHp: number;
  myEquipments: EquipmentSlot;
  myGreenCards: GreenCard[];
  myJudgements: { hasJail: boolean; hasDynamite: boolean };
  selectedHandCardId: string | null;
  selectedGreenCardId: string | null;
  selectedTargetId: string | null;
  discardCostIds: string[];
  phase3DiscardIds: string[];
  skillMode: SkillModeType;
  skillDiscardIds: string[];
  visibleArenaCards: InFlightCard[];
  isArenaBlockingActions: boolean;
  isStepAnimating: boolean;
  concealedInPlayCardIds: string[];
  displayedHpByPlayerId?: Record<string, number>;
  displayedDeadByPlayerId?: Record<string, boolean>;
  t?: (key: string, params?: Record<string, string | number>, fallback?: string) => string;
}

export interface TableViewModel {
  opponents: Player[];
  myPlayer: Player | undefined;
  activeCharacters: Character[];
  copiedCharacter: Character | null;
  effectiveSkillCharacters: Character[];
  activeHp: number;
  activeMaxHp: number;
  activeHand: Card[];
  activeEquipments: EquipmentSlot;
  activeGreenCards: GreenCard[];
  activeJudgements: { hasJail: boolean; hasDynamite: boolean };
  isMyTurn: boolean;
  isTurnLocked: boolean;
  isArenaLocked: boolean;
  isStepAnimating: boolean;
  isActionLocked: boolean;
  hasBlockingPrompt: boolean;
  activePlayerName: string | undefined;
  handLimit: number;
  excessCardsCount: number;
  selectedCard: Card | undefined;
  selectedGreenCard: GreenCard | undefined;
  requiresExtraDiscard: boolean;
  isSniperActive: boolean;
  isRicochetActive: boolean;
  isSniperBangSelected: boolean;
  selectedTargetPlayer: Player | undefined;
  canRicochetEquip: boolean;
  eventCaps: EventCapabilities;
  myIsGhost: boolean;
  forcedPlayCard: Card | undefined;
  blockedCardErrorKey: string | null;
  myBlueCardsInPlay: BlueCardInPlayItem[];
  displayInFlightCards: InFlightCard[];
  activeSkillHint: string | null;
  isSkillMode: boolean;
  canConfirmSkill: boolean;
  canConfirmAction: boolean;
  forcedTargetMode: string | null;
  unplayableHandCardIds: string[];
}

const REACTION_ONLY_HAND_CARDS = new Set(["MISSED!", "MISSED", "DODGE"]);

function isReactionOnlyHandCard(
  card: Card,
  capabilities: PlayerCapabilitySummary | undefined,
  effectiveSkillCharacters: Character[]
): boolean {
  if (card.border === "green") return false;
  if (!REACTION_ONLY_HAND_CARDS.has(card.name)) return false;
  return !isBangCardForCapabilities(card, capabilities, effectiveSkillCharacters);
}

export interface BaseTableContext {
  myPlayerIndex: number;
  myPlayer: Player | undefined;
  activeCharacters: Character[];
  copiedCharacter: Character | null;
  effectiveSkillCharacters: Character[];
  activeHp: number;
  activeHand: Card[];
  isMyTurn: boolean;
  isTurnLocked: boolean;
  isArenaLocked: boolean;
  isActionLocked: boolean;
  hasBlockingPrompt: boolean;
}

// Derive player, character, and turn lock context
export function deriveBaseTableContext(params: {
  state: TableState;
  isMock: boolean;
  isWsConnected: boolean;
  myHand: Card[];
  myCharacters: Character[];
  myHp: number;
  isArenaBlockingActions?: boolean;
}): BaseTableContext {
  const {
    state,
    isMock,
    isWsConnected,
    myHand,
    myCharacters,
    myHp,
    isArenaBlockingActions = false,
  } = params;
  const myPlayerIndex = state.players.findIndex((p) => p.id === state.myPlayerId);
  const myPlayer = myPlayerIndex === -1 ? undefined : state.players[myPlayerIndex];
  const activeCharacters = isMock
    ? myCharacters.length > 0
      ? myCharacters
      : myPlayer?.characters || []
    : myPlayer?.characters || myCharacters;
  const copiedCharacter = !isMock
    ? state.myCopiedCharacter ?? myPlayer?.copiedCharacter ?? null
    : null;
  const effectiveSkillCharacters =
    copiedCharacter && !activeCharacters.some((c) => c.id === copiedCharacter.id)
      ? [...activeCharacters, copiedCharacter]
      : activeCharacters;

  const activeHp = isMock ? myHp : myPlayer?.hp ?? myHp;
  const activeHand = isMock ? myHand : myPlayer?.handCards ?? myHand;
  const isMyTurn =
    isMock || (Boolean(state.myPlayerId) && state.activePlayerId === state.myPlayerId);
  const isTurnLocked = !isMock && (Boolean(state.matchPaused) || !isWsConnected);
  const isArenaLocked = Boolean(
    isArenaBlockingActions ||
      (state.arenaChain &&
        (state.arenaChain.status !== "IDLE" || state.arenaChain.entries.length > 0))
  );
  const isActionLocked =
    isTurnLocked ||
    isArenaLocked ||
    (!isMock && (!isMyTurn || state.currentPhase !== 2));
  const hasBlockingPrompt =
    !isMock &&
    Boolean(
      state.matchPhase === "CHARACTER_SELECT" ||
        state.gameOver ||
        state.myPendingReaction ||
        (state.pendingReactions && state.pendingReactions.length > 0) ||
        state.generalStore ||
        state.pendingBrawlPick ||
        state.pendingLuckyDukePick ||
        state.pendingElGringoPick ||
        state.pendingTurnStartChoice ||
        state.pendingPhase1Choice
    );

  return {
    myPlayerIndex,
    myPlayer,
    activeCharacters,
    copiedCharacter,
    effectiveSkillCharacters,
    activeHp,
    activeHand,
    isMyTurn,
    isTurnLocked,
    isArenaLocked,
    isActionLocked,
    hasBlockingPrompt,
  };
}

// Resolve event capabilities with effectCode fallback
export function resolveEventCapabilities(state: TableState): EventCapabilities {
  if (state.eventCapabilities) {
    return state.eventCapabilities;
  }
  const code = state.activeEvent?.effectCode;
  return {
    canRicochet: code === "EVENT_FOC_RICOCHET",
    canSniperCombo: code === "EVENT_FOC_SNIPER",
    allowsDeadManRevive:
      code === "EVENT_FOC_DEAD_MAN" && !state.deadManReviveUsed,
    allowsGhostTown: code === "EVENT_HN_GHOST_TOWN",
    negatesEquipment: code === "EVENT_FOC_LASSO",
    suppressesSkills: code === "EVENT_HN_HANGOVER",
    drawsFromDiscardPile: code === "EVENT_FOC_ABANDONED_MINE",
    disablesBeerRescue: code === "EVENT_HN_THE_REVEREND",
    forbidsBeer: code === "EVENT_HN_THE_REVEREND",
    forbidsTurnBang: code === "EVENT_HN_THE_SERMON",
    forbidsInPlayCards: code === "EVENT_FOC_THE_JUDGE",
    effectiveSuitOverride:
      code === "EVENT_HN_BLESSING"
        ? "hearts"
        : code === "EVENT_HN_CURSE"
        ? "spades"
        : null,
  };
}

// Check active event card-play block
export function getEventCardPlayRestrictionKey(
  card: Card | undefined,
  params: {
    isMyTurn: boolean;
    currentPhase: number;
    eventCaps: EventCapabilities;
    capabilities?: PlayerCapabilitySummary;
    effectiveSkillCharacters: Character[];
  }
): string | null {
  if (!card || params.currentPhase === 3) return null;
  if (params.eventCaps.forbidsBeer && card.name === "BEER") {
    return "table.errors.eventForbidsBeer";
  }
  if (
    params.eventCaps.forbidsTurnBang &&
    params.isMyTurn &&
    params.currentPhase === 2 &&
    isBangCardForCapabilities(
      card,
      params.capabilities,
      params.effectiveSkillCharacters
    )
  ) {
    return "table.errors.eventForbidsTurnBang";
  }
  if (
    params.eventCaps.forbidsInPlayCards &&
    (card.border === "blue" || card.border === "green")
  ) {
    return "table.errors.eventForbidsInPlay";
  }
  return null;
}

// Compute derived table view state
export function computeTableViewModel({
  state,
  isMock,
  isWsConnected,
  myHand,
  myCharacters,
  myHp,
  myMaxHp,
  myEquipments,
  myGreenCards,
  myJudgements,
  selectedHandCardId,
  selectedGreenCardId,
  selectedTargetId,
  discardCostIds,
  phase3DiscardIds,
  skillMode,
  skillDiscardIds,
  visibleArenaCards,
  isArenaBlockingActions,
  isStepAnimating,
  concealedInPlayCardIds,
  displayedHpByPlayerId,
  displayedDeadByPlayerId,
  t,
}: ComputeTableViewModelParams): TableViewModel {
  const base = deriveBaseTableContext({
    state,
    isMock,
    isWsConnected,
    myHand,
    myCharacters,
    myHp,
    isArenaBlockingActions,
  });
  const {
    myPlayerIndex,
    activeCharacters,
    copiedCharacter,
    effectiveSkillCharacters,
    activeHand,
    isMyTurn,
    isTurnLocked,
    isArenaLocked,
    isActionLocked,
    hasBlockingPrompt,
  } = base;
  const hasMyDisplayHp =
    !isMock &&
    Boolean(state.myPlayerId) &&
    displayedHpByPlayerId !== undefined &&
    Object.prototype.hasOwnProperty.call(displayedHpByPlayerId, state.myPlayerId);
  const hasMyDisplayDead =
    !isMock &&
    Boolean(state.myPlayerId) &&
    displayedDeadByPlayerId !== undefined &&
    Object.prototype.hasOwnProperty.call(displayedDeadByPlayerId, state.myPlayerId);
  const myPlayer =
    base.myPlayer && (hasMyDisplayHp || hasMyDisplayDead)
      ? {
          ...base.myPlayer,
          hp: hasMyDisplayHp
            ? displayedHpByPlayerId[state.myPlayerId]
            : base.myPlayer.hp,
          isDead: hasMyDisplayDead
            ? displayedDeadByPlayerId[state.myPlayerId]
            : base.myPlayer.isDead,
        }
      : base.myPlayer;
  const activeHp = hasMyDisplayHp
    ? displayedHpByPlayerId[state.myPlayerId]
    : base.activeHp;
  const rawOpponents =
    myPlayerIndex === -1
      ? state.players.filter((p) => p.id !== state.myPlayerId)
      : [
          ...state.players.slice(myPlayerIndex + 1),
          ...state.players.slice(0, myPlayerIndex),
        ];
  const opponents =
    displayedHpByPlayerId || displayedDeadByPlayerId
      ? rawOpponents.map((p) => {
          const hasHp =
            displayedHpByPlayerId !== undefined &&
            Object.prototype.hasOwnProperty.call(displayedHpByPlayerId, p.id);
          const hasDead =
            displayedDeadByPlayerId !== undefined &&
            Object.prototype.hasOwnProperty.call(displayedDeadByPlayerId, p.id);
          if (!hasHp && !hasDead) return p;
          return {
            ...p,
            hp: hasHp ? displayedHpByPlayerId[p.id] : p.hp,
            isDead: hasDead ? displayedDeadByPlayerId[p.id] : p.isDead,
          };
        })
      : rawOpponents;

  const activeMaxHp = isMock ? myMaxHp : myPlayer?.maxHp ?? myMaxHp;
  const activeEquipments = isMock ? myEquipments : myPlayer?.equipments || myEquipments;
  const activeGreenCards = isMock ? myGreenCards : myPlayer?.greenCards || myGreenCards;
  const concealedSet = concealedInPlayCardIds.length
    ? new Set(concealedInPlayCardIds)
    : undefined;
  const activeJudgements =
    !isMock && myPlayer
      ? concealedSet
        ? {
            hasJail: (myPlayer.judgements || []).some(
              (j) =>
                j.type === "JAIL" &&
                !concealedSet.has(j.id) &&
                !(j.card && concealedSet.has(j.card.id))
            ),
            hasDynamite: (myPlayer.judgements || []).some(
              (j) =>
                j.type === "DYNAMITE" &&
                !concealedSet.has(j.id) &&
                !(j.card && concealedSet.has(j.card.id))
            ),
          }
        : { hasJail: myPlayer.hasJail, hasDynamite: myPlayer.hasDynamite }
      : myJudgements;

  const activePlayerName = state.players.find(
    (p) => p.id === state.activePlayerId
  )?.name;
  const handLimit = getPhase3HandLimit(
    activeHp,
    state.myCapabilities,
    effectiveSkillCharacters
  );
  const excessCardsCount = Math.max(0, activeHand.length - handLimit);

  const selectedCard = activeHand.find((c) => c.id === selectedHandCardId);
  const selectedGreenCard = activeGreenCards.find((g) => g.id === selectedGreenCardId);
  const requiresExtraDiscard = Boolean(
    selectedCard &&
      requiresExtraHandDiscard(selectedCard.name, state.cardRulesCatalog) &&
      state.currentPhase !== 3
  );
  const eventCaps = resolveEventCapabilities(state);
  const myIsGhost = Boolean(!isMock && (state.myIsGhost || myPlayer?.isGhost));
  const forcedPlayCardId = !isMock
    ? state.myForcedPlayCardId ?? myPlayer?.forcedPlayCardId ?? null
    : null;
  const forcedPlayCard = forcedPlayCardId
    ? activeHand.find((c) => c.id === forcedPlayCardId)
    : undefined;
  const isSniperActive = eventCaps.canSniperCombo;
  const isRicochetActive = eventCaps.canRicochet;
  const isBangSelected = isBangCardForCapabilities(
    selectedCard,
    state.myCapabilities,
    effectiveSkillCharacters
  );
  const blockedCardErrorKey = getEventCardPlayRestrictionKey(selectedCard, {
    isMyTurn,
    currentPhase: state.currentPhase,
    eventCaps,
    capabilities: state.myCapabilities,
    effectiveSkillCharacters,
  });
  const isSniperBangSelected = Boolean(
    isSniperActive && selectedCard && isBangSelected && state.currentPhase !== 3
  );
  const selectedTargetPlayer = selectedTargetId
    ? state.players.find((p) => p.id === selectedTargetId)
    : undefined;
  const canRicochetEquip = Boolean(
    isRicochetActive &&
      state.currentPhase === 2 &&
      selectedCard &&
      isBangSelected &&
      selectedTargetPlayer &&
      countInPlayCards(selectedTargetPlayer) > 0
  );

  const myBlueCardsInPlay: BlueCardInPlayItem[] = [
    ...getAllEquipments(activeEquipments).map((c) => ({
      id: c.id,
      label: c.name,
      card: c,
    })),
    ...activeGreenCards
      .filter((g) => g.card.border === "blue")
      .map((g) => ({ id: g.card.id, label: g.card.name, card: g.card })),
    ...(myPlayer?.judgements || [])
      .filter((j) => j.card && j.card.border === "blue")
      .map((j) => ({ id: j.card!.id, label: j.card!.name, card: j.card! })),
  ];

  const displayInFlightCards = visibleArenaCards;

  const activeSkillHint = computeActionHint({
    skillMode,
    skillDiscardIds,
    selectedGreenCard,
    selectedTargetId,
    selectedCard,
    currentPhase: state.currentPhase,
    requiresExtraDiscard,
    activeHandLength: activeHand.length,
    discardCostIds,
    isSniperBangSelected,
    canRicochetEquip,
    blockedCardErrorKey,
    forcedPlayCardName:
      !isMock && isMyTurn && state.currentPhase === 2 ? forcedPlayCard?.name : undefined,
    cardRulesCatalog: state.cardRulesCatalog,
    t,
  });

  const isSkillMode = skillMode !== null;
  const canConfirmSkill =
    !isTurnLocked &&
    !isArenaLocked &&
    (skillMode === "SID_KETCHUM_HEAL"
      ? !hasBlockingPrompt &&
        !myPlayer?.isDead &&
        !myPlayer?.isGhost &&
        activeHp < activeMaxHp &&
        skillDiscardIds.length === 2
      : !isActionLocked &&
        (skillMode === "CHUCK_WENGAM_SACRIFICE"
          ? !isMock || myHp > 1
          : skillMode === "JOSE_DELGADO_DRAW"
          ? skillDiscardIds.length === 1
          : skillMode === "DOC_HOLYDAY_BANG"
          ? skillDiscardIds.length === 2 && Boolean(selectedTargetId)
          : false));

  const selectedCardBlocked = Boolean(
    selectedCard &&
      (blockedCardErrorKey ||
        (state.currentPhase !== 3 &&
          isReactionOnlyHandCard(
            selectedCard,
            state.myCapabilities,
            effectiveSkillCharacters
          )) ||
        (!isMock &&
          state.currentPhase === 2 &&
          forcedPlayCard &&
          selectedCard.id !== forcedPlayCard.id))
  );
  const selectedCardNeedsTarget = Boolean(
    selectedCard &&
      state.currentPhase !== 3 &&
      selectedCard.border !== "green" &&
      (isTargetedSingleCard(selectedCard.name, state.cardRulesCatalog) ||
        isManipulationCard(selectedCard.name, state.cardRulesCatalog) ||
        isBangSelected)
  );
  const selectedGreenNeedsTarget = Boolean(
    selectedGreenCard &&
      (isTargetedSingleCard(selectedGreenCard.card.name, state.cardRulesCatalog) ||
        isManipulationCard(selectedGreenCard.card.name, state.cardRulesCatalog))
  );
  const canConfirmAction =
    !isTurnLocked &&
    !isArenaLocked &&
    !isSkillMode &&
    Boolean(
      (!isMock && isMyTurn && state.currentPhase === 3 && phase3DiscardIds.length > 0) ||
        ((!isActionLocked || isMock) &&
          ((selectedCard &&
            !selectedCardBlocked &&
            (!requiresExtraDiscard || discardCostIds.length >= 1) &&
            (!selectedCardNeedsTarget || Boolean(selectedTargetId))) ||
            (selectedGreenCard &&
              !selectedGreenCard.isDelay &&
              (!selectedGreenNeedsTarget || Boolean(selectedTargetId)))))
    );

  const unplayableHandCardIds = activeHand
    .filter((card) => {
      if (isTurnLocked || isArenaLocked) return true;
      if (skillMode === "SID_KETCHUM_HEAL" || skillMode === "DOC_HOLYDAY_BANG") {
        return false;
      }
      if (skillMode === "JOSE_DELGADO_DRAW") {
        return card.border !== "blue";
      }
      if (skillMode === "CHUCK_WENGAM_SACRIFICE") {
        return true;
      }
      if (!isMock && isMyTurn && state.currentPhase === 3) {
        return false;
      }
      if (!isMock && (!isMyTurn || state.currentPhase !== 2)) {
        return true;
      }
      if (requiresExtraDiscard && selectedCard && card.id !== selectedCard.id) {
        return false;
      }
      if (isReactionOnlyHandCard(card, state.myCapabilities, effectiveSkillCharacters)) {
        return true;
      }
      if (
        getEventCardPlayRestrictionKey(card, {
          isMyTurn,
          currentPhase: state.currentPhase,
          eventCaps,
          capabilities: state.myCapabilities,
          effectiveSkillCharacters,
        }) !== null
      ) {
        return true;
      }
      if (!isMock && forcedPlayCard && card.id !== forcedPlayCard.id) {
        return true;
      }
      return false;
    })
    .map((card) => card.id);

  const forcedTargetMode =
    skillMode === "DOC_HOLYDAY_BANG"
      ? "BANG!"
      : selectedCard?.name === "MISSED!" && isBangSelected
      ? "BANG!"
      : null;

  return {
    opponents,
    myPlayer,
    activeCharacters,
    copiedCharacter,
    effectiveSkillCharacters,
    activeHp,
    activeMaxHp,
    activeHand,
    activeEquipments,
    activeGreenCards,
    activeJudgements,
    isMyTurn,
    isTurnLocked,
    isArenaLocked,
    isStepAnimating,
    isActionLocked,
    hasBlockingPrompt,
    activePlayerName,
    handLimit,
    excessCardsCount,
    selectedCard,
    selectedGreenCard,
    requiresExtraDiscard,
    isSniperActive,
    isRicochetActive,
    isSniperBangSelected,
    selectedTargetPlayer,
    canRicochetEquip,
    eventCaps,
    myIsGhost,
    forcedPlayCard,
    blockedCardErrorKey,
    myBlueCardsInPlay,
    displayInFlightCards,
    activeSkillHint,
    isSkillMode,
    canConfirmSkill,
    canConfirmAction,
    forcedTargetMode,
    unplayableHandCardIds,
  };
}
