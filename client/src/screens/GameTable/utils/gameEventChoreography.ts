import type { Card, Player } from "../../../types/game";
import type { FlyingCardItem } from "../components/CardFlightLayer";
import {
  ARENA_ANCHOR,
  ARENA_FLIGHT_MS,
  DISCARD_PILE_ANCHOR,
  DRAW_PILE_ANCHOR,
  normImg,
  playerHandAnchor,
  playerZoneAnchor,
  type VfxBeam,
} from "./flightAnchors";

export interface CardsDrawnEventPayload {
  playerId?: string;
  deckDrawnCount?: number;
  drawnCount?: number;
  count?: number;
  pickedCount?: number;
  discardedCount?: number;
  phase?: number;
  sourceCard?: Partial<Card> | { id: string };
  card?: Partial<Card>;
}

export interface CardTransferEventPayload {
  sourcePlayerId?: string;
  targetPlayerId?: string;
  attackerId?: string;
  victimId?: string;
  scavengerId?: string;
  killerId?: string;
  rewardCount?: number;
  cardsCount?: number;
  cardCount?: number;
  card?: Partial<Card>;
}

export type GameEventPayload = CardsDrawnEventPayload &
  CardTransferEventPayload &
  Record<string, unknown>;

export interface GameEventMessage {
  type: string;
  payload?: GameEventPayload;
}

export interface GameEventChoreographyContext {
  getMyPlayerId: () => string;
  getPlayers: () => Player[];
  triggerVfx: (
    type: VfxBeam["type"],
    targetId?: string,
    aoeHeal?: boolean,
    sourceId?: string
  ) => void;
  enqueueFlight: (
    fromSelector: string,
    toSelector: string,
    options?: Omit<FlyingCardItem, "id" | "fromSelector" | "toSelector">
  ) => void;
  scheduleTimeout: (fn: () => void, ms: number) => void;
}

type RawCard = Partial<Card>;
type EventHandler = (p: GameEventPayload, ctx: GameEventChoreographyContext) => void;

const DRAW_FLIGHT_MS = 850;
const DRAW_STAGGER_MS = 280;
const STEAL_FLIGHT_MS = 950;

function asStr(val: unknown): string | undefined {
  return typeof val === "string" && val ? val : undefined;
}

function asCard(val: unknown): RawCard | undefined {
  return val && typeof val === "object" ? (val as RawCard) : undefined;
}

function isKnownSecretCard(card?: RawCard): card is RawCard & { image: string } {
  return Boolean(card && card.id !== "SECRET" && card.image);
}

const handleCardsDrawn: EventHandler = (p, ctx) => {
  const playerId = asStr(p.playerId);
  if (!playerId) return;
  const rawCount = Number(
    p.deckDrawnCount ?? p.drawnCount ?? p.count ?? p.pickedCount ?? 0
  );
  if (!Number.isFinite(rawCount) || rawCount <= 0) return;
  const targetAnchor = playerHandAnchor(ctx.getMyPlayerId(), playerId);
  const count = Math.min(5, Math.floor(rawCount));
  const baseDelay = p.sourceCard ? ARENA_FLIGHT_MS + 60 : 40;
  for (let i = 0; i < count; i++) {
    ctx.scheduleTimeout(() => {
      ctx.enqueueFlight(DRAW_PILE_ANCHOR, targetAnchor, {
        faceDown: true,
        durationMs: DRAW_FLIGHT_MS,
        startScale: 0.65,
        endScale: 0.9,
        fadeOutAtEnd: true,
      });
    }, baseDelay + i * DRAW_STAGGER_MS);
  }
};

const handlePhaseChanged: EventHandler = (p, ctx) => {
  const playerId = asStr(p.playerId);
  const rawCount = Number(p.deckDrawnCount ?? p.drawnCount ?? 0);
  if (p.phase !== 1 || !Number.isFinite(rawCount) || rawCount <= 0 || !playerId) {
    return;
  }
  const targetAnchor = playerHandAnchor(ctx.getMyPlayerId(), playerId);
  const count = Math.min(5, Math.floor(rawCount));
  for (let i = 0; i < count; i++) {
    ctx.scheduleTimeout(() => {
      ctx.enqueueFlight(DRAW_PILE_ANCHOR, targetAnchor, {
        faceDown: true,
        durationMs: DRAW_FLIGHT_MS,
        startScale: 0.65,
        endScale: 0.9,
        fadeOutAtEnd: true,
      });
    }, 60 + i * DRAW_STAGGER_MS);
  }
};

