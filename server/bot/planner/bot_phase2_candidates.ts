import { CardRegistry } from "../../engine/rules/cards/card_registry";
import { EventRuleRegistry } from "../../engine/rules/events/event_rule_registry";
import { BotActionCandidate, BotDecisionContext } from "../bot_types";
import {
  calculateDistance,
  canUseBeerHeal,
  getBangLimit,
  getPlayerById,
  getWeaponRange,
  hasSkill,
  isCardBlockedByEvent,
  isEquipmentEffective,
  isImmuneToCard,
} from "../bot_state_utils";
import { estimateTargetDefense, evaluateKeepValue } from "../bot_card_evaluator";
import {
  pickBestManipulationArea,
  scoreAttackTarget,
  scoreHealTarget,
} from "../bot_target_scorer";
import {
  countBangCardsInHand,
  evaluateEquipOrJudgement,
  norm,
  pickCheapestExtraDiscard,
  pushCand,
  scoreAoeAttack,
  scoreBrawlPlay,
  scoreSaloonPlay,
} from "./bot_planner_helpers";

// Collect ready green card activations
export function collectReadyGreenCandidates(
  ctx: BotDecisionContext,
  out: BotActionCandidate[]
): void {
  const { snapshot, me, botId } = ctx;
  const turnPlayer = getPlayerById(snapshot, snapshot.turnPlayerId);
  if (!isEquipmentEffective(me, turnPlayer, snapshot)) return;

  for (const entry of me.greenCards || []) {
    if (entry.isDelay) continue;
    if (!CardRegistry.isGreenActiveCard(entry.card)) continue;
    const name = norm(entry.card.name);

    if (name === "PONY EXPRESS") {
      pushCand(out, { playerId: botId, type: "ACTIVATE_GREEN_CARD", greenCardId: entry.id }, 96, "pony_express");
      continue;
    }

    if (name === "CANTEEN") {
      if (me.hp < me.maxHp && !me.isGhost) {
        const s = me.hp <= 1 ? 105 : me.hp <= 2 ? 82 : 44;
        pushCand(out, { playerId: botId, type: "ACTIVATE_GREEN_CARD", greenCardId: entry.id }, s, "canteen_heal");
      }
      continue;
    }

    if (name === "HOWITZER") {
      const net = scoreAoeAttack(entry.card, ctx);
      if (net > 18) {
        pushCand(out, { playerId: botId, type: "ACTIVATE_GREEN_CARD", greenCardId: entry.id }, net + 12, "howitzer_aoe");
      }
      continue;
    }

    if (name === "CAN CAN" || name === "CONESTOGA") {
      const isSteal = name === "CONESTOGA";
      for (const target of ctx.alivePlayers) {
        if (target.id === botId) continue;
        const sel = pickBestManipulationArea(target, isSteal, ctx, {
          allowHand: true,
          sourceCard: entry.card,
        });
        if (sel && sel.utility > 22) {
          pushCand(
            out,
            {
              playerId: botId,
              type: "ACTIVATE_GREEN_CARD",
              greenCardId: entry.id,
              targetPlayerId: target.id,
              targetArea: sel.targetArea,
              targetCardId: sel.targetCardId,
            },
            sel.utility + 14,
            `green_${name.toLowerCase()}`
          );
        }
      }
      continue;
    }

    const def = CardRegistry.get(entry.card);
    const distRule = def?.targeting.distance ?? "NONE";
    const range = getWeaponRange(snapshot, me);

    for (const target of ctx.alivePlayers) {
      if (target.id === botId) continue;
      const dist = calculateDistance(snapshot, me, target);
      if (distRule === "EXACT_1" && dist !== 1) continue;
      if (distRule === "WEAPON_RANGE" && dist > range) continue;

      const s = scoreAttackTarget(target, ctx, { card: entry.card });
      if (s > 12) {
        const bonus = name === "DERRINGER" ? 20 : 12;
        pushCand(
          out,
          {
            playerId: botId,
            type: "ACTIVATE_GREEN_CARD",
            greenCardId: entry.id,
            targetPlayerId: target.id,
          },
          s + bonus,
          `green_attack_${name.toLowerCase()}`
        );
      }
    }
  }
}

