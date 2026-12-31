import { DomainEvent } from "../../../engine/types/actions";

export interface StructuredLogEntry {
  id: string;
  eventType: string;
  params: Record<string, unknown>;
  fallbackText: string;
}

export interface StoredStructuredSpec {
  id: string;
  eventType: string;
  publicParams: Record<string, unknown>;
  visibleTo?: string[];
  privateParams?: Record<string, unknown>;
}

export interface StoredLogEntry {
  publicText: string;
  visibleTo?: string[];
  privateText?: string;
  structured?: StoredStructuredSpec;
}

export interface CardLogRef {
  id?: string;
  name?: string;
  rank?: string;
  suit?: string;
  templateId?: string;
}

export type EventLogCategoryFormatter = (
  ctx: LogFormatContext
) => StoredLogEntry | null;

export interface LogFormatContext {
  ev: DomainEvent;
  p: Record<string, unknown>;
  nameOf: (id?: unknown, fallback?: unknown) => string;
  fmtCard: (card?: unknown) => string;
  pub: (
    text: string,
    eventType?: string,
    publicParams?: Record<string, unknown>
  ) => StoredLogEntry;
  scoped: (
    publicText: string,
    privateText: string,
    visibleTo: string[] | undefined,
    eventType: string,
    publicParams: Record<string, unknown>,
    privateParams: Record<string, unknown>
  ) => StoredLogEntry;
}

let logEntryCounter = 0;

// Generate monotonic log entry ID
export function nextLogId(ev?: DomainEvent): string {
  logEntryCounter = (logEntryCounter + 1) % 1_000_000;
  return `${ev?.timestamp ?? Date.now()}_${logEntryCounter}`;
}

// Extract structured card metadata
export function cardSummary(card?: unknown): Record<string, unknown> | undefined {
  if (!card || typeof card !== "object") return undefined;
  const ref = card as CardLogRef;
  if (!ref.name) return undefined;
  return {
    name: ref.name,
    rank: ref.rank,
    suit: ref.suit,
    templateId: ref.templateId,
  };
}

function suitLabel(suit?: string): string {
  if (suit === "spades") return "♠";
  if (suit === "hearts") return "♥";
  if (suit === "diamonds") return "♦";
  if (suit === "clubs") return "♣";
  return "";
}

// Create formatting helpers for event
export function createLogFormatContext(
  ev: DomainEvent,
  players?: Map<string, { name: string }>
): LogFormatContext | null {
  if (!ev.payload || typeof ev.payload !== "object") return null;
  const p = ev.payload as Record<string, unknown>;
  const logId = nextLogId(ev);

  const nameOf = (id?: unknown, fallback?: unknown): string => {
    const idStr = typeof id === "string" ? id : undefined;
    const fbStr = typeof fallback === "string" ? fallback : undefined;
    return (idStr ? players?.get(idStr)?.name : undefined) || fbStr || idStr || "Player";
  };

  const fmtCard = (card?: unknown): string => {
    if (!card || typeof card !== "object") return "card";
    const ref = card as CardLogRef;
    if (!ref.name) return "card";
    const sym = suitLabel(ref.suit);
    return ref.rank && sym ? `${ref.name}[${sym}${ref.rank}]` : ref.name;
  };

  const pub = (
    text: string,
    eventType: string = ev.type,
    publicParams: Record<string, unknown> = {}
  ): StoredLogEntry => ({
    publicText: text,
    structured: {
      id: logId,
      eventType,
      publicParams,
    },
  });

  const scoped = (
    publicText: string,
    privateText: string,
    visibleTo: string[] | undefined,
    eventType: string,
    publicParams: Record<string, unknown>,
    privateParams: Record<string, unknown>
  ): StoredLogEntry => ({
    publicText,
    visibleTo,
    privateText,
    structured: {
      id: logId,
      eventType,
      publicParams,
      visibleTo,
      privateParams,
    },
  });

  return { ev, p, nameOf, fmtCard, pub, scoped };
}
