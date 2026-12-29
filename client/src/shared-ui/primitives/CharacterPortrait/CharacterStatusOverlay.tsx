import React from "react";

export interface CharacterStatusOverlayProps {
  isDead?: boolean;
  isGhost?: boolean;
  deadXClassName: string;
  ghostClassName: string;
  deadRoleLabel?: string;
  deadRoleClassName?: string;
}

// Render dead cross, role, and ghost overlays
export const CharacterStatusOverlay: React.FC<CharacterStatusOverlayProps> = ({
  isDead = false,
  isGhost = false,
  deadXClassName,
  ghostClassName,
  deadRoleLabel,
  deadRoleClassName,
}) => (
  <>
    {isDead && !isGhost && (
      <>
        <svg
          className={deadXClassName}
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <line x1="12" y1="12" x2="88" y2="88" />
          <line x1="88" y1="12" x2="12" y2="88" />
        </svg>
        {deadRoleLabel && deadRoleClassName && (
          <span className={deadRoleClassName} title={deadRoleLabel}>
            {deadRoleLabel}
          </span>
        )}
      </>
    )}
    {isGhost && <span className={ghostClassName} aria-hidden="true" />}
  </>
);
