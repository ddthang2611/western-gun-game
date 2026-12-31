import { resolveEquipmentSlotKey } from "@core/domain/equipments";
import type {
  ArenaCardEntry,
  ArenaChainState,
  Card,
  Character,
  EquipmentSlot,
  GreenCard,
  Player,
} from "@core/domain/types";
import type { SelectedTargetCard } from "@core/table/modals/types";
import type { SkillModeType } from "@core/table/utils/actionHints";
import { TARGETED_SINGLE_CARDS } from "@core/table/utils/cardRules";
import {
  buildMockDynamiteCheckDrafts,
  buildMockJailCheckDrafts,
  type MockArenaEntryDraft,
} from "./mockDevScenarios";

export type { MockArenaEntryDraft };

export const IDLE_ARENA: ArenaChainState = {
  chainId: "",
  status: "IDLE",
  entries: [],
};

export interface MockTransitionEffect {
  drafts?: MockArenaEntryDraft[];
  holdMs?: number;
  logLine: string;
  nextHand?: Card[];
  nextHp?: number;
  nextGreenCards?: GreenCard[];
  nextEquipments?: EquipmentSlot;
  nextPlayers?: Player[];
  discardOnClear?: Card;
}

export interface MockTransitionResult {
  ok: boolean;
  error?: string;
  effect?: MockTransitionEffect;
}

export function computeInitialHp(externalCharacters?: Character[]): number {
  if (externalCharacters && externalCharacters.length > 0) {
    return Math.min(...externalCharacters.map((c) => c.baseHp));
  }
  return 4;
}

// Stamp sequential metadata onto arena card drafts
export function buildArenaEntries(
  chainId: string,
  drafts: MockArenaEntryDraft[],
  now: number
): ArenaCardEntry[] {
  return drafts.map((d, idx) => ({
    ...d,
    id: `${chainId}_s${idx}`,
    stepIndex: idx,
    batchIndex: 0,
    addedAt: now,
  }));
}

function buildExtraCostDrafts(
  extraCards: Card[],
  myPlayerId: string
): MockArenaEntryDraft[] {
  return extraCards.map((c) => ({
    kind: "EXTRA_COST" as const,
    card: c,
    actorPlayerId: myPlayerId,
    actorPlayerName: "You",
    originZone: "HAND" as const,
    destinationZone: "DISCARD" as const,
    actionLabel: `Cost (${c.name})`,
  }));
}

function applyEquipmentSlot(
  equipments: EquipmentSlot,
  card: Card,
  slotKey: string
): EquipmentSlot {
  if (slotKey === "weapon") return { ...equipments, weapon: card };
  if (slotKey === "barrel") return { ...equipments, barrel: card };
  if (slotKey === "horseDef") return { ...equipments, horseDef: card };
  if (slotKey === "horseOff") return { ...equipments, horseOff: card };
  const extras = [...(equipments.extras || []), card];
  return { ...equipments, extra: extras[0], extras };
}

