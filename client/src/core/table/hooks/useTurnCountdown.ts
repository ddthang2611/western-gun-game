import { useEffect, useState } from "react";

export interface TurnTimerInfo {
  remainingMs: number;
  durationMs: number;
  isPaused?: boolean;
}

// Compute live remaining countdown seconds
export function useTurnCountdown(
  turnTimer: TurnTimerInfo | null | undefined,
  stateSeq: number | undefined,
  isLocked: boolean,
  isArenaLocked: boolean
): number | null {
  const [liveRemainingMs, setLiveRemainingMs] = useState<number | null>(
    turnTimer ? turnTimer.remainingMs : null
  );

  useEffect(() => {
    if (!turnTimer) {
      const clearId = window.setTimeout(() => setLiveRemainingMs(null), 0);
      return () => window.clearTimeout(clearId);
    }
    const syncedAt = Date.now();
    const initialMs = turnTimer.remainingMs;
    const syncId = window.setTimeout(() => setLiveRemainingMs(initialMs), 0);
    if (turnTimer.isPaused || isLocked || isArenaLocked) {
      return () => window.clearTimeout(syncId);
    }
    const intervalId = window.setInterval(() => {
      setLiveRemainingMs(Math.max(0, initialMs - (Date.now() - syncedAt)));
    }, 250);
    return () => {
      window.clearTimeout(syncId);
      window.clearInterval(intervalId);
    };
  }, [turnTimer, stateSeq, isLocked, isArenaLocked]);

  if (!turnTimer) return null;
  const ms = liveRemainingMs ?? turnTimer.remainingMs;
  return Math.max(0, Math.ceil(ms / 1000));
}
