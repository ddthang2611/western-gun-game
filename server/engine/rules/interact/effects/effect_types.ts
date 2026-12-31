import {
  ArenaOriginZone,
  EnginePlayer,
  EquipmentSlotKey,
  SimulationState,
} from "../../../types/state";
import { ActiveGreenCard, EngineCard } from "../../../types/cards";
import { CommandResult, PlayerCommand } from "../../../types/actions";
import { DeckManager } from "../../../core/deck/deck_manager";
import { TargetArea } from "../../../core/combat/target_validator";
import { CardDefinition } from "../../cards/card_registry";

export interface ExecutionPlan {
  card: EngineCard;
  def?: CardDefinition;
  originZone: ArenaOriginZone;
  cardIndex: number;
  greenIndex: number;
  greenEntry?: ActiveGreenCard;
  targetPlayer?: EnginePlayer;
  targetArea?: TargetArea;
  targetCardId?: string;
  extraCostCard?: EngineCard;
  sniperExtraCard?: EngineCard;
  isBangSubstitute: boolean;
  isRicochet: boolean;
  isEquip: boolean;
  isWeaponEquip: boolean;
  isBlueEquip: boolean;
  isGreenEquip: boolean;
  equipSlotKey?: EquipmentSlotKey;
  resolvedRicochetCardId?: string;
  isImmuneShortcut: boolean;
}

export interface CardEffectContext {
  state: SimulationState;
  player: EnginePlayer;
  plan: ExecutionPlan;
  command: PlayerCommand;
  prevBangCount: number;
  deckManager?: DeckManager;
}

export type CardEffectHandler = (ctx: CardEffectContext) => CommandResult | null;

const CUSTOM_EFFECT_HANDLERS: CardEffectHandler[] = [];

export class EffectHandlerRegistry {
  // Register expansion card effect handler
  public static register(handler: CardEffectHandler): void {
    if (!CUSTOM_EFFECT_HANDLERS.includes(handler)) {
      CUSTOM_EFFECT_HANDLERS.unshift(handler);
    }
  }

  public static getCustomHandlers(): readonly CardEffectHandler[] {
    return CUSTOM_EFFECT_HANDLERS;
  }
}