// Remove manipulated card from target player state
export function applyManipulationToPlayers(
  players: Player[],
  targetPlayerId: string,
  chosen: Pick<SelectedTargetCard, "region" | "cardId" | "label">
): Player[] {
  return players.map((p) => {
    if (p.id !== targetPlayerId) return p;
    const nextEquip = { ...p.equipments };
    let nextHandCount = p.handCount;
    let nextGreen = p.greenCards;
    let nextHasJail = p.hasJail;
    let nextHasDyn = p.hasDynamite;
    let nextJudgements = p.judgements;

    if (chosen.region === "hand" && nextHandCount > 0) {
      nextHandCount -= 1;
    } else if (chosen.region === "equipment" && chosen.cardId) {
      if (nextEquip.weapon?.id === chosen.cardId) delete nextEquip.weapon;
      else if (nextEquip.horseDef?.id === chosen.cardId) delete nextEquip.horseDef;
      else if (nextEquip.horseOff?.id === chosen.cardId) delete nextEquip.horseOff;
      else if (nextEquip.barrel?.id === chosen.cardId) delete nextEquip.barrel;
      else if (nextEquip.extra?.id === chosen.cardId) delete nextEquip.extra;
    } else if (chosen.region === "green" && chosen.cardId) {
      nextGreen = nextGreen.filter((g) => g.id !== chosen.cardId);
    } else if (chosen.region === "judgement" && chosen.cardId) {
      if (chosen.cardId === "jail") nextHasJail = false;
      if (chosen.cardId === "dynamite") nextHasDyn = false;
      if (nextJudgements) {
        nextJudgements = nextJudgements.filter((j) => j.id !== chosen.cardId);
      }
    }

    return {
      ...p,
      handCount: nextHandCount,
      equipments: nextEquip,
      greenCards: nextGreen,
      hasJail: nextHasJail,
      hasDynamite: nextHasDyn,
      judgements: nextJudgements,
    };
  });
}

// Compute mock skill state transition
export function resolveMockSkillTransition(params: {
  skillMode: SkillModeType;
  skillDiscardIds: string[];
  selectedTargetId: string | null;
  myHand: Card[];
  myHp: number;
  myMaxHp: number;
  myPlayerId: string;
  players: Player[];
}): MockTransitionResult {
  const {
    skillMode,
    skillDiscardIds,
    selectedTargetId,
    myHand,
    myHp,
    myMaxHp,
    myPlayerId,
    players,
  } = params;

  if (skillMode === "CHUCK_WENGAM_SACRIFICE") {
    if (myHp <= 1) {
      return { ok: false, error: "Cannot sacrifice your last HP." };
    }
    return {
      ok: true,
      effect: {
        nextHp: myHp - 1,
        logLine: "Chuck Wengam: -1 HP, Draw 2",
      },
    };
  }

  if (skillMode === "JOSE_DELGADO_DRAW") {
    const chosenCard = myHand.find((c) => c.id === skillDiscardIds[0]);
    if (!chosenCard || chosenCard.border !== "blue") {
      return { ok: false, error: "Select a blue card for Jose Delgado." };
    }
    return {
      ok: true,
      effect: {
        nextHand: myHand.filter((c) => c.id !== chosenCard.id),
        holdMs: 1350,
        logLine: `Jose Delgado: -${chosenCard.name}, Draw 2`,
        drafts: [
          {
            kind: "EXTRA_COST",
            card: chosenCard,
            actorPlayerId: myPlayerId,
            actorPlayerName: "You",
            originZone: "HAND",
            destinationZone: "DISCARD",
            actionLabel: "Jose Delgado (+2)",
            vfxType: "draw",
          },
        ],
      },
    };
  }

  if (skillMode === "SID_KETCHUM_HEAL") {
    if (skillDiscardIds.length !== 2) {
      return { ok: false, error: "Select 2 cards from your hand for Sid Ketchum." };
    }
    const chosenIds = skillDiscardIds.slice(0, 2);
    const discarded = myHand.filter((c) => chosenIds.includes(c.id));
    return {
      ok: true,
      effect: {
        nextHand: myHand.filter((c) => !chosenIds.includes(c.id)),
        nextHp: Math.min(myHp + 1, myMaxHp),
        holdMs: 1700,
        logLine: "Sid Ketchum: +1 HP",
        drafts: discarded.map((c, idx) => ({
          kind: "EXTRA_COST",
          card: c,
          actorPlayerId: myPlayerId,
          actorPlayerName: "You",
          originZone: "HAND",
          destinationZone: "DISCARD",
          actionLabel: "Sid Ketchum (+1 HP)",
          vfxType: idx === 0 ? "heal" : undefined,
          vfxTargetId: idx === 0 ? myPlayerId : undefined,
        })),
      },
    };
  }

  if (skillMode === "DOC_HOLYDAY_BANG") {
    if (skillDiscardIds.length < 2) {
      return {
        ok: false,
        error: "Select 2 cards from your hand to discard for Doc Holyday.",
      };
    }
    if (!selectedTargetId) {
      return { ok: false, error: "Select a target opponent to shoot." };
    }
    const discarded = myHand
      .filter((c) => skillDiscardIds.includes(c.id))
      .slice(0, 2);
    const target = players.find((p) => p.id === selectedTargetId);
    return {
      ok: true,
      effect: {
        nextHand: myHand.filter((c) => !skillDiscardIds.includes(c.id)),
        holdMs: 1750,
        logLine: "Doc Holyday: BANG!",
        drafts: discarded.map((c, idx) => ({
          kind: idx === 0 ? "PLAYED_CARD" : "EXTRA_COST",
          card: c,
          actorPlayerId: myPlayerId,
          actorPlayerName: "You",
          targetPlayerId: selectedTargetId,
          targetPlayerName: target?.name,
          originZone: "HAND",
          destinationZone: "DISCARD",
          actionLabel: "Doc Holyday BANG!",
          vfxType: idx === 0 ? "bullet" : undefined,
          vfxTargetId: idx === 0 ? selectedTargetId : undefined,
        })),
      },
    };
  }

  return { ok: false };
}

