import { EngineCard } from "../../engine/types/cards";
import { EnginePlayer } from "../../engine/types/state";
import { GameEngine } from "../../engine/game_engine";
import { FilteredWorldSnapshot } from "../../engine/core/state/fog_of_war";
import { DistanceCalculator } from "../../engine/core/board/distance_calculator";
import { CardRegistry } from "../../engine/rules/cards/card_registry";
import { SkillRegistry } from "../../engine/rules/cards/skill_registry";
import { SkillHooks } from "../../engine/rules/interact/skill_hooks";
import type { EventCapabilities } from "../../engine/rules/events/event_rule_types";
import type { StructuredLogEntry } from "./combat_log_formatter";
import type { CardRuleCatalog, PlayerCapabilitySummary } from "../../transport/protocol";

export interface ClientCardView extends EngineCard {
  range?: number;
}

export interface ClientEquipmentView {
  weapon?: ClientCardView;
  horseDef?: ClientCardView;
  horseOff?: ClientCardView;
  barrel?: ClientCardView;
  extra?: ClientCardView;
  extras: ClientCardView[];
}

export interface TableStatePayload extends Record<string, unknown> {
  roomId: string;
  matchId?: string;
  isHost: boolean;
  stateSeq: number;
  hostName?: string;
  hostInfo: string;
  matchPhase: FilteredWorldSnapshot["matchPhase"];
  roundNumber: number;
  myPlayerId: string;
  activePlayerId: string;
  sheriffId: string;
  direction: 1 | -1;
  currentPhase: 0 | 1 | 2 | 3;
  deckCount: number;
  discardCount: number;
  topDiscard?: ClientCardView;
  combatLog: string[];
  structuredCombatLog: StructuredLogEntry[];
  cardRulesCatalog: CardRuleCatalog;
  myCapabilities: PlayerCapabilitySummary;
  deadManReviveUsed?: boolean;
  eventCapabilities?: EventCapabilities;
  matchPaused: boolean;
  turnTimer: { remainingMs: number; durationMs: number; isPaused?: boolean } | null;
}

// Convert EngineCard for client UI
export function mapClientCard(card?: EngineCard): ClientCardView | undefined {
  if (!card) return undefined;
  return {
    ...card,
    range: card.weaponRange,
  };
}

// Convert equipment slots for UI
export function mapClientEquipments(
  equipments?: Partial<EnginePlayer["equipments"]>
): ClientEquipmentView {
  const eq = equipments || {};
  return {
    weapon: mapClientCard(eq.weapon),
    horseDef: mapClientCard(eq.horseDef),
    horseOff: mapClientCard(eq.horseOff),
    barrel: mapClientCard(eq.barrel),
    extra: mapClientCard(eq.extra),
    extras: Array.isArray(eq.extras)
      ? eq.extras
          .map((c: EngineCard) => mapClientCard(c))
          .filter((c: ClientCardView | undefined): c is ClientCardView => Boolean(c))
      : [],
  };
}

