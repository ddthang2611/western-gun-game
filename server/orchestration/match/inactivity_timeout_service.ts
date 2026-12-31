import { GameEngine } from "../../engine/game_engine";
import { DomainEvent, PlayerCommand } from "../../engine/types/actions";
import { InteractManager } from "../../engine/rules/interact/interact_manager";
import { SkillHooks } from "../../engine/rules/interact/skill_hooks";
import { VultureSamDualScavenge } from "../../engine/rules/interact/special/vulture_sam_dual_scavenge";
import { getAllEquippedCards, pickFirstTargetCard } from "../../engine/core/utils/inventory";

export class InactivityTimeoutService {
  // Resolve idle prompt or turn safely
  public static executeFallbackStep(engine: GameEngine): {
    mutated: boolean;
    events: DomainEvent[];
  } {
    const simState = engine.getState();
    const collectedEvents: DomainEvent[] = [];
    let mutated = false;

    if (simState.matchPhase === "CHARACTER_SELECT") {
      const pendingEntries = Array.from(simState.pendingCharacterSelect.values());
      for (const entry of pendingEntries) {
        if (entry.selectedCharacterIds?.length) continue;
        const autoIds = entry.candidates
          .slice(0, entry.requiredCount)
          .map((c) => c.id);
        const res = engine.handleCommand({
          playerId: entry.playerId,
          type: "SELECT_CHARACTERS",
          characterIds: autoIds,
        });
        if (res.success) {
          mutated = true;
          if (res.events?.length) collectedEvents.push(...res.events);
        }
      }
      return { mutated, events: collectedEvents };
    }

    InteractManager.pruneStaleReactions(simState);

    if (simState.activeChain.length > 0) {
      const head = simState.activeChain[0];
      if (head?.type === "BRAWL_CARD_PICK") {
        const target = simState.players.get(head.currentTargetId);
        const pick = target ? pickFirstTargetCard(target) : null;
        if (target && pick) {
          const res = engine.handleCommand({
            playerId: head.actorPlayerId,
            type: "SELECT_STOLEN_CARD",
            targetPlayerId: target.id,
            targetArea: pick.targetArea,
            targetCardId: pick.targetCardId,
          });
          if (res.success) {
            mutated = true;
            if (res.events?.length) collectedEvents.push(...res.events);
          }
        }
      } else if (head?.type === "LUCKY_DUKE_PICK") {
        const preferred =
          head.drawnCards.find((c) =>
            SkillHooks.isDrawCheckSuccess(head.reason, c, simState)
          ) || head.drawnCards[0];
        if (preferred) {
          const res = engine.handleCommand({
            playerId: head.playerId,
            type: "SELECT_STOLEN_CARD",
            cardId: preferred.id,
          });
          if (res.success) {
            mutated = true;
            if (res.events?.length) collectedEvents.push(...res.events);
          }
        }
      } else if (head?.type === "EL_GRINGO_PICK") {
        const res = engine.handleCommand({
          playerId: head.victimId,
          type: "SELECT_STOLEN_CARD",
          targetPlayerId: head.attackerId,
          targetArea: "HAND",
        });
        if (res.success) {
          mutated = true;
          if (res.events?.length) collectedEvents.push(...res.events);
        }
      } else if (head?.type === "VULTURE_SAM_DUAL_SCAVENGE") {
        const fallbackCmd = VultureSamDualScavenge.buildTimeoutCommand(head);
        if (fallbackCmd) {
          const res = engine.handleCommand(fallbackCmd);
          if (res.success) {
            mutated = true;
            if (res.events?.length) collectedEvents.push(...res.events);
          }
        }
      } else if (head && "storePool" in head) {
        const pickerId = head.draftOrder?.[head.currentPickerIndex];
        const cardId = head.storePool?.[0]?.id;
        if (pickerId && cardId) {
          const res = engine.handleCommand({
            playerId: pickerId,
            type: "SELECT_STOLEN_CARD",
            cardId,
          });
          if (res.success) {
            mutated = true;
            if (res.events?.length) collectedEvents.push(...res.events);
          }
        }
      }
      return { mutated, events: collectedEvents };
    }

    if (simState.pendingReactions.length > 0) {
      const head = simState.pendingReactions[0];
      let cmd: PlayerCommand;
      if (head.type === "EVENT_DALTONS_DISCARD") {
        const target = simState.players.get(head.targetPlayerId);
        const firstBlueId =
          (target ? getAllEquippedCards(target)[0]?.id : undefined) ??
          target?.judgements.find((j) => j.card.border === "blue")?.card.id;
        cmd = {
          playerId: head.targetPlayerId,
          type: "RESOLVE_REACTION",
          targetCardId: firstBlueId,
          payload: { cardId: firstBlueId },
        };
      } else {
        cmd = {
          playerId: head.targetPlayerId,
          type: "RESOLVE_REACTION",
          payload: { action: "TAKE_DAMAGE" },
        };
      }
      const res = engine.handleCommand(cmd);
      if (res.success) {
        mutated = true;
        if (res.events?.length) collectedEvents.push(...res.events);
      }
      return { mutated, events: collectedEvents };
    }

    if (simState.pendingTurnStartChoice) {
      const choice = simState.pendingTurnStartChoice;
      if (choice.type === "VERA_CUSTER_COPY") {
        const firstCharId = choice.availableCharacters?.[0]?.character.id;
        if (firstCharId) {
          const res = engine.handleCommand({
            playerId: choice.playerId,
            type: "RESOLVE_TURN_START",
            characterIds: [firstCharId],
          });
          if (res.success) {
            mutated = true;
            if (res.events?.length) collectedEvents.push(...res.events);
          }
        }
      } else {
        const res = engine.handleCommand({
          playerId: choice.playerId,
          type: "RESOLVE_TURN_START",
          payload: { skip: true },
        });
        if (res.success) {
          mutated = true;
          if (res.events?.length) collectedEvents.push(...res.events);
        }
      }
      return { mutated, events: collectedEvents };
    }

    if (simState.pendingPhase1Choice) {
      const p1 = simState.pendingPhase1Choice;
      let cmd: PlayerCommand | null = null;
      if (p1.mode === "KIT_CARLSON_PICK") {
        const keepCount = Math.min(
          Number(p1.neededCount || 2),
          (p1.previewCards || []).length
        );
        const cardIds = (p1.previewCards || [])
          .slice(0, keepCount)
          .map((c) => c.id);
        cmd = {
          playerId: p1.playerId,
          type: "RESOLVE_PHASE_1",
          payload: { cardIds },
        };
      } else if (p1.mode === "CHOOSE_DRAW_OPTION") {
        const preferred =
          p1.options.find(
            (o) =>
              o === "NORMAL_DECK" ||
              o === "NORMAL_DRAW" ||
              o === "BILL_NOFACE" ||
              o === "PIXIE_PETE" ||
              o === "KIT_CARLSON" ||
              o === "SKIP_DRAW_HEAL" ||
              o === "PEDRO_DISCARD_AND_DECK"
          ) || p1.options[0];
        cmd = {
          playerId: p1.playerId,
          type: "RESOLVE_PHASE_1",
          payload: { choice: preferred },
        };
      } else if (p1.mode === "PEYOTE_GUESS") {
        cmd = {
          playerId: p1.playerId,
          type: "RESOLVE_PHASE_1",
          payload: { choice: "RED" },
        };
      } else if (p1.mode === "RANCH_EXCHANGE") {
        cmd = {
          playerId: p1.playerId,
          type: "RESOLVE_PHASE_1",
          payload: { skip: true },
        };
      }
      if (cmd) {
        const res = engine.handleCommand(cmd);
        if (res.success) {
          mutated = true;
          if (res.events?.length) collectedEvents.push(...res.events);
        }
      }
      return { mutated, events: collectedEvents };
    }

    const turnPlayer = simState.players.get(simState.turnPlayerId);
    if (turnPlayer && !turnPlayer.isDead) {
      if (turnPlayer.forcedPlayCardId) {
        turnPlayer.forcedPlayCardId = null;
      }
      const handLimit = SkillHooks.getPhase3HandLimit(turnPlayer, simState);
      const excess = Math.max(0, turnPlayer.handCards.length - handLimit);
      const discardIds =
        !turnPlayer.isGhost && excess > 0
          ? turnPlayer.handCards.slice(0, excess).map((c) => c.id)
          : undefined;
      const res = engine.handleCommand({
        playerId: turnPlayer.id,
        type: "END_TURN",
        discardCardIds: discardIds,
      });
      if (res.success) {
        mutated = true;
        if (res.events?.length) collectedEvents.push(...res.events);
      }
    }

    return { mutated, events: collectedEvents };
  }
}