const createInPlayStolenHandler =
  (zone: "EQUIPMENT" | "GREEN" | "JUDGEMENT"): EventHandler =>
  (p, ctx) => {
    const sourcePlayerId = asStr(p.sourcePlayerId);
    const targetPlayerId = asStr(p.targetPlayerId);
    if (!sourcePlayerId || !targetPlayerId) return;
    const myId = ctx.getMyPlayerId();
    const card = asCard(p.card);
    ctx.scheduleTimeout(() => {
      ctx.enqueueFlight(
        playerZoneAnchor(myId, targetPlayerId, zone),
        playerHandAnchor(myId, sourcePlayerId),
        {
          faceDown: false,
          cardImage: normImg(card?.image),
          label: card?.name,
          durationMs: STEAL_FLIGHT_MS,
          startScale: 0.65,
          endScale: 0.9,
          fadeOutAtEnd: true,
        }
      );
    }, ARENA_FLIGHT_MS + 60);
  };

const GAME_EVENT_HANDLERS: Record<string, EventHandler> = {
  GREG_DIGGER_HEALED: (p, ctx) => {
    const pid = asStr(p.playerId);
    ctx.triggerVfx("heal", pid, false, pid);
  },
  EVENT_HARD_LIQUOR_HEAL: (p, ctx) => {
    const pid = asStr(p.playerId);
    ctx.triggerVfx("heal", pid, false, pid);
  },
  EVENT_THE_DOCTOR_HEAL: (_p, ctx) => {
    ctx.triggerVfx("heal", undefined, true);
  },
  EVENT_DEAD_MAN_REVIVED: (p, ctx) => {
    const pid = asStr(p.playerId);
    if (!pid) return;
    ctx.triggerVfx("heal", pid, false, pid);
    handleCardsDrawn({ playerId: pid, deckDrawnCount: Number(p.drawnCount ?? 2) }, ctx);
  },
  EVENT_GHOST_TOWN_ENTER: (p, ctx) => {
    const pid = asStr(p.playerId);
    if (!pid) return;
    ctx.triggerVfx("draw", pid, false, pid);
  },
  EVENT_BLOOD_BROTHERS_RESOLVED: (p, ctx) => {
    const fromId = asStr(p.fromPlayerId);
    const targetId = asStr(p.targetPlayerId);
    if (!targetId) return;
    ctx.triggerVfx("heal", targetId, false, fromId || targetId);
  },
  EVENT_HIGH_NOON_DAMAGE: (p, ctx) => {
    const pid = asStr(p.playerId);
    if (!pid) return;
    ctx.triggerVfx("dynamite", pid, false, pid);
  },
  EVENT_VENDETTA_EXTRA_TURN: (p, ctx) => {
    const pid = asStr(p.playerId);
    if (!pid) return;
    ctx.triggerVfx("draw", pid, false, pid);
  },

  PHASE_CHANGED: handlePhaseChanged,
  CARDS_DRAWN: handleCardsDrawn,
  BART_CASSIDY_TRIGGERED: handleCardsDrawn,
  SUZY_LAFAYETTE_TRIGGERED: handleCardsDrawn,
  MOLLY_STARK_TRIGGERED: handleCardsDrawn,
  HERB_HUNTER_DRAW: handleCardsDrawn,

  EVENT_RANCH_EXCHANGE: (p, ctx) => {
    const playerId = asStr(p.playerId);
    const drawnCount = Number(p.drawnCount ?? 0);
    if (!playerId || !Number.isFinite(drawnCount) || drawnCount <= 0) return;
    handleCardsDrawn(
      {
        playerId,
        deckDrawnCount: drawnCount,
        sourceCard: Number(p.discardedCount ?? 0) > 0 ? { id: "ranch" } : undefined,
      },
      ctx
    );
  },

  ABANDONED_MINE_DRAW: (p, ctx) => {
    const playerId = asStr(p.playerId);
    if (!playerId) return;
    const card = asCard(p.card);
    const hasKnownArt = isKnownSecretCard(card);
    const targetAnchor = playerHandAnchor(ctx.getMyPlayerId(), playerId);
    ctx.scheduleTimeout(() => {
      ctx.enqueueFlight(DISCARD_PILE_ANCHOR, targetAnchor, {
        faceDown: !hasKnownArt,
        cardImage: hasKnownArt ? normImg(card.image) : undefined,
        label: hasKnownArt ? card.name : undefined,
        durationMs: STEAL_FLIGHT_MS,
        startScale: 0.72,
        endScale: 0.9,
        fadeOutAtEnd: true,
      });
    }, 60);
  },

  OUTLAW_BOUNTY_REWARD: (p, ctx) => {
    const killerId = asStr(p.killerId);
    const rewardCount = Number(p.rewardCount ?? 0);
    if (!killerId || !Number.isFinite(rewardCount) || rewardCount <= 0) return;
    handleCardsDrawn({ playerId: killerId, deckDrawnCount: rewardCount }, ctx);
  },

  PEDRO_RAMIREZ_DRAW: (p, ctx) => {
    const playerId = asStr(p.playerId);
    if (!playerId) return;
    const card = asCard(p.card);
    const targetAnchor = playerHandAnchor(ctx.getMyPlayerId(), playerId);
    ctx.scheduleTimeout(() => {
      ctx.enqueueFlight(DISCARD_PILE_ANCHOR, targetAnchor, {
        faceDown: false,
        cardImage: normImg(card?.image),
        label: card?.name,
        durationMs: STEAL_FLIGHT_MS,
        startScale: 0.72,
        endScale: 0.9,
        fadeOutAtEnd: true,
      });
    }, 60);
  },

  GENERAL_STORE_CARD_PICKED: (p, ctx) => {
    const playerId = asStr(p.playerId);
    if (!playerId) return;
    const card = asCard(p.card);
    const targetAnchor = playerHandAnchor(ctx.getMyPlayerId(), playerId);
    ctx.enqueueFlight(ARENA_ANCHOR, targetAnchor, {
      faceDown: false,
      cardImage: normImg(card?.image),
      label: card?.name,
      durationMs: STEAL_FLIGHT_MS,
      startScale: 0.9,
      endScale: 0.9,
      fadeOutAtEnd: true,
    });
  },

  EL_GRINGO_STOLEN: (p, ctx) => {
    const attackerId = asStr(p.attackerId);
    const victimId = asStr(p.victimId);
    if (!attackerId || !victimId) return;
    const myId = ctx.getMyPlayerId();
    const card = asCard(p.card);
    const isKnown = isKnownSecretCard(card);
    ctx.scheduleTimeout(() => {
      ctx.enqueueFlight(
        playerHandAnchor(myId, attackerId),
        playerHandAnchor(myId, victimId),
        {
          faceDown: !isKnown,
          cardImage: isKnown ? normImg(card.image) : undefined,
          label: isKnown ? card.name : undefined,
          durationMs: STEAL_FLIGHT_MS,
          startScale: 0.85,
          endScale: 0.9,
          fadeOutAtEnd: true,
        }
      );
    }, 120);
  },

  CARD_STOLEN_FROM_HAND: (p, ctx) => {
    const sourcePlayerId = asStr(p.sourcePlayerId);
    const targetPlayerId = asStr(p.targetPlayerId);
    if (!sourcePlayerId || !targetPlayerId) return;
    const myId = ctx.getMyPlayerId();
    const card = asCard(p.card);
    const isKnown = isKnownSecretCard(card);
    ctx.scheduleTimeout(() => {
      ctx.enqueueFlight(
        playerHandAnchor(myId, targetPlayerId),
        playerHandAnchor(myId, sourcePlayerId),
        {
          faceDown: !isKnown,
          cardImage: isKnown ? normImg(card.image) : undefined,
          label: isKnown ? card.name : undefined,
          durationMs: STEAL_FLIGHT_MS,
          startScale: 0.85,
          endScale: 0.9,
          fadeOutAtEnd: true,
        }
      );
    }, ARENA_FLIGHT_MS + 60);
  },

  EQUIPMENT_STOLEN: createInPlayStolenHandler("EQUIPMENT"),
  GREEN_CARD_STOLEN: createInPlayStolenHandler("GREEN"),
  JUDGEMENT_STOLEN: createInPlayStolenHandler("JUDGEMENT"),

  VULTURE_SAM_SCAVENGED: (p, ctx) => {
    const scavengerId = asStr(p.scavengerId);
    const rawCount = Number(p.cardsCount ?? p.cardCount ?? 0);
    if (!scavengerId || !Number.isFinite(rawCount) || rawCount <= 0) return;
    const count = Math.min(5, Math.floor(rawCount));
    const myId = ctx.getMyPlayerId();
    const victimId = asStr(p.victimId);
    const fromAnchor = victimId ? playerHandAnchor(myId, victimId) : ARENA_ANCHOR;
    for (let i = 0; i < count; i++) {
      ctx.scheduleTimeout(() => {
        ctx.enqueueFlight(fromAnchor, playerHandAnchor(myId, scavengerId), {
          faceDown: true,
          durationMs: STEAL_FLIGHT_MS,
          startScale: 0.8,
          endScale: 0.9,
          fadeOutAtEnd: true,
        });
      }, 200 + i * DRAW_STAGGER_MS);
    }
  },
};

// Dispatch typed GAME_EVENT choreography handler
export function dispatchGameEventChoreography(
  ev: GameEventMessage,
  ctx: GameEventChoreographyContext
): void {
  const handler = GAME_EVENT_HANDLERS[ev.type];
  if (!handler) return;
  handler(ev.payload || {}, ctx);
}
