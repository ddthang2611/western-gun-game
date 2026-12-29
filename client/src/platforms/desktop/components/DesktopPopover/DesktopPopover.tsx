import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import "./DesktopPopover.scss";

export interface DesktopPopoverProps {
  content: React.ReactNode;
  title?: string;
  delayMs?: number;
  children: React.ReactNode;
  position?: "top" | "bottom" | "auto";
  className?: string;
}

const TOUCH_HOLD_MS = 260;
const TOUCH_DRAG_PX = 12;

// Desktop pointer-hover and touch-hold popover
export const DesktopPopover: React.FC<DesktopPopoverProps> = ({
  content,
  title,
  delayMs = 150,
  children,
  position = "auto",
  className = "",
}) => {
  const [isVisible, setIsVisible] = useState(false);
  const [portalTarget, setPortalTarget] = useState<Element | null>(null);
  const [coords, setCoords] = useState<{
    x: number;
    y: number;
    placeAbove: boolean;
  }>({
    x: 0,
    y: 0,
    placeAbove: true,
  });

  const tooltipId = useId();
  const timerRef = useRef<number | null>(null);
  const touchHoldTimerRef = useRef<number | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const initialPosRef = useRef<{ x: number; y: number } | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const openedByHoldRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (touchHoldTimerRef.current !== null) {
      window.clearTimeout(touchHoldTimerRef.current);
      touchHoldTimerRef.current = null;
    }
  }, []);

  const openAtAnchor = useCallback(() => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const spaceAbove = rect.top - 12;
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const placeAbove =
      position === "top"
        ? spaceAbove >= 140 || spaceAbove >= spaceBelow
        : position === "bottom"
        ? spaceBelow < 140 && spaceAbove > spaceBelow
        : spaceBelow < 185 && spaceAbove > spaceBelow
        ? true
        : rect.top > window.innerHeight * 0.5 && spaceAbove >= 160;

    setPortalTarget(containerRef.current.closest("dialog") || document.body);
    setCoords({
      x: Math.min(
        Math.max(rect.left + rect.width / 2, 150),
        window.innerWidth - 150
      ),
      y: placeAbove
        ? Math.max(rect.top - 8, 12)
        : Math.min(rect.bottom + 8, window.innerHeight - 16),
      placeAbove,
    });
    setIsVisible(true);
  }, [position]);

  const scheduleOpen = useCallback(() => {
    timerRef.current = window.setTimeout(openAtAnchor, delayMs);
  }, [delayMs, openAtAnchor]);

  const handleClose = useCallback(() => {
    clearTimer();
    initialPosRef.current = null;
    touchStartRef.current = null;
    setIsVisible(false);
  }, [clearTimer]);

  const handleMouseEnter = (e: React.MouseEvent) => {
    clearTimer();
    initialPosRef.current = { x: e.clientX, y: e.clientY };
    scheduleOpen();
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse") return;
    clearTimer();
    touchStartRef.current = { x: e.clientX, y: e.clientY };
    openedByHoldRef.current = false;
    touchHoldTimerRef.current = window.setTimeout(() => {
      touchHoldTimerRef.current = null;
      openedByHoldRef.current = true;
      openAtAnchor();
    }, TOUCH_HOLD_MS);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" || !touchStartRef.current) return;
    const dx = e.clientX - touchStartRef.current.x;
    const dy = e.clientY - touchStartRef.current.y;
    if (Math.hypot(dx, dy) > TOUCH_DRAG_PX && touchHoldTimerRef.current !== null) {
      window.clearTimeout(touchHoldTimerRef.current);
      touchHoldTimerRef.current = null;
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse") return;
    if (touchHoldTimerRef.current !== null) {
      window.clearTimeout(touchHoldTimerRef.current);
      touchHoldTimerRef.current = null;
    }
    if (!openedByHoldRef.current && isVisible) {
      handleClose();
    }
    touchStartRef.current = null;
  };

  const handleClickCapture = (e: React.MouseEvent) => {
    if (openedByHoldRef.current) {
      openedByHoldRef.current = false;
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!initialPosRef.current || isVisible) return;
    const dx = Math.abs(e.clientX - initialPosRef.current.x);
    const dy = Math.abs(e.clientY - initialPosRef.current.y);
    if (dx > 25 || dy > 25) {
      initialPosRef.current = { x: e.clientX, y: e.clientY };
      clearTimer();
      scheduleOpen();
    }
  };

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!isVisible || !panel) return;
    panel.style.setProperty("--popover-x", `${coords.x}px`);
    panel.style.setProperty("--popover-y", `${coords.y}px`);
    const rect = panel.getBoundingClientRect();
    const margin = 12;
    const halfW = rect.width / 2;
    const clampedX = Math.min(
      Math.max(coords.x, halfW + margin),
      Math.max(halfW + margin, window.innerWidth - halfW - margin)
    );
    const anchorRect = containerRef.current?.getBoundingClientRect();
    let useAbove = coords.placeAbove;
    let clampedY = coords.y;

    if (useAbove && rect.top < margin && anchorRect) {
      const belowY = anchorRect.bottom + 8;
      if (belowY + rect.height <= window.innerHeight - margin) {
        useAbove = false;
        clampedY = belowY;
      } else {
        clampedY = coords.y + (margin - rect.top);
      }
    } else if (
      !useAbove &&
      rect.bottom > window.innerHeight - margin &&
      anchorRect
    ) {
      const aboveY = anchorRect.top - 8;
      if (aboveY - rect.height >= margin) {
        useAbove = true;
        clampedY = aboveY;
      } else {
        clampedY = Math.max(
          margin,
          coords.y - (rect.bottom - (window.innerHeight - margin))
        );
      }
    }

    if (useAbove && containerRef.current?.closest(".game-table__player-console")) {
      const actionBar = document.querySelector(".game-table__action-bar");
      if (actionBar) {
        clampedY = Math.min(clampedY, actionBar.getBoundingClientRect().top - 8);
      }
    }

    panel.classList.toggle("ui-popover__panel--above", useAbove);
    panel.classList.toggle("ui-popover__panel--below", !useAbove);
    panel.style.setProperty("--popover-x", `${clampedX}px`);
    panel.style.setProperty("--popover-y", `${clampedY}px`);
  }, [isVisible, portalTarget, coords.x, coords.y, coords.placeAbove]);

  useEffect(() => {
    if (!isVisible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        handleClose();
      }
    };
    const onDocPointerDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse") return;
      const target = e.target as Node | null;
      if (
        target &&
        !containerRef.current?.contains(target) &&
        !panelRef.current?.contains(target)
      ) {
        handleClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", handleClose);
    document.addEventListener("pointerdown", onDocPointerDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", handleClose);
      document.removeEventListener("pointerdown", onDocPointerDown, true);
    };
  }, [isVisible, handleClose]);

  useEffect(() => {
    return () => clearTimer();
  }, [clearTimer]);

  const popoverPanel = isVisible && portalTarget && (
    <div
      ref={panelRef}
      id={tooltipId}
      role="tooltip"
      className={`ui-popover__panel ${
        coords.placeAbove
          ? "ui-popover__panel--above"
          : "ui-popover__panel--below"
      }`}
    >
      {title && <div className="ui-popover__title">{title}</div>}
      <div>{content}</div>
    </div>
  );

  return (
    <div
      ref={containerRef}
      aria-describedby={isVisible ? tooltipId : undefined}
      onMouseEnter={handleMouseEnter}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleClose}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onClickCapture={handleClickCapture}
      onFocus={() => {
        clearTimer();
        scheduleOpen();
      }}
      onBlur={handleClose}
      className={`ui-popover ${className}`.trim()}
    >
      {children}
      {popoverPanel && portalTarget && createPortal(popoverPanel, portalTarget)}
    </div>
  );
};
