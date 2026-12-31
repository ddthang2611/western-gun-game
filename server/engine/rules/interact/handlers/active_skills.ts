import { EnginePlayer, SimulationState } from "../../../types/state";
import { EngineCard } from "../../../types/cards";
import { CommandResult, DomainEvent, PlayerCommand } from "../../../types/actions";
import { DeckManager } from "../../../core/deck/deck_manager";
import { TargetValidator } from "../../../core/combat/target_validator";
import { SkillRegistry } from "../../cards/skill_registry";
import { SkillHooks } from "../skill_hooks";
import { AtomicEffects } from "../primitives/atomic_effects";
import { ArenaChainManager } from "../../../core/arena/arena_chain_manager";

export class ActiveSkills {
  // Check active skill ownership via registry
  private static ownsActiveSkill(
    player: EnginePlayer,
    code: string,
    state: SimulationState
  ): boolean {
    return SkillRegistry.getActiveDefinitions(player, state).some(
      (def) => def.activeSkill?.code === code
    );
  }

  // Active character skills handler
  public static handleActiveSkill(
    state: SimulationState,
    command: PlayerCommand,
    events: DomainEvent[],
    deckManager?: DeckManager
  ): CommandResult {
    const player = state.players.get(command.playerId);
    if (!player) return { success: false, message: "Player not found." };
    if (player.isDead) return { success: false, message: "Dead players cannot act." };

    const skillType = String(
      command.payload?.skillType ?? command.payload?.skill ?? ""
    )
      .trim()
      .toUpperCase();
    const spec = SkillRegistry.getActiveSkillSpec(skillType);
    if (!spec) {
      return { success: false, message: `Unknown active skill: ${skillType}` };
    }

    if (spec.code === "SID_KETCHUM_HEAL") {
      return ActiveSkills.handleSidKetchumHeal(state, player, command, events, deckManager);
    }

    if (spec.code === "CHUCK_WENGAM_HP") {
      return ActiveSkills.handleChuckWengamHp(state, player, skillType, events, deckManager);
    }

    if (spec.code === "JOSE_DELGADO_DRAW") {
      return ActiveSkills.handleJoseDelgadoDraw(state, player, command, events, deckManager);
    }

    if (spec.code === "DOC_HOLYDAY_BANG") {
      return ActiveSkills.handleDocHolydayBang(state, player, command, events, deckManager);
    }

    return { success: false, message: `Unknown active skill: ${skillType}` };
  }

  public static handleSidKetchumHeal(
    state: SimulationState,
    player: EnginePlayer,
    command: PlayerCommand,
    events: DomainEvent[],
    deckManager?: DeckManager
  ): CommandResult {
    const spec = SkillRegistry.getActiveSkillSpec("SID_KETCHUM_HEAL");
    if (player.isGhost) {
      return { success: false, message: "Ghosts have no life points." };
    }
    if (!ActiveSkills.ownsActiveSkill(player, "SID_KETCHUM_HEAL", state)) {
      return { success: false, message: "Player does not have Sid Ketchum ability." };
    }
    if (spec?.requiresInjured && player.hp >= player.maxHp) {
      return { success: false, message: "Player already at maximum HP." };
    }

    const discardIds = ActiveSkills.extractTwoDistinctIds(
      command.discardCardIds ?? command.payload?.discardCardIds
    );
    if (!discardIds) {
      return {
        success: false,
        message: "Exactly 2 distinct cards required for Sid Ketchum.",
      };
    }

    const discarded = ActiveSkills.removeHandCards(player, discardIds);
    if (!discarded) {
      return { success: false, message: "Selected cards not found in hand." };
    }

    for (const card of discarded) {
      AtomicEffects.discardCard(state, card, deckManager);
    }
    ArenaChainManager.appendBatch(
      state,
      discarded.map((card, idx) => ({
        kind: "EXTRA_COST" as const,
        card,
        actorPlayerId: player.id,
        actorPlayerName: player.name,
        originZone: "HAND" as const,
        destinationZone: "DISCARD" as const,
        actionLabel: "Sid Ketchum (+1 HP)",
        vfxType: idx === 0 ? ("heal" as const) : undefined,
        vfxTargetId: idx === 0 ? player.id : undefined,
      }))
    );
    AtomicEffects.applyHeal(state, player, 1, undefined, events, deckManager);

    events.push({
      type: "ACTIVE_SKILL_USED",
      payload: {
        playerId: player.id,
        playerName: player.name,
        skill: "SID_KETCHUM_HEAL",
        detail: "discarded 2 cards to heal 1 HP",
        discardedCount: 2,
        currentHp: player.hp,
      },
      timestamp: Date.now(),
    });
    SkillHooks.checkSuzyLafayette(state, player, events);
    return { success: true, events };
  }

