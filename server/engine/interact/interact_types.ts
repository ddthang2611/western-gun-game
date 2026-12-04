import { EngineCard } from "../types/cards";
import { EnginePlayer } from "../types/state";

export type {
  ReactionType,
  AoeScope,
  PendingReaction,
  ReactionConfig,
  GeneralStoreDraftState,
  BrawlCardPickState,
  LuckyDukeReason,
  LuckyDukePickState,
  ElGringoPickState,
  PendingInteraction,
  DuelState,
} from "../types/interactions";

export interface ActionContext {
  attacker: EnginePlayer;
  defender?: EnginePlayer;
  card: EngineCard;
  targetArea?: "HAND" | "EQUIPMENT" | "GREEN" | "JUDGEMENT";
  targetCardId?: string;
}
