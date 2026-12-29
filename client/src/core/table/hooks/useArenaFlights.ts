import { useCallback, useMemo, useRef, useState } from "react";
import type {
  ArenaCardEntry,
  ArenaChainState,
  InFlightCard,
} from "@core/domain/types";
import {
  ARENA_ANCHOR,
  ARENA_BATCH_STAGGER_MS,
  ARENA_CHECK_RESULT_ANCHOR,
  ARENA_CHECK_SOURCE_ANCHOR,
  ARENA_END_ANCHOR,
  ARENA_EXIT_MS,
  ARENA_FLIGHT_MS,
  PLACEMENT_RETURN_MS,
  VFX_COLORS,
  isBoardPlacementEntry,
  normImg,
  resolveCharacterPoint,
  resolveDestinationAnchor,
  resolveOriginAnchor,
  toInFlightCard,
  type FlyingCardItem,
  type VfxBeam,
} from "../utils/flightAnchors";
import { useEffect } from "react";

export const CHECK_READ_PAUSE_MS = 4000;
export const CHECK_HP_HOLD_MS = 4200;
export const CHECK_MULTI_EXTRA_MS = 600;

export interface UseArenaFlightsParams {
  myPlayerId: string;
  myPlayerIdRef: React.MutableRefObject<string>;
  arenaChain?: ArenaChainState;
  scheduleTimeout: (fn: () => void, delayMs: number) => void;
  checkResultHoldUntilRef: React.MutableRefObject<number>;
}

