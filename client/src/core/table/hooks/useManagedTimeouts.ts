import { useCallback, useEffect, useRef } from "react";

// Track and clear animation timeouts cleanly
export function useManagedTimeouts() {
  const timersRef = useRef<number[]>([]);

  const clearAllTimeouts = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  useEffect(() => clearAllTimeouts, [clearAllTimeouts]);

  const scheduleTimeout = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
  }, []);

  return { scheduleTimeout, clearAllTimeouts };
}
