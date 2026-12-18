import React from "react";
import {
  useCountdown,
  type CountdownTimerInput,
} from "@core/table/hooks/useCountdown";
import "./MobileCountdown.scss";

export interface MobileCountdownProps {
  turnTimer: CountdownTimerInput | null | undefined;
  stateSeq?: number;
  isPaused?: boolean;
  size?: "bar" | "sheet" | "seat";
  className?: string;
}

export const MobileCountdown: React.FC<MobileCountdownProps> = ({
  turnTimer,
  stateSeq,
  isPaused = false,
  size = "sheet",
  className = "",
}) => {
  const { seconds, tone } = useCountdown(turnTimer, stateSeq, isPaused);
  if (seconds === null) return null;
  return (
    <span
      role="timer"
      aria-live="off"
      className={[
        "m-countdown",
        `m-countdown--${size}`,
        tone && tone !== "normal" ? `m-countdown--${tone}` : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {seconds}s
    </span>
  );
};
