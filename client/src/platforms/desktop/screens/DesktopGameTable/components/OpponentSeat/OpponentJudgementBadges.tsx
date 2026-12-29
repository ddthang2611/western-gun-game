import React from "react";
import { useI18n } from "@core/i18n";
import { Badge, CardTooltipContent } from "@shared-ui/primitives";
import { DesktopPopover } from "@desktop/components/DesktopPopover/DesktopPopover";

export interface OpponentJudgementBadgesProps {
  hasJail: boolean;
  hasDynamite: boolean;
}

export const OpponentJudgementBadges: React.FC<
  OpponentJudgementBadgesProps
> = ({ hasJail, hasDynamite }) => {
  const { tCard } = useI18n();
  if (!hasJail && !hasDynamite) return null;

  const jailLoc = tCard({ name: "JAIL" });
  const dynamiteLoc = tCard({ name: "DYNAMITE" });

  return (
    <div className="opponent-seat__judgements">
      {hasJail && (
        <DesktopPopover
          content={
            <CardTooltipContent
              tacticalTag="offensive"
              primaryDesc={jailLoc.primary.desc}
              secondaryDesc={jailLoc.secondary?.desc}
            />
          }
        >
          <Badge variant="info" shape="diamond">
            J
          </Badge>
        </DesktopPopover>
      )}
      {hasDynamite && (
        <DesktopPopover
          content={
            <CardTooltipContent
              tacticalTag="offensive"
              primaryDesc={dynamiteLoc.primary.desc}
              secondaryDesc={dynamiteLoc.secondary?.desc}
            />
          }
        >
          <Badge variant="danger" shape="diamond">
            D
          </Badge>
        </DesktopPopover>
      )}
    </div>
  );
};
