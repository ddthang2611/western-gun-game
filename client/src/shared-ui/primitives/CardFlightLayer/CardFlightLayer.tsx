import React, { useLayoutEffect, useRef } from "react";
import {
  computeArenaCardWidth,
  computeArenaFanLayout,
  resolveArenaBaseCardWidth,
} from "@core/domain/arenaLayout";
import type { FlyingCardItem } from "@core/table/utils/flightAnchors";
import "./CardFlightLayer.scss";

export type { FlyingCardItem };

interface FlightNodeProps {
  item: FlyingCardItem;
}

interface AnchorBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

const resolveFlightCardWidth = (item?: FlyingCardItem): number => {
  const chainEl = document.querySelector<HTMLElement>(".inflight-chain");
  const stageEl = chainEl?.closest<HTMLElement>(".game-table__center-stage") ?? null;
  const baseCardW = resolveArenaBaseCardWidth(chainEl, stageEl);
  if (chainEl?.classList.contains("inflight-chain--split")) {
    if (
      item &&
      (item.toSelector.includes("arena-check-source") ||
        item.toSelector.includes("arena-check-result")) &&
      (item.splitQueueTotal ?? 1) >= 2
    ) {
      const cols = Math.min(item.splitQueueTotal ?? 2, 3);
      return (baseCardW * 1.4 - (cols - 1) * 4) / cols;
    }
    return baseCardW;
  }
  if (item?.arenaQueueTotal !== undefined && item.arenaQueueTotal > 0) {
    const isCompact = window.innerWidth <= 640 || baseCardW <= 68;
    return computeArenaCardWidth(baseCardW, item.arenaQueueTotal, isCompact);
  }
  return baseCardW;
};

const resolveSplitBoxTarget = (
  role: "source" | "result",
  item?: FlyingCardItem
): AnchorBox | null => {
  const chainEl = document.querySelector<HTMLElement>(".inflight-chain--split");
  const arenaBox = chainEl?.querySelector<HTMLElement>(".inflight-chain__arena-box");
  if (!chainEl || !arenaBox) return null;

  const chainRect = chainEl.getBoundingClientRect();
  const boxRect = arenaBox.getBoundingClientRect();
  if (
    (chainRect.width === 0 && chainRect.height === 0) ||
    boxRect.width === 0 ||
    boxRect.height === 0
  ) {
    return null;
  }

  const stageEl = chainEl.closest<HTMLElement>(".game-table__center-stage") ?? null;
  const baseCardW = resolveArenaBaseCardWidth(chainEl, stageEl);
  const boxStyle = getComputedStyle(arenaBox);
  const padX =
    (parseFloat(boxStyle.paddingLeft || "0") || 0) +
    (parseFloat(boxStyle.paddingRight || "0") || 0);
  const borderX =
    (parseFloat(boxStyle.borderLeftWidth || "0") || 0) +
    (parseFloat(boxStyle.borderRightWidth || "0") || 0);
  const measuredInnerW = boxRect.width - padX - borderX;
  const innerW = measuredInnerW > baseCardW ? measuredInnerW : baseCardW * 1.4;
  const splitTotal = Math.max(
    1,
    item?.splitQueueTotal ?? item?.arenaQueueTotal ?? 1
  );
  const splitIdx = Math.min(
    splitTotal - 1,
    Math.max(0, item?.splitQueueIndex ?? item?.arenaQueueIndex ?? 0)
  );
  const isMultiCheck =
    splitTotal >= 2 &&
    Boolean(
      item?.toSelector.includes("arena-check-source") ||
        item?.toSelector.includes("arena-check-result")
    );
  const boxCenterX = boxRect.left + boxRect.width / 2;

  let cardW = baseCardW;
  let landingX = boxCenterX;
  if (isMultiCheck) {
    const cols = Math.min(splitTotal, 3);
    cardW = (innerW - (cols - 1) * 4) / cols;
    const totalW = splitTotal * cardW + (splitTotal - 1) * 4;
    landingX = boxCenterX - totalW / 2 + cardW / 2 + splitIdx * (cardW + 4);
  } else if (splitTotal > 1) {
    const maxSpan = Math.max(0, innerW - baseCardW);
    landingX = boxCenterX - maxSpan / 2 + (splitIdx / (splitTotal - 1)) * maxSpan;
  }

  const centerY = chainRect.top + chainRect.height / 2;
  const boxH = boxRect.height;
  const openRowGap = window.innerHeight <= 700 ? 6 : 8;
  let landingY = centerY;
  if (role === "source") {
    landingY = centerY - (boxH + openRowGap) / 2;
  } else {
    const splitOpen = Boolean(
      item?.hasCheckSource ||
        chainEl.classList.contains("inflight-chain--split-open")
    );
    landingY = splitOpen ? centerY + (boxH + openRowGap) / 2 : centerY;
  }

  return {
    x: landingX,
    y: landingY,
    width: cardW,
    height: cardW * (389 / 250),
  };
};

