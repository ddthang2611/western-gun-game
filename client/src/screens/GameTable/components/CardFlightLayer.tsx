import React, { useLayoutEffect, useRef } from "react";
import {
  computeArenaCardWidth,
  computeArenaFanLayout,
  resolveArenaBaseCardWidth,
} from "../utils/arenaLayout";
import "./CardFlightLayer.scss";

export interface FlyingCardItem {
  id: string;
  fromSelector: string;
  toSelector: string;
  cardImage?: string;
  faceDown?: boolean;
  label?: string;
  durationMs?: number;
  startScale?: number;
  endScale?: number;
  fadeOutAtEnd?: boolean;
  targetOffsetX?: number;
  arenaQueueIndex?: number;
  arenaQueueTotal?: number;
}

interface FlightNodeProps {
  item: FlyingCardItem;
}

const resolveFlightCardWidth = (item?: FlyingCardItem): number => {
  const chainEl = document.querySelector<HTMLElement>(".inflight-chain");
  const baseCardW = resolveArenaBaseCardWidth(chainEl);
  if (item?.arenaQueueTotal !== undefined && item.arenaQueueTotal > 0) {
    const isCompact = window.innerWidth <= 640 || baseCardW <= 68;
    return computeArenaCardWidth(baseCardW, item.arenaQueueTotal, isCompact);
  }
  return baseCardW;
};

const resolveArenaTailCenter = (
  item?: FlyingCardItem
): { x: number; y: number } | null => {
  const chainEl = document.querySelector<HTMLElement>(".inflight-chain");
  if (!chainEl) return null;
  const chainRect = chainEl.getBoundingClientRect();
  if (chainRect.width === 0 && chainRect.height === 0) return null;

  const slots = document.querySelectorAll<HTMLElement>(
    ".inflight-chain__fan .inflight-chain__card-slot"
  );
  const firstRect = slots[0]?.getBoundingClientRect();
  const lastSlotRect =
    slots.length > 0 ? slots[slots.length - 1].getBoundingClientRect() : undefined;
  const centerY =
    lastSlotRect && lastSlotRect.height > 0
      ? lastSlotRect.top + lastSlotRect.height / 2
      : firstRect && firstRect.height > 0
      ? firstRect.top + firstRect.height / 2
      : chainRect.top + chainRect.height / 2;

  const total =
    item?.arenaQueueTotal !== undefined && item.arenaQueueTotal > 0
      ? Math.max(1, item.arenaQueueTotal)
      : Math.max(1, slots.length + 1);
  const idx =
    item?.arenaQueueIndex !== undefined
      ? Math.min(total - 1, Math.max(0, item.arenaQueueIndex))
      : slots.length;

  const baseCardW = resolveArenaBaseCardWidth(chainEl);
  const isCompact = window.innerWidth <= 640 || baseCardW <= 68;
  const slotCardW = computeArenaCardWidth(baseCardW, total, isCompact);
  const availableW = Math.max(0, chainRect.width - 16);
  const { stepX: formulaStepX } = computeArenaFanLayout(slotCardW, total, availableW);

  const prevSlotRect =
    slots.length >= 2 ? slots[slots.length - 2].getBoundingClientRect() : undefined;
  const domStepX =
    lastSlotRect &&
    prevSlotRect &&
    lastSlotRect.width > 0 &&
    prevSlotRect.width > 0
      ? lastSlotRect.left + lastSlotRect.width / 2 - (prevSlotRect.left + prevSlotRect.width / 2)
      : 0;
  const stepX = domStepX > 0 ? domStepX : formulaStepX;

  let rawX: number;
  if (slots.length > 0 && lastSlotRect && lastSlotRect.width > 0) {
    if (idx < slots.length) {
      const targetRect = slots[idx].getBoundingClientRect();
      if (targetRect.width > 0 && targetRect.height > 0) {
        return {
          x: targetRect.left + targetRect.width / 2,
          y: targetRect.top + targetRect.height / 2,
        };
      }
    }
    const lastCenterX = lastSlotRect.left + lastSlotRect.width / 2;
    const offsetSlots = Math.max(1, idx - (slots.length - 1));
    rawX = lastCenterX + offsetSlots * stepX;
  } else {
    const arenaCenterX = chainRect.left + chainRect.width / 2;
    rawX = arenaCenterX + (idx - (total - 1) / 2) * formulaStepX;
  }

  const clampedX = Math.max(
    chainRect.left + slotCardW * 0.48,
    Math.min(rawX, chainRect.right - slotCardW * 0.48)
  );
  return { x: clampedX, y: centerY };
};

const getElementCenter = (
  selector: string,
  item?: FlyingCardItem
): { x: number; y: number } | null => {
  const candidates = selector
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const sel of candidates) {
    if (sel.includes("card-arena-tail")) {
      const tailPt = resolveArenaTailCenter(item);
      if (tailPt) return tailPt;
      continue;
    }

    const el = document.querySelector<HTMLElement>(sel);
    if (!el) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;
    return {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
  }
  return null;
};

const FlightNode: React.FC<FlightNodeProps> = ({ item }) => {
  const nodeRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const el = nodeRef.current;
    if (!el) return;

    const from = getElementCenter(item.fromSelector);
    const to = getElementCenter(item.toSelector, item);
    if (!from || !to) {
      el.style.opacity = "0";
      return;
    }

    const dx = to.x + (item.targetOffsetX ?? 0) - from.x;
    const dy = to.y - from.y;
    const duration = item.durationMs ?? 720;
    const startScale = item.startScale ?? 0.9;
    const endScale = item.endScale ?? 1;
    const fadeOutAtEnd = item.fadeOutAtEnd ?? false;

    const flightWidth = resolveFlightCardWidth(item);
    el.style.setProperty("--flight-card-w", `${flightWidth}px`);
    el.style.left = `${from.x}px`;
    el.style.top = `${from.y}px`;
    el.style.transition = "none";
    el.style.transform = `translate3d(-50%, -50%, 0) scale(${startScale})`;
    el.style.opacity = "1";

    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        if (fadeOutAtEnd) {
          el.style.transition = `transform ${duration}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${Math.round(
            duration * 0.18
          )}ms ease ${Math.round(duration * 0.82)}ms`;
          el.style.opacity = "0";
        } else {
          el.style.transition = `transform ${duration}ms cubic-bezier(0.22, 1, 0.36, 1)`;
          el.style.opacity = "1";
        }
        el.style.transform = `translate3d(calc(-50% + ${dx}px), calc(-50% + ${dy}px), 0) scale(${endScale})`;
      });
    });

    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [item]);

  const imgSrc = item.faceDown
    ? "/assets/images/ui/card_back.png"
    : item.cardImage || "/assets/images/ui/card_back.png";

  return (
    <div ref={nodeRef} className="card-flight-layer__card" aria-hidden="true">
      <img src={imgSrc} alt="" className="card-flight-layer__img" draggable={false} />
    </div>
  );
};

export interface CardFlightLayerProps {
  flights: FlyingCardItem[];
}

export const CardFlightLayer: React.FC<CardFlightLayerProps> = ({ flights }) => {
  if (flights.length === 0) return null;

  return (
    <div className="card-flight-layer" aria-hidden="true">
      {flights.map((item) => (
        <FlightNode key={item.id} item={item} />
      ))}
    </div>
  );
};
