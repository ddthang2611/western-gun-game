import { CardRegistry } from "../engine/rules/cards/card_registry";
import { EventRuleRegistry } from "../engine/rules/events/event_rule_registry";
import { PlayerCommand } from "../engine/types/actions";
import { EngineCard } from "../engine/types/cards";
import { SanitizedGameState, SanitizedPlayerState } from "../engine/core/state/fog_of_war";
import { SeenCardStats } from "./bot_belief_tracker";
import { BotDecisionContext } from "./bot_types";
import {
  canUseBeerHeal,
  getEffectiveSuit,
  getEquippedBlueCards,
  getLivingContenders,
  getPlayerById,
  isHandBangCard,
} from "./bot_state_utils";
import {
  evaluateCharacterForRole,
  evaluateKeepValue,
} from "./bot_card_evaluator";
import {
  computeHostility,
  pickBestManipulationArea,
  scoreHealTarget,
} from "./bot_target_scorer";

const PEYOTE_PROBE_SPADE: EngineCard = {
  id: "__peyote_probe_spade",
  seq: 0,
  templateId: "__peyote_probe_spade",
  pack: "base",
  name: "PROBE",
  border: "brown",
  category: "brown",
  rank: "A",
  suit: "spades",
  desc: "",
};

const PEYOTE_PROBE_HEART: EngineCard = {
  ...PEYOTE_PROBE_SPADE,
  id: "__peyote_probe_heart",
  templateId: "__peyote_probe_heart",
  suit: "hearts",
};

function marginalHpUtility(hpAfterLoss: number): number {
  if (hpAfterLoss <= 1) return 118;
  if (hpAfterLoss <= 2) return 82;
  if (hpAfterLoss <= 3) return 40;
  return 22;
}

function hasEnemyWithKeyEquip(ctx: BotDecisionContext): boolean {
  for (const p of ctx.alivePlayers) {
    if (p.id === ctx.botId || p.isDead) continue;
    if (computeHostility(p, ctx) < 25) continue;
    const blueCards = getEquippedBlueCards(p);
    if (
      blueCards.some((c) => {
        const n = c.name.trim().toUpperCase();
        return (
          n === "BARREL" ||
          n === "MUSTANG" ||
          n === "HIDEOUT" ||
          n === "VOLCANIC"
        );
      })
    ) {
      return true;
    }
    if (
      (p.greenCards || []).some(
        (g) => !g.isDelay && CardRegistry.isGreenDefenseCard(g.card)
      )
    ) {
      return true;
    }
  }
  return false;
}

const PAT_STEAL_CHARACTERS = new Set(["pat brennan", "vera custer"]);

// Final duel between repeat stealers
function isPatStealDuel(ctx: BotDecisionContext): boolean {
  const living = getLivingContenders(ctx.snapshot);
  return (
    living.length === 2 &&
    living.every((p) =>
      (p.characters || []).some((c) => PAT_STEAL_CHARACTERS.has(c.name.toLowerCase()))
    )
  );
}

function computeBestBoardSteal(ctx: BotDecisionContext): number {
  let best = -Infinity;
  for (const p of ctx.alivePlayers) {
    if (p.id === ctx.botId || p.isGhost) continue;
    const sel = pickBestManipulationArea(p, true, ctx, {
      allowHand: false,
      selfPlacedJailCardIds: ctx.selfPlacedJailCardIds,
    });
    if (sel && sel.targetArea !== "HAND" && sel.targetCardId && sel.utility > best) {
      best = sel.utility;
    }
  }
  return best;
}

