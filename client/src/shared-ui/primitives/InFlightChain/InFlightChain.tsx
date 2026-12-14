import React, { useLayoutEffect, useRef } from "react";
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
  isExiting?: boolean;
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
  isExiting = false,
}) => {
  const { t, tOutcome } = useI18n();
  const fanRef = useRef<HTMLDivElement | null>(null);
  const safeCards = cards || [];
  const cardCount = safeCards.length;

  // Dynamically shrink and overlap fan slots
  useLayoutEffect(() => {
    const fan = fanRef.current;
    if (!fan) return;

    const chainEl = fan.parentElement;
    const updateOverlap = () => {
      const baseCardW = resolveArenaBaseCardWidth(chainEl);
      const isCompact = window.innerWidth <= 640 || baseCardW <= 68;
      const slotCardW = computeArenaCardWidth(baseCardW, cardCount, isCompact);
      fan.style.setProperty("--arena-slot-w", `${slotCardW}px`);

      if (cardCount <= 1) {
        fan.style.setProperty("--chain-overlap", "0px");
        return;
      }

      const chainStyle = chainEl ? getComputedStyle(chainEl) : null;
      const fanStyle = getComputedStyle(fan);
      const padX =
        (parseFloat(chainStyle?.paddingLeft || "0") || 0) +
        (parseFloat(chainStyle?.paddingRight || "0") || 0) +
        (parseFloat(fanStyle.paddingLeft || "0") || 0) +
        (parseFloat(fanStyle.paddingRight || "0") || 0);
      const availableW = chainEl
        ? Math.max(0, chainEl.clientWidth - padX)
        : undefined;
      const { overlapPx } = computeArenaFanLayout(
        slotCardW,
        cardCount,
        availableW
      );
      fan.style.setProperty(
        "--chain-overlap",
        overlapPx > 0 ? `-${overlapPx}px` : "0px"
      );
    };

    updateOverlap();
    window.addEventListener("resize", updateOverlap);
    window.addEventListener("orientationchange", updateOverlap);
    const observer =
      typeof ResizeObserver !== "undefined" && chainEl
        ? new ResizeObserver(updateOverlap)
        : null;
    if (observer && chainEl) {
      observer.observe(chainEl);
    }
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", updateOverlap);
      window.removeEventListener("orientationchange", updateOverlap);
    };
  }, [cardCount]);

  if (cardCount === 0) {
    return (
      <div
        className="inflight-chain inflight-chain--empty"
        data-flight-anchor="arena-center"
      >
        <span className="inflight-chain__placeholder">
          {t("arena.defaultTitle")}
        </span>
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
        {safeCards.map((item, index) => {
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
        })}
        <span
          className="inflight-chain__tail-anchor"
          data-flight-anchor="card-arena-tail"
          aria-hidden="true"
        />
      </div>
    </div>
  );
};
