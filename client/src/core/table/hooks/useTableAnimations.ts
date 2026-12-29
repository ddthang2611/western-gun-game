import { useCallback, useEffect, useRef } from "react";
import type { ArenaChainState, Player } from "@core/domain/types";
import {
  ARENA_BATCH_STAGGER_MS,
  ARENA_EXIT_MS,
  ARENA_FLIGHT_MS,
  PLACEMENT_RETURN_MS,
  type HpDeltaPopup,
  type VfxBeam,
} from "../utils/flightAnchors";
import { useArenaFlights } from "./useArenaFlights";
import { useHpChangePopups } from "./useHpChangePopups";
import { useManagedTimeouts } from "./useManagedTimeouts";

export {
  ARENA_FLIGHT_MS,
  ARENA_BATCH_STAGGER_MS,
  ARENA_EXIT_MS,
  PLACEMENT_RETURN_MS,
};
export type { HpDeltaPopup, VfxBeam };

// Coordinate arena flights, VFX, and HP popups
export function useTableAnimations(
  myPlayerId: string,
  arenaChain?: ArenaChainState,
  players: Player[] = []
) {
  const { scheduleTimeout, clearAllTimeouts } = useManagedTimeouts();
  const myPlayerIdRef = useRef(myPlayerId);
  const checkResultHoldUntilRef = useRef(0);

  useEffect(() => {
    myPlayerIdRef.current = myPlayerId;
  }, [myPlayerId]);

  const {
    flyingCards,
    visibleArenaCards,
    isArenaExiting,
    isStepAnimating,
    isArenaBlockingActions,
    concealedHandCardIds,
    concealedInPlayCardIds,
    vfxBeams,
    enqueueFlight,
    concealHandCards,
    triggerVfx,
    resetFlights,
  } = useArenaFlights({
    myPlayerId,
    myPlayerIdRef,
    arenaChain,
    scheduleTimeout,
    checkResultHoldUntilRef,
  });

  const {
    hpPopups,
    displayedHpByPlayerId,
    displayedDeadByPlayerId,
    resetHpPopups,
  } = useHpChangePopups({
    myPlayerIdRef,
    arenaEntries: arenaChain?.entries,
    players,
    scheduleTimeout,
    checkResultHoldUntilRef,
  });

  const resetAnimations = useCallback(() => {
    clearAllTimeouts();
    resetFlights();
    resetHpPopups();
  }, [clearAllTimeouts, resetFlights, resetHpPopups]);

  return {
    flyingCards,
    visibleArenaCards,
    isArenaExiting,
    isStepAnimating,
    isArenaBlockingActions,
    concealedHandCardIds,
    concealedInPlayCardIds,
    vfxBeams,
    hpPopups,
    displayedHpByPlayerId,
    displayedDeadByPlayerId,
    scheduleTimeout,
    enqueueFlight,
    concealHandCards,
    triggerVfx,
    resetAnimations,
  };
}