// Compute mock green-card play transition
export function resolveMockGreenCardTransition(params: {
  selectedGreenCard: GreenCard;
  selectedTargetId: string | null;
  myGreenCards: GreenCard[];
  myHp: number;
  myMaxHp: number;
  myPlayerId: string;
  players: Player[];
}): MockTransitionEffect {
  const {
    selectedGreenCard,
    selectedTargetId,
    myGreenCards,
    myHp,
    myMaxHp,
    myPlayerId,
    players,
  } = params;
  const gName = selectedGreenCard.card.name;
  const target = selectedTargetId
    ? players.find((p) => p.id === selectedTargetId)
    : undefined;

  let vfxType: ArenaCardEntry["vfxType"] = "bullet";
  let vfxTargetId: string | undefined = selectedTargetId || undefined;
  let vfxAoe = false;
  let nextHp: number | undefined;

  if (TARGETED_SINGLE_CARDS.has(gName) && selectedTargetId) {
    vfxType = "bullet";
  } else if (gName === "CANTEEN") {
    nextHp = Math.min(myHp + 1, myMaxHp);
    vfxType = "heal";
    vfxTargetId = myPlayerId;
  } else if (gName === "PONY EXPRESS") {
    vfxType = "draw";
    vfxTargetId = undefined;
  } else {
    vfxType = "bullet";
    vfxAoe = true;
  }

  return {
    nextGreenCards: myGreenCards.filter((g) => g.id !== selectedGreenCard.id),
    nextHp,
    holdMs: 1450,
    logLine: `You: ${gName}`,
    drafts: [
      {
        kind: "PLAYED_CARD",
        card: selectedGreenCard.card,
        actorPlayerId: myPlayerId,
        actorPlayerName: "You",
        targetPlayerId: target?.id,
        targetPlayerName: target?.name,
        originZone: "GREEN",
        destinationZone: "DISCARD",
        actionLabel: target ? `${gName} -> ${target.name}` : gName,
        vfxType,
        vfxTargetId,
        vfxAoe,
      },
    ],
  };
}

