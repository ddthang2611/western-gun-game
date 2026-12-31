import {
  LogFormatContext,
  StoredLogEntry,
  cardSummary,
} from "./log_formatter_types";

// Format card manipulation, equipment, and skill logs
export function formatCardAndSkillLog(
  ctx: LogFormatContext
): StoredLogEntry | null {
  const { ev, p, nameOf, fmtCard, pub, scoped } = ctx;

  switch (ev.type) {
    case "BRAWL_PICK_STARTED": {
      const actor = nameOf(p.sourcePlayerId, p.sourcePlayerName);
      const target = nameOf(p.currentTargetId, p.currentTargetName);
      return pub(
        `${actor} played Brawl: choosing a card to discard from ${target} (${
          p.remainingCount ?? 1
        } remaining).`,
        ev.type,
        { actor, target, remainingCount: p.remainingCount ?? 1 }
      );
    }
    case "BRAWL_PICK_ADVANCED": {
      const actor = nameOf(p.sourcePlayerId, p.sourcePlayerName);
      const target = nameOf(p.currentTargetId, p.currentTargetName);
      return pub(
        `${actor} [Brawl]: choosing a card to discard from ${target} (${
          p.remainingCount ?? 1
        } remaining).`,
        ev.type,
        { actor, target, remainingCount: p.remainingCount ?? 1 }
      );
    }
    case "BRAWL_RESOLVED": {
      const actor = nameOf(p.sourcePlayerId, p.sourcePlayerName);
      return pub(`${actor} played Brawl.`, ev.type, { actor });
    }
    case "GENERAL_STORE_OPENED": {
      const actor = nameOf(p.originPlayerId, p.originPlayerName);
      const count = Array.isArray(p.pool) ? p.pool.length : 0;
      return pub(`${actor} opened General Store (${count} cards).`, ev.type, {
        actor,
        count,
      });
    }
    case "GENERAL_STORE_CARD_PICKED": {
      const actor = nameOf(p.playerId, p.playerName);
      return pub(
        `${actor} chose ${fmtCard(p.card)} from General Store.`,
        ev.type,
        { actor, card: cardSummary(p.card) }
      );
    }
    case "EQUIPMENT_STOLEN": {
      const actor = nameOf(p.sourcePlayerId, p.sourcePlayerName);
      const victim = nameOf(p.targetPlayerId, p.targetPlayerName);
      return pub(
        `${actor} stole ${fmtCard(p.card)} from ${victim}'s equipment.`,
        ev.type,
        { actor, victim, card: cardSummary(p.card) }
      );
    }
    case "EQUIPMENT_DESTROYED": {
      const actor = nameOf(p.sourcePlayerId, p.sourcePlayerName);
      const victim = nameOf(p.targetPlayerId, p.targetPlayerName);
      return pub(
        `${actor} discarded ${fmtCard(p.card)} from ${victim}'s equipment.`,
        ev.type,
        { actor, victim, card: cardSummary(p.card) }
      );
    }
    case "GREEN_CARD_STOLEN": {
      const actor = nameOf(p.sourcePlayerId, p.sourcePlayerName);
      const victim = nameOf(p.targetPlayerId, p.targetPlayerName);
      return pub(
        `${actor} stole ${fmtCard(p.card)} from ${victim}'s green cards.`,
        ev.type,
        { actor, victim, card: cardSummary(p.card) }
      );
    }
    case "GREEN_CARD_DESTROYED": {
      const actor = nameOf(p.sourcePlayerId, p.sourcePlayerName);
      const victim = nameOf(p.targetPlayerId, p.targetPlayerName);
      return pub(
        `${actor} discarded ${fmtCard(p.card)} from ${victim}'s green cards.`,
        ev.type,
        { actor, victim, card: cardSummary(p.card) }
      );
    }
    case "JUDGEMENT_STOLEN": {
      const actor = nameOf(p.sourcePlayerId, p.sourcePlayerName);
      const victim = nameOf(p.targetPlayerId, p.targetPlayerName);
      return pub(
        `${actor} stole ${fmtCard(p.card)} from ${victim}'s judgements.`,
        ev.type,
        { actor, victim, card: cardSummary(p.card) }
      );
    }
    case "JUDGEMENT_DESTROYED": {
      const actor = nameOf(p.sourcePlayerId, p.sourcePlayerName);
      const victim = nameOf(p.targetPlayerId, p.targetPlayerName);
      return pub(
        `${actor} discarded ${fmtCard(p.card)} from ${victim}'s judgements.`,
        ev.type,
        { actor, victim, card: cardSummary(p.card) }
      );
    }
    case "CARD_STOLEN_FROM_HAND": {
      const actor = nameOf(p.sourcePlayerId, p.sourcePlayerName);
      const victim = nameOf(p.targetPlayerId, p.targetPlayerName);
      const visibleTo =
        ev.visibleTo && ev.visibleTo.length > 0
          ? ev.visibleTo
          : typeof p.sourcePlayerId === "string" &&
            typeof p.targetPlayerId === "string"
          ? [p.sourcePlayerId, p.targetPlayerId]
          : undefined;
      return scoped(
        `${actor} stole a card from ${victim}'s hand.`,
        `${actor} stole ${fmtCard(p.card)} from ${victim}'s hand.`,
        visibleTo,
        ev.type,
        { actor, victim },
        { card: cardSummary(p.card) }
      );
    }
    case "CARD_DESTROYED_FROM_HAND": {
      const actor = nameOf(p.sourcePlayerId, p.sourcePlayerName);
      const victim = nameOf(p.targetPlayerId, p.targetPlayerName);
      const visibleTo =
        ev.visibleTo && ev.visibleTo.length > 0
          ? ev.visibleTo
          : typeof p.sourcePlayerId === "string" &&
            typeof p.targetPlayerId === "string"
          ? [p.sourcePlayerId, p.targetPlayerId]
          : undefined;
      return scoped(
        `${actor} removed a card from ${victim}'s hand.`,
        `${actor} removed ${fmtCard(p.card)} from ${victim}'s hand.`,
        visibleTo,
        ev.type,
        { actor, victim },
        { card: cardSummary(p.card) }
      );
    }
    case "EQUIPMENT_EQUIPPED": {
      const actor = nameOf(p.playerId, p.playerName);
      return pub(`${actor} equipped ${fmtCard(p.card)}.`, ev.type, {
        actor,
        card: cardSummary(p.card),
      });
    }
    case "GREEN_CARD_EQUIPPED": {
      const actor = nameOf(p.playerId, p.playerName);
      return pub(`${actor} placed ${fmtCard(p.card)}.`, ev.type, {
        actor,
        card: cardSummary(p.card),
      });
    }
    case "GREEN_CARD_ACTIVATED": {
      const actor = nameOf(p.playerId, p.playerName);
      const fallbackName =
        typeof p.cardName === "string" ? p.cardName : "green card";
      return pub(
        `${actor} activated ${p.card ? fmtCard(p.card) : fallbackName}.`,
        ev.type,
        {
          actor,
          card: cardSummary(p.card),
          cardName: fallbackName,
        }
      );
    }
    case "JAIL_ATTACHED": {
      const target = nameOf(p.targetPlayerId, p.targetPlayerName);
      return pub(`${target} was placed in Jail.`, ev.type, { target });
    }
    case "DYNAMITE_ATTACHED": {
      const actor = nameOf(p.playerId, p.playerName);
      return pub(`${actor} placed Dynamite.`, ev.type, { actor });
    }
    case "BLACK_JACK_REVEAL": {
      const actor = nameOf(p.playerId, p.playerName);
      return pub(
        `${actor} activated [Black Jack]: revealed ${fmtCard(p.card)}${
          p.bonusDrawn ? " and drew 1 bonus card" : ""
        }.`,
        ev.type,
        {
          actor,
          card: cardSummary(p.card),
          bonusDrawn: Boolean(p.bonusDrawn),
        }
      );
    }
    case "LAW_OF_THE_WEST_REVEAL": {
      const actor = nameOf(p.playerId, p.playerName);
      return pub(
        `[Law of the West] ${actor} must play ${fmtCard(p.card)}.`,
        ev.type,
        { actor, card: cardSummary(p.card) }
      );
    }
    case "KIT_CARLSON_PICKED": {
      const actor = nameOf(p.playerId, p.playerName);
      return pub(
        `${actor} activated [Kit Carlson]: chose ${p.pickedCount ?? 2} card(s).`,
        ev.type,
        { actor, count: p.pickedCount ?? 2 }
      );
    }
    case "PEDRO_RAMIREZ_DRAW": {
      const actor = nameOf(p.playerId, p.playerName);
      return pub(
        `${actor} activated [Pedro Ramirez]: drew ${fmtCard(
          p.card
        )} from discard pile.`,
        ev.type,
        { actor, card: cardSummary(p.card) }
      );
    }
    case "JESSE_JONES_STEAL": {
      const actor = nameOf(p.playerId, p.playerName);
      const target = nameOf(p.targetPlayerId, p.targetPlayerName);
      return pub(
        `${actor} activated [Jesse Jones]: stole first card from ${target}.`,
        ev.type,
        { actor, target }
      );
    }
    case "PAT_BRENNAN_STEAL": {
      const actor = nameOf(p.playerId, p.playerName);
      const target = nameOf(p.targetPlayerId, p.targetPlayerName);
      const fallbackCardName =
        typeof p.cardName === "string" ? p.cardName : "card";
      const stolenLabel = p.card ? fmtCard(p.card) : fallbackCardName;
      return pub(
        `${actor} activated [Pat Brennan]: stole ${stolenLabel} from ${target}.`,
        ev.type,
        {
          actor,
          target,
          card: cardSummary(p.card),
          cardName: fallbackCardName,
        }
      );
    }
    case "VULTURE_SAM_SCAVENGED": {
      const scavenger = nameOf(p.scavengerId, p.scavengerName ?? p.playerName);
      const count = p.cardsCount ?? p.cardCount ?? 0;
      const victimName =
        p.victimName || p.victimId ? nameOf(p.victimId, p.victimName) : "";
      const victimPart = victimName ? ` from ${victimName}` : "";
      return pub(
        `${scavenger} activated [Vulture Sam]: claimed ${count} card(s)${victimPart}.`,
        ev.type,
        { actor: scavenger, count, victim: victimName }
      );
    }
    case "GREG_DIGGER_HEALED": {
      const actor = nameOf(p.playerId, p.playerName);
      return pub(
        `${actor} activated [Greg Digger]: healed ${p.healedAmount ?? 2} HP.`,
        ev.type,
        { actor, healedAmount: p.healedAmount ?? 2 }
      );
    }
    case "HERB_HUNTER_DRAW": {
      const actor = nameOf(p.playerId, p.playerName);
      return pub(
        `${actor} activated [Herb Hunter]: drew ${p.drawnCount ?? 2} card(s).`,
        ev.type,
        { actor, drawnCount: p.drawnCount ?? 2 }
      );
    }
    case "SUZY_LAFAYETTE_TRIGGERED": {
      const actor = nameOf(p.playerId, p.playerName);
      return pub(
        `${actor} activated [Suzy Lafayette]: drew 1 card on empty hand.`,
        ev.type,
        { actor }
      );
    }
    case "BART_CASSIDY_TRIGGERED": {
      const actor = nameOf(p.playerId, p.playerName);
      return pub(
        `${actor} activated [Bart Cassidy]: drew ${p.drawnCount ?? 1} card(s) from damage.`,
        ev.type,
        { actor, drawnCount: p.drawnCount ?? 1 }
      );
    }
    case "EL_GRINGO_STOLEN": {
      const victim = nameOf(p.victimId, p.victimName);
      const attacker = nameOf(p.attackerId, p.attackerName);
      const visibleTo =
        ev.visibleTo && ev.visibleTo.length > 0
          ? ev.visibleTo
          : typeof p.victimId === "string" && typeof p.attackerId === "string"
          ? [p.victimId, p.attackerId]
          : undefined;
      return scoped(
        `${victim} activated [El Gringo]: stole a card from ${attacker}.`,
        `${victim} activated [El Gringo]: stole ${fmtCard(p.card)} from ${attacker}.`,
        visibleTo,
        ev.type,
        { victim, attacker },
        { card: cardSummary(p.card) }
      );
    }
    case "MOLLY_STARK_TRIGGERED": {
      const actor = nameOf(p.playerId, p.playerName);
      const drawnCount = p.drawnCount ?? 1;
      return pub(
        `${actor} activated [Molly Stark]: drew ${drawnCount} card(s) on out-of-turn play.`,
        ev.type,
        { actor, drawnCount }
      );
    }
    case "CARDS_DRAWN": {
      const actor = nameOf(p.playerId, p.playerName);
      const count = p.count ?? p.drawnCount ?? 1;
      const sourcePart = p.sourceCard ? ` from ${fmtCard(p.sourceCard)}` : "";
      const publicText = `${actor} drew ${count} card(s)${sourcePart}.`;
      if (
        Array.isArray(p.cards) &&
        p.cards.length > 0 &&
        typeof p.playerId === "string"
      ) {
        const detail = p.cards.map((c: unknown) => fmtCard(c)).join(", ");
        const visibleTo =
          ev.visibleTo && ev.visibleTo.length > 0 ? ev.visibleTo : [p.playerId];
        return scoped(
          publicText,
          `${actor} drew ${count} card(s)${sourcePart}: ${detail}.`,
          visibleTo,
          ev.type,
          { actor, count, sourceCard: cardSummary(p.sourceCard) },
          { drawnCards: p.cards.map((c: unknown) => cardSummary(c)) }
        );
      }
      return pub(publicText, ev.type, {
        actor,
        count,
        sourceCard: cardSummary(p.sourceCard),
      });
    }
    case "APACHE_KID_IMMUNITY": {
      const target = nameOf(p.targetPlayerId, p.targetPlayerName);
      return pub(
        `${target} activated [Apache Kid]: resisted Diamond card.`,
        ev.type,
        { target }
      );
    }
    case "ACTIVE_SKILL_USED": {
      const actor = nameOf(p.playerId, p.playerName);
      return pub(
        `${actor} activated [${p.skill}]${p.detail ? `: ${p.detail}` : ""}.`,
        ev.type,
        {
          actor,
          skill: p.skill,
          detailCode: typeof p.detailCode === "string" ? p.detailCode : undefined,
          detail: p.detail ?? "",
        }
      );
    }
    case "CARD_DISCARDED_PHASE_3": {
      const actor = nameOf(p.playerId, p.playerName);
      return pub(`${actor} discarded ${fmtCard(p.card)}.`, ev.type, {
        actor,
        card: cardSummary(p.card),
      });
    }
    default:
      return null;
  }
}