// Convert sanitized snapshot to client TableState
export function buildTableState(
  snapshot: FilteredWorldSnapshot,
  playerId: string,
  engine: GameEngine,
  combatLog: string[],
  matchPaused: boolean,
  isPlayerOnline?: (id: string) => boolean,
  matchId?: string,
  hostId?: string,
  structuredCombatLog: StructuredLogEntry[] = [],
  isPlayerBot?: (id: string) => boolean,
  turnTimer?: { remainingMs: number; durationMs: number; isPaused?: boolean } | null
): TableStatePayload {
  const simState = engine.getState();
  const myPlayer = snapshot.players.find((p) => p.id === playerId);
  const mySimPlayer = simState.players.get(playerId);
  const weaponRange = mySimPlayer
    ? DistanceCalculator.getAttackerWeaponRange(simState, mySimPlayer)
    : 1;

  const nameById = new Map<string, string>();
  snapshot.players.forEach((p) => nameById.set(p.id, p.name));

  const mappedPlayers = snapshot.players.map((p) => {
    const dist = DistanceCalculator.calculateDistance(simState, playerId, p.id);
    const isInRange = dist <= weaponRange;
    const online = isPlayerOnline ? isPlayerOnline(p.id) : !p.isDead;
    const isBot = isPlayerBot ? isPlayerBot(p.id) : false;

    return {
      id: p.id,
      name: p.name,
      seatIndex: p.seatIndex,
      isHost: Boolean(hostId && hostId === p.id),
      isBot,
      isReady: true,
      isOnline: online && (!p.isDead || Boolean(p.isGhost)),
      isDead: p.isDead,
      isGhost: Boolean(p.isGhost),
      hp: p.hp,
      maxHp: p.maxHp,
      role: p.role === "UNKNOWN" ? undefined : p.role,
      isSheriff: p.isSheriff,
      characters: p.characters,
      copiedCharacter: p.copiedCharacter ?? null,
      forcedPlayCardId: p.forcedPlayCardId ?? null,
      handCount: p.handCount,
      handCards: p.handCards?.map((c) => mapClientCard(c)),
      equipments: mapClientEquipments(p.equipments),
      greenCards: (p.greenCards || []).map((g) => ({
        ...g,
        card: mapClientCard(g.card),
      })),
      judgements: (p.judgements || []).map((j) => ({
        id: j.id,
        type: j.type,
        card: j.card ? mapClientCard(j.card) : undefined,
      })),
      hasJail: (p.judgements || []).some((j) => j.type === "JAIL"),
      hasDynamite: (p.judgements || []).some((j) => j.type === "DYNAMITE"),
      distanceFromMe: dist === Infinity ? 99 : dist,
      isInRange,
    };
  });

  let police = 0;
  let outlaw = 0;
  let renegade = 0;
  simState.players.forEach((p) => {
    if (!p.isDead && !p.isGhost) {
      if (p.role === "sheriff" || p.role === "deputy") police++;
      else if (p.role === "outlaw") outlaw++;
      else if (p.role === "renegade") renegade++;
    }
  });

  const now = Date.now();
  const rawArena = snapshot.arenaChain || {
    chainId: "",
    status: "IDLE" as const,
    entries: [],
    stepLockUntil: 0,
    settleUntil: 0,
  };
  const mappedArenaEntries = (rawArena.entries || []).map((entry) => ({
    ...entry,
    card: mapClientCard(entry.card),
  }));
  const mappedArenaChain = {
    chainId: rawArena.chainId,
    status: rawArena.status,
    entries: mappedArenaEntries,
    stepLockRemainingMs:
      rawArena.stepLockUntil > now ? rawArena.stepLockUntil - now : 0,
    settleRemainingMs:
      rawArena.settleUntil > now ? rawArena.settleUntil - now : 0,
  };

  const mappedInFlight = mappedArenaEntries.map((entry) => ({
    id: entry.id,
    card: entry.card,
    sourcePlayerName: entry.actorPlayerName,
    targetPlayerName: entry.targetPlayerName,
    actionText: entry.actionLabel,
    kind: entry.kind,
    outcome: entry.outcome,
    meta: {
      actor: entry.actorPlayerName,
      target: entry.targetPlayerName,
      kind: entry.kind,
      outcome: entry.outcome,
      actionLabel: entry.actionLabel,
    },
  }));

  const mappedMyPending = snapshot.myPendingReaction
    ? {
        ...snapshot.myPendingReaction,
        sourcePlayerName:
          snapshot.myPendingReaction.sourcePlayerId === "SYSTEM"
            ? "Event"
            : snapshot.myPendingReaction.sourcePlayerId === "ENV_DAMAGE"
            ? "Environment"
            : nameById.get(snapshot.myPendingReaction.sourcePlayerId) || "Unknown",
        sourceCard: mapClientCard(snapshot.myPendingReaction.sourceCard),
        ...(snapshot.myPendingReaction.ricochetTargetArea
          ? { ricochetTargetArea: snapshot.myPendingReaction.ricochetTargetArea }
          : {}),
        ...(snapshot.myPendingReaction.ricochetTargetCardId
          ? { ricochetTargetCardId: snapshot.myPendingReaction.ricochetTargetCardId }
          : {}),
      }
    : null;

  const mappedPendingReactions = (snapshot.pendingReactionTargets || []).map(
    ({ sourceCard: _sourceCard, ...summary }) => summary
  );

  const mappedGeneralStore = snapshot.generalStore
    ? {
        ...snapshot.generalStore,
        originPlayerName:
          nameById.get(snapshot.generalStore.originPlayerId) || "Unknown",
        currentPickerName: snapshot.generalStore.currentPickerId
          ? nameById.get(snapshot.generalStore.currentPickerId) || "Unknown"
          : null,
        pool: snapshot.generalStore.pool.map((c) => mapClientCard(c)),
      }
    : null;

  const mappedBrawlPick = snapshot.pendingBrawlPick
    ? {
        actorPlayerId: snapshot.pendingBrawlPick.actorPlayerId,
        actorPlayerName:
          nameById.get(snapshot.pendingBrawlPick.actorPlayerId) || "Unknown",
        currentTargetId: snapshot.pendingBrawlPick.currentTargetId,
        currentTargetName:
          nameById.get(snapshot.pendingBrawlPick.currentTargetId) || "Unknown",
        remainingCount: snapshot.pendingBrawlPick.remainingCount,
        sourceCard: mapClientCard(snapshot.pendingBrawlPick.sourceCard),
      }
    : null;

  const mappedLuckyDukePick = snapshot.pendingLuckyDukePick
    ? {
        playerId: snapshot.pendingLuckyDukePick.playerId,
        playerName: nameById.get(snapshot.pendingLuckyDukePick.playerId) || "Unknown",
        reason: snapshot.pendingLuckyDukePick.reason,
        drawnCards: snapshot.pendingLuckyDukePick.drawnCards.map((c) => ({
          ...mapClientCard(c),
          matches: c.matches,
        })),
      }
    : null;

  const mappedElGringoPick = snapshot.pendingElGringoPick
    ? {
        victimId: snapshot.pendingElGringoPick.victimId,
        victimName: nameById.get(snapshot.pendingElGringoPick.victimId) || "Unknown",
        attackerId: snapshot.pendingElGringoPick.attackerId,
        attackerName: nameById.get(snapshot.pendingElGringoPick.attackerId) || "Unknown",
        remainingSteals: snapshot.pendingElGringoPick.remainingSteals,
      }
    : null;

  const mappedVultureSamSplit = snapshot.pendingVultureSamSplit
    ? {
        victimId: snapshot.pendingVultureSamSplit.victimId,
        victimName:
          nameById.get(snapshot.pendingVultureSamSplit.victimId) ||
          snapshot.pendingVultureSamSplit.victimName ||
          "Unknown",
        currentPickerId: snapshot.pendingVultureSamSplit.currentPickerId,
        pickerOrder: [...snapshot.pendingVultureSamSplit.pickerOrder],
        handCount: snapshot.pendingVultureSamSplit.handCount,
        tableCards: snapshot.pendingVultureSamSplit.tableCards.map((entry) => ({
          area: entry.area,
          card: mapClientCard(entry.card),
          judgementType: entry.judgementType,
        })),
        remainingCount: snapshot.pendingVultureSamSplit.remainingCount,
      }
    : null;

  const hostName = hostId ? nameById.get(hostId) : undefined;
  const activeSkillDefs = mySimPlayer
    ? SkillRegistry.getActiveDefinitions(mySimPlayer, simState)
    : [];
  const activeSkills = activeSkillDefs
    .filter((d) => Boolean(d.activeSkill))
    .map((d) => {
      const spec = d.activeSkill!;
      const usedThisTurn =
        spec.code === "JOSE_DELGADO_DRAW"
          ? simState.joseDelgadoCountThisTurn
          : spec.code === "DOC_HOLYDAY_BANG"
          ? simState.docHolydayUsedThisTurn
          : 0;
      return {
        code: spec.code,
        characterId: d.id,
        characterName: d.name,
        handDiscardCost: spec.handDiscardCost,
        requiresBlueHandCard: spec.requiresBlueHandCard,
        hpSacrificeCost: spec.hpSacrificeCost,
        minHpBeforeUse: spec.minHpBeforeUse,
        requiresInjured: spec.requiresInjured,
        requiresWeaponRangeTarget: spec.requiresWeaponRangeTarget,
        allowOutOfTurn: spec.allowOutOfTurn,
        maxUsesPerTurn: spec.maxUsesPerTurn,
        usedThisTurn,
      };
    });
  const myCapabilities: PlayerCapabilitySummary = {
    canPlayMissedAsBang: activeSkillDefs.some((d) =>
      Boolean(d.substitution?.allowMissedAsBang)
    ),
    canPlayBangAsMissed: activeSkillDefs.some((d) =>
      Boolean(d.substitution?.allowBangAsMissed)
    ),
    canPlayAnyHandAsMissed: activeSkillDefs.some((d) =>
      Boolean(d.substitution?.allowAnyHandAsMissed)
    ),
    canSidKetchumRescue: activeSkillDefs.some(
      (d) => d.activeSkill?.code === "SID_KETCHUM_HEAL"
    ),
    phase3HandLimit: mySimPlayer
      ? SkillHooks.getPhase3HandLimit(mySimPlayer, simState)
      : myPlayer?.hp ?? 0,
    activeSkills,
  };

  return {
    roomId: snapshot.roomId,
    matchId,
    isHost: Boolean(hostId && hostId === playerId),
    stateSeq: snapshot.stateSeq,
    hostName,
    hostInfo: hostName ? `Host: ${hostName}` : snapshot.roomId,
    matchPhase: snapshot.matchPhase,
    roundNumber: snapshot.roundNumber,
    myPlayerId: playerId,
    players: mappedPlayers,
    activePlayerId: snapshot.turnPlayerId,
    sheriffId: snapshot.sheriffId,
    direction: snapshot.direction,
    currentPhase: snapshot.currentPhase as 0 | 1 | 2 | 3,
    deckCount: snapshot.deckCount,
    discardCount: snapshot.discardCount,
    topDiscard: mapClientCard(snapshot.topDiscardCard),
    activeEvent: snapshot.activeEvent,
    eventDeckCount: snapshot.eventDeckCount,
    deadManReviveUsed: Boolean(snapshot.deadManReviveUsed),
    eventCapabilities: snapshot.eventCapabilities,
    is3PlayerVariant: snapshot.is3PlayerVariant,
    expansions: snapshot.expansions,
    dualCharacterMode: snapshot.dualCharacterMode,
    hpRule: snapshot.hpRule,
    pendingCharacterSelect: snapshot.pendingCharacterSelect,
    pendingTurnStartChoice: snapshot.pendingTurnStartChoice,
    pendingPhase1Choice: snapshot.pendingPhase1Choice,
    inFlightCards: mappedInFlight,
    arenaChain: mappedArenaChain,
    combatLog: combatLog.slice(0, 100),
    structuredCombatLog: structuredCombatLog.slice(0, 100),
    roleCounts: { police, outlaw, renegade },
    myRole: snapshot.myState?.role || undefined,
    myHp: myPlayer?.hp ?? 0,
    myMaxHp: myPlayer?.maxHp ?? 0,
    myIsGhost: Boolean(myPlayer?.isGhost),
    myCopiedCharacter: myPlayer?.copiedCharacter ?? null,
    myForcedPlayCardId: myPlayer?.forcedPlayCardId ?? null,
    myHand: (snapshot.myState?.handCards || []).map((c) => mapClientCard(c)),
    myEquipments: mapClientEquipments(myPlayer?.equipments),
    myGreenCards: (myPlayer?.greenCards || []).map((g) => ({
      ...g,
      card: mapClientCard(g.card),
    })),
    myJudgements: {
      hasJail: (myPlayer?.judgements || []).some((j) => j.type === "JAIL"),
      hasDynamite: (myPlayer?.judgements || []).some((j) => j.type === "DYNAMITE"),
    },
    myPendingReaction: mappedMyPending,
    pendingReactions: mappedPendingReactions,
    generalStore: mappedGeneralStore,
    pendingBrawlPick: mappedBrawlPick,
    pendingLuckyDukePick: mappedLuckyDukePick,
    pendingElGringoPick: mappedElGringoPick,
    pendingVultureSamSplit: mappedVultureSamSplit,
    gameOver: snapshot.gameOver || null,
    matchPaused,
    turnTimer: turnTimer ?? null,
    cardRulesCatalog: CardRegistry.exportClientRulesCatalog(),
    myCapabilities,
  };
}