// Manage flying cards, arena entries, and VFX beams
export function useArenaFlights({
  myPlayerId,
  myPlayerIdRef,
  arenaChain,
  scheduleTimeout,
  checkResultHoldUntilRef,
}: UseArenaFlightsParams) {
  const [flyingCards, setFlyingCards] = useState<FlyingCardItem[]>([]);
  const [concealedHandCardIds, setConcealedHandCardIds] = useState<string[]>([]);
  const [returningInPlayCardIds, setReturningInPlayCardIds] = useState<string[]>([]);
  const [vfxBeams, setVfxBeams] = useState<VfxBeam[]>([]);
  const [landedEntryIds, setLandedEntryIds] = useState<string[]>(() =>
    (arenaChain?.entries || []).map((e) => e.id)
  );
  const [exitingCards, setExitingCards] = useState<InFlightCard[]>([]);
  const [pendingReadPauseCount, setPendingReadPauseCount] = useState(0);
  const [isPlacementReturning, setIsPlacementReturning] = useState(false);

  const vfxSeqRef = useRef(0);
  const myHandFlightEndAtRef = useRef(0);
  const prevArenaRef = useRef<{
    initialized: boolean;
    chainId: string;
    entries: ArenaCardEntry[];
  }>({
    initialized: false,
    chainId: arenaChain?.chainId ?? "",
    entries: arenaChain?.entries ?? [],
  });

  const resetFlights = useCallback(() => {
    setFlyingCards([]);
    setConcealedHandCardIds([]);
    setReturningInPlayCardIds([]);
    setVfxBeams([]);
    setLandedEntryIds([]);
    setExitingCards([]);
    setPendingReadPauseCount(0);
    setIsPlacementReturning(false);
    prevArenaRef.current = { initialized: false, chainId: "", entries: [] };
  }, []);

  const enqueueFlight = useCallback(
    (
      fromSelector: string,
      toSelector: string,
      options?: Omit<FlyingCardItem, "id" | "fromSelector" | "toSelector">
    ) => {
      const durationMs = options?.durationMs ?? ARENA_FLIGHT_MS;
      if (toSelector.includes("my-hand")) {
        const endAt = Date.now() + durationMs;
        if (endAt > myHandFlightEndAtRef.current) {
          myHandFlightEndAtRef.current = endAt;
        }
      }
      const flight: FlyingCardItem = {
        id: `flt_${Date.now()}_${Math.random()}`,
        fromSelector,
        toSelector,
        cardImage: options?.cardImage,
        faceDown: options?.faceDown,
        label: options?.label,
        durationMs,
        startScale: options?.startScale,
        endScale: options?.endScale,
        fadeOutAtEnd: options?.fadeOutAtEnd,
        targetOffsetX: options?.targetOffsetX,
        arenaQueueIndex: options?.arenaQueueIndex,
        arenaQueueTotal: options?.arenaQueueTotal,
        splitQueueIndex: options?.splitQueueIndex,
        splitQueueTotal: options?.splitQueueTotal,
      };
      setFlyingCards((prev) => [...prev, flight]);
      scheduleTimeout(() => {
        setFlyingCards((prev) => prev.filter((f) => f.id !== flight.id));
      }, durationMs + 40);
    },
    [scheduleTimeout]
  );

  const concealHandCards = useCallback(
    (cardIds: string[]) => {
      if (cardIds.length === 0) return;
      const idSet = new Set(cardIds);
      setConcealedHandCardIds((prev) => Array.from(new Set([...prev, ...cardIds])));

      let retriedForArena = false;
      const revealWhenLanded = () => {
        const remaining = myHandFlightEndAtRef.current - Date.now();
        if (remaining > 40) {
          retriedForArena = true;
          scheduleTimeout(revealWhenLanded, Math.min(remaining + 30, 1600));
          return;
        }
        if (!retriedForArena) {
          retriedForArena = true;
          scheduleTimeout(revealWhenLanded, ARENA_FLIGHT_MS + 120);
          return;
        }
        setConcealedHandCardIds((prev) => prev.filter((id) => !idSet.has(id)));
      };
      scheduleTimeout(revealWhenLanded, 120);
    },
    [scheduleTimeout]
  );

  const triggerVfx = useCallback(
    (
      type: VfxBeam["type"],
      targetId?: string,
      aoeHeal = false,
      sourceId?: string
    ) => {
      if (type === "draw") return;

      const myId = myPlayerIdRef.current;
      const beams: VfxBeam[] = [];
      const nextBeamId = (suffix: string) => {
        vfxSeqRef.current += 1;
        return `vfx_${vfxSeqRef.current}_${suffix}`;
      };

      const pushBeam = (
        suffix: string,
        x1: number,
        y1: number,
        x2: number,
        y2: number
      ) => {
        beams.push({
          id: nextBeamId(suffix),
          x1,
          y1,
          x2,
          y2,
          color: VFX_COLORS[type],
          type,
        });
      };

      if (targetId && !aoeHeal) {
        const dstPt = resolveCharacterPoint(targetId, myId);
        if (!dstPt) return;

        if (!sourceId || sourceId === targetId) {
          pushBeam("self", dstPt.x, dstPt.y, dstPt.x, dstPt.y);
        } else {
          const srcPt = resolveCharacterPoint(sourceId, myId);
          if (!srcPt) return;
          pushBeam("single", srcPt.x, srcPt.y, dstPt.x, dstPt.y);
        }
      } else {
        const srcPt = sourceId ? resolveCharacterPoint(sourceId, myId) : null;
        if (sourceId && !srcPt) return;

        const targetIds = Array.from(
          new Set(
            Array.from(
              document.querySelectorAll<HTMLElement>(
                '[data-flight-anchor^="seat-"]:not([data-dead="true"]), .opponent-seat:not(.opponent-seat--dead)'
              )
            )
              .map((seat) =>
                (seat.getAttribute("data-flight-anchor") || seat.id).replace(/^seat-/, "")
              )
              .filter((id) => Boolean(id) && id !== sourceId)
          )
        );

        if (myId && myId !== sourceId) {
          targetIds.push(myId);
        }

        for (const tid of targetIds) {
          const dstPt = resolveCharacterPoint(tid, myId);
          if (!dstPt) continue;
          if (srcPt) {
            pushBeam(`aoe_${tid}`, srcPt.x, srcPt.y, dstPt.x, dstPt.y);
          } else {
            pushBeam(`pulse_${tid}`, dstPt.x, dstPt.y, dstPt.x, dstPt.y);
          }
        }

        if (type === "heal" && srcPt) {
          pushBeam("actor_heal", srcPt.x, srcPt.y, srcPt.x, srcPt.y);
        }
      }

      if (beams.length > 0) {
        setVfxBeams((prev) => [...prev, ...beams]);
        scheduleTimeout(() => {
          setVfxBeams((prev) =>
            prev.filter((b) => !beams.some((nb) => nb.id === b.id))
          );
        }, 700);
      }
    },
    [myPlayerIdRef, scheduleTimeout]
  );

  // Sync arena entries and return flights
  useEffect(() => {
    const prev = prevArenaRef.current;
    const nextEntries = arenaChain?.entries ?? [];
    const nextChainId = arenaChain?.chainId ?? "";
    const myId = myPlayerIdRef.current;

    if (!prev.initialized) {
      if (nextEntries.length > 0) {
        scheduleTimeout(() => {
          setLandedEntryIds(nextEntries.map((e) => e.id));
        }, 0);
      }
      prevArenaRef.current = {
        initialized: true,
        chainId: nextChainId,
        entries: nextEntries,
      };
      return;
    }

    const prevChainEnded =
      prev.entries.length > 0 &&
      (nextEntries.length === 0 || (nextChainId !== "" && nextChainId !== prev.chainId));

    if (prevChainEnded) {
      const placementReturns: ArenaCardEntry[] = [];
      const nonPlacementCleared: ArenaCardEntry[] = [];

      for (const oldEntry of prev.entries) {
        const destAnchor = resolveDestinationAnchor(oldEntry, myId);
        if (destAnchor) {
          placementReturns.push(oldEntry);
        } else {
          nonPlacementCleared.push(oldEntry);
        }
      }

      if (placementReturns.length > 0) {
        const returnIds = placementReturns.map((e) => e.card.id);
        scheduleTimeout(() => {
          setReturningInPlayCardIds((curr) =>
            Array.from(new Set([...curr, ...returnIds]))
          );
          setIsPlacementReturning(true);
        }, 0);

        placementReturns.forEach((entry, idx) => {
          const destAnchor = resolveDestinationAnchor(entry, myId);
          if (!destAnchor) return;
          const isHandReturn = entry.destinationZone === "HAND";
          scheduleTimeout(() => {
            enqueueFlight(ARENA_ANCHOR, destAnchor, {
              faceDown: false,
              cardImage: normImg(entry.card.image),
              label: entry.card.name,
              durationMs: PLACEMENT_RETURN_MS,
              startScale: 1,
              endScale: isHandReturn ? 0.9 : 0.45,
              fadeOutAtEnd: true,
            });
          }, idx * 80);
        });

        const totalReturnMs = (placementReturns.length - 1) * 80 + PLACEMENT_RETURN_MS;
        scheduleTimeout(() => {
          const idSet = new Set(returnIds);
          setReturningInPlayCardIds((curr) => curr.filter((id) => !idSet.has(id)));
          setIsPlacementReturning(false);
        }, totalReturnMs);
      }

      if (nonPlacementCleared.length > 0 && nextEntries.length === 0) {
        const exitingSnapshot = nonPlacementCleared.map(toInFlightCard);
        scheduleTimeout(() => {
          setExitingCards(exitingSnapshot);
        }, 0);
        scheduleTimeout(() => {
          setExitingCards((curr) => (curr === exitingSnapshot ? [] : curr));
        }, ARENA_EXIT_MS);
      } else {
        scheduleTimeout(() => {
          setExitingCards([]);
        }, 0);
      }
    }

    const prevIdSet =
      prev.chainId === nextChainId
        ? new Set(prev.entries.map((e) => e.id))
        : new Set<string>();
    const newlyAdded = nextEntries.filter((e) => !prevIdSet.has(e.id));

    if (nextEntries.length === 0) {
      if (prev.entries.length > 0) {
        scheduleTimeout(() => {
          setLandedEntryIds([]);
          setPendingReadPauseCount(0);
        }, 0);
      }
    } else if (newlyAdded.length > 0) {
      const resetPrevLanded = prev.chainId !== nextChainId;
      const isCheckEntry = (e: ArenaCardEntry) =>
        e.kind === "CHECK_SOURCE" || e.kind === "CHECK_RESULT";
      const hasNewNonCheck = newlyAdded.some((e) => !isCheckEntry(e));
      const prevCheckIds = new Set(
        prev.entries.filter(isCheckEntry).map((e) => e.id)
      );
      const nextIdSet = new Set(nextEntries.map((e) => e.id));
      const addedCheckCount = newlyAdded.filter(
        (e) => e.kind === "CHECK_RESULT"
      ).length;
      const multiExtra = addedCheckCount >= 2 ? CHECK_MULTI_EXTRA_MS : 0;

      if (hasNewNonCheck) {
        checkResultHoldUntilRef.current = 0;
      }

      scheduleTimeout(() => {
        if (resetPrevLanded) {
          setLandedEntryIds([]);
        } else if (hasNewNonCheck) {
          setLandedEntryIds((curr) =>
            curr.filter((id) => nextIdSet.has(id) && !prevCheckIds.has(id))
          );
        }
        setExitingCards([]);
      }, 0);

      let trailingCheckStart = nextEntries.length;
      while (trailingCheckStart > 0 && isCheckEntry(nextEntries[trailingCheckStart - 1])) {
        trailingCheckStart -= 1;
      }
      const trailingCheckSources = nextEntries
        .slice(trailingCheckStart)
        .filter((e) => e.kind === "CHECK_SOURCE");
      const hasCheckSource = trailingCheckSources.length > 0;
      const trailingCheckResults = nextEntries
        .slice(trailingCheckStart)
        .filter((e) => e.kind === "CHECK_RESULT");
      const nonCheckEntries = nextEntries.filter((e) => !isCheckEntry(e));

      newlyAdded.forEach((entry, idx) => {
        const launchDelay = idx * ARENA_BATCH_STAGGER_MS;
        const fromAnchor = resolveOriginAnchor(entry, myId);
        const toAnchor =
          entry.kind === "CHECK_SOURCE"
            ? ARENA_CHECK_SOURCE_ANCHOR
            : entry.kind === "CHECK_RESULT"
            ? ARENA_CHECK_RESULT_ANCHOR
            : ARENA_END_ANCHOR;
        const arenaQueueIndex = nextEntries.findIndex((e) => e.id === entry.id);
        const arenaQueueTotal = nextEntries.length;
        let splitQueueIndex = 0;
        let splitQueueTotal = 1;
        if (entry.kind === "CHECK_SOURCE") {
          const sIdx = trailingCheckSources.findIndex((e) => e.id === entry.id);
          splitQueueIndex = sIdx >= 0 ? sIdx : 0;
          splitQueueTotal = Math.max(1, trailingCheckSources.length);
        } else if (entry.kind === "CHECK_RESULT") {
          const rIdx = trailingCheckResults.findIndex((e) => e.id === entry.id);
          splitQueueIndex = rIdx >= 0 ? rIdx : 0;
          splitQueueTotal = Math.max(1, trailingCheckResults.length);
        } else {
          const nIdx = nonCheckEntries.findIndex((e) => e.id === entry.id);
          splitQueueIndex = nIdx >= 0 ? nIdx : 0;
          splitQueueTotal = Math.max(1, nonCheckEntries.length);
        }

        if (entry.kind === "CHECK_RESULT") {
          const holdUntil =
            Date.now() + launchDelay + ARENA_FLIGHT_MS + CHECK_HP_HOLD_MS + multiExtra;
          if (holdUntil > checkResultHoldUntilRef.current) {
            checkResultHoldUntilRef.current = holdUntil;
          }
        }

        scheduleTimeout(() => {
          enqueueFlight(fromAnchor, toAnchor, {
            faceDown: false,
            cardImage: normImg(entry.card.image),
            label: entry.card.name,
            durationMs: ARENA_FLIGHT_MS,
            endScale: 1,
            fadeOutAtEnd: false,
            arenaQueueIndex: arenaQueueIndex >= 0 ? arenaQueueIndex : idx,
            arenaQueueTotal,
            splitQueueIndex,
            splitQueueTotal,
            hasCheckSource,
          });
        }, launchDelay);

        scheduleTimeout(() => {
          setLandedEntryIds((curr) =>
            curr.includes(entry.id) ? curr : [...curr, entry.id]
          );
          setPendingReadPauseCount((c) => c + 1);
          if (entry.vfxType) {
            triggerVfx(
              entry.vfxType,
              entry.vfxTargetId,
              Boolean(entry.vfxAoe),
              entry.actorPlayerId
            );
          }
          const readPauseMs =
            entry.kind === "CHECK_RESULT" ? CHECK_READ_PAUSE_MS + multiExtra : 380;
          scheduleTimeout(() => {
            setPendingReadPauseCount((c) => Math.max(0, c - 1));
          }, readPauseMs);
        }, launchDelay + ARENA_FLIGHT_MS);
      });
    } else if ((arenaChain?.stepLockRemainingMs ?? 0) === 0) {
      scheduleTimeout(() => {
        const allIds = nextEntries.map((e) => e.id);
        setLandedEntryIds((curr) =>
          allIds.every((id) => curr.includes(id))
            ? curr
            : Array.from(new Set([...curr, ...allIds]))
        );
        setPendingReadPauseCount(0);
      }, 0);
    }

    prevArenaRef.current = {
      initialized: true,
      chainId: nextChainId,
      entries: nextEntries,
    };
  }, [
    arenaChain,
    checkResultHoldUntilRef,
    enqueueFlight,
    myPlayerIdRef,
    scheduleTimeout,
    triggerVfx,
  ]);

  const concealedInPlayCardIds = useMemo(() => {
    const ids = new Set<string>(returningInPlayCardIds);
    for (const entry of arenaChain?.entries || []) {
      if (isBoardPlacementEntry(entry)) {
        ids.add(entry.card.id);
      }
    }
    return Array.from(ids);
  }, [arenaChain?.entries, returningInPlayCardIds]);

  const activeRevealHandIds = useMemo(() => {
    const ids: string[] = [];
    for (const entry of arenaChain?.entries || []) {
      if (
        entry.kind === "REVEAL_CARD" &&
        entry.destinationZone === "HAND" &&
        entry.destinationPlayerId === myPlayerId
      ) {
        ids.push(entry.card.id);
      }
    }
    return ids;
  }, [arenaChain?.entries, myPlayerId]);

  const combinedHiddenHandIds = useMemo(
    () => Array.from(new Set([...concealedHandCardIds, ...activeRevealHandIds])),
    [concealedHandCardIds, activeRevealHandIds]
  );

  const landedSet = useMemo(() => new Set(landedEntryIds), [landedEntryIds]);

  const visibleArenaCards: InFlightCard[] = useMemo(() => {
    const entries = arenaChain?.entries || [];
    if (entries.length > 0) {
      return entries.filter((e) => landedSet.has(e.id)).map(toInFlightCard);
    }
    return exitingCards;
  }, [arenaChain?.entries, exitingCards, landedSet]);

  const hasUnlandedEntries = useMemo(
    () => (arenaChain?.entries || []).some((e) => !landedSet.has(e.id)),
    [arenaChain?.entries, landedSet]
  );

  const isArenaExiting =
    (arenaChain?.entries?.length ?? 0) === 0 && exitingCards.length > 0;
  const isStepAnimating = hasUnlandedEntries || pendingReadPauseCount > 0;
  const isArenaBlockingActions =
    Boolean(
      arenaChain &&
        (arenaChain.status !== "IDLE" || arenaChain.entries.length > 0)
    ) ||
    isArenaExiting ||
    isPlacementReturning;

  return {
    flyingCards,
    visibleArenaCards,
    isArenaExiting,
    isStepAnimating,
    isArenaBlockingActions,
    concealedHandCardIds: combinedHiddenHandIds,
    concealedInPlayCardIds,
    vfxBeams,
    enqueueFlight,
    concealHandCards,
    triggerVfx,
    resetFlights,
  };
}