  public static handleChuckWengamHp(
    state: SimulationState,
    player: EnginePlayer,
    skillName: string,
    events: DomainEvent[],
    deckManager?: DeckManager
  ): CommandResult {
    const spec = SkillRegistry.getActiveSkillSpec("CHUCK_WENGAM_HP");
    if (!ActiveSkills.ownsActiveSkill(player, "CHUCK_WENGAM_HP", state)) {
      return { success: false, message: "Player does not have Chuck Wengam ability." };
    }
    if (state.turnPlayerId !== player.id || state.currentPhase !== 2) {
      return {
        success: false,
        message: "Chuck Wengam ability requires Phase 2 of your turn.",
      };
    }
    const minHp = spec?.minHpBeforeUse ?? 2;
    const hpCost = spec?.hpSacrificeCost ?? 1;
    const drawCount = spec?.drawCount ?? 2;
    if (player.isGhost || player.hp < minHp) {
      return { success: false, message: "Cannot sacrifice last HP." };
    }

    player.hp -= hpCost;
    events.push({
      type: "PLAYER_DAMAGED",
      payload: {
        victimId: player.id,
        victimName: player.name,
        currentHp: player.hp,
        damage: hpCost,
      },
      timestamp: Date.now(),
    });

    const { cards: drawn, events: drawEvents } = AtomicEffects.drawCards(
      state,
      drawCount,
      deckManager
    );
    events.push(...drawEvents);
    player.handCards.push(...drawn);
    if (drawn.length > 0) {
      events.push({
        type: "CARDS_DRAWN",
        visibleTo: [player.id],
        payload: {
          playerId: player.id,
          playerName: player.name,
          count: drawn.length,
          cards: drawn,
        },
        maskedPayload: {
          playerId: player.id,
          playerName: player.name,
          count: drawn.length,
        },
        timestamp: Date.now(),
      });
    }

    events.push({
      type: "ACTIVE_SKILL_USED",
      payload: {
        playerId: player.id,
        playerName: player.name,
        skill: skillName,
        detail: `sacrificed 1 HP to draw ${drawn.length} card(s)`,
        currentHp: player.hp,
        drawnCount: drawn.length,
      },
      timestamp: Date.now(),
    });
    SkillHooks.onTakeDamage(state, player, undefined, 1, events);
    return { success: true, events };
  }

  public static handleJoseDelgadoDraw(
    state: SimulationState,
    player: EnginePlayer,
    command: PlayerCommand,
    events: DomainEvent[],
    deckManager?: DeckManager
  ): CommandResult {
    const spec = SkillRegistry.getActiveSkillSpec("JOSE_DELGADO_DRAW");
    if (!ActiveSkills.ownsActiveSkill(player, "JOSE_DELGADO_DRAW", state)) {
      return { success: false, message: "Player does not have Jose Delgado ability." };
    }
    if (state.turnPlayerId !== player.id || state.currentPhase !== 2) {
      return {
        success: false,
        message: "Jose Delgado ability requires Phase 2 of your turn.",
      };
    }
    const maxUses = spec?.maxUsesPerTurn ?? 2;
    if (state.joseDelgadoCountThisTurn >= maxUses) {
      return {
        success: false,
        message: "Jose Delgado can only be used twice per turn.",
      };
    }

    const blueCardId =
      command.cardId ?? command.discardCardIds?.[0] ?? command.payload?.cardId;
    if (typeof blueCardId !== "string" || !blueCardId) {
      return { success: false, message: "Blue card ID required." };
    }

    const cardIdx = player.handCards.findIndex((c) => c.id === blueCardId);
    if (cardIdx === -1) return { success: false, message: "Card not in hand." };

    const card = player.handCards[cardIdx];
    if (card.border !== "blue") {
      return { success: false, message: "Must discard a blue card." };
    }

    player.handCards.splice(cardIdx, 1);
    AtomicEffects.discardCard(state, card, deckManager);
    ArenaChainManager.appendBatch(state, [
      {
        kind: "EXTRA_COST",
        card,
        actorPlayerId: player.id,
        actorPlayerName: player.name,
        originZone: "HAND",
        destinationZone: "DISCARD",
        actionLabel: "Jose Delgado (+2)",
        vfxType: "draw",
      },
    ]);
    state.joseDelgadoCountThisTurn += 1;

    SkillHooks.checkSuzyLafayette(state, player, events);

    const { cards: drawn, events: drawEvents } = AtomicEffects.drawCards(
      state,
      2,
      deckManager
    );
    events.push(...drawEvents);
    player.handCards.push(...drawn);
    if (drawn.length > 0) {
      events.push({
        type: "CARDS_DRAWN",
        visibleTo: [player.id],
        payload: {
          playerId: player.id,
          playerName: player.name,
          sourceCard: card,
          count: drawn.length,
          cards: drawn,
        },
        maskedPayload: {
          playerId: player.id,
          playerName: player.name,
          sourceCard: card,
          count: drawn.length,
        },
        timestamp: Date.now(),
      });
    }

    events.push({
      type: "ACTIVE_SKILL_USED",
      payload: {
        playerId: player.id,
        playerName: player.name,
        skill: "JOSE_DELGADO_DRAW",
        detail: `discarded ${card.name} to draw ${drawn.length} card(s)`,
        discardedCardId: card.id,
        drawnCount: drawn.length,
        usesThisTurn: state.joseDelgadoCountThisTurn,
      },
      timestamp: Date.now(),
    });
    return { success: true, events };
  }

