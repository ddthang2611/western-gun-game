import { SanitizedGameState, SanitizedPlayerState } from "../state/fog_of_war";
import { PlayerCommand } from "../types/actions";
import { evaluateCharacterForRole, evaluateKeepValue } from "./bot_card_evaluator";
import { canUseBeerHeal, getPlayerById, hasSkill } from "./bot_state_utils";
import {
  computeHostility,
  pickBestManipulationArea,
  scoreHealTarget,
} from "./bot_target_scorer";
import { BotDecisionContext } from "./bot_types";

function norm(name: string): string {
  return (name || "").trim().toUpperCase();
}

// Point 1: Solve character selection
export function solveCharacterSelect(
  snapshot: SanitizedGameState,
  botId: string
): PlayerCommand | null {
  const pending = snapshot.pendingCharacterSelect;
  if (!pending || pending.playerId !== botId) return null;
  if (pending.selectedCharacterIds && pending.selectedCharacterIds.length >= pending.requiredCount) {
    return null;
  }

  const role = snapshot.myState?.role ?? "outlaw";
  const ranked = [...pending.candidates].sort(
    (a, b) =>
      evaluateCharacterForRole(b, role, snapshot.is3PlayerVariant) -
      evaluateCharacterForRole(a, role, snapshot.is3PlayerVariant)
  );
  const chosen = ranked.slice(0, pending.requiredCount).map((c) => c.id);

  return {
    playerId: botId,
    type: "SELECT_CHARACTERS",
    characterIds: chosen,
  };
}

// Point 2: Solve Vera Custer copy and Blood Brothers transfer
export function solveTurnStartChoice(
  ctx: BotDecisionContext
): PlayerCommand | null {
  const choice = ctx.snapshot.pendingTurnStartChoice;
  if (!choice || choice.playerId !== ctx.botId) return null;

  if (choice.type === "VERA_CUSTER_COPY") {
    const avail = choice.availableCharacters || [];
    if (avail.length === 0) return null;

    const isHard = ctx.difficulty === "hard";
    const bangCount = ctx.hand.filter((c) => norm(c.name) === "BANG!").length;
    const blueHandCount = ctx.hand.filter((c) => c.border === "blue").length;
    const lowHp = ctx.me.hp <= 2;

    let best = avail[0];
    let bestScore = -Infinity;

    for (const item of avail) {
      let s = evaluateCharacterForRole(
        item.character,
        ctx.myRole,
        ctx.snapshot.is3PlayerVariant
      );
      const name = item.character.name.toLowerCase();
      if (bangCount >= 2 && (name === "willy the kid" || name === "slab the killer")) {
        s += 32;
      }
      if (lowHp && (name === "sid ketchum" || name === "jourdonnais" || name === "tequila joe")) {
        s += 28;
      }
      if (name === "bill noface" && ctx.me.maxHp - ctx.me.hp >= 2) {
        s += 30;
      }
      if (name === "pixie pete" || name === "black jack" || name === "suzy lafayette") {
        s += 14;
      }
      if (isHard) {
        if (name === "jose delgado" && blueHandCount >= 1) s += 26;
        if (name === "elena fuente" && lowHp && ctx.hand.length >= 3) s += 30;
        if (name === "chuck wengam" && ctx.me.hp >= 4) s += 22;
        if (name === "doc holyday" && ctx.hand.length >= 4) s += 16;
      }
      if (s > bestScore) {
        bestScore = s;
        best = item;
      }
    }

    return {
      playerId: ctx.botId,
      type: "RESOLVE_TURN_START",
      characterIds: [best.character.id],
      payload: { characterId: best.character.id },
    };
  }

  if (choice.type === "BLOOD_BROTHERS") {
    const eligible = choice.eligibleTargetIds || [];
    const maxTargetHp = ctx.difficulty === "hard" && ctx.me.hp >= 4 ? 3 : 2;
    const minScore = ctx.difficulty === "hard" ? 68 : 75;
    if (ctx.me.hp >= 3 && !ctx.me.isGhost && eligible.length > 0) {
      let bestId: string | null = null;
      let bestScore = minScore;
      for (const tid of eligible) {
        const target = getPlayerById(ctx.snapshot, tid);
        if (!target || target.hp > maxTargetHp || target.hp >= target.maxHp) continue;
        const s = scoreHealTarget(target, ctx);
        if (s > bestScore) {
          bestScore = s;
          bestId = tid;
        }
      }
      if (bestId) {
        return {
          playerId: ctx.botId,
          type: "RESOLVE_TURN_START",
          targetPlayerId: bestId,
        };
      }
    }

    return {
      playerId: ctx.botId,
      type: "RESOLVE_TURN_START",
      payload: { skip: true },
    };
  }

  return null;
}

