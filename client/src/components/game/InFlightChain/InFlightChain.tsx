import React, { useLayoutEffect, useRef } from "react";
import type { ArenaOutcomeTag, InFlightCard } from "../../../types/game";
import { useI18n } from "../../../i18n";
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

  // Keep enough left edge visible across phone portrait and desktop card sizes
  useLayoutEffect(() => {
    const fan = fanRef.current;
    if (!fan) return;

    const updateOverlap = () => {
      if (cardCount <= 1) {
        fan.style.setProperty("--chain-overlap", "0px");
        return;
      }
      const cardEl = fan.querySelector<HTMLElement>(".game-card");
      const cardWidth = cardEl
        ? cardEl.offsetWidth || cardEl.getBoundingClientRect().width
        : 106;
      const ratio = cardCount > 8 ? 0.68 : 0.56;
      const maxOverlap = Math.min(cardCount > 8 ? 84 : 62, Math.floor(cardWidth * ratio));
      const overlap = Math.min(
        maxOverlap,
        Math.floor((maxOverlap * (cardCount - 1)) / Math.max(cardCount, 2))
      );
      fan.style.setProperty("--chain-overlap", `-${overlap}px`);
    };

    updateOverlap();
    window.addEventListener("resize", updateOverlap);
    window.addEventListener("orientationchange", updateOverlap);
    return () => {
      window.removeEventListener("resize", updateOverlap);
      window.removeEventListener("orientationchange", updateOverlap);
    };
  }, [cardCount]);

  if (cardCount === 0) {
    return (
      <div className="inflight-chain inflight-chain--empty" data-flight-anchor="card-arena">
        <span className="inflight-chain__placeholder">{t("arena.defaultTitle")}</span>
      </div>
    );
  }

  return (
    <div
      className={`inflight-chain${isExiting ? " inflight-chain--exiting" : ""}`}
      data-flight-anchor="card-arena"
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
