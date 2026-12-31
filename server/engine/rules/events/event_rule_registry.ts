import { EngineCard, Suit } from "../../types/cards";
import { DiscardReason, EnginePlayer, SimulationState } from "../../types/state";
import type {
  DeadPlayerEntryPolicy,
  DiscardDestination,
  DrawContext,
  EventCapabilities,
  EventRuleHandler,
  ExpansionEventPackDefinition,
  RulePlayerView,
  RuleStateView,
  TurnStartHazardPolicy,
} from "./event_rule_types";
import { HIGH_NOON_PACK } from "./packs/high_noon_pack";
import { FISTFUL_OF_CARDS_PACK } from "./packs/fistful_of_cards_pack";

export * from "./event_rule_types";

const EVENT_RULES: Record<string, EventRuleHandler> = {};

export class EventRuleRegistry {
  // Register single event rule handler
  public static registerRule(effectCode: string, handler: EventRuleHandler): void {
    EVENT_RULES[effectCode] = handler;
  }

  // Register expansion event pack handlers
  public static registerPack(pack: ExpansionEventPackDefinition): void {
    for (const [code, handler] of Object.entries(pack.rules)) {
      EVENT_RULES[code] = { ...handler, pack: pack.packId };
    }
  }

  // Lookup handler by effect code
  public static getRule(effectCode?: string | null): EventRuleHandler | undefined {
    return effectCode ? EVENT_RULES[effectCode] : undefined;
  }

  // List registered event effect codes
  public static getRegisteredEffectCodes(): string[] {
    return Object.keys(EVENT_RULES);
  }

  // Build Phase 1 draw context
  public static buildDrawContext(
    state: SimulationState,
    player: EnginePlayer
  ): DrawContext {
    const ctx: DrawContext = {
      state,
      player,
      overrideMode: player.isGhost ? "GHOST_TOWN" : "NONE",
      drawDelta: 0,
      postDrawBonus: 0,
      disableSecondCardTrigger: false,
      allowPedroDiscardDraw: true,
      allowHardLiquorHeal: false,
      allowLawOfTheWest: false,
      allowRanchExchange: false,
    };

    const rule = this.getRule(state.activeEvent?.effectCode);
    rule?.modifyDrawContext?.(ctx);
    return ctx;
  }

  // Check card play restriction
  public static canPlayCard(
    state: RuleStateView,
    player: RulePlayerView,
    card: EngineCard
  ): string | null {
    const rule = this.getRule(state.activeEvent?.effectCode);
    return rule?.canPlayCard ? rule.canPlayCard(state, player, card) : null;
  }

  // Resolve BANG! limit per turn
  public static getBangLimit(
    state: RuleStateView | undefined,
    player: RulePlayerView,
    baseLimit: number = 1
  ): number {
    const rule = this.getRule(state?.activeEvent?.effectCode);
    return rule?.modifyBangLimit && state
      ? rule.modifyBangLimit(state, player, baseLimit)
      : baseLimit;
  }

  // Resolve suit override
  public static getEffectiveSuit(
    state: RuleStateView | undefined,
    card: EngineCard
  ): Suit {
    const rule = this.getRule(state?.activeEvent?.effectCode);
    return (rule?.modifySuit && state ? rule.modifySuit(state, card) : null) ?? card.suit;
  }

  // Check skill suppression
  public static suppressesSkills(state?: RuleStateView): boolean {
    return Boolean(this.getRule(state?.activeEvent?.effectCode)?.suppressesSkills);
  }

  // Check equipment negation
  public static negatesEquipment(state?: RuleStateView): boolean {
    return Boolean(this.getRule(state?.activeEvent?.effectCode)?.negatesEquipment);
  }

  // Check Beer rescue block
  public static disablesBeerRescue(state?: RuleStateView): boolean {
    return Boolean(this.getRule(state?.activeEvent?.effectCode)?.disablesBeerRescue);
  }

