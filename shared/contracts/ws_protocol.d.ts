export type ClientMessageType =
  | "AUTH_JOIN"
  | "RESTORE_SESSION"
  | "CREATE_ROOM"
  | "JOIN_ROOM"
  | "LEAVE_ROOM"
  | "SET_READY"
  | "UPDATE_SETTINGS"
  | "ADD_BOT"
  | "REMOVE_BOT"
  | "FILL_BOTS"
  | "KICK_PLAYER"
  | "START_GAME"
  | "RESET_LOBBY"
  | "RESET_ROOM"
  | "RETURN_TO_LOBBY"
  | "DELETE_MATCH"
  | "ABORT_MATCH"
  | "DELETE_ROOM"
  | "CLOSE_ROOM"
  | "SYNC_LOBBY"
  | "PING"
  | "GAME_COMMAND"
  | "SELECT_CHARACTERS"
  | "RESOLVE_TURN_START"
  | "RESOLVE_PHASE_1"
  | "PLAY_CARD"
  | "ACTIVATE_GREEN_CARD"
  | "DISCARD_CARD"
  | "RESOLVE_REACTION"
  | "END_TURN"
  | "USE_ACTIVE_SKILL"
  | "SELECT_STOLEN_CARD";

export type ServerMessageType =
  | "AUTH_SUCCESS"
  | "AUTH_REQUIRED"
  | "LOBBY_STATE"
  | "PLAYER_KICKED"
  | "ERROR"
  | "PONG"
  | "GAME_STARTED"
  | "WORLD_SNAPSHOT"
  | "TABLE_STATE"
  | "GAME_STATE"
  | "GAME_EVENT"
  | "COMBAT_LOG_UPDATE"
  | "COMBAT_LOG"
  | "GAME_ACTION_SUCCESS"
  | "GAME_OVER"
  | "DATABASE_UNLOCKED";

export type ArenaOriginZone =
  | "HAND"
  | "GREEN"
  | "EQUIPMENT"
  | "JUDGEMENT"
  | "DECK"
  | "DISCARD"
  | "CHARACTER"
  | "EVENT";

export type ArenaDestinationZone =
  | "DISCARD"
  | "EQUIPMENT"
  | "GREEN"
  | "JUDGEMENT"
  | "HAND"
  | "DECK";

export type ArenaEntryKind =
  | "PLAYED_CARD"
  | "EQUIP_PLACEMENT"
  | "EXTRA_COST"
  | "CHECK_SOURCE"
  | "CHECK_RESULT"
  | "DEFENSE_CARD"
  | "DISCARD_CARD"
  | "REVEAL_CARD";

export type BotDifficultyMode = "normal" | "hard" | "mixed";

export interface GameSettings {
  dualCharacterEnabled: boolean;
  dualCharacterHpRule: "strict" | "balanced" | "juggernaut";
  expansions: string[];
  targetPlayers: number;
  autoFillBots: boolean;
  botDifficulty?: BotDifficultyMode;
}

export interface TargetSelectionPayload {
  targetPlayerId: string;
  targetArea?: "HAND" | "EQUIPMENT" | "GREEN" | "JUDGEMENT";
  targetCardId?: string;
}

export type GameActionPayload = {
  cardId?: string;
  cardIds?: string[];
  greenCardId?: string;
  characterId?: string;
  characterIds?: string[];
  targetPlayerId?: string;
  targetArea?: "HAND" | "EQUIPMENT" | "GREEN" | "JUDGEMENT";
  targetCardId?: string;
  discardCardIds?: string[];
  targetSelections?: TargetSelectionPayload[];
  action?: string;
  choice?: string;
  guess?: "RED" | "BLACK";
  skip?: boolean;
  skillType?: string;
  skill?: string;
  checkSource?: "BARREL" | "JOURDONNAIS";
  commandId?: string;
  expectedStateSeq?: number;
  payload?: Omit<GameActionPayload, "payload">;
};

export interface CardRuleMeta {
  zone:
    | "HAND"
    | "GREEN_IN_PLAY"
    | "EQUIP_BLUE"
    | "EQUIP_GREEN"
    | "JUDGEMENT"
    | "REACTION_ONLY";
  extraHandDiscard: number;
  targetScope:
    | "NONE"
    | "SELF"
    | "SINGLE_OTHER"
    | "SINGLE_ANY"
    | "ALL_OTHERS"
    | "ALL_LIVING";
  targetDistance: "NONE" | "EXACT_1" | "WEAPON_RANGE";
  countsAsBang: boolean;
  greenKind?: "ACTIVE" | "DEFENSE";
  manipulation?: "STEAL" | "DESTROY";
}

export type CardRuleCatalog = Record<string, CardRuleMeta>;

export interface ActiveSkillCapability {
  code: string;
  characterId: string;
  characterName: string;
  handDiscardCost: number;
  requiresBlueHandCard?: boolean;
  hpSacrificeCost?: number;
  minHpBeforeUse?: number;
  requiresInjured?: boolean;
  requiresWeaponRangeTarget?: boolean;
  allowOutOfTurn?: boolean;
  maxUsesPerTurn?: number;
  usedThisTurn: number;
}

export interface PlayerCapabilitySummary {
  canPlayMissedAsBang: boolean;
  canPlayBangAsMissed: boolean;
  canPlayAnyHandAsMissed: boolean;
  canSidKetchumRescue: boolean;
  phase3HandLimit: number;
  activeSkills: ActiveSkillCapability[];
}

export interface LobbyPlayer {
  id: string;
  name: string;
  seatIndex: number;
  isHost: boolean;
  isReady: boolean;
  isOnline: boolean;
  isBot?: boolean;
}

export interface ExpansionOptionInfo {
  id: string;
  label: string;
  kind?: "core" | "card_pack" | "event_pack";
  active: boolean;
  defaultEnabled?: boolean;
  hostToggleable?: boolean;
}

export interface LobbyState {
  roomExists: boolean;
  roomId: string;
  roomName?: string;
  hostId: string;
  status: "waiting" | "in_game";
  players: LobbyPlayer[];
  settings: GameSettings;
  expansionCatalog?: ExpansionOptionInfo[];
  minPlayers: number;
  maxPlayers: number;
}

export type ErrorScope = "lobby" | "game" | "system";

export interface ServerErrorPayload {
  scope?: ErrorScope;
  code?: string;
  message: string;
  params?: Record<string, string | number>;
}

export interface ClientMessage<TPayload = Record<string, unknown>> {
  type: ClientMessageType;
  payload: TPayload;
}

export interface ServerMessage<TPayload = unknown> {
  type: ServerMessageType;
  payload: TPayload;
}
