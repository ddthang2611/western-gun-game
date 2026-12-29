import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ArenaOutcomeTag, InFlightCard } from "@core/domain/types";
import {
  computeArenaCardWidth,
  computeArenaFanLayout,
  resolveArenaBaseCardWidth,
} from "@core/domain/arenaLayout";
import { useI18n } from "@core/i18n";
import { CardView } from "../CardView/CardView";
import "./InFlightChain.scss";

export interface InFlightChainProps {
  cards: InFlightCard[];
  expectedCount?: number;
  isExiting?: boolean;
  mobileSplitCheck?: boolean;
  hasPendingCheckSource?: boolean;
}

const OUTCOME_TONE: Record<ArenaOutcomeTag, "good" | "bad"> = {
  PASSED: "good",
  ESCAPED: "good",
  CORRECT: "good",
  FAILED: "bad",
  EXPLODED: "bad",
  LOCKED: "bad",
  WRONG: "bad",
};

const isCheckCard = (card: InFlightCard): boolean => {
  const kind = card.kind ?? card.meta?.kind;
  return kind === "CHECK_SOURCE" || kind === "CHECK_RESULT";
};

export const InFlightChain: React.FC<InFlightChainProps> = ({
  cards,
  expectedCount,
  isExiting = false,
  mobileSplitCheck = false,
  hasPendingCheckSource = false,
}) => {
  const { t, tOutcome } = useI18n();
  const fanRef = useRef<HTMLDivElement | null>(null);
  const lastLayoutRef = useRef<{
    el: HTMLDivElement | null;
    slotW: number;
    gap: number;
  }>({ el: null, slotW: -1, gap: -1 });
  const safeCards = useMemo(() => cards || [], [cards]);
  const lastCard = safeCards.length > 0 ? safeCards[safeCards.length - 1] : undefined;
  const hasSplitCheck = mobileSplitCheck && Boolean(lastCard && isCheckCard(lastCard));
  const trailingCheckBatch = useMemo(() => {
    if (!hasSplitCheck) return [];
    let start = safeCards.length;
    while (start > 0 && isCheckCard(safeCards[start - 1])) {
      start -= 1;
    }
    return safeCards.slice(start);
  }, [hasSplitCheck, safeCards]);
  const checkSourceCards = useMemo(
    () =>
      hasSplitCheck
        ? trailingCheckBatch.filter((c) => (c.kind ?? c.meta?.kind) === "CHECK_SOURCE")
        : [],
    [hasSplitCheck, trailingCheckBatch]
  );
  const checkResultCards = useMemo(
    () =>
      hasSplitCheck
        ? trailingCheckBatch.filter((c) => (c.kind ?? c.meta?.kind) === "CHECK_RESULT")
        : [],
    [hasSplitCheck, trailingCheckBatch]
  );
  const normalChainCards = useMemo(
    () => (mobileSplitCheck ? safeCards.filter((c) => !isCheckCard(c)) : []),
    [mobileSplitCheck, safeCards]
  );
  const boxCardCount = mobileSplitCheck
    ? hasSplitCheck
      ? checkResultCards.length
      : normalChainCards.length
    : safeCards.length;
  const totalCheckResultCount = useMemo(
    () =>
      safeCards.filter((c) => (c.kind ?? c.meta?.kind) === "CHECK_RESULT")
        .length,
    [safeCards]
  );
  const hasMultiCheckDesktop = !mobileSplitCheck && totalCheckResultCount >= 2;
  const isCheckOpen =
    (hasSplitCheck && checkSourceCards.length > 0) ||
    (mobileSplitCheck && hasPendingCheckSource);
  const [cachedCheckSources, setCachedCheckSources] = useState<InFlightCard[]>(
    []
  );

  useEffect(() => {
    const hasActiveSources = isCheckOpen && checkSourceCards.length > 0;
    const clearImmediately =
      hasActiveSources ||
      (isCheckOpen && checkSourceCards.length === 0) ||
      (!isCheckOpen && (safeCards.length === 0 || !hasSplitCheck));
    const timer = window.setTimeout(
      () => setCachedCheckSources(hasActiveSources ? checkSourceCards : []),
      clearImmediately ? 0 : 380
    );
    return () => window.clearTimeout(timer);
  }, [isCheckOpen, hasSplitCheck, safeCards.length, checkSourceCards]);

  const cardCount = safeCards.length;
  const layoutCount = Math.max(cardCount, expectedCount ?? 0);

  // Dynamically shrink and overlap fan slots
  useLayoutEffect(() => {
    const fan = fanRef.current;
    if (!fan) {
      lastLayoutRef.current = { el: null, slotW: -1, gap: -1 };
      return;
    }

    const chainEl = fan.parentElement;
    const stageEl = chainEl?.closest<HTMLElement>(".game-table__center-stage") ?? null;
    const observeTarget = stageEl ?? chainEl;

    const updateOverlap = () => {
      const baseCardW = resolveArenaBaseCardWidth(chainEl, stageEl);
      const isCompact = window.innerWidth <= 640 || baseCardW <= 68;
      const effectiveCount = mobileSplitCheck ? 1 : layoutCount;
      const slotCardW = computeArenaCardWidth(baseCardW, effectiveCount, isCompact);

      let nextGap = 0;
      if (mobileSplitCheck && boxCardCount > 1) {
        const boxEl = fan.closest<HTMLElement>(".inflight-chain__arena-box");
        let innerW = slotCardW * 1.4;
        if (boxEl) {
          const boxStyle = getComputedStyle(boxEl);
          const padX =
            (parseFloat(boxStyle.paddingLeft || "0") || 0) +
            (parseFloat(boxStyle.paddingRight || "0") || 0);
          const borderX =
            (parseFloat(boxStyle.borderLeftWidth || "0") || 0) +
            (parseFloat(boxStyle.borderRightWidth || "0") || 0);
          const measured = boxEl.getBoundingClientRect().width - padX - borderX;
          if (measured > slotCardW) {
            innerW = measured;
          }
        }
        const maxSpan = Math.max(0, innerW - slotCardW);
        const stepX = maxSpan / (boxCardCount - 1);
        nextGap = -(slotCardW - stepX);
      } else if (!mobileSplitCheck && cardCount > 1) {
        const chainStyle = chainEl ? getComputedStyle(chainEl) : null;
        const fanStyle = getComputedStyle(fan);
        const padX =
          (parseFloat(chainStyle?.paddingLeft || "0") || 0) +
          (parseFloat(chainStyle?.paddingRight || "0") || 0) +
          (parseFloat(fanStyle.paddingLeft || "0") || 0) +
          (parseFloat(fanStyle.paddingRight || "0") || 0);
        const measureW = stageEl?.clientWidth || chainEl?.clientWidth || 0;
        const availableW = measureW > 0 ? Math.max(0, measureW - padX) : undefined;
        const { overlapPx } = computeArenaFanLayout(
          slotCardW,
          cardCount,
          availableW
        );
        nextGap = overlapPx > 0 ? -overlapPx : 0;
      }

      const prev = lastLayoutRef.current;
      if (
        prev.el !== fan ||
        Math.abs(slotCardW - prev.slotW) >= 1 ||
        Math.abs(nextGap - prev.gap) >= 0.5
      ) {
        lastLayoutRef.current = { el: fan, slotW: slotCardW, gap: nextGap };
        fan.style.setProperty("--arena-slot-w", `${slotCardW}px`);
        fan.style.setProperty("--chain-overlap", `${nextGap}px`);
      }
    };

    updateOverlap();
    window.addEventListener("resize", updateOverlap);
    window.addEventListener("orientationchange", updateOverlap);
    const observer =
      typeof ResizeObserver !== "undefined" && observeTarget
        ? new ResizeObserver(updateOverlap)
        : null;
    if (observer && observeTarget) {
      observer.observe(observeTarget);
    }
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", updateOverlap);
      window.removeEventListener("orientationchange", updateOverlap);
    };
  }, [boxCardCount, cardCount, layoutCount, mobileSplitCheck]);

  const renderCardSlot = (item: InFlightCard, index: number) => {
    const outcome = item.outcome ?? item.meta?.outcome;
    const outcomeTone = outcome ? OUTCOME_TONE[outcome] : undefined;
    const isCompactCheck =
      hasMultiCheckDesktop && (item.kind ?? item.meta?.kind) === "CHECK_RESULT";
    return (
      <div
        key={item.id || index}
        className={`inflight-chain__card-slot${
          isCompactCheck ? " inflight-chain__card-slot--check-compact" : ""
        }`}
      >
        <div className="inflight-chain__card-frame">
          <CardView card={item.card} isPlayable={false} />
          {outcome && (
            <span
              className={`inflight-chain__outcome inflight-chain__outcome--${outcomeTone}`}
              role="img"
              aria-label={tOutcome(outcome)}
            >
              {outcomeTone === "good" ? (
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    d="M5 12.5l4.5 4.5L19 7.5"
                    fill="none"
                    stroke="#dcfce7"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    d="M6.5 6.5l11 11M17.5 6.5l-11 11"
                    fill="none"
                    stroke="#fee2e2"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </span>
          )}
        </div>
      </div>
    );
  };

  if (mobileSplitCheck) {
    const boxCards = hasSplitCheck ? checkResultCards : normalChainCards;

    const renderedCheckSources = isCheckOpen
      ? checkSourceCards
      : cachedCheckSources;
    const isMultiCheckBox = hasSplitCheck && boxCards.length >= 2;
    const isMultiCheckSource = renderedCheckSources.length >= 2;

    return (
      <div
        className={`inflight-chain inflight-chain--split${
          isCheckOpen ? " inflight-chain--split-open" : ""
        }${isExiting ? " inflight-chain--exiting" : ""}`.trim()}
      >
        <div
          className={`inflight-chain__check-slot${
            isCheckOpen ? " inflight-chain__check-slot--open" : ""
          }`.trim()}
        >
          <div className="inflight-chain__check-inner">
            <div
              className={`inflight-chain__check-box${
                renderedCheckSources.length === 0
                  ? " inflight-chain__check-box--empty"
                  : ""
              }${
                isMultiCheckSource ? " inflight-chain__check-box--multi-check" : ""
              }`.trim()}
              style={
                isMultiCheckSource
                  ? ({
                      "--check-cols": Math.min(renderedCheckSources.length, 3),
                    } as React.CSSProperties)
                  : undefined
              }
              data-flight-anchor="arena-check-source"
            >
              {renderedCheckSources.length > 0 && (
                <div className="inflight-chain__check-source">
                  {renderedCheckSources.map((item, idx) =>
                    renderCardSlot(item, idx)
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        <div
          className={`inflight-chain__arena-box${
            boxCards.length === 0 ? " inflight-chain__arena-box--empty" : ""
          }${
            isMultiCheckBox ? " inflight-chain__arena-box--multi-check" : ""
          }`.trim()}
          style={
            isMultiCheckBox
              ? ({
                  "--check-cols": Math.min(boxCards.length, 3),
                } as React.CSSProperties)
              : undefined
          }
          data-flight-anchor="arena-check-result"
        >
          <span
            className="inflight-chain__center-anchor"
            data-flight-anchor="arena-center"
            aria-hidden="true"
          />
          {boxCards.length > 0 && (
            <div ref={fanRef} className="inflight-chain__fan">
              {boxCards.map((item, idx) => renderCardSlot(item, idx))}
            </div>
          )}
          <span
            className="inflight-chain__tail-anchor"
            data-flight-anchor="card-arena-tail"
            aria-hidden="true"
          />
        </div>
      </div>
    );
  }

  if (cardCount === 0) {
    return (
      <div
        className="inflight-chain inflight-chain--empty"
        data-flight-anchor="arena-center"
      >
        <span className="inflight-chain__placeholder">
          {t("arena.defaultTitle")}
        </span>
        <span
          className="inflight-chain__tail-anchor"
          data-flight-anchor="card-arena-tail"
          aria-hidden="true"
        />
      </div>
    );
  }

  return (
    <div
      className={`inflight-chain${
        isExiting ? " inflight-chain--exiting" : ""
      }`.trim()}
      data-flight-anchor="arena-center"
    >
      <div ref={fanRef} className="inflight-chain__fan">
        {safeCards.map((item, index) => renderCardSlot(item, index))}
        <span
          className="inflight-chain__tail-anchor"
          data-flight-anchor="card-arena-tail"
          aria-hidden="true"
        />
      </div>
    </div>
  );
};