const resolveArenaTailCenter = (item?: FlyingCardItem): AnchorBox | null => {
  const chainEl = document.querySelector<HTMLElement>(".inflight-chain");
  if (!chainEl) return null;
  const chainRect = chainEl.getBoundingClientRect();
  if (chainRect.width === 0 && chainRect.height === 0) return null;

  const stageEl = chainEl.closest<HTMLElement>(".game-table__center-stage") ?? null;
  if (chainEl.classList.contains("inflight-chain--split")) {
    const splitBox = chainEl.querySelector<HTMLElement>(".inflight-chain__arena-box");
    const boxRect = splitBox?.getBoundingClientRect();
    if (splitBox && boxRect && boxRect.width > 0 && boxRect.height > 0) {
      const baseCardW = resolveArenaBaseCardWidth(chainEl, stageEl);
      const boxStyle = getComputedStyle(splitBox);
      const padX =
        (parseFloat(boxStyle.paddingLeft || "0") || 0) +
        (parseFloat(boxStyle.paddingRight || "0") || 0);
      const borderX =
        (parseFloat(boxStyle.borderLeftWidth || "0") || 0) +
        (parseFloat(boxStyle.borderRightWidth || "0") || 0);
      const measuredInnerW = boxRect.width - padX - borderX;
      const innerW = measuredInnerW > baseCardW ? measuredInnerW : baseCardW * 1.4;
      const splitTotal = Math.max(
        1,
        item?.splitQueueTotal ?? item?.arenaQueueTotal ?? 1
      );
      const splitIdx = Math.min(
        splitTotal - 1,
        Math.max(0, item?.splitQueueIndex ?? item?.arenaQueueIndex ?? 0)
      );
      const maxSpan = Math.max(0, innerW - baseCardW);
      const boxCenterX = boxRect.left + boxRect.width / 2;
      const landingX =
        splitTotal <= 1
          ? boxCenterX
          : boxCenterX - maxSpan / 2 + (splitIdx / (splitTotal - 1)) * maxSpan;
      return {
        x: landingX,
        y: boxRect.top + boxRect.height / 2,
        width: baseCardW,
        height: baseCardW * (389 / 250),
      };
    }
  }
  const fanEl = chainEl.querySelector<HTMLElement>(".inflight-chain__fan");
  const slots = chainEl.querySelectorAll<HTMLElement>(
    ".inflight-chain__fan .inflight-chain__card-slot"
  );
  const firstRect = slots[0]?.getBoundingClientRect();

  const total =
    item?.arenaQueueTotal !== undefined && item.arenaQueueTotal > 0
      ? Math.max(1, item.arenaQueueTotal)
      : Math.max(1, slots.length + 1);
  const idx =
    item?.arenaQueueIndex !== undefined
      ? Math.min(total - 1, Math.max(0, item.arenaQueueIndex))
      : slots.length;

  const baseCardW = resolveArenaBaseCardWidth(chainEl, stageEl);
  const isCompact = window.innerWidth <= 640 || baseCardW <= 68;
  const slotCardW = computeArenaCardWidth(baseCardW, total, isCompact);
  const slotCardH = slotCardW * (389 / 250);

  const chainStyle = getComputedStyle(chainEl);
  const fanStyle = fanEl ? getComputedStyle(fanEl) : null;
  const padX =
    (parseFloat(chainStyle.paddingLeft || "0") || 0) +
    (parseFloat(chainStyle.paddingRight || "0") || 0) +
    (parseFloat(fanStyle?.paddingLeft || "0") || 0) +
    (parseFloat(fanStyle?.paddingRight || "0") || 0);
  const fanPadTop = fanStyle ? parseFloat(fanStyle.paddingTop || "0") || 0 : 8;
  const fanPadBottom = fanStyle ? parseFloat(fanStyle.paddingBottom || "0") || 0 : 4;
  const measureW = stageEl?.clientWidth || chainRect.width;
  const availableW = Math.max(0, measureW - padX);

  const { stepX } = computeArenaFanLayout(slotCardW, total, availableW);
  const arenaCenterX = chainRect.left + chainRect.width / 2;
  const rawX = arenaCenterX + (idx - (total - 1) / 2) * stepX;
  const centerY =
    firstRect && firstRect.height > 0
      ? firstRect.top + firstRect.height / 2
      : chainRect.top + chainRect.height / 2 + (fanPadTop - fanPadBottom) / 2;

  const clampedX = Math.max(
    chainRect.left + slotCardW * 0.48,
    Math.min(rawX, chainRect.right - slotCardW * 0.48)
  );
  return { x: clampedX, y: centerY, width: slotCardW, height: slotCardH };
};

