import type {
  ArenaCardEntry,
  InFlightCard,
} from "@core/domain/types";
import { resolveEquipmentSlotKey } from "@core/domain/equipments";

export interface FlyingCardItem {
  id: string;
  fromSelector: string;
  toSelector: string;
  cardImage?: string;
  faceDown?: boolean;
  label?: string;
  durationMs?: number;
  startScale?: number;
  endScale?: number;
  fadeOutAtEnd?: boolean;
  targetOffsetX?: number;
  arenaQueueIndex?: number;
  arenaQueueTotal?: number;
  splitQueueIndex?: number;
  splitQueueTotal?: number;
  hasCheckSource?: boolean;
}

export interface VfxBeam {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  type: "bullet" | "heal" | "jail" | "dynamite" | "draw";
}

export interface HpDeltaPopup {
  id: string;
  x: number;
  y: number;
  delta: number;
}

export const ARENA_FLIGHT_MS = 720;
export const ARENA_BATCH_STAGGER_MS = 480;
export const ARENA_EXIT_MS = 340;
export const PLACEMENT_RETURN_MS = 680;

export const ARENA_ANCHOR =
  '[data-flight-anchor="arena-center"], [data-flight-anchor="card-arena"], .inflight-chain';
export const ARENA_END_ANCHOR =
  '[data-flight-anchor="card-arena-tail"], [data-flight-anchor="arena-center"], [data-flight-anchor="card-arena"], .inflight-chain';
export const ARENA_CHECK_SOURCE_ANCHOR =
  '[data-flight-anchor="arena-check-source"], [data-flight-anchor="arena-center"]';
export const ARENA_CHECK_RESULT_ANCHOR =
  '[data-flight-anchor="arena-check-result"], [data-flight-anchor="card-arena-tail"], [data-flight-anchor="arena-center"]';
export const DRAW_PILE_ANCHOR =
  '[data-flight-anchor="draw-pile"], .game-table__pile-card--stack';
export const DISCARD_PILE_ANCHOR =
  '[data-flight-anchor="discard-pile"], .game-table__pile-card--discard';
export const MY_HAND_ANCHOR =
  '[data-flight-anchor="my-hand-last"], [data-flight-anchor="my-hand"], .game-table__console-hand';
export const MY_GREEN_ANCHOR =
  '[data-flight-anchor="my-green"], .game-table__console-green';
export const MY_EQUIP_ANCHOR =
  '[data-flight-anchor="my-equip"], .game-table__console-equipments';
export const MY_CHARACTER_ANCHOR =
  '[data-flight-anchor="my-characters"], .game-table__console-characters';
export const MY_JUDGEMENT_ANCHOR =
  '[data-flight-anchor="my-judgements"], [data-flight-anchor="my-characters"], .game-table__console-characters';

export const VFX_COLORS: Record<VfxBeam["type"], string> = {
  bullet: "#ef4444",
  heal: "#22c55e",
  jail: "#3b82f6",
  dynamite: "#f97316",
  draw: "#fbbf24",
};

// Preserve absolute, remote, data, and blob URLs
export function normImg(img?: unknown): string | undefined {
  if (typeof img !== "string" || !img) return undefined;
  return /^(?:\/|https?:|data:|blob:)/i.test(img) ? img : `/${img}`;
}

export function playerHandAnchor(myPlayerId: string, id?: string): string {
  if (id && id === myPlayerId) return MY_HAND_ANCHOR;
  return id ? `[data-flight-anchor="seat-${id}"], #seat-${id}` : MY_HAND_ANCHOR;
}

export function playerZoneAnchor(
  myPlayerId: string,
  id: string | undefined,
  zone: "HAND" | "EQUIPMENT" | "GREEN" | "JUDGEMENT"
): string {
  const isMe = Boolean(id && id === myPlayerId);
  const seatAnchor = `[data-flight-anchor="seat-${id}"], #seat-${id}`;
  if (zone === "EQUIPMENT") {
    return isMe
      ? MY_EQUIP_ANCHOR
      : `[data-flight-anchor="opp-equip-${id}"], ${seatAnchor}`;
  }
  if (zone === "GREEN") {
    return isMe
      ? MY_GREEN_ANCHOR
      : `[data-flight-anchor="opp-green-${id}"], ${seatAnchor}`;
  }
  return playerHandAnchor(myPlayerId, id);
}