  // Check Ambush base distance override
  public static usesAmbushDistance(state?: RuleStateView): boolean {
    return Boolean(this.getRule(state?.activeEvent?.effectCode)?.usesAmbushDistance);
  }

  // Check Ricochet BANG! targeting rule
  public static allowsRicochetTarget(state?: RuleStateView): boolean {
    return Boolean(this.getRule(state?.activeEvent?.effectCode)?.allowsRicochetTarget);
  }

  // Check Sniper 2-BANG! combo rule
  public static allowsSniperCombo(state?: RuleStateView): boolean {
    return Boolean(this.getRule(state?.activeEvent?.effectCode)?.allowsSniperCombo);
  }

  // Check Blood Brothers choice rule
  public static allowsBloodBrothers(state?: RuleStateView): boolean {
    return Boolean(this.getRule(state?.activeEvent?.effectCode)?.allowsBloodBrothers);
  }

  // Check Abandoned Mine discard-pile draw rule
  public static drawsFromDiscardPile(state?: RuleStateView): boolean {
    return Boolean(this.getRule(state?.activeEvent?.effectCode)?.drawsFromDiscardPile);
  }

  // Resolve discard destination by reason
  public static resolveDiscardDestination(
    state: RuleStateView | undefined,
    reason: DiscardReason
  ): DiscardDestination {
    const rule = this.getRule(state?.activeEvent?.effectCode);
    return rule?.resolveDiscardDestination ? rule.resolveDiscardDestination(reason) : "DISCARD";
  }

  // Check dead player turn eligibility
  public static isDeadPlayerTurnEligible(
    state: RuleStateView | undefined,
    player: RulePlayerView
  ): boolean {
    if (!state) return false;
    const rule = this.getRule(state.activeEvent?.effectCode);
    return rule?.allowsDeadTurnEligibility ? rule.allowsDeadTurnEligibility(state, player) : false;
  }

  // Resolve dead player turn entry policy
  public static getDeadPlayerEntryPolicy(state?: RuleStateView): DeadPlayerEntryPolicy {
    return this.getRule(state?.activeEvent?.effectCode)?.deadPlayerEntryPolicy ?? "NONE";
  }

  // Resolve turn-start hazard policy
  public static getTurnStartHazardPolicy(state?: RuleStateView): TurnStartHazardPolicy {
    return this.getRule(state?.activeEvent?.effectCode)?.turnStartHazard ?? "NONE";
  }

  // Export snapshot event capabilities
  public static getCapabilities(state?: RuleStateView): EventCapabilities {
    const code = state?.activeEvent?.effectCode;
    const rule = this.getRule(code);
    return {
      canRicochet: Boolean(rule?.allowsRicochetTarget),
      canSniperCombo: Boolean(rule?.allowsSniperCombo),
      allowsDeadManRevive:
        rule?.deadPlayerEntryPolicy === "DEAD_MAN" && !state?.deadManReviveUsed,
      allowsGhostTown: rule?.deadPlayerEntryPolicy === "GHOST_TOWN",
      negatesEquipment: Boolean(rule?.negatesEquipment),
      suppressesSkills: Boolean(rule?.suppressesSkills),
      drawsFromDiscardPile: Boolean(rule?.drawsFromDiscardPile),
      disablesBeerRescue: Boolean(rule?.disablesBeerRescue),
      forbidsBeer: code === "EVENT_HN_THE_REVEREND",
      forbidsTurnBang: code === "EVENT_HN_THE_SERMON",
      forbidsInPlayCards: code === "EVENT_FOC_THE_JUDGE",
      effectiveSuitOverride:
        code === "EVENT_HN_BLESSING"
          ? "hearts"
          : code === "EVENT_HN_CURSE"
          ? "spades"
          : null,
    };
  }
}

EventRuleRegistry.registerPack(HIGH_NOON_PACK);
EventRuleRegistry.registerPack(FISTFUL_OF_CARDS_PACK);
