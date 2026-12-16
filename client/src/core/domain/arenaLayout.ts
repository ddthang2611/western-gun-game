export interface ArenaFanLayout {
  overlapPx: number;
  stepX: number;
}

// Resolve base arena card width from resolved CSS token and stage bounds
export function resolveArenaBaseCardWidth(
  chainEl: HTMLElement | null,
  stageEl?: HTMLElement | null
): number {
  const hostStage =
    stageEl ?? chainEl?.closest<HTMLElement>(".game-table__center-stage") ?? null;
  const maxSafeByHeight =
    hostStage && hostStage.clientHeight > 0
      ? Math.floor(Math.max(72, hostStage.clientHeight - 22) * (250 / 389))
      : undefined;

  if (chainEl) {
    const rawCss = getComputedStyle(chainEl).getPropertyValue("--arena-card-w").trim();
    let cssPx = /^\d+(?:\.\d+)?px$/i.test(rawCss) ? parseFloat(rawCss) : NaN;
    if (!Number.isFinite(cssPx) || cssPx <= 0) {
      const probeEl = chainEl.querySelector<HTMLElement>(".inflight-chain__tail-anchor");
      if (probeEl) {
        const resolvedMaxW = parseFloat(getComputedStyle(probeEl).maxWidth);
        if (Number.isFinite(resolvedMaxW) && resolvedMaxW > 0) {
          cssPx = resolvedMaxW;
        }
      }
    }
    if (Number.isFinite(cssPx) && cssPx > 0) {
      const bounded =
        maxSafeByHeight !== undefined ? Math.min(cssPx, maxSafeByHeight) : cssPx;
      return Math.round(bounded);
    }
  }

  if (maxSafeByHeight !== undefined) {
    if (typeof window !== "undefined" && window.innerWidth <= 540) {
      return Math.max(46, Math.min(72, maxSafeByHeight));
    }
    return Math.round(Math.min(144, Math.max(72, maxSafeByHeight)));
  }

  if (typeof window === "undefined") return 112;
  if (window.innerWidth <= 540) {
    return window.innerHeight <= 690 ? 50 : 56;
  }
  if (window.innerWidth <= 900 && window.innerHeight > window.innerWidth) {
    return 82;
  }
  if (window.innerWidth >= 2100 && window.innerHeight >= 1100) {
    return 136;
  }
  return Math.min(128, Math.max(76, Math.round(window.innerWidth * 0.068)));
}

// Scale dense arena card width
export function computeArenaCardWidth(
  baseCardWidth: number,
  cardCount: number,
  isCompactViewport: boolean
): number {
  const safeBase = Math.max(32, Math.round(baseCardWidth));
  if (isCompactViewport || safeBase <= 68) {
    if (cardCount >= 11) return Math.max(34, Math.round(safeBase * 0.8));
    if (cardCount >= 7) return Math.max(38, Math.round(safeBase * 0.88));
    return safeBase;
  }
  if (cardCount >= 13) return Math.max(64, Math.round(safeBase * 0.82));
  if (cardCount >= 9) return Math.max(72, Math.round(safeBase * 0.9));
  return safeBase;
}

// Compute card overlap and step
export function computeArenaFanLayout(
  cardWidth: number,
  cardCount: number,
  containerWidth?: number
): ArenaFanLayout {
  if (cardCount <= 1) {
    return { overlapPx: 0, stepX: cardWidth };
  }

  const ratio = cardCount > 8 ? 0.68 : 0.56;
  const maxOverlap = Math.min(cardCount > 8 ? 84 : 62, Math.floor(cardWidth * ratio));
  let overlapPx = Math.min(
    maxOverlap,
    Math.floor((maxOverlap * (cardCount - 1)) / Math.max(cardCount, 2))
  );

  if (containerWidth && containerWidth > cardWidth) {
    const naturalWidth = cardWidth + (cardCount - 1) * (cardWidth - overlapPx);
    if (naturalWidth > containerWidth) {
      const neededOverlap = Math.ceil(
        (cardCount * cardWidth - containerWidth) / (cardCount - 1)
      );
      const maxFitOverlap = Math.floor(cardWidth * 0.82);
      overlapPx = Math.min(maxFitOverlap, Math.max(overlapPx, neededOverlap));
    }
  }

  const minStep = Math.max(10, Math.floor(cardWidth * 0.22));
  const stepX = Math.max(minStep, cardWidth - overlapPx);
  return { overlapPx, stepX };
}
