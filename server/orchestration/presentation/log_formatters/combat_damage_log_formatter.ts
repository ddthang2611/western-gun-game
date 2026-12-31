import {
  LogFormatContext,
  StoredLogEntry,
  cardSummary,
} from "./log_formatter_types";

// Format combat, damage, heal, and elimination logs
export function formatCombatAndDamageLog(
  ctx: LogFormatContext
): StoredLogEntry | null {
  const { ev, p, nameOf, fmtCard, pub } = ctx;

  switch (ev.type) {
    case "BANG_ATTACK_LAUNCHED": {
      const attacker = nameOf(p.attackerId, p.attackerName);
      const target = nameOf(p.targetId, p.targetName);
      return pub(
        `${attacker} shot ${fmtCard(p.card)} at ${target} (needs ${p.requiredMissedCount} Missed!).`,
        ev.type,
        {
          attacker,
          target,
          requiredMissedCount: p.requiredMissedCount,
          card: cardSummary(p.card),
        }
      );
    }
    case "DOC_HOLYDAY_BANG": {
      const actor = nameOf(p.playerId, p.playerName);
      const target = nameOf(p.targetId, p.targetName);
      return pub(
        `${actor} activated [Doc Holyday] shot at ${target}.`,
        ev.type,
        { actor, target }
      );
    }
    case "RICOCHET_SHOT_LAUNCHED": {
      const attacker = nameOf(p.attackerId, p.attackerName);
      const target = nameOf(p.targetId, p.targetName);
      return pub(`${attacker} fired [Ricochet] at ${target}.`, ev.type, {
        attacker,
        target,
      });
    }
    case "RICOCHET_SHOT_RESOLVED": {
      const target = nameOf(p.targetPlayerId ?? p.targetId, p.targetName);
      return pub(`[Ricochet] resolved against ${target}.`, ev.type, { target });
    }
    case "PUNCH_LAUNCHED": {
      const attacker = nameOf(p.attackerId, p.attackerName);
      const target = nameOf(p.targetId, p.targetName);
      return pub(`${attacker} used ${fmtCard(p.card)} on ${target}.`, ev.type, {
        attacker,
        target,
        card: cardSummary(p.card),
      });
    }
    case "SPRINGFIELD_LAUNCHED": {
      const attacker = nameOf(p.attackerId, p.attackerName);
      const target = nameOf(p.targetId, p.targetName);
      return pub(`${attacker} shot ${fmtCard(p.card)} at ${target}.`, ev.type, {
        attacker,
        target,
        card: cardSummary(p.card),
      });
    }
    case "ATTACK_EVADED": {
      const target = nameOf(p.targetId, p.targetName);
      return pub(`${target} canceled ${fmtCard(p.sourceCard)}.`, ev.type, {
        target,
        card: cardSummary(p.sourceCard),
      });
    }
    case "PLAYER_HIT":
    case "PLAYER_DAMAGED": {
      const victim = nameOf(p.victimId, p.victimName);
      return pub(
        `${victim} took ${p.damage} damage (HP: ${p.currentHp}).`,
        "PLAYER_DAMAGED",
        { victim, damage: p.damage, currentHp: p.currentHp }
      );
    }
    case "FATAL_DAMAGE_REVIVED_WITH_BEER": {
      const actor = nameOf(p.playerId, p.playerName);
      return pub(`${actor} used Beer at death's door to survive.`, ev.type, {
        actor,
      });
    }
    case "NEAR_DEATH_RESCUE_PENDING":
    case "SID_KETCHUM_RESCUE_PENDING": {
      const actor = nameOf(p.playerId, p.playerName);
      return pub(
        `${actor} is at death's door (needs +${p.neededHeal ?? 1} HP rescue).`,
        ev.type,
        { actor, neededHeal: p.neededHeal ?? 1 }
      );
    }
    case "SID_KETCHUM_RESCUED": {
      const actor = nameOf(p.playerId, p.playerName);
      const discardedCount = Array.isArray(p.discardedCards)
        ? p.discardedCards.length
        : 2;
      return pub(
        `${actor} activated [Sid Ketchum]: discarded ${discardedCount} card(s) to survive at ${
          p.currentHp ?? 1
        } HP.`,
        ev.type,
        { actor, discardedCount, currentHp: p.currentHp ?? 1 }
      );
    }
    case "PLAYER_ELIMINATED": {
      const playerName = nameOf(p.playerId, p.playerName);
      return pub(
        `${playerName} was eliminated (Role: ${p.revealedRole}).`,
        ev.type,
        { playerName, role: p.revealedRole }
      );
    }
    case "OUTLAW_BOUNTY_REWARD": {
      const killer = nameOf(p.killerId, p.killerName);
      return pub(
        `${killer} claimed Outlaw bounty (+${p.rewardCount ?? 3} card(s)).`,
        ev.type,
        { killer, rewardCount: p.rewardCount ?? 3 }
      );
    }
    case "SHERIFF_PENALTY_DISCARD": {
      const sheriff = nameOf(p.sheriffId, p.sheriffName);
      return pub(
        `${sheriff} lost ${p.cardsLostCount ?? 0} card(s) for eliminating a Deputy.`,
        ev.type,
        { sheriff, cardsLostCount: p.cardsLostCount ?? 0 }
      );
    }
    case "GAME_OVER":
      return pub(
        `---------- GAME OVER: ${p.winner} (${p.message}) ----------`,
        ev.type,
        { winner: p.winner, message: p.message }
      );
    case "HEAL_RESOLVED": {
      const actor = nameOf(p.playerId, p.playerName);
      return pub(
        `${actor} recovered ${p.healedAmount} HP (HP: ${p.currentHp}/${p.maxHp}).`,
        ev.type,
        {
          actor,
          healedAmount: p.healedAmount,
          currentHp: p.currentHp,
          maxHp: p.maxHp,
        }
      );
    }
    case "BEER_NO_EFFECT_2P":
      return pub(`Beer has no effect in a 2-player showdown.`, ev.type);
    case "SALOON_HEALED": {
      const actor = nameOf(p.sourcePlayerId, p.sourcePlayerName);
      return pub(
        `${actor} played Saloon: all living players recovered 1 HP.`,
        ev.type,
        { actor }
      );
    }
    case "AOE_INDIANS_TRIGGERED": {
      const actor = nameOf(p.sourcePlayerId, p.sourcePlayerName);
      return pub(
        `${actor} played ${fmtCard(p.sourceCard)}: all others must respond with BANG!.`,
        ev.type,
        { actor, card: cardSummary(p.sourceCard) }
      );
    }
    case "AOE_GATLING_TRIGGERED": {
      const actor = nameOf(p.sourcePlayerId, p.sourcePlayerName);
      return pub(
        `${actor} fired ${
          p.sourceCard ? fmtCard(p.sourceCard) : "Gatling"
        }: all others must cancel with Missed!.`,
        ev.type,
        {
          actor,
          card: cardSummary(p.sourceCard),
          cardName: p.sourceCard ? undefined : "Gatling",
        }
      );
    }
    case "REACTION_AOE_LAUNCHED": {
      const actor = nameOf(p.sourcePlayerId, p.sourcePlayerName);
      const count = Array.isArray(p.affectedPlayerIds)
        ? p.affectedPlayerIds.length
        : 0;
      return pub(
        `${actor} played ${fmtCard(p.sourceCard)} targeting ${count} player(s).`,
        ev.type,
        { actor, card: cardSummary(p.sourceCard), affectedCount: count }
      );
    }
    case "INSTANT_AOE_RESOLVED": {
      const actor = nameOf(p.sourcePlayerId, p.sourcePlayerName);
      return pub(
        `${actor} resolved ${fmtCard(p.sourceCard)} (${
          p.affectedCount ?? 0
        } target(s)).`,
        ev.type,
        {
          actor,
          card: cardSummary(p.sourceCard),
          affectedCount: p.affectedCount ?? 0,
        }
      );
    }
    case "DEFENSE_CARD_PLAYED": {
      const actor = nameOf(p.playerId, p.playerName);
      return pub(
        `${actor} played ${fmtCard(p.card)} to defend (${
          p.currentCount ?? 1
        }/${p.requiredCount ?? 1}).`,
        ev.type,
        {
          actor,
          card: cardSummary(p.card),
          currentCount: p.currentCount ?? 1,
          requiredCount: p.requiredCount ?? 1,
        }
      );
    }
    case "INDIANS_DEFENDED": {
      const actor = nameOf(p.playerId, p.playerName);
      return pub(
        `${actor} discarded ${fmtCard(p.card)} to fend off Indians!.`,
        ev.type,
        { actor, card: cardSummary(p.card) }
      );
    }
    case "DUEL_STARTED": {
      const initiator = nameOf(p.initiatorId, p.initiatorName);
      const target = nameOf(p.targetId, p.targetName);
      return pub(`${initiator} challenged ${target} to a Duel.`, ev.type, {
        initiator,
        target,
      });
    }
    case "DUEL_BANG_RETURNED": {
      const from = nameOf(p.fromPlayerId, p.fromPlayerName);
      const to = nameOf(p.toPlayerId, p.toPlayerName);
      return pub(
        `${from} played ${fmtCard(p.card)} in Duel against ${to}.`,
        ev.type,
        { from, to, card: cardSummary(p.card) }
      );
    }
    case "RUSSIAN_ROULETTE_SURVIVED": {
      const actor = nameOf(p.playerId, p.playerName);
      return pub(`${actor} survived Russian Roulette.`, ev.type, { actor });
    }
    case "RUSSIAN_ROULETTE_HIT": {
      const actor = nameOf(p.playerId, p.playerName);
      return pub(`Russian Roulette hit ${actor} for 2 damage.`, ev.type, {
        actor,
      });
    }
    default:
      return null;
  }
}
