import type { EngineCard, EngineEventCard } from "./cards";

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

export interface AreaCardTransferPayload {
  sourcePlayerId: string;
  targetPlayerId: string;
  card: EngineCard;
  sourcePlayerName?: string;
  targetPlayerName?: string;
  action?: "STEAL" | "DESTROY";
}

export interface DomainEventPayloadMap {
  APACHE_KID_IMMUNITY: ApacheKidImmunityPayload;
  GAME_OVER: GameOverEventPayload;
  EVENT_REVEALED: { event: EngineEventCard; roundNumber: number };
  EVENT_DEAD_MAN_REVIVED: { playerId: string; playerName: string; hp: number; drawnCount: number };
  EVENT_GHOST_TOWN_ENTER: { playerId: string; playerName: string };
  EVENT_GHOST_TOWN_EXIT: { playerId: string; playerName: string };
  EVENT_BLOOD_BROTHERS_SKIPPED: { playerId: string; playerName: string };
  EVENT_BLOOD_BROTHERS_RESOLVED: {
    fromPlayerId: string;
    fromPlayerName: string;
    targetPlayerId: string;
    targetPlayerName: string;
    fromHp: number;
    targetHp: number;
  };
  EVENT_VENDETTA_EXTRA_TURN: { playerId: string; playerName: string };
  EVENT_DIRECTION_CHANGED: { direction: 1 | -1; eventId: string };
  EVENT_THE_DOCTOR_HEAL: {
    minHp: number;
    affectedPlayers: Array<{
      playerId: string;
      playerName: string;
      healedAmount: number;
      currentHp: number;
    }>;
  };
  EVENT_DALTONS_DISCARDED: { playerId: string; playerName: string; card: EngineCard };
  RUSSIAN_ROULETTE_SURVIVED: { playerId: string; playerName: string; card: EngineCard };
  RUSSIAN_ROULETTE_PASSED: { fromPlayerId: string; toPlayerId: string };
  RUSSIAN_ROULETTE_COMPLETED: { lastSurvivorId: string };
  ABANDONED_MINE_DRAW: { playerId: string; playerName: string; cardId: string; card: EngineCard };
  EVENT_RANCH_EXCHANGE: {
    playerId: string;
    playerName: string;
    discardedCount: number;
    drawnCount: number;
  };
  CARD_DISCARDED_PHASE_3: { playerId: string; card: EngineCard };
  DUEL_STARTED: {
    initiatorId: string;
    initiatorName: string;
    targetId: string;
    targetName: string;
    card: EngineCard;
    nextResponderId: string;
  };
  RICOCHET_SHOT_LAUNCHED: {
    attackerId: string;
    attackerName: string;
    targetId: string;
    targetName: string;
    targetArea: TargetZone;
    targetCardId: string;
    card: EngineCard;
  };
  BANG_ATTACK_LAUNCHED: {
    attackerId: string;
    attackerName: string;
    targetId: string;
    targetName: string;
    card: EngineCard;
    isSniper: boolean;
    requiredMissedCount: number;
    canUseBarrel: boolean;
    canUseJourdonnais: boolean;
  };
  PUNCH_LAUNCHED: { attackerId: string; targetId: string; card: EngineCard };
  SPRINGFIELD_LAUNCHED: {
    attackerId: string;
    targetId: string;
    card: EngineCard;
    extraCard?: EngineCard;
  };
  JAIL_ATTACHED: {
    sourcePlayerId: string;
    targetPlayerId: string;
    seq: number;
    card: EngineCard;
  };
  REACTION_AOE_LAUNCHED: {
    sourcePlayerId: string;
    sourcePlayerName: string;
    sourceCard: EngineCard;
    scope: string;
    affectedPlayerIds: string[];
  };
  CARD_STOLEN_FROM_HAND: AreaCardTransferPayload;
  CARD_DESTROYED_FROM_HAND: AreaCardTransferPayload;
  EQUIPMENT_STOLEN: AreaCardTransferPayload;
  EQUIPMENT_DESTROYED: AreaCardTransferPayload;
  GREEN_CARD_STOLEN: AreaCardTransferPayload;
  GREEN_CARD_DESTROYED: AreaCardTransferPayload;
  JUDGEMENT_STOLEN: AreaCardTransferPayload;
  JUDGEMENT_DESTROYED: AreaCardTransferPayload;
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
