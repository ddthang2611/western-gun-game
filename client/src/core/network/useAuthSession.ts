import { useCallback, useEffect, useMemo, useState } from "react";
import { useI18n } from "@core/i18n";
import { wsClient } from "./wsClient";

export interface AuthUser {
  playerId: string;
  name: string;
}

export interface UseAuthSessionParams {
  onAuthenticated: (user: AuthUser) => void;
  noticeMessage?: string | null;
  onClearNotice?: () => void;
}

type AuthMessageState =
  | { kind: "none" }
  | { kind: "ui"; key: string }
  | {
      kind: "error";
      code?: string;
      message?: string;
      params?: Record<string, string | number>;
    };

// Manage authentication, session restore, and Vault database unlock state
export function useAuthSession({
  onAuthenticated,
  noticeMessage,
  onClearNotice,
}: UseAuthSessionParams) {
  const { t, tError } = useI18n();
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [showDbKey, setShowDbKey] = useState(false);
  const [errorState, setErrorState] = useState<AuthMessageState>({ kind: "none" });
  const [loading, setLoading] = useState(false);

  const [isDbLocked, setIsDbLocked] = useState(false);
  const [dbSecretKey, setDbSecretKey] = useState("");
  const [unlockState, setUnlockState] = useState<AuthMessageState>({ kind: "none" });
  const [unlockLoading, setUnlockLoading] = useState(false);
  const [lanIps, setLanIps] = useState<string[]>([]);

  const resolveMessage = useCallback(
    (state: AuthMessageState): string => {
      if (state.kind === "none") return "";
      if (state.kind === "ui") return t(state.key);
      return tError({
        code: state.code,
        message: state.message,
        params: state.params,
      });
    },
    [t, tError]
  );

  const errorMessage = useMemo(
    () => resolveMessage(errorState),
    [errorState, resolveMessage]
  );
  const unlockMessage = useMemo(
    () => resolveMessage(unlockState),
    [resolveMessage, unlockState]
  );

  const checkSession = useCallback(async () => {
    if (noticeMessage) return;
    try {
      const meRes = await fetch("/api/auth/me");
      if (meRes.ok) {
        const meData = await meRes.json();
        if (meData.authenticated && meData.user) {
          onAuthenticated(meData.user);
        }
      }
    } catch {
      // No active session
    }
  }, [noticeMessage, onAuthenticated]);

  const syncServerStatus = useCallback(async (): Promise<boolean | null> => {
    try {
      const statusRes = await fetch("/api/status");
      if (!statusRes.ok) return null;
      const statusData = await statusRes.json();
      const locked = statusData.status === "locked" || statusData.requiresUnlock === true;
      setIsDbLocked(locked);
      if (Array.isArray(statusData.lanIps)) {
        setLanIps(statusData.lanIps);
      }
      return locked;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function initAuth() {
      const locked = await syncServerStatus();
      if (!isMounted) return;
      if (locked === false || locked === null) {
        await checkSession();
      }
    }

    void initAuth();

    const unsubscribe = wsClient.subscribe((msg) => {
      if (msg.type === "DATABASE_UNLOCKED" && isMounted) {
        setIsDbLocked(false);
        setUnlockState({ kind: "none" });
        void syncServerStatus();
        void checkSession();
      }
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [checkSession, syncServerStatus]);

  useEffect(() => {
    if (!isDbLocked) return;
    let active = true;
    const timer = window.setInterval(async () => {
      const locked = await syncServerStatus();
      if (active && locked === false) {
        setUnlockState({ kind: "none" });
        void checkSession();
      }
    }, 2500);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [isDbLocked, checkSession, syncServerStatus]);

  const handleUnlockDatabase = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!dbSecretKey.trim()) return;

      setUnlockLoading(true);
      setUnlockState({ kind: "none" });

      try {
        const res = await fetch("/api/unlock", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ secretKey: dbSecretKey.trim() }),
        });
        const data = await res.json();
        if (res.ok && data.success) {
          setIsDbLocked(false);
          setUnlockState({ kind: "ui", key: "auth.dbUnlocked" });
        } else {
          setUnlockState({
            kind: "error",
            code: data.code,
            message: data.message,
            params: data.params,
          });
        }
      } catch {
        setUnlockState({ kind: "ui", key: "auth.authErrorFallback" });
      } finally {
        setUnlockLoading(false);
      }
    },
    [dbSecretKey]
  );

  const handleJoinLobby = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      onClearNotice?.();
      const cleanName = name.trim();
      const cleanPin = pin.trim();

      if (!cleanName || cleanName.length > 24) {
        setErrorState({ kind: "error", code: "PLAYER_NAME_LENGTH" });
        return;
      }
      if (!cleanPin || cleanPin.length !== 4) {
        setErrorState({ kind: "error", code: "PIN_LENGTH" });
        return;
      }

      setLoading(true);
      setErrorState({ kind: "none" });

      try {
        const res = await fetch("/api/auth/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: cleanName, pin: cleanPin }),
        });
        const data = await res.json();

        if (res.ok && data.success) {
          onAuthenticated(data.user);
        } else {
          setErrorState({
            kind: "error",
            code: data.code,
            message: data.message,
            params: data.params,
          });
        }
      } catch {
        setErrorState({ kind: "ui", key: "auth.authErrorFallback" });
      } finally {
        setLoading(false);
      }
    },
    [name, onAuthenticated, onClearNotice, pin]
  );

  return {
    name,
    setName,
    pin,
    setPin,
    showPin,
    setShowPin,
    showDbKey,
    setShowDbKey,
    errorMessage,
    loading,
    isDbLocked,
    dbSecretKey,
    setDbSecretKey,
    unlockMessage,
    unlockLoading,
    lanIps,
    handleUnlockDatabase,
    handleJoinLobby,
  };
}
