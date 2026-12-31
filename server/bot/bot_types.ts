import { EngineCard } from "../engine/types/cards";
import { PlayerCommand } from "../engine/types/actions";
import { SanitizedGameState, SanitizedPlayerState } from "../engine/core/state/fog_of_war";
import { RoleType } from "../engine/types/state";

export type BotDifficulty = "normal" | "hard";
export type ManipulationStance = "ALLY_RESCUE" | "NEUTRAL" | "HOSTILE";

export interface BotRoleBelief {
  deputy: number;
  outlaw: number;
  renegade: number;
}

// Per-card odds for unseen hand cards
export interface HandCardRates {
  missed: number;
  bang: number;
  beer: number;
}

export interface PlayerHandEstimate {
  knownCards: EngineCard[];
  unknownCount: number;
  rates: HandCardRates;
}

// One discrete table response
export type ResponseKind = "BLOCKED" | "HIT" | "RESCUED" | "ELIMINATED" | "SELF_HIT";

export interface ResponseBranch {
  kind: ResponseKind;
  prob: number;
  targetHp: number;
  targetHand: number;
  targetGreenDef: number;
  selfHpDelta: number;
  selfBangsSpent: number;
}

export interface BotTurnMemory {
  turnKey: string;
  lastStateSeq: number;
  actionsTaken: number;
  docHolydayUsed: number;
  joseDelgadoUsed: number;
  rejectedSignatures: Set<string>;
  jailedTargetIdsThisTurn?: Set<string>;
  freedJailTargetIdsThisTurn?: Set<string>;
}

export interface BotActionCandidate {
  command: PlayerCommand;
  score: number;
  reason: string;
  signature: string;
}

export interface BotDecisionContext {
  botId: string;
  difficulty: BotDifficulty;
  snapshot: SanitizedGameState;
  me: SanitizedPlayerState;
  myRole: RoleType;
  hand: EngineCard[];
  alivePlayers: SanitizedPlayerState[];
  beliefs: Map<string, BotRoleBelief>;
  swingScores: Map<string, number>;
  turnMemory: BotTurnMemory;
  preferredPeyoteColor: "RED" | "BLACK";
  selfPlacedJailCardIds?: Set<string>;
  handEstimates?: ReadonlyMap<string, PlayerHandEstimate>;
}

export interface InPlayCardEntry {
  area: "EQUIPMENT" | "GREEN" | "JUDGEMENT";
  card: EngineCard;
  isDelay?: boolean;
  greenEntryId?: string;
}

export interface VirtualPlayerMetrics {
  hp: number;
  hand: number;
  greenDef: number;
  jailed: boolean;
  survivalProb: number;
}

export interface VirtualTurnState {
  hand: EngineCard[];
  readyGreens: InPlayCardEntry[];
  bangCount: number;
  skillUses: { doc: number; jose: number; chuck: number };
  equipByPlayer: Map<string, EngineCard[]>;
  playerMetrics: Map<string, VirtualPlayerMetrics>;
  forcedSatisfied: boolean;
}

export interface BotSequenceStepTrace {
  command: PlayerCommand;
  label: string;
  stepScore: number;
  hitProb?: number;
  killProb?: number;
  targetMetrics?: { tempo: number; sheriffDelta: number; winBonus: number };
}

export interface BotSequenceTrace {
  steps: BotSequenceStepTrace[];
  stepScoreSum: number;
  terminalDelta: number;
  totalScore: number;
}

export interface BotDecisionTrace {
  botId: string;
  difficulty: BotDifficulty;
  stateSeq: number;
  phase: string;
  computeTimeMs: number;
  baselineEndTurnScore: number;
  chosenCommand: PlayerCommand | null;
  beliefs: Record<string, { deputy: number; outlaw: number; renegade: number }>;
  topSequences: BotSequenceTrace[];
}

export const BOT_MAX_ACTIONS_PER_TURN = 16;
