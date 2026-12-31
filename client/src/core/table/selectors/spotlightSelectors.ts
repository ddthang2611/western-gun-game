import type {
  ArenaChainState,
  CardRuleCatalog,
  InFlightCard,
  Player,
} from "@core/domain/types";
import { isReactionAoeCard } from "../utils/cardRules";

export interface SpotlightState {
  active: boolean;
  playerIds: Set<string>;
  responderId: string | null;
}

export interface ComputeSpotlightParams {
  displayInFlightCards: InFlightCard[];
  arenaChain?: ArenaChainState;
  players: Player[];
  cardRulesCatalog?: CardRuleCatalog;
  activeResponderId: string | null;
  pendingLuckyDukePlayerId?: string | null;
  pendingElGringoVictimId?: string | null;
  isArenaExiting?: boolean;
}

function isCheckKind(kind?: string): boolean {
  return kind === "CHECK_SOURCE" || kind === "CHECK_RESULT";
}

function addPlayerIdByName(
  ids: Set<string>,
  players: Player[],
  name?: string
): void {
  if (!name) return;
  const match = players.find((p) => p.name === name);
  if (match) ids.add(match.id);
}

// Compute active spotlight targets for checks and AOE chains
export function computeSpotlightState(
  params: ComputeSpotlightParams
): SpotlightState {
  const {
    displayInFlightCards,
    arenaChain,
    players,
    cardRulesCatalog,
    activeResponderId,
    pendingLuckyDukePlayerId,
    pendingElGringoVictimId,
    isArenaExiting = false,
  } = params;
  const empty: SpotlightState = {
    active: false,
    playerIds: new Set<string>(),
    responderId: null,
  };
  if (displayInFlightCards.length === 0 || isArenaExiting) return empty;

  const entries = arenaChain?.entries || [];
  const lastCard = displayInFlightCards[displayInFlightCards.length - 1];
  const lastCardKind = lastCard?.kind ?? lastCard?.meta?.kind;
  const lastEntry = entries[entries.length - 1];
  const hasCheck = isCheckKind(lastCardKind) || isCheckKind(lastEntry?.kind);
  const hasAoe = displayInFlightCards.some((c) =>
    isReactionAoeCard(c.card.name, cardRulesCatalog)
  );
  if (!hasCheck && !hasAoe) return empty;

  const ids = new Set<string>();
  if (hasCheck) {
    let trailingStart = entries.length;
    while (trailingStart > 0 && isCheckKind(entries[trailingStart - 1].kind)) {
      trailingStart -= 1;
    }
    entries.slice(trailingStart).forEach((e) => {
      if (e.actorPlayerId) ids.add(e.actorPlayerId);
      if (e.targetPlayerId) ids.add(e.targetPlayerId);
    });
    if (ids.size === 0 && lastCard?.meta) {
      addPlayerIdByName(ids, players, lastCard.meta.actor);
      addPlayerIdByName(ids, players, lastCard.meta.target);
    }
    return { active: ids.size > 0, playerIds: ids, responderId: null };
  }

  const aoeResponderId =
    pendingLuckyDukePlayerId ?? pendingElGringoVictimId ?? activeResponderId;
  if (!aoeResponderId || arenaChain?.status !== "ACTIVE_CHAIN" || isArenaExiting) {
    return empty;
  }

  const aoeEntry = entries.find((e) =>
    isReactionAoeCard(e.card.name, cardRulesCatalog)
  );
  if (aoeEntry?.actorPlayerId) {
    ids.add(aoeEntry.actorPlayerId);
  } else {
    const aoeCard = displayInFlightCards.find((c) =>
      isReactionAoeCard(c.card.name, cardRulesCatalog)
    );
    addPlayerIdByName(ids, players, aoeCard?.meta?.actor);
  }
  ids.add(aoeResponderId);
  return { active: true, playerIds: ids, responderId: aoeResponderId };
}
