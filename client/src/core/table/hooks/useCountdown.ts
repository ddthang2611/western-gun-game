import { useEffect, useState } from "react";

export interface CountdownTimerInput {
  remainingMs: number;
  durationMs: number;
  isPaused?: boolean;
}

export interface CountdownResult {
  remainingMs: number | null;
  seconds: number | null;
  tone: "normal" | "warn" | "urgent" | null;
}

const WARN_SECONDS = 10;
const URGENT_SECONDS = 5;

// Live countdown resynced on each server snapshot (stateSeq)
export function useCountdown(
  turnTimer: CountdownTimerInput | null | undefined,
  stateSeq?: number,
  isPaused = false
): CountdownResult {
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
    if (turnTimer.isPaused || isPaused) {
      return () => window.clearTimeout(syncId);
    }
    const intervalId = window.setInterval(() => {
      setLiveRemainingMs(Math.max(0, initialMs - (Date.now() - syncedAt)));
    }, 250);
    return () => {
      window.clearTimeout(syncId);
      window.clearInterval(intervalId);
    };
  }, [turnTimer, stateSeq, isPaused]);

  const remainingMs = turnTimer
    ? liveRemainingMs ?? turnTimer.remainingMs
    : null;
  const seconds =
    remainingMs !== null ? Math.max(0, Math.ceil(remainingMs / 1000)) : null;
  const tone =
    seconds === null
      ? null
      : seconds <= URGENT_SECONDS
      ? "urgent"
      : seconds <= WARN_SECONDS
      ? "warn"
      : "normal";

  return { remainingMs, seconds, tone };
}