  public static handleDocHolydayBang(
    state: SimulationState,
    player: EnginePlayer,
    command: PlayerCommand,
    events: DomainEvent[],
    deckManager?: DeckManager
  ): CommandResult {
    const spec = SkillRegistry.getActiveSkillSpec("DOC_HOLYDAY_BANG");
    if (!ActiveSkills.ownsActiveSkill(player, "DOC_HOLYDAY_BANG", state)) {
      return { success: false, message: "Player does not have Doc Holyday ability." };
    }
    if (state.turnPlayerId !== player.id || state.currentPhase !== 2) {
      return {
        success: false,
        message: "Doc Holyday ability requires Phase 2 of your turn.",
      };
    }
    const maxUses = spec?.maxUsesPerTurn ?? 1;
    if (state.docHolydayUsedThisTurn >= maxUses) {
      return {
        success: false,
        message: "Doc Holyday ability can only be used once per turn.",
      };
    }

    const discardIds = ActiveSkills.extractTwoDistinctIds(
      command.discardCardIds ?? command.payload?.discardCardIds
    );
    if (!discardIds) {
      return {
        success: false,
        message: "Exactly 2 distinct cards required for Doc Holyday.",
      };
    }

    const hasBoth = discardIds.every((id) =>
      player.handCards.some((c) => c.id === id)
    );
    if (!hasBoth) {
      return { success: false, message: "Selected discard cards not found in hand." };
    }

    const targetPlayerId = command.targetPlayerId ?? command.payload?.targetPlayerId;
    if (typeof targetPlayerId !== "string" || !targetPlayerId) {
      return { success: false, message: "Target player is required." };
    }

    const target = state.players.get(targetPlayerId);
    const previewCard: EngineCard = {
      id: `doc_holyday_${Date.now()}`,
      seq: 0,
      templateId: "base_bang",
      pack: "base",
      name: "BANG!",
      border: "brown",
      category: "action",
      rank: "A",
      suit: "clubs",
      desc: "",
    };

    const validation = TargetValidator.validate(state, previewCard, player, target, {
      requiresRange: true,
    });
    if (!validation.valid || !target) {
      return {
        success: false,
        message: validation.reason ?? "Invalid target for Doc Holyday.",
      };
    }

    const discarded = ActiveSkills.removeHandCards(player, discardIds);
    if (!discarded) {
      return { success: false, message: "Selected discard cards not found in hand." };
    }
    for (const card of discarded) {
      AtomicEffects.discardCard(state, card, deckManager);
    }
    ArenaChainManager.appendBatch(
      state,
      discarded.map((card, idx) => ({
        kind: idx === 0 ? ("PLAYED_CARD" as const) : ("EXTRA_COST" as const),
        card,
        actorPlayerId: player.id,
        actorPlayerName: player.name,
        targetPlayerId: target.id,
        targetPlayerName: target.name,
        originZone: "HAND" as const,
        destinationZone: "DISCARD" as const,
        actionLabel: idx === 0 ? `Doc Holyday BANG! -> ${target.name}` : "Doc Holyday Cost",
        vfxType: idx === 0 ? ("bullet" as const) : undefined,
        vfxTargetId: idx === 0 ? target.id : undefined,
      }))
    );

    state.docHolydayUsedThisTurn += 1;
    SkillHooks.checkSuzyLafayette(state, player, events);

    // Suitless skill avoids Apache Kid
    const sourceCard: EngineCard = {
      ...discarded[0],
      name: "BANG!",
      suit: "clubs",
    };

    const reactionRes = AtomicEffects.createReaction(
      state,
      target,
      player,
      sourceCard,
      {
        type: "BANG_DEFENSE",
        requiredCard: "MISSED",
        allowBarrel: true,
        allowJourdonnais: true,
      }
    );
    events.push(...reactionRes.events);

    if (!reactionRes.isImmune && reactionRes.reaction) {
      events.push({
        type: "DOC_HOLYDAY_BANG",
        payload: {
          playerId: player.id,
          attackerId: player.id,
          playerName: player.name,
          targetId: target.id,
          targetPlayerId: target.id,
          targetName: target.name,
          discardedCardIds: discarded.map((c) => c.id),
          requiredMissedCount: reactionRes.reaction.requiredCount,
          canUseBarrel: reactionRes.reaction.canUseBarrel,
          canUseJourdonnais: reactionRes.reaction.canUseJourdonnais,
        },
        timestamp: Date.now(),
      });
    }

    return { success: true, events };
  }

  private static extractTwoDistinctIds(raw: unknown): [string, string] | null {
    if (!Array.isArray(raw) || raw.length !== 2) return null;
    const [first, second] = raw;
    if (typeof first !== "string" || typeof second !== "string") return null;
    if (!first || !second || first === second) return null;
    return [first, second];
  }

  private static removeHandCards(
    player: EnginePlayer,
    cardIds: string[]
  ): EngineCard[] | null {
    const idSet = new Set(cardIds);
    const matched = player.handCards.filter((c) => idSet.has(c.id));
    if (matched.length !== cardIds.length) return null;
    player.handCards = player.handCards.filter((c) => !idSet.has(c.id));
    return matched;
  }
}
