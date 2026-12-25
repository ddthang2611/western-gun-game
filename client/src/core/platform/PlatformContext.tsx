import React, { createContext, useContext, useEffect, useState } from "react";
import {
  classifyPlatform,
  type AppPlatform,
  type PlatformSnapshot,
} from "./platformClassifier";

function resolveForcedPlatform(): AppPlatform | null {
  if (typeof __FORCE_PLATFORM__ === "string") {
    if (__FORCE_PLATFORM__ === "mobile" || __FORCE_PLATFORM__ === "desktop") {
      return __FORCE_PLATFORM__;
    }
  }
  if (typeof window !== "undefined") {
    const param = new URLSearchParams(window.location.search).get("platform");
    if (param === "mobile" || param === "desktop") {
      return param;
    }
  }
  return null;
}

function readViewportDimensions(): { width: number; height: number } {
  if (typeof window === "undefined") {
    return { width: 1280, height: 800 };
  }
  const docEl = document.documentElement;
  return {
    width: Math.round(window.innerWidth || docEl.clientWidth),
    height: Math.round(window.innerHeight || docEl.clientHeight),
  };
}

function readScreenIsPortrait(): boolean | null {
  if (typeof window === "undefined") return null;
  const orientType = window.screen?.orientation?.type;
  if (typeof orientType === "string") {
    if (orientType.startsWith("portrait")) return true;
    if (orientType.startsWith("landscape")) return false;
  }
  const legacyOrientation = (window as Window & { orientation?: number }).orientation;
  if (typeof legacyOrientation === "number") {
    if (legacyOrientation === 0 || legacyOrientation === 180) return true;
    if (legacyOrientation === 90 || legacyOrientation === -90) return false;
  }
  return null;
}

function readPlatformSnapshot(previousPlatform?: AppPlatform | null): PlatformSnapshot {
  const { width, height } = readViewportDimensions();
  const isTouchPrimary =
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(hover: none) and (pointer: coarse)").matches);
  const isStandaloneApp =
    typeof window !== "undefined" &&
    (Boolean(window.matchMedia?.("(display-mode: standalone)").matches) ||
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone));

  return classifyPlatform({
    width,
    height,
    isTouchPrimary,
    isStandaloneApp,
    forcedPlatform: resolveForcedPlatform(),
    previousPlatform,
    screenIsPortrait: readScreenIsPortrait(),
  });
}

const PlatformContext = createContext<PlatformSnapshot | null>(null);

// Provide reactive platform and density classification across resize or rotation
export const PlatformProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [snapshot, setSnapshot] = useState<PlatformSnapshot>(() =>
    readPlatformSnapshot(null)
  );

  useEffect(() => {
    let rafId = 0;

    const update = () => {
      setSnapshot((prev) => {
        const next = readPlatformSnapshot(prev.platform);
        if (
          next.platform === prev.platform &&
          next.density === prev.density &&
          next.isTouchPrimary === prev.isTouchPrimary &&
          next.viewportWidth === prev.viewportWidth &&
          next.viewportHeight === prev.viewportHeight &&
          next.isPortrait === prev.isPortrait &&
          next.isStandaloneApp === prev.isStandaloneApp
        ) {
          return prev;
        }
        return next;
      });
    };

    const scheduleUpdate = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(update);
    };

    const vv = window.visualViewport;
    const coarseMq = window.matchMedia?.("(hover: none) and (pointer: coarse)");
    const screenOrientation = window.screen?.orientation;

    vv?.addEventListener("resize", scheduleUpdate);
    window.addEventListener("resize", scheduleUpdate);
    window.addEventListener("orientationchange", scheduleUpdate);
    coarseMq?.addEventListener?.("change", scheduleUpdate);
    screenOrientation?.addEventListener?.("change", scheduleUpdate);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      vv?.removeEventListener("resize", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
      window.removeEventListener("orientationchange", scheduleUpdate);
      coarseMq?.removeEventListener?.("change", scheduleUpdate);
      screenOrientation?.removeEventListener?.("change", scheduleUpdate);
    };
  }, []);

  return (
    <PlatformContext.Provider value={snapshot}>{children}</PlatformContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export function usePlatform(): PlatformSnapshot {
  const ctx = useContext(PlatformContext);
  return ctx ?? readPlatformSnapshot(null);
}
