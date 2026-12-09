import { useEffect } from "react";

// Sync CSS viewport height variable across rotation and mobile toolbars
export function useVisualViewport(targetRef?: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    let rafId = 0;

    const applyHeight = () => {
      const vv = window.visualViewport;
      const height = Math.round(vv?.height || window.innerHeight);
      if (height <= 0) return;

      const value = `${height}px`;
      document.documentElement.style.setProperty("--app-vh", value);
      if (targetRef?.current) {
        targetRef.current.style.setProperty("--app-vh", value);
      }
    };

    const scheduleUpdate = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(applyHeight);
    };

    applyHeight();

    const vv = window.visualViewport;
    vv?.addEventListener("resize", scheduleUpdate);
    vv?.addEventListener("scroll", scheduleUpdate);
    window.addEventListener("resize", scheduleUpdate);
    window.addEventListener("orientationchange", scheduleUpdate);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      vv?.removeEventListener("resize", scheduleUpdate);
      vv?.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
      window.removeEventListener("orientationchange", scheduleUpdate);
    };
  }, [targetRef]);
}
