import type { EngineCard } from "./cards";

export type CommandType =
  | "SELECT_CHARACTERS"
  | "RESOLVE_TURN_START"
  | "RESOLVE_PHASE_1"
  | "PLAY_CARD"
  | "ACTIVATE_GREEN_CARD"
  | "DISCARD_CARD"
  | "END_TURN"
  | "USE_ACTIVE_SKILL"
  | "RESOLVE_REACTION"
  | "SELECT_STOLEN_CARD";

export type TargetZone = "HAND" | "EQUIPMENT" | "GREEN" | "JUDGEMENT";

export interface TargetSelectionEntry {
  targetPlayerId: string;
  targetArea?: TargetZone;
  targetCardId?: string;
}

export interface PlayerCommandPayload {
  cardId?: string;
  cardIds?: string[];
  greenCardId?: string;
  characterId?: string;
  characterIds?: string[];
  targetPlayerId?: string;
  targetArea?: TargetZone;
  targetCardId?: string;
  discardCardIds?: string[];
  targetSelections?: TargetSelectionEntry[];
  action?: string;
  choice?: string;
  guess?: "RED" | "BLACK";
  skip?: boolean;
  skillType?: string;
  skill?: string;
  checkSource?: "BARREL" | "JOURDONNAIS";
  commandId?: string;
  expectedStateSeq?: number;
  [key: string]: unknown;
}

export interface PlayerCommand {
  playerId: string;
  type: CommandType;
  commandId?: string;
  expectedStateSeq?: number;
  cardId?: string;
  greenCardId?: string;
  characterIds?: string[];
  targetPlayerId?: string;
  targetArea?: TargetZone;
  targetCardId?: string;
  discardCardIds?: string[];
  targetSelections?: TargetSelectionEntry[];
  payload?: PlayerCommandPayload;
}

export interface CommandResult {
  success: boolean;
  message?: string;
  events?: DomainEvent[];
  deduplicated?: boolean;
}

export interface ApacheKidImmunityPayload {
  sourcePlayerId?: string;
  targetPlayerId: string;
  playerId: string;
  card: EngineCard;
}

export interface GameOverEventPayload {
  winner: string | null;
  message: string;
  outcomeCode?: string;
  outcomeParams?: Record<string, string | number | null>;
}

export interface DomainEventPayloadMap {
  APACHE_KID_IMMUNITY: ApacheKidImmunityPayload;
  GAME_OVER: GameOverEventPayload;
}

export type KnownDomainEventType = keyof DomainEventPayloadMap;

export interface TypedDomainEvent<K extends KnownDomainEventType> {
  type: K;
  payload: DomainEventPayloadMap[K];
  timestamp: number;
  visibleTo?: string[];
  maskedPayload?: Record<string, unknown>;
}

// Create strictly typed domain event
export function createDomainEvent<K extends KnownDomainEventType>(
  type: K,
  payload: DomainEventPayloadMap[K],
  options?: { visibleTo?: string[]; maskedPayload?: Record<string, unknown> }
): TypedDomainEvent<K> {
  return {
    type,
    payload,
    timestamp: Date.now(),
    ...(options?.visibleTo ? { visibleTo: options.visibleTo } : {}),
    ...(options?.maskedPayload ? { maskedPayload: options.maskedPayload } : {}),
  };
}

export interface DomainEvent {
  type: string;
  payload: Record<string, any>;
  timestamp: number;
  visibleTo?: string[];
  maskedPayload?: Record<string, any>;
}