// Collect legal hand card plays
export function collectHandCardCandidates(
  ctx: BotDecisionContext,
  out: BotActionCandidate[]
): void {
  const { snapshot, me, hand, botId } = ctx;
  const bangLimit = getBangLimit(snapshot, me);
  const canBang = snapshot.bangCountThisTurn < bangLimit;
  const isCalamity = hasSkill(me, "Calamity Janet", snapshot);
  const range = getWeaponRange(snapshot, me);

  for (const card of hand) {
    if (isCardBlockedByEvent(snapshot, me, card)) continue;

    const name = norm(card.name);
    const isBangSub = name === "MISSED!" && isCalamity;
    const def = isBangSub ? CardRegistry.get("BANG!") : CardRegistry.get(card);
    if (!def) continue;
    if (def.zone === "REACTION_ONLY" && !isBangSub) continue;

    // Immediate draw cards
    if (name === "WELLS FARGO" || name === "STAGECOACH") {
      const s = name === "WELLS FARGO" ? 115 : 108;
      pushCand(out, { playerId: botId, type: "PLAY_CARD", cardId: card.id }, s, `draw_${name}`);
      continue;
    }

    if (name === "GENERAL STORE") {
      const s = hand.length <= 2 ? 56 : 26;
      pushCand(out, { playerId: botId, type: "PLAY_CARD", cardId: card.id }, s, "general_store");
      continue;
    }

    // Equip and judgement cards
    if (def.zone === "EQUIP_BLUE" || def.zone === "EQUIP_GREEN" || def.zone === "JUDGEMENT") {
      evaluateEquipOrJudgement(card, def.zone, ctx, out);
      continue;
    }

    // Healing cards
    if (name === "BEER") {
      if (canUseBeerHeal(snapshot) && me.hp < me.maxHp && !me.isGhost) {
        const s = me.hp <= 1 ? 104 : me.hp <= 2 ? 78 : 34;
        pushCand(out, { playerId: botId, type: "PLAY_CARD", cardId: card.id }, s, "play_beer");
      }
      continue;
    }

    if (name === "SALOON") {
      const s = scoreSaloonPlay(card, ctx);
      if (s > 16) {
        pushCand(out, { playerId: botId, type: "PLAY_CARD", cardId: card.id }, s, "play_saloon");
      }
      continue;
    }

    if (name === "WHISKY") {
      if (me.hp < me.maxHp && !me.isGhost && hand.length >= 2) {
        const costCard = pickCheapestExtraDiscard(card.id, ctx);
        if (costCard) {
          const healVal = me.hp <= 1 ? 128 : me.hp <= 2 ? 96 : me.maxHp - me.hp >= 2 ? 66 : 36;
          const cost = evaluateKeepValue(costCard, ctx);
          const net = me.hp <= 1 ? healVal : healVal - cost * 0.65;
          if (net > 16) {
            pushCand(
              out,
              { playerId: botId, type: "PLAY_CARD", cardId: card.id, discardCardIds: [costCard.id] },
              net,
              "play_whisky"
            );
          }
        }
      }
      continue;
    }

    if (name === "TEQUILA") {
      if (hand.length >= 2) {
        const costCard = pickCheapestExtraDiscard(card.id, ctx);
        if (costCard) {
          const cost = evaluateKeepValue(costCard, ctx);
          for (const target of ctx.alivePlayers) {
            if (target.isGhost || target.hp >= target.maxHp) continue;
            if (target.id !== botId && isImmuneToCard(target, card, me, snapshot)) continue;
            const healVal = scoreHealTarget(target, ctx);
            if (healVal <= 0) continue;
            const net = healVal >= 105 ? healVal : healVal - cost * 0.65;
            if (net > 16) {
              pushCand(
                out,
                {
                  playerId: botId,
                  type: "PLAY_CARD",
                  cardId: card.id,
                  targetPlayerId: target.id,
                  discardCardIds: [costCard.id],
                },
                net,
                "play_tequila"
              );
            }
          }
        }
      }
      continue;
    }

    // Manipulation cards
    if (name === "PANIC!" || name === "CAT BALOU" || name === "RAG TIME") {
      const needsExtra = def.extraHandDiscard > 0;
      const costCard = needsExtra ? pickCheapestExtraDiscard(card.id, ctx) : null;
      if (needsExtra && !costCard) continue;
      const extraCost = costCard ? evaluateKeepValue(costCard, ctx) * 0.6 : 0;
      const isSteal = name === "PANIC!" || name === "RAG TIME";

      for (const target of ctx.alivePlayers) {
        if (target.id === botId) continue;
        if (def.targeting.distance === "EXACT_1") {
          if (calculateDistance(snapshot, me, target) !== 1) continue;
        }
        const sel = pickBestManipulationArea(target, isSteal, ctx, {
          allowHand: true,
          sourceCard: card,
        });
        if (!sel) continue;
        const net = sel.utility - extraCost;
        if (net > 16) {
          pushCand(
            out,
            {
              playerId: botId,
              type: "PLAY_CARD",
              cardId: card.id,
              targetPlayerId: target.id,
              targetArea: sel.targetArea,
              targetCardId: sel.targetCardId,
              ...(costCard ? { discardCardIds: [costCard.id] } : {}),
            },
            net + 6,
            `manip_${name.toLowerCase()}`
          );
        }
      }
      continue;
    }

    // AOE cards
    if (name === "GATLING" || name === "INDIANS!") {
      const net = scoreAoeAttack(card, ctx);
      if (net > 18) {
        pushCand(out, { playerId: botId, type: "PLAY_CARD", cardId: card.id }, net, `aoe_${name}`);
      }
      continue;
    }

    if (name === "BRAWL") {
      if (hand.length >= 2) {
        const costCard = pickCheapestExtraDiscard(card.id, ctx);
        if (costCard) {
          const brawlVal = scoreBrawlPlay(card, ctx);
          const net = brawlVal - evaluateKeepValue(costCard, ctx) * 0.65;
          if (net > 18) {
            pushCand(
              out,
              { playerId: botId, type: "PLAY_CARD", cardId: card.id, discardCardIds: [costCard.id] },
              net,
              "play_brawl"
            );
          }
        }
      }
      continue;
    }

    // Duel card
    if (name === "DUEL") {
      const myBangs = countBangCardsInHand(ctx, card.id);
      for (const target of ctx.alivePlayers) {
        if (target.id === botId) continue;
        const base = scoreAttackTarget(target, ctx, { card });
        if (base <= 12) continue;
        const oppExpectedBangs = target.handCount * 0.28;
        const winAdvantage = (myBangs - oppExpectedBangs) * 16;
        if (me.hp <= 1 && myBangs < oppExpectedBangs + 0.5) continue;
        const net = base + winAdvantage;
        if (net > 18) {
          pushCand(
            out,
            { playerId: botId, type: "PLAY_CARD", cardId: card.id, targetPlayerId: target.id },
            net,
            "play_duel"
          );
        }
      }
      continue;
    }

    // Punch and Springfield
    if (name === "PUNCH") {
      for (const target of ctx.alivePlayers) {
        if (target.id === botId) continue;
        if (calculateDistance(snapshot, me, target) !== 1) continue;
        const s = scoreAttackTarget(target, ctx, { card });
        if (s > 12) {
          pushCand(
            out,
            { playerId: botId, type: "PLAY_CARD", cardId: card.id, targetPlayerId: target.id },
            s + 4,
            "play_punch"
          );
        }
      }
      continue;
    }

    if (name === "SPRINGFIELD") {
      if (hand.length >= 2) {
        const costCard = pickCheapestExtraDiscard(card.id, ctx);
        if (costCard) {
          const cost = evaluateKeepValue(costCard, ctx);
          for (const target of ctx.alivePlayers) {
            if (target.id === botId) continue;
            const base = scoreAttackTarget(target, ctx, { card });
            if (base <= 12) continue;
            const lethal = target.hp <= 1;
            const net = lethal ? base + 12 : base - cost * 0.6;
            if (net > 14) {
              pushCand(
                out,
                {
                  playerId: botId,
                  type: "PLAY_CARD",
                  cardId: card.id,
                  targetPlayerId: target.id,
                  discardCardIds: [costCard.id],
                },
                net,
                "play_springfield"
              );
            }
          }
        }
      }
      continue;
    }

    // BANG! and event variants
    if (name === "BANG!" || isBangSub) {
      if (EventRuleRegistry.allowsRicochetTarget(snapshot)) {
        for (const target of ctx.alivePlayers) {
          if (target.id === botId) continue;
          const sel = pickBestManipulationArea(target, false, ctx, {
            allowHand: false,
            sourceCard: card,
          });
          if (sel && sel.targetArea !== "HAND" && sel.targetCardId && sel.utility > 52) {
            pushCand(
              out,
              {
                playerId: botId,
                type: "PLAY_CARD",
                cardId: card.id,
                targetPlayerId: target.id,
                targetArea: sel.targetArea,
                targetCardId: sel.targetCardId,
              },
              sel.utility - 8,
              "ricochet_bang"
            );
          }
        }
      }

      if (canBang) {
        const calamityPenalty = isBangSub && me.hp <= 2 ? 26 : isBangSub ? 10 : 0;
        for (const target of ctx.alivePlayers) {
          if (target.id === botId) continue;
          if (calculateDistance(snapshot, me, target) > range) continue;
          const base = scoreAttackTarget(target, ctx, { card }) - calamityPenalty;
          if (base > 10) {
            pushCand(
              out,
              { playerId: botId, type: "PLAY_CARD", cardId: card.id, targetPlayerId: target.id },
              base,
              isBangSub ? "calamity_bang" : "play_bang"
            );
          }
        }
      }

      if (EventRuleRegistry.allowsSniperCombo(snapshot)) {
        const secondBang = hand.find(
          (c) =>
            c.id !== card.id &&
            (norm(c.name) === "BANG!" || (norm(c.name) === "MISSED!" && isCalamity))
        );
        if (secondBang) {
          for (const target of ctx.alivePlayers) {
            if (target.id === botId) continue;
            if (calculateDistance(snapshot, me, target) > range) continue;
            const base = scoreAttackTarget(target, ctx, { card });
            const defEst = estimateTargetDefense(target, snapshot);
            if (base > 40 && (target.hp <= 1 || defEst >= 1.0)) {
              pushCand(
                out,
                {
                  playerId: botId,
                  type: "PLAY_CARD",
                  cardId: card.id,
                  targetPlayerId: target.id,
                  discardCardIds: [secondBang.id],
                },
                base + 14,
                "sniper_double_bang"
              );
            }
          }
        }
      }
    }
  }
}
