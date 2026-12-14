import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import "./MobileCardPopover.scss";

export interface MobileCardPopoverProps {
  content: React.ReactNode;
  title?: string;
  touchMode?: "tap" | "hold";
  children: React.ReactNode;
  className?: string;
}

const TOUCH_HOLD_MS = 260;
const TOUCH_DRAG_PX = 12;

// Touch hold-or-tap tooltip without mouse hover interference
export const MobileCardPopover: React.FC<MobileCardPopoverProps> = ({
  content,
  title,
  touchMode = "hold",
  children,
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
  const touchHoldTimerRef = useRef<number | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const touchMovedRef = useRef(false);
  const openedByHoldRef = useRef(false);

  const clearHoldTimer = useCallback(() => {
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
      spaceBelow < 185 && spaceAbove > spaceBelow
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
  }, []);

  const handleClose = useCallback(() => {
    clearHoldTimer();
    touchStartRef.current = null;
    setIsVisible(false);
  }, [clearHoldTimer]);

  const handlePointerDown = (e: React.PointerEvent) => {
    clearHoldTimer();
    touchStartRef.current = { x: e.clientX, y: e.clientY };
    touchMovedRef.current = false;
    openedByHoldRef.current = false;

    touchHoldTimerRef.current = window.setTimeout(() => {
      touchHoldTimerRef.current = null;
      openedByHoldRef.current = true;
      openAtAnchor();
    }, TOUCH_HOLD_MS);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!touchStartRef.current) return;
    const dx = e.clientX - touchStartRef.current.x;
    const dy = e.clientY - touchStartRef.current.y;
    if (Math.hypot(dx, dy) > TOUCH_DRAG_PX) {
      touchMovedRef.current = true;
      clearHoldTimer();
    }
  };

  const handlePointerUp = () => {
    clearHoldTimer();
    if (!openedByHoldRef.current && !touchMovedRef.current && touchMode === "tap") {
      if (isVisible) {
        handleClose();
      } else {
        openAtAnchor();
      }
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

    panel.classList.toggle("mobile-popover__panel--above", useAbove);
    panel.classList.toggle("mobile-popover__panel--below", !useAbove);
    panel.style.setProperty("--popover-x", `${clampedX}px`);
    panel.style.setProperty("--popover-y", `${clampedY}px`);
  }, [isVisible, portalTarget, coords.x, coords.y, coords.placeAbove]);

  useEffect(() => {
    if (!isVisible) return;
    const onDocPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        !containerRef.current?.contains(target) &&
        !panelRef.current?.contains(target)
      ) {
        handleClose();
      }
    };
    window.addEventListener("resize", handleClose);
    window.addEventListener("orientationchange", handleClose);
    document.addEventListener("pointerdown", onDocPointerDown, true);
    return () => {
      window.removeEventListener("resize", handleClose);
      window.removeEventListener("orientationchange", handleClose);
      document.removeEventListener("pointerdown", onDocPointerDown, true);
    };
  }, [isVisible, handleClose]);

  useEffect(() => () => clearHoldTimer(), [clearHoldTimer]);

  const panelNode = isVisible && portalTarget && (
    <div
      ref={panelRef}
      id={tooltipId}
      role="tooltip"
      className={`mobile-popover__panel ${
        coords.placeAbove
          ? "mobile-popover__panel--above"
          : "mobile-popover__panel--below"
      }`}
    >
      {title && <div className="mobile-popover__title">{title}</div>}
      <div>{content}</div>
    </div>
  );

  return (
    <div
      ref={containerRef}
      aria-describedby={isVisible ? tooltipId : undefined}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onClickCapture={handleClickCapture}
      onContextMenu={(e) => e.preventDefault()}
      className={`mobile-popover ${className}`.trim()}
    >
      {children}
      {panelNode && portalTarget && createPortal(panelNode, portalTarget)}
    </div>
  );
};
