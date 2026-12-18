import React from "react";
import { useI18n } from "@core/i18n";
import { Badge, CardTooltipContent } from "@shared-ui/primitives";
import { MobileCardPopover } from "../MobilePopover/MobileCardPopover";
import "./MobileJudgementBadges.scss";

export interface MobileJudgementBadgesProps {
  hasJail: boolean;
  hasDynamite: boolean;
  size?: "seat" | "console" | "sheet";
  flightAnchor?: string;
  className?: string;
}

// Diamond JAIL / DYNAMITE markers pinned to the top-left corner of an avatar
export const MobileJudgementBadges: React.FC<MobileJudgementBadgesProps> = ({
  hasJail,
  hasDynamite,
  size = "seat",
  flightAnchor,
  className = "",
}) => {
  const { tCard } = useI18n();
  if (!hasJail && !hasDynamite) return null;

  const jailLoc = tCard({ name: "JAIL" });
  const dynamiteLoc = tCard({ name: "DYNAMITE" });

  return (
    <div
      className={`m-judgements m-judgements--${size} ${className}`.trim()}
      data-flight-anchor={flightAnchor}
    >
      {hasJail && (
        <MobileCardPopover
          touchMode="hold"
          title={jailLoc.primary.name || "JAIL"}
          content={
            <CardTooltipContent
              tacticalTag="offensive"
              primaryDesc={jailLoc.primary.desc}
              secondaryDesc={jailLoc.secondary?.desc}
            />
          }
        >
          <span
            role="img"
            aria-label={jailLoc.primary.name || "JAIL"}
            className="m-judgements__item"
          >
            <Badge variant="info" shape="diamond">
              J
            </Badge>
          </span>
        </MobileCardPopover>
      )}
      {hasDynamite && (
        <MobileCardPopover
          touchMode="hold"
          title={dynamiteLoc.primary.name || "DYNAMITE"}
          content={
            <CardTooltipContent
              tacticalTag="offensive"
              primaryDesc={dynamiteLoc.primary.desc}
              secondaryDesc={dynamiteLoc.secondary?.desc}
            />
          }
        >
          <span
            role="img"
            aria-label={dynamiteLoc.primary.name || "DYNAMITE"}
            className="m-judgements__item"
          >
            <Badge variant="danger" shape="diamond">
              D
            </Badge>
          </span>
        </MobileCardPopover>
      )}
    </div>
  );
};