// Compute mock hand-card play transition
export function resolveMockHandCardTransition(params: {
  selectedCard: Card;
  discardCostIds: string[];
  selectedTargetId: string | null;
  myHand: Card[];
  myGreenCards: GreenCard[];
  myEquipments: EquipmentSlot;
  myHp: number;
  myMaxHp: number;
  myPlayerId: string;
  players: Player[];
}): MockTransitionResult {
  const {
    selectedCard,
    discardCostIds,
    selectedTargetId,
    myHand,
    myGreenCards,
    myEquipments,
    myHp,
    myMaxHp,
    myPlayerId,
    players,
  } = params;

  if (selectedCard.border === "green") {
    if (myGreenCards.length >= 10) {
      return { ok: false, error: "Green-Delay Grid is full (max 10 cards)." };
    }
    return {
      ok: true,
      effect: {
        nextGreenCards: [
          ...myGreenCards,
          { id: `g_${Date.now()}`, card: selectedCard, isDelay: true },
        ],
        nextHand: myHand.filter((c) => c.id !== selectedCard.id),
        holdMs: 1450,
        logLine: `Set: ${selectedCard.name}`,
        drafts: [
          {
            kind: "EQUIP_PLACEMENT",
            card: selectedCard,
            actorPlayerId: myPlayerId,
            actorPlayerName: "You",
            originZone: "HAND",
            destinationZone: "GREEN",
            destinationPlayerId: myPlayerId,
            actionLabel: `Place ${selectedCard.name}`,
          },
        ],
      },
    };
  }

  const removedIds = new Set([selectedCard.id, ...discardCostIds]);
  const nextHand = myHand.filter((c) => !removedIds.has(c.id));
  const extraCards = myHand.filter((c) => discardCostIds.includes(c.id));

  if (
    selectedCard.name === "BEER" ||
    selectedCard.name === "WHISKY" ||
    selectedCard.name === "TEQUILA"
  ) {
    const healAmt = selectedCard.name === "WHISKY" ? 2 : 1;
    const healTarget =
      selectedCard.name === "TEQUILA" && selectedTargetId
        ? selectedTargetId
        : myPlayerId;
    const nextHp =
      healTarget === myPlayerId ? Math.min(myHp + healAmt, myMaxHp) : undefined;
    const nextPlayers =
      selectedCard.name === "TEQUILA" && healTarget !== myPlayerId
        ? players.map((p) =>
            p.id === healTarget
              ? { ...p, hp: Math.min(p.hp + healAmt, p.maxHp) }
              : p
          )
        : undefined;
    return {
      ok: true,
      effect: {
        nextHand,
        nextHp,
        nextPlayers,
        holdMs: 1450,
        logLine: `You: ${selectedCard.name} (+${healAmt} HP)`,
        drafts: [
          {
            kind: "PLAYED_CARD",
            card: selectedCard,
            actorPlayerId: myPlayerId,
            actorPlayerName: "You",
            originZone: "HAND",
            destinationZone: "DISCARD",
            actionLabel: `${selectedCard.name} (+${healAmt} HP)`,
            vfxType: "heal",
            vfxTargetId: healTarget,
          },
          ...buildExtraCostDrafts(extraCards, myPlayerId),
        ],
      },
    };
  }

  if (selectedCard.name === "SALOON") {
    return {
      ok: true,
      effect: {
        nextHand,
        nextHp: Math.min(myHp + 1, myMaxHp),
        holdMs: 1450,
        logLine: "You: SALOON (+1 HP all)",
        drafts: [
          {
            kind: "PLAYED_CARD",
            card: selectedCard,
            actorPlayerId: myPlayerId,
            actorPlayerName: "You",
            originZone: "HAND",
            destinationZone: "DISCARD",
            actionLabel: "SALOON (+1 HP All)",
            vfxType: "heal",
            vfxAoe: true,
          },
        ],
      },
    };
  }

  if (
    selectedCard.name === "GATLING" ||
    selectedCard.name === "INDIANS!" ||
    selectedCard.name === "BRAWL"
  ) {
    return {
      ok: true,
      effect: {
        nextHand,
        holdMs: 1550,
        logLine: `You: ${selectedCard.name}`,
        drafts: [
          {
            kind: "PLAYED_CARD",
            card: selectedCard,
            actorPlayerId: myPlayerId,
            actorPlayerName: "You",
            originZone: "HAND",
            destinationZone: "DISCARD",
            actionLabel: selectedCard.name,
            vfxType: "bullet",
            vfxAoe: true,
          },
          ...buildExtraCostDrafts(extraCards, myPlayerId),
        ],
      },
    };
  }

  if (selectedCard.border === "blue") {
    const slotKey = resolveEquipmentSlotKey(selectedCard);
    return {
      ok: true,
      effect: {
        nextHand,
        nextEquipments: applyEquipmentSlot(myEquipments, selectedCard, slotKey),
        holdMs: 1450,
        logLine: `Equip: ${selectedCard.name}`,
        drafts: [
          {
            kind: "EQUIP_PLACEMENT",
            card: selectedCard,
            actorPlayerId: myPlayerId,
            actorPlayerName: "You",
            originZone: "HAND",
            destinationZone: "EQUIPMENT",
            destinationPlayerId: myPlayerId,
            destinationSlotKey: slotKey,
            actionLabel: `Equip ${selectedCard.name}`,
          },
        ],
      },
    };
  }

  if (
    selectedCard.name === "BANG!" ||
    selectedCard.name === "SPRINGFIELD" ||
    selectedCard.name === "PUNCH"
  ) {
    if (!selectedTargetId) {
      return {
        ok: false,
        error: `Select a target opponent for ${selectedCard.name}.`,
      };
    }
    const target = players.find((p) => p.id === selectedTargetId);
    if (!target) return { ok: false };
    return {
      ok: true,
      effect: {
        nextHand,
        holdMs: 1850,
        discardOnClear: selectedCard,
        logLine: `You -> ${target.name}: ${selectedCard.name}`,
        drafts: [
          {
            kind: "PLAYED_CARD",
            card: selectedCard,
            actorPlayerId: myPlayerId,
            actorPlayerName: "You",
            targetPlayerId: target.id,
            targetPlayerName: target.name,
            originZone: "HAND",
            destinationZone: "DISCARD",
            actionLabel: `${selectedCard.name} -> ${target.name}`,
            vfxType: "bullet",
            vfxTargetId: target.id,
          },
          ...buildExtraCostDrafts(extraCards, myPlayerId),
        ],
      },
    };
  }

  return {
    ok: true,
    effect: {
      nextHand,
      holdMs: 1400,
      logLine: `You: ${selectedCard.name}`,
      drafts: [
        {
          kind: "PLAYED_CARD",
          card: selectedCard,
          actorPlayerId: myPlayerId,
          actorPlayerName: "You",
          originZone: "HAND",
          destinationZone: "DISCARD",
          actionLabel: selectedCard.name,
        },
      ],
    },
  };
}

