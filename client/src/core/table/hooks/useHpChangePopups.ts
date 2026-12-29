import { useCallback, useEffect, useRef, useState } from "react";
import type { ArenaCardEntry, Player } from "@core/domain/types";
import { resolveHpPoint, type HpDeltaPopup } from "../utils/flightAnchors";
import { CHECK_HP_HOLD_MS } from "./useArenaFlights";

export interface UseHpChangePopupsParams {
  myPlayerIdRef: React.MutableRefObject<string>;
  arenaEntries?: ArenaCardEntry[];
  players: Player[];
  scheduleTimeout: (fn: () => void, delayMs: number) => void;
  checkResultHoldUntilRef: React.MutableRefObject<number>;
}

// Delay check HP/death updates and spawn popups
export function useHpChangePopups({
  myPlayerIdRef,
  arenaEntries,
  players,
  scheduleTimeout,
  checkResultHoldUntilRef,
}: UseHpChangePopupsParams) {
  const [hpPopups, setHpPopups] = useState<HpDeltaPopup[]>([]);
  const [displayedHpByPlayerId, setDisplayedHpByPlayerId] = useState<
    Record<string, number>
  >({});
  const [displayedDeadByPlayerId, setDisplayedDeadByPlayerId] = useState<
    Record<string, boolean>
  >({});

  const popupSeqRef = useRef(0);
  const prevPlayerStatsRef = useRef<Map<string, { hp: number; isDead: boolean }>>(
    new Map()
  );
  const pendingHpDelayCountRef = useRef<Map<string, number>>(new Map());

  const resetHpPopups = useCallback(() => {
    setHpPopups([]);
    setDisplayedHpByPlayerId({});
    setDisplayedDeadByPlayerId({});
    prevPlayerStatsRef.current.clear();
    pendingHpDelayCountRef.current.clear();
    checkResultHoldUntilRef.current = 0;
  }, [checkResultHoldUntilRef]);

  const spawnHpPopup = useCallback(
    (playerId: string, delta: number, myId: string) => {
      if (delta === 0) return;
      const pt = resolveHpPoint(playerId, myId);
      if (!pt) return;
      popupSeqRef.current += 1;
      const popup: HpDeltaPopup = {
        id: `hpp_${popupSeqRef.current}`,
        x: pt.x,
        y: pt.y,
        delta,
      };
      setHpPopups((prev) => [...prev, popup]);
      scheduleTimeout(() => {
        setHpPopups((prev) => prev.filter((item) => item.id !== popup.id));
      }, 2150);
    },
    [scheduleTimeout]
  );

  useEffect(() => {
    if (players.length === 0) return;

    const now = Date.now();
    const myId = myPlayerIdRef.current;
    const prevStats = prevPlayerStatsRef.current;
    const entries = arenaEntries || [];
    const lastEntry = entries.length > 0 ? entries[entries.length - 1] : undefined;
    const hasActiveCheck =
      lastEntry?.kind === "CHECK_SOURCE" || lastEntry?.kind === "CHECK_RESULT";

    const holdUpdates: Array<{
      id: string;
      hp: number;
      isDead: boolean;
      delayMs: number;
      delta: number;
    }> = [];
    const immediatePopups: Array<{ id: string; delta: number }> = [];

    for (const player of players) {
      const prev = prevStats.get(player.id);
      const nextHp = player.hp;
      const nextDead = Boolean(player.isDead);
      prevStats.set(player.id, { hp: nextHp, isDead: nextDead });

      if (!prev) continue;

      const delta = nextHp - prev.hp;
      const died = !prev.isDead && nextDead;
      if (delta === 0 && !died) continue;

      const isCheckWindow = now < checkResultHoldUntilRef.current || hasActiveCheck;
      if (isCheckWindow && (delta < 0 || died)) {
        const delayMs =
          checkResultHoldUntilRef.current > now
            ? checkResultHoldUntilRef.current - now
            : CHECK_HP_HOLD_MS;
        holdUpdates.push({
          id: player.id,
          hp: prev.hp,
          isDead: prev.isDead,
          delayMs,
          delta,
        });
      } else if (delta !== 0) {
        immediatePopups.push({ id: player.id, delta });
      }
    }

    if (holdUpdates.length > 0) {
      const holdCounts = pendingHpDelayCountRef.current;
      const newlyHeld = holdUpdates.filter((h) => (holdCounts.get(h.id) ?? 0) === 0);
      for (const h of holdUpdates) {
        holdCounts.set(h.id, (holdCounts.get(h.id) ?? 0) + 1);
      }

      if (newlyHeld.length > 0) {
        scheduleTimeout(() => {
          setDisplayedHpByPlayerId((curr) => {
            const next = { ...curr };
            let changed = false;
            for (const h of newlyHeld) {
              if (!Object.prototype.hasOwnProperty.call(next, h.id)) {
                next[h.id] = h.hp;
                changed = true;
              }
            }
            return changed ? next : curr;
          });
          setDisplayedDeadByPlayerId((curr) => {
            const next = { ...curr };
            let changed = false;
            for (const h of newlyHeld) {
              if (!Object.prototype.hasOwnProperty.call(next, h.id) && !h.isDead) {
                next[h.id] = false;
                changed = true;
              }
            }
            return changed ? next : curr;
          });
        }, 0);
      }

      for (const h of holdUpdates) {
        scheduleTimeout(() => {
          const remaining = (pendingHpDelayCountRef.current.get(h.id) ?? 1) - 1;
          if (remaining <= 0) {
            pendingHpDelayCountRef.current.delete(h.id);
            setDisplayedHpByPlayerId((curr) => {
              if (!Object.prototype.hasOwnProperty.call(curr, h.id)) return curr;
              const next = { ...curr };
              delete next[h.id];
              return next;
            });
            setDisplayedDeadByPlayerId((curr) => {
              if (!Object.prototype.hasOwnProperty.call(curr, h.id)) return curr;
              const next = { ...curr };
              delete next[h.id];
              return next;
            });
          } else {
            pendingHpDelayCountRef.current.set(h.id, remaining);
          }
          if (h.delta !== 0) {
            spawnHpPopup(h.id, h.delta, myPlayerIdRef.current);
          }
        }, h.delayMs);
      }
    }

    if (immediatePopups.length > 0) {
      scheduleTimeout(() => {
        for (const item of immediatePopups) {
          spawnHpPopup(item.id, item.delta, myId);
        }
      }, 0);
    }
  }, [
    arenaEntries,
    checkResultHoldUntilRef,
    myPlayerIdRef,
    players,
    scheduleTimeout,
    spawnHpPopup,
  ]);

  return {
    hpPopups,
    displayedHpByPlayerId,
    displayedDeadByPlayerId,
    resetHpPopups,
  };
}