// Resolve DOM flight origin selector
export function resolveOriginAnchor(
  entry: ArenaCardEntry,
  myPlayerId: string
): string {
  const isMe = Boolean(myPlayerId && entry.actorPlayerId === myPlayerId);
  const seat = entry.actorPlayerId
    ? `[data-flight-anchor="seat-${entry.actorPlayerId}"], #seat-${entry.actorPlayerId}`
    : MY_HAND_ANCHOR;

  switch (entry.originZone) {
    case "DECK":
      return DRAW_PILE_ANCHOR;
    case "DISCARD":
      return DISCARD_PILE_ANCHOR;
    case "GREEN":
      return isMe
        ? MY_GREEN_ANCHOR
        : `[data-flight-anchor="opp-green-${entry.actorPlayerId}"], ${seat}`;
    case "EQUIPMENT": {
      const slotKey = entry.originSlotKey || resolveEquipmentSlotKey(entry.card);
      return isMe
        ? `[data-flight-anchor="my-equip-${slotKey}"], ${MY_EQUIP_ANCHOR}`
        : `[data-flight-anchor="opp-equip-${entry.actorPlayerId}-${slotKey}"], [data-flight-anchor="opp-equip-${entry.actorPlayerId}"], ${seat}`;
    }
    case "JUDGEMENT":
      return isMe ? MY_JUDGEMENT_ANCHOR : seat;
    case "CHARACTER":
      return isMe ? MY_CHARACTER_ANCHOR : seat;
    case "EVENT":
      return ARENA_ANCHOR;
    case "HAND":
    default:
      return isMe ? MY_HAND_ANCHOR : seat;
  }
}

// Resolve DOM flight destination selector
export function resolveDestinationAnchor(
  entry: ArenaCardEntry,
  myPlayerId: string
): string | null {
  const destPlayerId = entry.destinationPlayerId || entry.actorPlayerId;
  const isMe = Boolean(myPlayerId && destPlayerId === myPlayerId);
  const seat = destPlayerId
    ? `[data-flight-anchor="seat-${destPlayerId}"], #seat-${destPlayerId}`
    : MY_HAND_ANCHOR;

  if (entry.destinationZone === "EQUIPMENT") {
    const slotKey = entry.destinationSlotKey || resolveEquipmentSlotKey(entry.card);
    return isMe
      ? `[data-flight-anchor="my-equip-${slotKey}"], ${MY_EQUIP_ANCHOR}`
      : `[data-flight-anchor="opp-equip-${destPlayerId}-${slotKey}"], [data-flight-anchor="opp-equip-${destPlayerId}"], ${seat}`;
  }
  if (entry.destinationZone === "GREEN") {
    return isMe
      ? MY_GREEN_ANCHOR
      : `[data-flight-anchor="opp-green-${destPlayerId}"], ${seat}`;
  }
  if (entry.destinationZone === "JUDGEMENT") {
    return isMe ? MY_JUDGEMENT_ANCHOR : seat;
  }
  if (entry.destinationZone === "HAND" && entry.kind === "REVEAL_CARD") {
    return isMe ? MY_HAND_ANCHOR : seat;
  }
  return null;
}

function hasRenderableBox(el: HTMLElement | null): el is HTMLElement {
  if (!el) return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

// Compute center point of character seat
export function resolveCharacterPoint(
  playerId: string | undefined,
  myId: string
): { x: number; y: number } | null {
  const candidates: Array<HTMLElement | null> =
    !playerId || playerId === myId
      ? [
          document.querySelector<HTMLElement>('[data-target-origin="player"]'),
          document.querySelector<HTMLElement>(MY_CHARACTER_ANCHOR),
          document.querySelector<HTMLElement>(".game-table__console-characters"),
        ]
      : [
          document.querySelector<HTMLElement>(
            `#seat-${playerId} .opponent-seat__character-columns`
          ),
          document.querySelector<HTMLElement>(`[data-flight-anchor="seat-${playerId}"]`),
          document.getElementById(`seat-${playerId}`),
        ];

  const targetEl = candidates.find(hasRenderableBox);
  if (!targetEl) return null;
  const rect = targetEl.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

// Compute center point of HP meter
export function resolveHpPoint(
  playerId: string | undefined,
  myId: string
): { x: number; y: number } | null {
  const isMe = !playerId || playerId === myId;
  const selector = isMe
    ? '[data-hp-anchor="self"]'
    : `[data-hp-anchor="${playerId}"]`;
  const hpEl = document.querySelector<HTMLElement>(selector);
  if (hasRenderableBox(hpEl)) {
    const rect = hpEl.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }
  return resolveCharacterPoint(playerId, myId);
}

export function isBoardPlacementEntry(entry: ArenaCardEntry): boolean {
  if (entry.kind === "EQUIP_PLACEMENT") return true;
  if (
    entry.kind === "CHECK_SOURCE" &&
    entry.destinationZone === "JUDGEMENT" &&
    Boolean(entry.destinationPlayerId)
  ) {
    return true;
  }
  return false;
}

export function toInFlightCard(entry: ArenaCardEntry): InFlightCard {
  return {
    id: entry.id,
    card: {
      ...entry.card,
      image: normImg(entry.card.image),
    },
    sourcePlayerName: entry.actorPlayerName,
    targetPlayerName: entry.targetPlayerName,
    actionText: entry.actionLabel,
    kind: entry.kind,
    outcome: entry.outcome,
  };
}