// Compute mock turn-end judgement checks
export function resolveMockEndTurnTransition(
  myPlayerId: string,
  myJudgements: { hasJail: boolean; hasDynamite: boolean }
): {
  judgeDrafts: MockArenaEntryDraft[];
  dynamiteExploded: boolean;
  clearJail: boolean;
} {
  const judgeDrafts: MockArenaEntryDraft[] = [];
  let dynamiteExploded = false;

  if (myJudgements.hasDynamite) {
    dynamiteExploded = Math.random() < 0.25;
    judgeDrafts.push(
      ...buildMockDynamiteCheckDrafts(myPlayerId, dynamiteExploded)
    );
  }

  const clearJail = myJudgements.hasJail;
  if (myJudgements.hasJail) {
    const isEscaped = Math.random() < 0.25;
    judgeDrafts.push(...buildMockJailCheckDrafts(myPlayerId, isEscaped));
  }

  return { judgeDrafts, dynamiteExploded, clearJail };
}

export function buildDefenseCardDraft(
  card: Card,
  myPlayerId: string,
  originZone: "HAND" | "GREEN",
  actionLabel: string
): MockArenaEntryDraft {
  return {
    kind: "DEFENSE_CARD",
    card,
    actorPlayerId: myPlayerId,
    actorPlayerName: "You",
    originZone,
    destinationZone: "DISCARD",
    actionLabel,
  };
}
