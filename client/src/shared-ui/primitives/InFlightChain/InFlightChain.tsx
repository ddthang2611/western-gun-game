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

export const InFlightChain: React.FC<InFlightChainProps> = ({
  cards,
  expectedCount,
  isExiting = false,
  mobileSplitCheck = false,
}) => {
  const { t, tOutcome } = useI18n();
  const fanRef = useRef<HTMLDivElement | null>(null);
  const lastLayoutRef = useRef<{ slotW: number; gap: number }>({ slotW: -1, gap: -1 });
  const safeCards = useMemo(() => cards || [], [cards]);
  const checkSourceCards = useMemo(
    () =>
      mobileSplitCheck
        ? safeCards.filter((c) => (c.kind ?? c.meta?.kind) === "CHECK_SOURCE")
        : [],
    [mobileSplitCheck, safeCards]
  );
  const checkResultCards = useMemo(
    () =>
      mobileSplitCheck
        ? safeCards.filter((c) => (c.kind ?? c.meta?.kind) === "CHECK_RESULT")
        : [],
    [mobileSplitCheck, safeCards]
  );
  const hasSplitCheck =
    mobileSplitCheck &&
    (checkSourceCards.length > 0 || checkResultCards.length > 0);
  const isCheckOpen = hasSplitCheck && checkSourceCards.length > 0;
  const [cachedCheckSources, setCachedCheckSources] = useState<InFlightCard[]>(
    []
  );

  useEffect(() => {
    const timer = window.setTimeout(
      () => setCachedCheckSources(isCheckOpen ? checkSourceCards : []),
      isCheckOpen ? 0 : 380
    );
    return () => window.clearTimeout(timer);
  }, [isCheckOpen, checkSourceCards]);

  const cardCount = safeCards.length;
  const layoutCount = Math.max(cardCount, expectedCount ?? 0);

  // Dynamically shrink and overlap fan slots
  useLayoutEffect(() => {
    const fan = fanRef.current;
    if (!fan) return;

    const chainEl = fan.parentElement;
    const stageEl = chainEl?.closest<HTMLElement>(".game-table__center-stage") ?? null;
    const observeTarget = stageEl ?? chainEl;

    const updateOverlap = () => {
      const baseCardW = resolveArenaBaseCardWidth(chainEl, stageEl);
      const isCompact = window.innerWidth <= 640 || baseCardW <= 68;
      const effectiveCount = mobileSplitCheck ? 1 : layoutCount;
      const slotCardW = computeArenaCardWidth(baseCardW, effectiveCount, isCompact);

      let nextGap = 0;
      if (!mobileSplitCheck && cardCount > 1) {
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
        Math.abs(slotCardW - prev.slotW) >= 1 ||
        Math.abs(nextGap - prev.gap) >= 1
      ) {
        lastLayoutRef.current = { slotW: slotCardW, gap: nextGap };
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
  }, [cardCount, layoutCount, mobileSplitCheck]);

  const renderCardSlot = (item: InFlightCard, index: number) => {
    const outcome = item.outcome ?? item.meta?.outcome;
    const outcomeTone = outcome ? OUTCOME_TONE[outcome] : undefined;
    return (
      <div key={item.id || index} className="inflight-chain__card-slot">
        <div className="inflight-chain__card-frame">
          <CardView card={item.card} isPlayable={false} />
          {outcome && (
            <span
              className={`inflight-chain__outcome inflight-chain__outcome--${outcomeTone}`}
            >
              {tOutcome(outcome)}
            </span>
          )}
        </div>
      </div>
    );
  };

  if (mobileSplitCheck) {
    const normalLastCard =
      !hasSplitCheck && safeCards.length > 0
        ? [safeCards[safeCards.length - 1]]
        : [];
    const boxCards = hasSplitCheck ? checkResultCards : normalLastCard;

    const renderedCheckSources = isCheckOpen
      ? checkSourceCards
      : cachedCheckSources;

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
              }`.trim()}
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
          }`.trim()}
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
