import { EngineCard } from "../types/cards";
import { PlayerCommand } from "../types/actions";
import { SanitizedGameState, SanitizedPlayerState } from "../state/fog_of_war";
import { RoleType } from "../types/state";

export type BotDifficulty = "normal" | "hard";

export interface BotRoleBelief {
  deputy: number;
  outlaw: number;
  renegade: number;
}

export interface BotTurnMemory {
  turnKey: string;
  lastStateSeq: number;
  actionsTaken: number;
  docHolydayUsed: number;
  joseDelgadoUsed: number;
  rejectedSignatures: Set<string>;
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
  heartProbability?: number;
}

export interface BotSequenceStepTrace {
  command: PlayerCommand;
  label: string;
  stepScore: number;
  hitProb?: number;
  killProb?: number;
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
  reason: string;
  beliefs: Record<string, BotRoleBelief>;
  topSequences: BotSequenceTrace[];
}

export interface VirtualPlayerSnapshot {
  hp: number;
  maxHp: number;
  handCount: number;
  weaponRange: number;
  hasVolcanic: boolean;
  hasBarrel: boolean;
  horseDefBonus: number;
  horseOffBonus: number;
  readyGreenDefenseCount: number;
  inPlayCount: number;
  hasJail: boolean;
}

export interface VirtualTurnState {
  hand: EngineCard[];
  virtualHandCount: number;
  hp: number;
  bangUsed: number;
  bangLimit: number;
  docHolydayUsed: number;
  joseDelgadoUsed: number;
  chuckUsed: number;
  playedGreenIds: Set<string>;
  equippedWeaponRange: number;
  equippedHasVolcanic: boolean;
  equippedHasBarrel: boolean;
  offenseDistBonus: number;
  myEndTurnGreenDefCount: number;
  myEquipIds: Set<string>;
  myInPlayNames: Set<string>;
  virtualTargets: Map<string, VirtualPlayerSnapshot>;
  jailedTargetIds: Set<string>;
  removedTargetCardIds: Set<string>;
  forcedSatisfied: boolean;
  didStripTarget: boolean;
  stopExpanding: boolean;
  pendingLethalDamage: Map<string, number>;
}

export interface InPlayCardEntry {
  area: "EQUIPMENT" | "GREEN" | "JUDGEMENT";
  card: EngineCard;
  isDelay?: boolean;
  greenEntryId?: string;
}

export const BOT_MAX_ACTIONS_PER_TURN = 16;
