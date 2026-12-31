import { CardRegistry } from "../engine/rules/cards/card_registry";
import { SkillRegistry } from "../engine/rules/cards/skill_registry";
import { PlayerCommand } from "../engine/types/actions";
import { EngineCard } from "../engine/types/cards";
import type { PendingReaction } from "../engine/types/interactions";
import { SanitizedPlayerState } from "../engine/core/state/fog_of_war";
import { BotDecisionContext } from "./bot_types";
import { computeHandDefenseProb } from "./bot_combat_math";
import {
  canUseBeerHeal,
  getAllInPlayCards,
  getEquippedBlueCards,
  getPlayerById,
  hasSkill,
  isEquipmentEffective,
  isHandBangCard,
  isHandMissedCard,
} from "./bot_state_utils";
import {
  evaluateInPlayCardValue,
  evaluateKeepValue,
} from "./bot_card_evaluator";
import {
  computeHostility,
  pickBestManipulationArea,
  resolveManipulationStance,
} from "./bot_target_scorer";

const CRITICAL_RESCUE_CARDS = new Set(["BEER", "WHISKY", "MISSED!", "DODGE"]);

// Solve active chain picks
export function solveActiveChain(
  ctx: BotDecisionContext
): PlayerCommand | null {
  const { snapshot, botId } = ctx;

  if (snapshot.pendingLuckyDukePick?.playerId === botId) {
    const drawn = snapshot.pendingLuckyDukePick.drawnCards || [];
    if (drawn.length === 0) return null;
    const passing = drawn.filter((c) => c.matches);
    const pool = passing.length > 0 ? passing : drawn;
    // Drop lowest keep value
    const chosen = [...pool].sort(
      (a, b) => evaluateKeepValue(a, ctx) - evaluateKeepValue(b, ctx)
    )[0];
    return {
      playerId: botId,
      type: "SELECT_STOLEN_CARD",
      cardId: chosen.id,
    };
  }

  if (snapshot.pendingElGringoPick?.victimId === botId) {
    return {
      playerId: botId,
      type: "SELECT_STOLEN_CARD",
    };
  }

  if (snapshot.pendingVultureSamSplit?.currentPickerId === botId) {
    const split = snapshot.pendingVultureSamSplit;
    const myIdx = split.pickerOrder.indexOf(botId);
    const nextPickerId =
      split.pickerOrder.length > 1 && myIdx !== -1
        ? split.pickerOrder[(myIdx + 1) % split.pickerOrder.length]
        : undefined;
    const nextPicker = nextPickerId ? getPlayerById(snapshot, nextPickerId) : undefined;
    const nextIsEnemy = Boolean(nextPicker && computeHostility(nextPicker, ctx) > 25);

    let bestEntry = split.tableCards[0];
    let bestScore = -Infinity;
    for (const entry of split.tableCards) {
      let score = evaluateKeepValue(entry.card, ctx);
      if (nextIsEnemy && nextPicker) {
        score += estimateDenyBonus(entry.card, nextPicker) * 0.35;
      }
      if (score > bestScore) {
        bestScore = score;
        bestEntry = entry;
      }
    }

    if (bestEntry && (split.handCount === 0 || bestScore >= 42)) {
      return {
        playerId: botId,
        type: "SELECT_STOLEN_CARD",
        targetPlayerId: split.victimId,
        targetArea: bestEntry.area,
        targetCardId: bestEntry.card.id,
      };
    }

    if (split.handCount > 0) {
      return {
        playerId: botId,
        type: "SELECT_STOLEN_CARD",
        targetPlayerId: split.victimId,
        targetArea: "HAND",
      };
    }

    if (bestEntry) {
      return {
        playerId: botId,
        type: "SELECT_STOLEN_CARD",
        targetPlayerId: split.victimId,
        targetArea: bestEntry.area,
        targetCardId: bestEntry.card.id,
      };
    }
    return null;
  }

  if (snapshot.pendingBrawlPick?.actorPlayerId === botId) {
    const targetId = snapshot.pendingBrawlPick.currentTargetId;
    const target = getPlayerById(snapshot, targetId);
    if (!target) return null;

    const sel = pickBestManipulationArea(target, false, ctx, {
      allowHand: true,
      sourceCard: snapshot.pendingBrawlPick.sourceCard,
      selfPlacedJailCardIds: ctx.selfPlacedJailCardIds,
    });
    if (sel) {
      return {
        playerId: botId,
        type: "SELECT_STOLEN_CARD",
        targetPlayerId: target.id,
        targetArea: sel.targetArea,
        targetCardId: sel.targetCardId,
      };
    }

    if (target.handCount > 0) {
      return {
        playerId: botId,
        type: "SELECT_STOLEN_CARD",
        targetPlayerId: target.id,
        targetArea: "HAND",
      };
    }
    const firstInPlay = getAllInPlayCards(target)[0];
    if (firstInPlay) {
      return {
        playerId: botId,
        type: "SELECT_STOLEN_CARD",
        targetPlayerId: target.id,
        targetArea: firstInPlay.area,
        targetCardId: firstInPlay.card.id,
      };
    }
    return null;
  }

  if (snapshot.generalStore?.currentPickerId === botId) {
    const gs = snapshot.generalStore;
    if (gs.pool.length === 0) return null;

    if (ctx.difficulty === "hard") {
      const immediateNextId = gs.draftOrder[gs.currentPickerIndex + 1];
      const immediateNext =
        immediateNextId && immediateNextId !== botId
          ? getPlayerById(snapshot, immediateNextId)
          : undefined;
      const deferRescueForAlly = Boolean(
        immediateNext &&
          !immediateNext.isDead &&
          ctx.me.hp > 1 &&
          immediateNext.hp <= 2 &&
          resolveManipulationStance(immediateNext, ctx) === "ALLY_RESCUE"
      );

      let bestCard = gs.pool[0];
      let bestScore = -Infinity;

      for (const card of gs.pool) {
        let score = evaluateKeepValue(card, ctx);

        for (let step = 1; step <= 3; step++) {
          const upcomingId = gs.draftOrder[gs.currentPickerIndex + step];
          if (!upcomingId || upcomingId === botId) continue;
          const seat = getPlayerById(snapshot, upcomingId);
          if (!seat || seat.isDead) continue;
          const h = computeHostility(seat, ctx);
          if (h > 0) {
            score +=
              estimateDenyBonus(card, seat) *
              (0.35 / step) *
              Math.max(0, Math.min(1, h / 100));
          }
        }

        if (
          deferRescueForAlly &&
          immediateNext &&
          CRITICAL_RESCUE_CARDS.has(card.name.trim().toUpperCase())
        ) {
          score -= immediateNext.hp <= 1 ? 55 : 40;
        }

        if (score > bestScore) {
          bestScore = score;
          bestCard = card;
        }
      }

      return {
        playerId: botId,
        type: "SELECT_STOLEN_CARD",
        cardId: bestCard.id,
      };
    }

    const nextPickerId = gs.draftOrder[gs.currentPickerIndex + 1];
    const nextPicker = getPlayerById(snapshot, nextPickerId);
    const nextIsEnemy = Boolean(nextPicker && computeHostility(nextPicker, ctx) > 25);

    let bestCard = gs.pool[0];
    let bestScore = -Infinity;
    for (const card of gs.pool) {
      let score = evaluateKeepValue(card, ctx);
      if (nextIsEnemy && nextPicker) {
        score += estimateDenyBonus(card, nextPicker) * 0.35;
      }
      if (score > bestScore) {
        bestScore = score;
        bestCard = card;
      }
    }

    return {
      playerId: botId,
      type: "SELECT_STOLEN_CARD",
      cardId: bestCard.id,
    };
  }

  return null;
}

