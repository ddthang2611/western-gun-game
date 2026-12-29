import React, { useState } from "react";
import type { Character } from "@core/domain/types";
import { useI18n } from "@core/i18n";
import "./CharacterPortrait.scss";

const DEFAULT_PORTRAIT_URL =
  "/assets/images/characters/char_willy_the_kid.png";

export interface CharacterPortraitProps {
  character: Character;
  size?: "seat" | "console" | "modal";
  showActiveBadge?: boolean;
  className?: string;
}

export const CharacterPortrait: React.FC<CharacterPortraitProps> = ({
  character,
  size = "seat",
  showActiveBadge = false,
  className = "",
}) => {
  const { t } = useI18n();
  const resolvedSrc = character.image || DEFAULT_PORTRAIT_URL;
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const imgSrc =
    failedSrc === resolvedSrc ? DEFAULT_PORTRAIT_URL : resolvedSrc;

  const rootClasses = [
    "char-portrait",
    `char-portrait--${size}`,
    showActiveBadge ? "char-portrait--active" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={rootClasses}>
      <div className="char-portrait__frame">
        <img
          src={imgSrc}
          alt={character.name || t("table.noCharacter")}
          className="char-portrait__img"
          draggable={false}
          onError={() => {
            if (resolvedSrc !== DEFAULT_PORTRAIT_URL) {
              setFailedSrc(resolvedSrc);
            }
          }}
        />
        {showActiveBadge && (
          <span className="char-portrait__badge">{t("table.activeBadge")}</span>
        )}
      </div>
    </div>
  );
};
