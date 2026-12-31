import {
  LogFormatContext,
  StoredLogEntry,
  cardSummary,
} from "./log_formatter_types";

// Format match, round event, and phase logs
export function formatTurnAndEventLog(ctx: LogFormatContext): StoredLogEntry | null {
  const { ev, p, nameOf, fmtCard, pub, scoped } = ctx;

  switch (ev.type) {
    case "CHARACTER_SELECT_STARTED":
      return pub(
        `---------- Character selection started (${p.playerCount ?? 0} players) ----------`,
        ev.type,
        { playerCount: p.playerCount ?? 0 }
      );
    case "CHARACTERS_SELECTED": {
      const charList = Array.isArray(p.characters)
        ? p.characters
            .map((c: unknown) =>
              c && typeof c === "object" && "name" in c
                ? String((c as { name?: unknown }).name || "")
                : ""
            )
            .filter(Boolean)
        : [];
      const charNames = charList.length > 0 ? charList.join(" & ") : "characters";
      const actor = nameOf(p.playerId, p.playerName);
      const visibleTo =
        ev.visibleTo && ev.visibleTo.length > 0
          ? ev.visibleTo
          : typeof p.playerId === "string"
          ? [p.playerId]
          : undefined;
      return scoped(
        `${actor} locked in character selection.`,
        `${actor} chose [${charNames}] (${p.maxHp} Max HP).`,
        visibleTo,
        ev.type,
        { actor },
        { characterNames: charList, maxHp: p.maxHp }
      );
    }
    case "MATCH_STARTED":
      return pub(
        `---------- Match Started${p.is3PlayerVariant ? " (3P Quarry)" : ""} ----------`,
        ev.type,
        { is3PlayerVariant: Boolean(p.is3PlayerVariant) }
      );
    case "DECK_RESHUFFLED":
      return pub(
        `Deck exhausted: reshuffled discard pile (${p.newDeckCount ?? 0} draw cards ready).`,
        ev.type,
        { newDeckCount: p.newDeckCount ?? 0 }
      );
    case "EVENT_REVEALED": {
      const eventObj =
        p.event && typeof p.event === "object"
          ? (p.event as { id?: string; name?: string })
          : undefined;
      const eventName = eventObj?.name || "Event";
      return pub(
        `Round ${p.roundNumber} event revealed: [${eventName}].`,
        ev.type,
        {
          roundNumber: p.roundNumber,
          eventName,
          event: eventObj ? { id: eventObj.id, name: eventName } : undefined,
        }
      );
    }
    case "EVENT_DEAD_MAN_REVIVED": {
      const playerName = nameOf(p.playerId, p.playerName);
      return pub(`[Dead Man] revived ${playerName} with ${p.hp} HP.`, ev.type, {
        playerName,
        hp: p.hp,
      });
    }
    case "EVENT_GHOST_TOWN_ENTER": {
      const playerName = nameOf(p.playerId, p.playerName);
      return pub(
        `[Ghost Town] allowed ${playerName} to act as a ghost.`,
        ev.type,
        { playerName }
      );
    }
    case "EVENT_GHOST_TOWN_EXIT": {
      const playerName = nameOf(p.playerId, p.playerName);
      return pub(
        `${playerName} returned to rest after [Ghost Town].`,
        ev.type,
        { playerName }
      );
    }
    case "EVENT_VENDETTA_EXTRA_TURN": {
      const playerName = nameOf(p.playerId, p.playerName);
      return pub(`[Vendetta] granted ${playerName} an extra turn.`, ev.type, {
        playerName,
      });
    }
    case "EVENT_BLOOD_BROTHERS_RESOLVED": {
      const fromPlayerName = nameOf(p.fromPlayerId, p.fromPlayerName);
      const targetPlayerName = nameOf(p.targetPlayerId, p.targetPlayerName);
      return pub(
        `[Blood Brothers] ${fromPlayerName} gave 1 HP to ${targetPlayerName}.`,
        ev.type,
        { fromPlayerName, targetPlayerName }
      );
    }
    case "EVENT_BLOOD_BROTHERS_SKIPPED": {
      const playerName = nameOf(p.playerId, p.playerName);
      return pub(
        `[Blood Brothers] ${playerName} skipped life transfer.`,
        ev.type,
        { playerName }
      );
    }
    case "EVENT_DIRECTION_CHANGED":
      return pub(`[Gold Rush] reversed turn direction.`, ev.type);
    case "EVENT_THE_DOCTOR_HEAL":
      return pub(`[The Doctor] healed lowest HP players.`, ev.type);
    case "EVENT_RANCH_EXCHANGE": {
      const playerName = nameOf(p.playerId, p.playerName);
      return pub(
        `[Ranch] ${playerName} exchanged ${p.discardedCount} card(s).`,
        ev.type,
        { playerName, discardedCount: p.discardedCount }
      );
    }
    case "EVENT_HARD_LIQUOR_HEAL": {
      const playerName = nameOf(p.playerId, p.playerName);
      return pub(
        `[Hard Liquor] ${playerName} skipped phase 1 draw to heal 1 HP.`,
        ev.type,
        { playerName }
      );
    }
    case "EVENT_PEYOTE_GUESS": {
      const actor = nameOf(p.playerId, p.playerName);
      const guessed = p.choice ?? p.guess ?? "?";
      const isCorrect = Boolean(p.matched ?? p.correct);
      return pub(
        `[Peyote] ${actor} guessed ${guessed}, checked ${fmtCard(p.card)} (${
          isCorrect ? "correct" : "wrong"
        }).`,
        ev.type,
        {
          actor,
          guess: guessed,
          matched: isCorrect,
          card: cardSummary(p.card),
        }
      );
    }
    case "EVENT_TRAIN_ARRIVAL_DRAW": {
      const playerName = nameOf(p.playerId, p.playerName);
      return pub(`[Train Arrival] gave ${playerName} 1 bonus card.`, ev.type, {
        playerName,
      });
    }
    case "EVENT_DALTONS_DISCARDED": {
      const actor = nameOf(p.playerId, p.playerName);
      return pub(
        `[The Daltons] ${actor} discarded ${fmtCard(p.card)} from play.`,
        ev.type,
        { actor, card: cardSummary(p.card) }
      );
    }
    case "VERA_CUSTER_COPIED": {
      const actor = nameOf(p.playerId, p.playerName);
      const copied =
        p.copiedCharacter && typeof p.copiedCharacter === "object"
          ? (p.copiedCharacter as { name?: string })
          : undefined;
      const characterName = copied?.name || "character";
      const sourceOwnerName = nameOf(p.sourceOwnerPlayerId, p.sourceOwnerName);
      return pub(
        `${actor} activated [Vera Custer]: copied [${characterName}] from ${sourceOwnerName}.`,
        ev.type,
        {
          actor,
          characterName,
          sourceOwnerName,
        }
      );
    }
    case "TURN_STARTED": {
      const playerName = nameOf(p.playerId, p.playerName);
      return pub(
        `--- Round ${p.roundNumber}: ${playerName}'s turn ---`,
        ev.type,
        { roundNumber: p.roundNumber, playerName }
      );
    }
    case "TURN_ENDED": {
      const playerName = nameOf(p.playerId, p.playerName);
      return pub(`${playerName}'s turn ended.`, ev.type, { playerName });
    }
    case "TURN_SKIPPED": {
      const playerName = nameOf(p.playerId, p.playerName);
      const reason = typeof p.reason === "string" ? p.reason : "effect";
      return pub(`${playerName}'s turn skipped (${reason}).`, ev.type, {
        playerName,
        reason,
      });
    }
    case "PHASE_CHANGED": {
      const drawnCount = Number(p.drawnCount ?? 0);
      if (p.phase === 1 && drawnCount > 0 && typeof p.playerId === "string") {
        const actor = nameOf(p.playerId, p.playerName);
        const publicText = `${actor} drew ${drawnCount} card(s).`;
        if (Array.isArray(p.drawnCards) && p.drawnCards.length > 0) {
          const detail = p.drawnCards.map((c: unknown) => fmtCard(c)).join(", ");
          const visibleTo =
            ev.visibleTo && ev.visibleTo.length > 0
              ? ev.visibleTo
              : [p.playerId];
          return scoped(
            publicText,
            `${actor} drew ${drawnCount} card(s): ${detail}.`,
            visibleTo,
            "PHASE_CHANGED_DRAW",
            { actor, count: drawnCount },
            { drawnCards: p.drawnCards.map((c: unknown) => cardSummary(c)) }
          );
        }
        return pub(publicText, "PHASE_CHANGED_DRAW", { actor, count: drawnCount });
      }
      return null;
    }
    case "LUCKY_DUKE_DRAW_PENDING": {
      const actor = nameOf(p.playerId, p.playerName);
      const reason = typeof p.reason === "string" ? p.reason : "Check";
      return pub(
        `${actor} [Lucky Duke -> ${reason}]: choosing 1 of 2 drawn cards.`,
        ev.type,
        { actor, reason }
      );
    }
    case "DRAW_CHECK_RESULT": {
      const actor = nameOf(p.playerId, p.playerName);
      const reason = typeof p.reason === "string" ? p.reason : "Check";
      if (p.emptyDeck) {
        return pub(`${actor} [${reason}]: empty deck -> NO CARD.`, ev.type, {
          actor,
          reason,
          emptyDeck: true,
        });
      }
      const cardStr = fmtCard(p.chosenCard);
      const resStr = p.success ? "PASSED" : "FAILED";
      const isLucky = Array.isArray(p.drawnCards) && p.drawnCards.length >= 2;
      const skillTag =
        reason === "JOURDONNAIS"
          ? "[Jourdonnais]"
          : isLucky
          ? `[Lucky Duke -> ${reason}]`
          : `[${reason}]`;
      return pub(`${actor} ${skillTag}: ${cardStr} -> ${resStr}.`, ev.type, {
        actor,
        skillTag,
        reason,
        success: Boolean(p.success),
        card: cardSummary(p.chosenCard),
      });
    }
    case "JUDGEMENT_RESOLVED": {
      const actor = nameOf(p.playerId, p.playerName);
      const cardStr = p.drawnCard ? fmtCard(p.drawnCard) : "NO CARD";
      return pub(
        `${actor} [${p.judgementType}]: ${cardStr} -> ${p.result}.`,
        ev.type,
        {
          actor,
          judgementType: p.judgementType,
          result: p.result,
          card: cardSummary(p.drawnCard),
        }
      );
    }
    case "DYNAMITE_EXPLODED": {
      const actor = nameOf(p.playerId, p.playerName);
      return pub(
        `Dynamite exploded on ${actor} for ${p.damage} damage.`,
        ev.type,
        { actor, damage: p.damage }
      );
    }
    case "DYNAMITE_PASSED": {
      const from = nameOf(p.fromPlayerId, p.fromPlayerName);
      const to = nameOf(p.toPlayerId, p.toPlayerName);
      return pub(`Dynamite passed clockwise from ${from} to ${to}.`, ev.type, {
        from,
        to,
      });
    }
    case "JAIL_ESCAPED": {
      const actor = nameOf(p.playerId, p.playerName);
      return pub(`${actor} escaped from Jail.`, ev.type, { actor });
    }
    case "JAIL_FAILED_SKIP_TURN": {
      const actor = nameOf(p.playerId, p.playerName);
      return pub(`${actor} failed Jail check and lost turn.`, ev.type, { actor });
    }
    default:
      return null;
  }
}