// Solve pending defensive or rescue reactions
export function solveReaction(
  ctx: BotDecisionContext
): PlayerCommand | null {
  const reaction = ctx.snapshot.myPendingReaction;
  if (!reaction || reaction.targetPlayerId !== ctx.botId) return null;

  const { snapshot, me, hand, botId } = ctx;

  if (reaction.type === "NEAR_DEATH_RESCUE") {
    return solveNearDeathRescue(ctx, reaction);
  }

  if (reaction.type === "EVENT_DALTONS_DISCARD") {
    const blues = getEquippedBlueCards(me);
    const judgements = (me.judgements || []).map((j) => j.card);
    const candidates = [...blues, ...judgements];
    if (candidates.length === 0) {
      return { playerId: botId, type: "RESOLVE_REACTION", payload: { action: "TAKE_DAMAGE" } };
    }
    const worst = [...candidates].sort((a, b) => {
      const nameA = a.name.toUpperCase();
      const nameB = b.name.toUpperCase();
      if (nameA === "DYNAMITE" || nameA === "JAIL") return -1;
      if (nameB === "DYNAMITE" || nameB === "JAIL") return 1;
      return evaluateKeepValue(a, ctx) - evaluateKeepValue(b, ctx);
    })[0];
    return {
      playerId: botId,
      type: "RESOLVE_REACTION",
      targetCardId: worst.id,
      cardId: worst.id,
    };
  }

  const turnPlayer = getPlayerById(snapshot, snapshot.turnPlayerId);
  const attacker = getPlayerById(snapshot, reaction.sourcePlayerId);
  const equipEffective = isEquipmentEffective(me, turnPlayer ?? attacker, snapshot);

  if (reaction.type !== "EVENT_RUSSIAN_ROULETTE") {
    if (reaction.canUseBarrel && !reaction.barrelChecked && equipEffective && me.equipments?.barrel) {
      return {
        playerId: botId,
        type: "RESOLVE_REACTION",
        payload: { action: "BARREL_CHECK", checkSource: "BARREL" },
      };
    }
    if (
      reaction.canUseJourdonnais &&
      !reaction.jourdonnaisChecked &&
      hasSkill(me, "Jourdonnais", snapshot)
    ) {
      return {
        playerId: botId,
        type: "RESOLVE_REACTION",
        payload: { action: "BARREL_CHECK", checkSource: "JOURDONNAIS" },
      };
    }
  }

  if (reaction.type === "EVENT_RUSSIAN_ROULETTE") {
    const missed = hand.find((c) => c.name.toUpperCase() === "MISSED!");
    if (missed) {
      return { playerId: botId, type: "RESOLVE_REACTION", cardId: missed.id };
    }
    return { playerId: botId, type: "RESOLVE_REACTION", payload: { action: "TAKE_DAMAGE" } };
  }

  if (reaction.type === "DUEL_RESPONSE") {
    const bangs = hand
      .filter((c) => isHandBangCard(c, me, snapshot))
      .sort((a, b) => evaluateKeepValue(a, ctx) - evaluateKeepValue(b, ctx));
    if (bangs.length === 0) {
      return { playerId: botId, type: "RESOLVE_REACTION", payload: { action: "TAKE_DAMAGE" } };
    }

    const isLethal = !me.isGhost && me.hp <= 1;
    let shouldFight = false;

    if (ctx.difficulty === "hard") {
      if (isLethal || me.isGhost) {
        shouldFight = true;
      } else {
        const oppHand = attacker ? Math.max(0, attacker.handCount) : 2;
        const allowMissedAsBang = attacker
          ? SkillRegistry.getActiveDefinitions(attacker, snapshot).some((d) =>
              Boolean(d.substitution?.allowMissedAsBang)
            )
          : false;
        const oppBangRate = allowMissedAsBang ? 0.48 : 0.28;
        const loseProb = computeHandDefenseProb(oppHand, oppBangRate, bangs.length);
        const winProb = 1 - loseProb;
        const hpLossCost = me.hp <= 2 ? 118 : me.hp === 3 ? 82 : 40;
        const oppDmgReward =
          attacker && computeHostility(attacker, ctx) >= 25
            ? attacker.hp <= 1
              ? 55
              : 28
            : 0;
        const avgBangCost =
          bangs.reduce((sum, c) => sum + evaluateKeepValue(c, ctx), 0) / bangs.length;
        const expectedBangsSpent = Math.min(
          bangs.length,
          1 + oppHand * oppBangRate
        );
        shouldFight =
          winProb * (hpLossCost + oppDmgReward) >
          0.35 * expectedBangsSpent * avgBangCost;
      }
    } else {
      const expectedOppBangs = attacker ? attacker.handCount * 0.28 + 0.35 : 0.8;
      shouldFight =
        isLethal ||
        bangs.length >= expectedOppBangs ||
        (me.hp <= 2 && bangs.length >= 1);
    }

    if (shouldFight) {
      return { playerId: botId, type: "RESOLVE_REACTION", cardId: bangs[0].id };
    }
    return { playerId: botId, type: "RESOLVE_REACTION", payload: { action: "TAKE_DAMAGE" } };
  }

  if (reaction.type === "INDIANS_DEFENSE") {
    const bangs = hand
      .filter((c) => isHandBangCard(c, me, snapshot))
      .sort((a, b) => evaluateKeepValue(a, ctx) - evaluateKeepValue(b, ctx));
    if (bangs.length === 0) {
      return { playerId: botId, type: "RESOLVE_REACTION", payload: { action: "TAKE_DAMAGE" } };
    }
    const cheapest = bangs[0];
    if (me.hp <= 2 || evaluateKeepValue(cheapest, ctx) < 76) {
      return { playerId: botId, type: "RESOLVE_REACTION", cardId: cheapest.id };
    }
    return { playerId: botId, type: "RESOLVE_REACTION", payload: { action: "TAKE_DAMAGE" } };
  }

  if (reaction.requiredCard === "MISSED") {
    const needed = Math.max(1, (reaction.requiredCount ?? 1) - (reaction.currentCount ?? 0));

    const readyGreenDefs = equipEffective
      ? (me.greenCards || []).filter(
          (g) => !g.isDelay && CardRegistry.isGreenDefenseCard(g.card)
        )
      : [];

    const handMisseds = hand.filter((c) =>
      isHandMissedCard(c, me, snapshot, reaction.type)
    );

    const totalSources = readyGreenDefs.length + handMisseds.length;
    if (totalSources === 0) {
      return { playerId: botId, type: "RESOLVE_REACTION", payload: { action: "TAKE_DAMAGE" } };
    }

    if (reaction.type === "EVENT_RICOCHET_DEFENSE") {
      const targetCard = getAllInPlayCards(me).find(
        (e) => e.card.id === reaction.targetCardId
      );
      const lossVal = targetCard
        ? evaluateInPlayCardValue(targetCard.card, targetCard.area, me, true)
        : 55;
      if (lossVal < 40 && readyGreenDefs.length === 0) {
        return { playerId: botId, type: "RESOLVE_REACTION", payload: { action: "TAKE_DAMAGE" } };
      }
    }

    if (needed >= 2 && totalSources < needed) {
      const fishingBible = readyGreenDefs.find(
        (g) => g.card.name.toUpperCase() === "BIBLE"
      );
      const fishingDodge = handMisseds.find(
        (c) => c.name.toUpperCase() === "DODGE"
      );
      const canFishDraw = Boolean(fishingBible || fishingDodge);

      if (!canFishDraw && me.hp >= 2) {
        return {
          playerId: botId,
          type: "RESOLVE_REACTION",
          payload: { action: "TAKE_DAMAGE" },
        };
      }
      if (canFishDraw) {
        if (fishingBible) {
          return {
            playerId: botId,
            type: "RESOLVE_REACTION",
            greenCardId: fishingBible.id,
            payload: { action: "USE_GREEN_DEFENSE", greenCardId: fishingBible.id },
          };
        }
        if (fishingDodge) {
          return {
            playerId: botId,
            type: "RESOLVE_REACTION",
            cardId: fishingDodge.id,
          };
        }
      }
    }

    if (readyGreenDefs.length > 0) {
      const chosenGreen = [...readyGreenDefs].sort((a, b) => {
        const aBible = a.card.name.toUpperCase() === "BIBLE" ? 1 : 0;
        const bBible = b.card.name.toUpperCase() === "BIBLE" ? 1 : 0;
        return needed >= 2 ? bBible - aBible : aBible - bBible;
      })[0];
      return {
        playerId: botId,
        type: "RESOLVE_REACTION",
        greenCardId: chosenGreen.id,
        payload: { action: "USE_GREEN_DEFENSE", greenCardId: chosenGreen.id },
      };
    }

    const sortedHand = [...handMisseds].sort(
      (a, b) => scoreDefenseCardCost(a, ctx) - scoreDefenseCardCost(b, ctx)
    );
    return {
      playerId: botId,
      type: "RESOLVE_REACTION",
      cardId: sortedHand[0].id,
    };
  }

  return {
    playerId: botId,
    type: "RESOLVE_REACTION",
    payload: { action: "TAKE_DAMAGE" },
  };
}

