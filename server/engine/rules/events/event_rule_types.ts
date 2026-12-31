import type { EngineCard, EngineEventCard, Suit } from "../../types/cards";
import type { DomainEvent } from "../../types/actions";
import type { DiscardReason, EnginePlayer, SimulationState } from "../../types/state";

export interface RuleStateView {
  activeEvent?: { effectCode?: string | null } | null;
  turnPlayerId: string;
  firstEliminatedPlayerId?: string | null;
  deadManReviveUsed?: boolean;
}

export interface RulePlayerView {
  id: string;
  isDead?: boolean;
  isGhost?: boolean;
}

export interface DrawContext {
  state: SimulationState;
  player: EnginePlayer;
  overrideMode: "NONE" | "GHOST_TOWN" | "PEYOTE_GUESS";
  drawDelta: number;
  postDrawBonus: number;
  disableSecondCardTrigger: boolean;
  allowPedroDiscardDraw: boolean;
  allowHardLiquorHeal: boolean;
  allowLawOfTheWest: boolean;
  allowRanchExchange: boolean;
}

export type DeadPlayerEntryPolicy = "NONE" | "DEAD_MAN" | "GHOST_TOWN";
export type TurnStartHazardPolicy =
  | "NONE"
  | "HIGH_NOON_DAMAGE"
  | "FISTFUL_BANG_PER_HAND";
export type DiscardDestination = "DISCARD" | "DECK_TOP";

export interface EventRevealContext {
  state: SimulationState;
  eventCard: EngineEventCard;
  events: DomainEvent[];
  emitDirectionChanged(direction: 1 | -1): void;
  healLowestHpPlayers(): void;
  queueDaltonsDiscards(): void;
  queueRussianRoulette(): void;
}

export interface EventTurnEndResult {
  extraTurnGranted: boolean;
  pendingInteraction?: boolean;
}

export interface EventTurnEndContext {
  state: SimulationState;
  player: EnginePlayer;
  events: DomainEvent[];
  resolveVendetta(): EventTurnEndResult;
}

export interface EventCapabilities {
  canRicochet: boolean;
  canSniperCombo: boolean;
  allowsDeadManRevive: boolean;
  allowsGhostTown: boolean;
  negatesEquipment: boolean;
  suppressesSkills: boolean;
  drawsFromDiscardPile: boolean;
  disablesBeerRescue: boolean;
  forbidsBeer: boolean;
  forbidsTurnBang: boolean;
  forbidsInPlayCards: boolean;
  effectiveSuitOverride: Suit | null;
}

export interface EventRuleHandler {
  pack?: string;
  suppressesSkills?: boolean;
  negatesEquipment?: boolean;
  disablesBeerRescue?: boolean;
  usesAmbushDistance?: boolean;
  allowsRicochetTarget?: boolean;
  allowsSniperCombo?: boolean;
  allowsBloodBrothers?: boolean;
  drawsFromDiscardPile?: boolean;
  deadPlayerEntryPolicy?: DeadPlayerEntryPolicy;
  turnStartHazard?: TurnStartHazardPolicy;
  allowsDeadTurnEligibility?(state: RuleStateView, player: RulePlayerView): boolean;
  modifyDrawContext?(ctx: DrawContext): void;
  canPlayCard?(
    state: RuleStateView,
    player: RulePlayerView,
    card: EngineCard
  ): string | null;
  modifyBangLimit?(
    state: RuleStateView,
    player: RulePlayerView,
    baseLimit: number
  ): number;
  modifySuit?(state: RuleStateView, card: EngineCard): Suit | null;
  resolveDiscardDestination?(reason: DiscardReason): DiscardDestination;
  onRevealEntry?(ctx: EventRevealContext): void;
  onTurnEnd?(ctx: EventTurnEndContext): EventTurnEndResult;
}

export interface ExpansionEventPackDefinition {
  packId: string;
  rules: Record<string, EventRuleHandler>;
}