const getElementBox = (
  selector: string,
  item?: FlyingCardItem
): AnchorBox | null => {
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
    if (sel.includes("arena-check-source")) {
      const chainEl = document.querySelector<HTMLElement>(".inflight-chain--split");
      if (chainEl) {
        const srcPt = resolveSplitBoxTarget("source", item);
        if (srcPt) return srcPt;
        continue;
      }
    }
    if (sel.includes("arena-check-result")) {
      const chainEl = document.querySelector<HTMLElement>(".inflight-chain--split");
      if (chainEl) {
        const resPt = resolveSplitBoxTarget("result", item);
        if (resPt) return resPt;
        continue;
      }
    }

    const el = document.querySelector<HTMLElement>(sel);
    if (!el) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;
    return {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
      width: rect.width,
      height: rect.height,
    };
  }
  return null;
};

const FlightNode: React.FC<FlightNodeProps> = ({ item }) => {
  const nodeRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const el = nodeRef.current;
    if (!el) return;

    const from = getElementBox(item.fromSelector);
    const to = getElementBox(item.toSelector, item);
    if (!from || !to) {
      el.style.opacity = "0";
      return;
    }

    const dx = to.x + (item.targetOffsetX ?? 0) - from.x;
    const dy = to.y - from.y;
    const duration = item.durationMs ?? 720;
    const flightWidth = resolveFlightCardWidth(item);
    const measuredScale =
      from.width > 0 && from.height > 0 && flightWidth > 0
        ? Math.min(from.width, from.height * 0.72) / flightWidth
        : 0.85;
    const startScale =
      item.startScale ?? Math.max(0.42, Math.min(1.05, measuredScale));
    const endScale = item.endScale ?? 1;
    const fadeOutAtEnd = item.fadeOutAtEnd ?? false;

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
      <img
        src={imgSrc}
        alt=""
        className="card-flight-layer__img"
        draggable={false}
      />
    </div>
  );
};

export interface CardFlightLayerProps {
  flights: FlyingCardItem[];
}

export const CardFlightLayer: React.FC<CardFlightLayerProps> = ({
  flights,
}) => {
  if (flights.length === 0) return null;

  return (
    <div className="card-flight-layer" aria-hidden="true">
      {flights.map((item) => (
        <FlightNode key={item.id} item={item} />
      ))}
    </div>
  );
};
