import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Character } from "@core/domain/types";
import type { HpRuleType } from "./types";

export interface UseCharacterSelectModalParams {
  candidates: Character[];
  dualMode?: boolean;
  hpRule?: HpRuleType;
  isSheriff?: boolean;
  onConfirm: (selected: Character[]) => void;
}

const CHARACTER_SELECT_DURATION_SECONDS = 60;

// Manage character selection countdown and HP preview
export function useCharacterSelectModal({
  candidates,
  dualMode = false,
  hpRule = "strict",
  isSheriff = false,
  onConfirm,
}: UseCharacterSelectModalParams) {
  const targetCount = dualMode ? 2 : 1;
  const candidatesKey = candidates.map((c) => c.id).join(",");
  const modalKey = `${candidatesKey}:${targetCount}`;

  const [selectionState, setSelectionState] = useState<{ key: string; ids: string[] }>({
    key: candidatesKey,
    ids: [],
  });
  const [timerState, setTimerState] = useState<{ key: string; seconds: number }>({
    key: modalKey,
    seconds: CHARACTER_SELECT_DURATION_SECONDS,
  });

  const validIdSet = useMemo(() => new Set(candidates.map((c) => c.id)), [candidates]);
  const selectedIds = useMemo(() => {
    const base = selectionState.key === candidatesKey ? selectionState.ids : [];
    return base.filter((id) => validIdSet.has(id)).slice(0, targetCount);
  }, [selectionState, candidatesKey, validIdSet, targetCount]);

  const timeLeft =
    timerState.key === modalKey ? timerState.seconds : CHARACTER_SELECT_DURATION_SECONDS;

  const onConfirmRef = useRef(onConfirm);
  const candidatesRef = useRef(candidates);
  const selectedIdsRef = useRef<string[]>([]);
  const submittedRef = useRef(false);

  useEffect(() => {
    onConfirmRef.current = onConfirm;
    candidatesRef.current = candidates;
    selectedIdsRef.current = selectedIds;
  }, [onConfirm, candidates, selectedIds]);

  useEffect(() => {
    submittedRef.current = false;

    const timer = window.setInterval(() => {
      setTimerState((prev) => {
        const current =
          prev.key === modalKey ? prev.seconds : CHARACTER_SELECT_DURATION_SECONDS;
        return { key: modalKey, seconds: current <= 1 ? 0 : current - 1 };
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [modalKey]);

  useEffect(() => {
    if (timeLeft <= 0 && !submittedRef.current) {
      submittedRef.current = true;
      const validPicked = selectedIdsRef.current
        .map((id) => candidatesRef.current.find((c) => c.id === id))
        .filter((c): c is Character => Boolean(c))
        .slice(0, targetCount);
      const pickedIds = new Set(validPicked.map((c) => c.id));
      const remaining = Math.max(0, targetCount - validPicked.length);
      const fill = candidatesRef.current
        .filter((c) => !pickedIds.has(c.id))
        .slice(0, remaining);
      onConfirmRef.current([...validPicked, ...fill]);
    }
  }, [timeLeft, modalKey, targetCount]);

  const toggleSelect = useCallback(
    (char: Character) => {
      if (submittedRef.current) return;
      setSelectionState((prev) => {
        const current = prev.key === candidatesKey ? prev.ids : [];
        let next: string[];
        if (current.includes(char.id)) {
          next = current.filter((id) => id !== char.id);
        } else if (current.length < targetCount) {
          next = [...current, char.id];
        } else {
          next = [...current.slice(1), char.id];
        }
        selectedIdsRef.current = next;
        return { key: candidatesKey, ids: next };
      });
    },
    [candidatesKey, targetCount]
  );

  const selectedChars = useMemo(
    () => candidates.filter((c) => selectedIds.includes(c.id)),
    [candidates, selectedIds]
  );

  let calculatedHp = 4;
  if (selectedChars.length === 1) {
    calculatedHp = selectedChars[0].baseHp;
  } else if (selectedChars.length === 2) {
    const hp1 = selectedChars[0].baseHp;
    const hp2 = selectedChars[1].baseHp;
    if (hpRule === "strict") {
      calculatedHp = Math.min(hp1, hp2);
    } else if (hpRule === "balanced") {
      calculatedHp = Math.min(hp1, hp2) + 1;
    } else {
      calculatedHp = hp1 + hp2 - 2;
    }
  }
  if (isSheriff) calculatedHp += 1;

  const isComplete = selectedIds.length === targetCount;

  const handleConfirm = useCallback(() => {
    if (!isComplete || submittedRef.current) return;
    submittedRef.current = true;
    onConfirmRef.current(selectedChars);
  }, [isComplete, selectedChars]);

  return {
    targetCount,
    selectedIds,
    selectedChars,
    timeLeft,
    calculatedHp,
    isComplete,
    toggleSelect,
    handleConfirm,
  };
}