// Solve character selection
export function solveCharacterSelect(
  snapshot: SanitizedGameState,
  botId: string
): PlayerCommand | null {
  const pending = snapshot.pendingCharacterSelect;
  if (!pending || pending.playerId !== botId) return null;
  if (
    pending.selectedCharacterIds &&
    pending.selectedCharacterIds.length >= pending.requiredCount
  ) {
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

// Solve Vera Custer copy and Blood Brothers transfer
export function solveTurnStartChoice(
  ctx: BotDecisionContext
): PlayerCommand | null {
  const choice = ctx.snapshot.pendingTurnStartChoice;
  if (!choice || choice.playerId !== ctx.botId) return null;

  if (choice.type === "VERA_CUSTER_COPY") {
    const avail = choice.availableCharacters || [];
    if (avail.length === 0) return null;

    const bangCount = ctx.hand.filter((c) =>
      isHandBangCard(c, ctx.me, ctx.snapshot)
    ).length;
    const wounds = Math.max(0, ctx.me.maxHp - ctx.me.hp);
    const lowHp = ctx.me.hp <= 2;
    const isHard = ctx.difficulty === "hard";
    const enemyHasKeyEquip = isHard ? hasEnemyWithKeyEquip(ctx) : false;
    const bestBoardSteal = isHard ? computeBestBoardSteal(ctx) : -Infinity;

    let best = avail[0];
    let bestScore = -Infinity;

    for (const item of avail) {
      let s = evaluateCharacterForRole(
        item.character,
        ctx.myRole,
        ctx.snapshot.is3PlayerVariant
      );
      const name = item.character.name.toLowerCase();

      if (isHard) {
        if (name === "willy the kid" && bangCount >= 2) s += 35;
        if (name === "belle star" && enemyHasKeyEquip) s += 32;
        if (name === "slab the killer" && bangCount >= 1) s += 30;
        if (name === "bill noface" && wounds >= 2) s += 30;
        if (
          (name === "sid ketchum" ||
            name === "jourdonnais" ||
            name === "tequila joe") &&
          lowHp
        ) {
          s += 28;
        }
        if (name === "pat brennan" && bestBoardSteal >= 84) s += 22;
        if (
          name === "pixie pete" ||
          name === "black jack" ||
          name === "suzy lafayette"
        ) {
          s += 14;
        }
      } else {
        if (
          bangCount >= 2 &&
          (name === "willy the kid" || name === "slab the killer")
        ) {
          s += 32;
        }
        if (
          lowHp &&
          (name === "sid ketchum" ||
            name === "jourdonnais" ||
            name === "tequila joe")
        ) {
          s += 28;
        }
        if (name === "bill noface" && wounds >= 2) {
          s += 30;
        }
        if (
          name === "pixie pete" ||
          name === "black jack" ||
          name === "suzy lafayette"
        ) {
          s += 14;
        }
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

    if (ctx.difficulty === "hard") {
      const sheriff = getPlayerById(ctx.snapshot, ctx.snapshot.sheriffId);
      const canDonate =
        !ctx.me.isGhost &&
        (ctx.me.hp >= 3 ||
          (ctx.myRole === "deputy" &&
            ctx.me.hp === 2 &&
            Boolean(sheriff && !sheriff.isDead && sheriff.hp <= 1)));

      if (canDonate && eligible.length > 0) {
        const selfLoss = marginalHpUtility(ctx.me.hp - 1);
        let bestId: string | null = null;
        let bestScore = -Infinity;

        for (const tid of eligible) {
          const target = getPlayerById(ctx.snapshot, tid);
          if (!target || target.isDead || target.isGhost || target.hp >= target.maxHp) {
            continue;
          }
          const s = scoreHealTarget(target, ctx);
          if (s > bestScore) {
            bestScore = s;
            bestId = tid;
          }
        }

        if (bestId && bestScore - selfLoss > 15) {
          return {
            playerId: ctx.botId,
            type: "RESOLVE_TURN_START",
            targetPlayerId: bestId,
          };
        }
      }
    } else if (ctx.me.hp >= 3 && !ctx.me.isGhost && eligible.length > 0) {
      let bestId: string | null = null;
      let bestScore = 75;
      for (const tid of eligible) {
        const target = getPlayerById(ctx.snapshot, tid);
        if (!target || target.hp > 2) continue;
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

// Solve Phase 1 draw and exchange choices
export function solvePhase1Choice(
  ctx: BotDecisionContext,
  seenStats?: SeenCardStats
): PlayerCommand | null {
  const pc = ctx.snapshot.pendingPhase1Choice;
  if (!pc || pc.playerId !== ctx.botId) return null;

  if (pc.mode === "PEYOTE_GUESS") {
    const suitA = EventRuleRegistry.getEffectiveSuit(
      ctx.snapshot,
      PEYOTE_PROBE_SPADE
    );
    const suitB = EventRuleRegistry.getEffectiveSuit(
      ctx.snapshot,
      PEYOTE_PROBE_HEART
    );

    let choice: "RED" | "BLACK" = ctx.preferredPeyoteColor;
    if (
      (suitA === "hearts" || suitA === "diamonds") &&
      (suitB === "hearts" || suitB === "diamonds")
    ) {
      choice = "RED";
    } else if (
      (suitA === "spades" || suitA === "clubs") &&
      (suitB === "spades" || suitB === "clubs")
    ) {
      choice = "BLACK";
    } else if (ctx.difficulty === "hard" && seenStats) {
      const hasDodgeCity =
        Array.isArray(ctx.snapshot.expansions) &&
        ctx.snapshot.expansions.includes("dodge_city");
      const halfDeck = (hasDodgeCity ? 120 : 80) / 2;
      const remRed = halfDeck - seenStats.seenRedCount;
      const remBlack = halfDeck - seenStats.seenBlackCount;
      choice = remRed >= remBlack ? "RED" : "BLACK";
    }

    return {
      playerId: ctx.botId,
      type: "RESOLVE_PHASE_1",
      payload: { choice },
    };
  }

  if (pc.mode === "KIT_CARLSON_PICK") {
    const preview = pc.previewCards || [];
    const needed = Math.min(pc.neededCount ?? 2, preview.length);
    const scored = preview.map((card) => {
      let keep = evaluateKeepValue(card, ctx);
      if (getEffectiveSuit(card, ctx.snapshot) === "hearts") {
        // Keep Hearts from deck top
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
    let toSwap: string[];
    if (ctx.difficulty === "hard") {
      const threshold = ctx.me.hp >= 3 ? 50 : 44;
      const beerAllowed = canUseBeerHeal(ctx.snapshot);
      const defenseCards = ctx.hand.filter((c) => {
        const n = c.name.trim().toUpperCase();
        return n === "MISSED!" || n === "DODGE" || (beerAllowed && n === "BEER");
      });

      let protectedDefenseId: string | null = null;
      if (ctx.me.hp <= 2 && defenseCards.length > 0) {
        const sortedDef = [...defenseCards].sort(
          (a, b) => evaluateKeepValue(b, ctx) - evaluateKeepValue(a, ctx)
        );
        const nonDefOrExtraSelected = defenseCards.filter(
          (c) => evaluateKeepValue(c, ctx) >= threshold
        );
        if (defenseCards.length === 1 || nonDefOrExtraSelected.length === 0) {
          protectedDefenseId = sortedDef[0].id;
        }
      }

      toSwap = ctx.hand
        .filter(
          (c) => c.id !== protectedDefenseId && evaluateKeepValue(c, ctx) < threshold
        )
        .map((c) => c.id);
    } else {
      toSwap = ctx.hand
        .filter((c) => evaluateKeepValue(c, ctx) < 42)
        .map((c) => c.id);
    }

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

    if (
      opts.includes("SKIP_DRAW_HEAL") &&
      ctx.me.hp <= 2 &&
      ctx.hand.length >= 2
    ) {
      return {
        playerId: ctx.botId,
        type: "RESOLVE_PHASE_1",
        payload: { choice: "SKIP_DRAW_HEAL" },
      };
    }

    const canPatSteal = opts.includes("PAT_BRENNAN_STEAL") || opts.includes("PAT_BRENNAN");
    if (canPatSteal && !isPatStealDuel(ctx)) {
      let bestTargetId: string | null = null;
      let bestArea: "EQUIPMENT" | "GREEN" | "JUDGEMENT" | null = null;
      let bestCardId: string | null = null;
      let bestScore = 84;

      for (const p of ctx.alivePlayers) {
        if (p.isGhost) continue;
        const sel = pickBestManipulationArea(p, true, ctx, {
          allowHand: false,
          selfPlacedJailCardIds: ctx.selfPlacedJailCardIds,
        });
        if (
          sel &&
          sel.targetArea !== "HAND" &&
          sel.targetCardId &&
          sel.utility > bestScore
        ) {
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

    const normal =
      opts.find((o) => o === "NORMAL_DRAW" || o === "NORMAL_DECK") ?? opts[0];
    return {
      playerId: ctx.botId,
      type: "RESOLVE_PHASE_1",
      payload: { choice: normal },
    };
  }

  return null;
}