// Feasibility solver for near-death rescue
function solveNearDeathRescue(
  ctx: BotDecisionContext,
  reaction: PendingReaction
): PlayerCommand {
  const { snapshot, me, hand, botId } = ctx;
  const allowBeer = canUseBeerHeal(snapshot) && Boolean(reaction.canUseBeer ?? true);
  const beers = allowBeer
    ? hand.filter((c) => c.name.toUpperCase() === "BEER")
    : [];
  const beerHealEach = hasSkill(me, "Tequila Joe", snapshot) ? 2 : 1;
  const hasSid =
    hasSkill(me, "Sid Ketchum", snapshot) &&
    Boolean(reaction.canUseSidKetchum ?? true);

  const nonBeerCount = hand.length - beers.length;
  const maxBeerHeal = beers.length * beerHealEach;
  const maxSidHeal = hasSid ? Math.floor(nonBeerCount / 2) : 0;
  const totalMaxHeal = allowBeer
    ? maxBeerHeal + maxSidHeal
    : hasSid
    ? Math.floor(hand.length / 2)
    : 0;

  if (me.hp + totalMaxHeal <= 0) {
    return {
      playerId: botId,
      type: "RESOLVE_REACTION",
      payload: { action: "DECLINE_RESCUE" },
    };
  }

  if (beers.length > 0) {
    return {
      playerId: botId,
      type: "RESOLVE_REACTION",
      cardId: beers[0].id,
    };
  }

  if (hasSid && hand.length >= 2) {
    const neededHp = Math.max(1, 1 - me.hp);
    const pairCount = Math.min(Math.floor(hand.length / 2), neededHp);
    const sorted = [...hand].sort(
      (a, b) => evaluateKeepValue(a, ctx) - evaluateKeepValue(b, ctx)
    );
    const discardIds = sorted.slice(0, pairCount * 2).map((c) => c.id);
    return {
      playerId: botId,
      type: "RESOLVE_REACTION",
      discardCardIds: discardIds,
    };
  }

  return {
    playerId: botId,
    type: "RESOLVE_REACTION",
    payload: { action: "DECLINE_RESCUE" },
  };
}

function scoreDefenseCardCost(card: EngineCard, ctx: BotDecisionContext): number {
  const name = card.name.toUpperCase();
  if (name === "MISSED!") return 10;
  if (name === "DODGE") return 18;
  if (name === "BANG!") return 32;
  return 40 + evaluateKeepValue(card, ctx);
}

function estimateDenyBonus(
  card: EngineCard,
  nextPicker: SanitizedPlayerState
): number {
  const name = card.name.toUpperCase();
  if (
    nextPicker.hp <= 2 &&
    (name === "BEER" || name === "WHISKY" || name === "MISSED!" || name === "DODGE")
  ) {
    return 85;
  }
  if (
    name === "WELLS FARGO" ||
    name === "STAGECOACH" ||
    name === "BARREL" ||
    name === "VOLCANIC"
  ) {
    return 75;
  }
  if (
    name === "GATLING" ||
    name === "INDIANS!" ||
    name === "PANIC!" ||
    name === "CAT BALOU"
  ) {
    return 65;
  }
  return 35;
}