// Point 3: Solve Phase 1 draw and exchange choices
export function solvePhase1Choice(
  ctx: BotDecisionContext
): PlayerCommand | null {
  const pc = ctx.snapshot.pendingPhase1Choice;
  if (!pc || pc.playerId !== ctx.botId) return null;

  if (pc.mode === "PEYOTE_GUESS") {
    return {
      playerId: ctx.botId,
      type: "RESOLVE_PHASE_1",
      payload: { choice: ctx.preferredPeyoteColor },
    };
  }

  if (pc.mode === "KIT_CARLSON_PICK") {
    const preview = pc.previewCards || [];
    const needed = Math.min(pc.neededCount ?? 2, preview.length);
    const scored = preview.map((card) => {
      let keep = evaluateKeepValue(card, ctx);
      if (card.suit === "hearts") {
        keep += 4;
      }
      return { card, keep };
    });
    scored.sort((a, b) => b.keep - a.keep);
    const pickedIds = scored.slice(0, needed).map((s) => s.card.id);
    return {
      playerId: ctx.botId,
      type: "RESOLVE_PHASE_1",
      payload: { cardIds: pickedIds },
    };
  }

  if (pc.mode === "RANCH_EXCHANGE") {
    if (ctx.difficulty === "hard") {
      const lowHp = ctx.me.hp <= 2;
      const tau = lowHp ? 44 : 50;
      const isCalamity = hasSkill(ctx.me, "Calamity Janet", ctx.snapshot);
      const canBeer = canUseBeerHeal(ctx.snapshot);
      const defCards = ctx.hand.filter((c) => {
        const n = norm(c.name);
        return (
          n === "MISSED!" ||
          n === "DODGE" ||
          (n === "BEER" && canBeer) ||
          (isCalamity && n === "BANG!")
        );
      });
      const soleDefenseId = lowHp && defCards.length === 1 ? defCards[0].id : null;
      const toSwap = ctx.hand
        .filter((c) => c.id !== soleDefenseId && evaluateKeepValue(c, ctx) < tau)
        .map((c) => c.id);

      if (toSwap.length === 0) {
        return {
          playerId: ctx.botId,
          type: "RESOLVE_PHASE_1",
          payload: { skip: true },
        };
      }
      return {
        playerId: ctx.botId,
        type: "RESOLVE_PHASE_1",
        discardCardIds: toSwap,
      };
    }

    const toSwap = ctx.hand
      .filter((c) => evaluateKeepValue(c, ctx) < 42)
      .map((c) => c.id);
    if (toSwap.length === 0) {
      return {
        playerId: ctx.botId,
        type: "RESOLVE_PHASE_1",
        payload: { skip: true },
      };
    }
    return {
      playerId: ctx.botId,
      type: "RESOLVE_PHASE_1",
      discardCardIds: toSwap,
    };
  }

  if (pc.mode === "CHOOSE_DRAW_OPTION") {
    const opts = pc.options || [];

    if (opts.includes("PIXIE_PETE")) {
      return {
        playerId: ctx.botId,
        type: "RESOLVE_PHASE_1",
        payload: { choice: "PIXIE_PETE" },
      };
    }

    if (opts.includes("BILL_NOFACE")) {
      const wounds = Math.max(0, ctx.me.maxHp - ctx.me.hp);
      if (1 + wounds >= 2) {
        return {
          playerId: ctx.botId,
          type: "RESOLVE_PHASE_1",
          payload: { choice: "BILL_NOFACE" },
        };
      }
    }

    if (opts.includes("SKIP_DRAW_HEAL") && ctx.me.hp <= 2 && ctx.hand.length >= 2) {
      return {
        playerId: ctx.botId,
        type: "RESOLVE_PHASE_1",
        payload: { choice: "SKIP_DRAW_HEAL" },
      };
    }

    if (opts.includes("PAT_BRENNAN_STEAL") || opts.includes("PAT_BRENNAN")) {
      let bestTargetId: string | null = null;
      let bestArea: "EQUIPMENT" | "GREEN" | "JUDGEMENT" | null = null;
      let bestCardId: string | null = null;
      let bestScore = 84;

      for (const p of ctx.alivePlayers) {
        if (p.isGhost) continue;
        const sel = pickBestManipulationArea(p, true, ctx, { allowHand: false });
        if (sel && sel.targetArea !== "HAND" && sel.targetCardId && sel.utility > bestScore) {
          bestScore = sel.utility;
          bestTargetId = p.id;
          bestArea = sel.targetArea;
          bestCardId = sel.targetCardId;
        }
      }

      if (bestTargetId && bestArea && bestCardId) {
        const optionName = opts.includes("PAT_BRENNAN_STEAL")
          ? "PAT_BRENNAN_STEAL"
          : "PAT_BRENNAN";
        return {
          playerId: ctx.botId,
          type: "RESOLVE_PHASE_1",
          targetPlayerId: bestTargetId,
          targetArea: bestArea,
          targetCardId: bestCardId,
          payload: { choice: optionName },
        };
      }
    }

    if (opts.includes("PEDRO_DISCARD_AND_DECK") && ctx.snapshot.topDiscardCard) {
      const topVal = evaluateKeepValue(ctx.snapshot.topDiscardCard, ctx);
      if (topVal > 52) {
        return {
          playerId: ctx.botId,
          type: "RESOLVE_PHASE_1",
          payload: { choice: "PEDRO_DISCARD_AND_DECK" },
        };
      }
    }

    if (opts.includes("JESSE_STEAL_AND_DECK")) {
      let bestEnemy: SanitizedPlayerState | null = null;
      let bestEnemyScore = 20;
      for (const p of ctx.alivePlayers) {
        if (p.id === ctx.botId || p.isGhost || p.handCount <= 0) continue;
        const h = computeHostility(p, ctx);
        const score = h + (p.handCount <= 2 ? 15 : 0);
        if (score > bestEnemyScore) {
          bestEnemyScore = score;
          bestEnemy = p;
        }
      }
      if (bestEnemy) {
        return {
          playerId: ctx.botId,
          type: "RESOLVE_PHASE_1",
          targetPlayerId: bestEnemy.id,
          payload: { choice: "JESSE_STEAL_AND_DECK" },
        };
      }
    }

    if (opts.includes("KIT_CARLSON")) {
      return {
        playerId: ctx.botId,
        type: "RESOLVE_PHASE_1",
        payload: { choice: "KIT_CARLSON" },
      };
    }

    const normal = opts.find((o) => o === "NORMAL_DRAW" || o === "NORMAL_DECK") ?? opts[0];
    return {
      playerId: ctx.botId,
      type: "RESOLVE_PHASE_1",
      payload: { choice: normal },
    };
  }

  return null;
}
