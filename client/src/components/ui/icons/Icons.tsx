import React from "react";
import type { EquipmentSlotKey } from "../../../types/game";

export interface IconProps extends React.SVGProps<SVGSVGElement> {
  size?: number;
  className?: string;
}

export const SheriffBadgeIcon: React.FC<IconProps> = ({ size = 20, className = "", ...props }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    className={`western-icon western-icon--sheriff ${className}`}
    {...props}
  >
    <polygon
      points="12,2 14.5,7 20,5 18,10.5 23,13.5 17.5,16 17.5,22 12,18.5 6.5,22 6.5,16 1,13.5 6,10.5 4,5 9.5,7"
      fill="#d4a34b"
      stroke="#5d4037"
      strokeWidth="1"
      strokeLinejoin="round"
    />
    <circle cx="12" cy="12.5" r="3" fill="#3e2723" />
  </svg>
);

export const DeputyBadgeIcon: React.FC<IconProps> = ({ size = 20, className = "", ...props }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    className={`western-icon western-icon--deputy ${className}`}
    {...props}
  >
    <polygon
      points="12,2 15,9 22,9 16.5,14 18.5,21 12,17 5.5,21 7.5,14 2,9 9,9"
      fill="#cfd8dc"
      stroke="#37474f"
      strokeWidth="1"
      strokeLinejoin="round"
    />
    <circle cx="12" cy="12" r="2.5" fill="#263238" />
  </svg>
);

export const OutlawSkullIcon: React.FC<IconProps> = ({ size = 20, className = "", ...props }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    className={`western-icon western-icon--outlaw ${className}`}
    {...props}
  >
    <path
      d="M12 2C7.5 2 4 5.5 4 10C4 12.8 5.4 15.2 7.6 16.6L7 20H17L16.4 16.6C18.6 15.2 20 12.8 20 10C20 5.5 16.5 2 12 2Z"
      fill="#b71c1c"
      stroke="#3e2723"
      strokeWidth="1"
    />
    <circle cx="9" cy="10" r="2" fill="#212121" />
    <circle cx="15" cy="10" r="2" fill="#212121" />
    <path d="M10 14L12 12L14 14" stroke="#212121" strokeWidth="1.5" strokeLinecap="round" />
    <path d="M8 20L16 20" stroke="#f5f5f5" strokeWidth="2" strokeDasharray="2 1" />
  </svg>
);

export const RenegadeDaggerIcon: React.FC<IconProps> = ({ size = 20, className = "", ...props }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    className={`western-icon western-icon--renegade ${className}`}
    {...props}
  >
    <path
      d="M19 2L15 6L14 5L13 6L15 8L6 17L4 21L8 19L17 10L19 12L20 11L19 10L23 6L19 2Z"
      fill="#7e57c2"
      stroke="#311b92"
      strokeWidth="1"
      strokeLinejoin="round"
    />
  </svg>
);

export const BulletIcon: React.FC<IconProps & { lost?: boolean }> = ({
  size = 20,
  lost = false,
  className = "",
  ...props
}) => (
  <svg
    width={size}
    height={size * 2}
    viewBox="0 0 12 24"
    fill="currentColor"
    className={`western-icon western-icon--bullet ${lost ? "western-icon--bullet-lost" : ""} ${className}`}
    {...props}
  >
    <path
      d="M6 1C4 3 2 7 2 12V22C2 22.5 2.5 23 3 23H9C9.5 23 10 22.5 10 22V12C10 7 8 3 6 1Z"
      fill={lost ? "#424242" : "#f59e0b"}
      stroke="#1f2937"
      strokeWidth="1"
    />
    <line x1="2" y1="18" x2="10" y2="18" stroke="#78350f" strokeWidth="1" />
  </svg>
);

export const RevolverIcon: React.FC<IconProps> = ({ size = 20, className = "", ...props }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    className={`western-icon western-icon--revolver ${className}`}
    {...props}
  >
    <path
      d="M2 13H5V11H19V8H22V11H20V13H17V15H14V13H8V17H4L2 19V13Z"
      fill="#b0bec5"
      stroke="#263238"
      strokeWidth="1"
      strokeLinejoin="round"
    />
  </svg>
);

export const CrosshairIcon: React.FC<IconProps> = ({ size = 20, className = "", ...props }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={`western-icon western-icon--crosshair ${className}`}
    {...props}
  >
    <circle cx="12" cy="12" r="8" stroke="#ef4444" />
    <line x1="12" y1="2" x2="12" y2="6" stroke="#ef4444" />
    <line x1="12" y1="18" x2="12" y2="22" stroke="#ef4444" />
    <line x1="2" y1="12" x2="6" y2="12" stroke="#ef4444" />
    <line x1="18" y1="12" x2="22" y2="12" stroke="#ef4444" />
  </svg>
);

export const LockIcon: React.FC<IconProps> = ({ size = 20, className = "", ...props }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    className={`western-icon western-icon--lock ${className}`}
    {...props}
  >
    <rect x="5" y="11" width="14" height="10" rx="2" fill="#d4a34b" stroke="#5d4037" strokeWidth="1" />
    <path d="M8 11V7C8 4.8 9.8 3 12 3C14.2 3 16 4.8 16 7V11" fill="none" stroke="#d4a34b" strokeWidth="2.5" />
    <circle cx="12" cy="16" r="1.5" fill="#3e2723" />
  </svg>
);

export const WifiSignalIcon: React.FC<IconProps & { connected?: boolean }> = ({
  size = 20,
  connected = true,
  className = "",
  ...props
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={connected ? "#10b981" : "#ef4444"}
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={`western-icon western-icon--signal ${className}`}
    {...props}
  >
    <path d="M5 12.55a11 11 0 0 1 14.08 0" />
    <path d="M1.42 9a16 16 0 0 1 21.16 0" />
    <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
    <line x1="12" y1="20" x2="12.01" y2="20" strokeWidth="3" />
  </svg>
);

const EQUIP_EMPTY_STROKE = "rgba(255, 255, 255, 0.78)";
const EQUIP_ACTIVE_RIM = "#e6d3b3";

const EQUIPMENT_GLYPHS: Record<EquipmentSlotKey, (active: boolean) => React.ReactNode> = {
  weapon: (active) =>
    active ? (
      <>
        <path
          d="M6.4 13.4H10.6L8.8 19.6H4.8L6.4 13.4Z"
          fill="#b46936"
          stroke={EQUIP_ACTIVE_RIM}
          strokeWidth="1.15"
        />
        <path
          d="M3 8.2H20.5V11.2H15.2V13.4H11L9.4 13.6H4L3 11.2V8.2Z"
          fill="#cbd5e1"
          stroke={EQUIP_ACTIVE_RIM}
          strokeWidth="1.15"
        />
        <rect x="8.6" y="9" width="4.4" height="3.2" rx="0.6" fill="#64748b" />
        <circle cx="11.5" cy="14.6" r="1.4" stroke="#facc15" strokeWidth="1.4" />
        <path d="M4.8 8.2L3.5 6.8" stroke={EQUIP_ACTIVE_RIM} strokeWidth="1.4" />
      </>
    ) : (
      <>
        <path d="M3 8.5H20V11.2H15.2V13.6H11L9 19.5H5L6.5 13.6H4L3 11.5V8.5Z" />
        <circle cx="11.5" cy="14.4" r="1.4" />
        <path d="M5 8.5L3.8 7" />
      </>
    ),
  barrel: (active) =>
    active ? (
      <>
        <path
          d="M7.5 3.5H16.5C18.8 8 18.8 16 16.5 20.5H7.5C5.2 16 5.2 8 7.5 3.5Z"
          fill="#b86b35"
          stroke={EQUIP_ACTIVE_RIM}
          strokeWidth="1.2"
        />
        <path d="M6.1 7.8H17.9V9.8H6.1Z" fill="#64748b" stroke={EQUIP_ACTIVE_RIM} strokeWidth="0.9" />
        <path d="M6.1 14.3H17.9V16.3H6.1Z" fill="#64748b" stroke={EQUIP_ACTIVE_RIM} strokeWidth="0.9" />
        <circle cx="12" cy="12" r="1.3" fill="#26170e" />
      </>
    ) : (
      <>
        <path d="M7.5 3.5H16.5C18.8 8 18.8 16 16.5 20.5H7.5C5.2 16 5.2 8 7.5 3.5Z" />
        <path d="M6.2 8.5H17.8M6.2 15.5H17.8" />
        <circle cx="12" cy="12" r="1.1" />
      </>
    ),
  horseDef: (active) =>
    active ? (
      <>
        <path
          d="M6 20C6 14 7.5 9.5 11.5 6.5L13 3.5L15 5.8L17.5 5.2L16.8 7.8L20 12.2C20.4 13 19.8 14.2 18.7 14.4L16 14.5L14 12.8L14.5 20H6Z"
          fill="#d97736"
          stroke={EQUIP_ACTIVE_RIM}
          strokeWidth="1.2"
        />
        <path d="M6.8 15.8C7.2 12.6 8.3 9.4 11 7.2" stroke="#fde68a" strokeWidth="1.4" />
        <circle cx="15.2" cy="8.8" r="1" fill="#26170e" />
      </>
    ) : (
      <>
        <path d="M6 20C6 14 7.5 9.5 11.5 6.5L13 3.5L15 5.8L17.5 5.2L16.8 7.8L20 12.2C20.4 13 19.8 14.2 18.7 14.4L16 14.5L14 12.8L14.5 20H6Z" />
        <circle cx="15.2" cy="8.8" r="0.8" fill={EQUIP_EMPTY_STROKE} stroke="none" />
      </>
    ),
  horseOff: (active) =>
    active ? (
      <>
        <path d="M9 13V17M14 13V17" stroke={EQUIP_ACTIVE_RIM} strokeWidth="1.7" />
        <path d="M10.5 11V8.3H12.7V11" fill="#f59e0b" stroke={EQUIP_ACTIVE_RIM} strokeWidth="1.1" />
        <path
          d="M3 10H6.5L8 11H15L17.5 9H20.8V15H17.5L15 13H8L6.5 14H3V10Z"
          fill="#eab308"
          stroke={EQUIP_ACTIVE_RIM}
          strokeWidth="1.15"
        />
        <rect x="18.6" y="9.6" width="2" height="4.8" rx="0.6" fill="#38bdf8" />
      </>
    ) : (
      <>
        <path d="M3 10H6.5L8 11H15L17.5 9H21V15H17.5L15 13H8L6.5 14H3V10Z" />
        <path d="M10.5 11V8.5H12.5V11" />
        <path d="M9 13V17M14 13V17" />
      </>
    ),
  hideout: (active) =>
    active ? (
      <>
        <path
          d="M2.5 19L9 6.5L13.5 13.5L16 9.5L21.5 19H2.5Z"
          fill="#c26d3a"
          stroke={EQUIP_ACTIVE_RIM}
          strokeWidth="1.2"
        />
        <path d="M6.8 11L9 6.5L11.4 10.2L9.2 11.5L6.8 11Z" fill="#fde68a" />
        <path d="M14.3 12.3L16 9.5L17.9 12.8L16 13.3L14.3 12.3Z" fill="#fde68a" />
      </>
    ) : (
      <>
        <path d="M2.5 19L9 6.5L13.5 13.5L16 9.5L21.5 19H2.5Z" />
        <path d="M6.8 11.5L9 12.8L11.2 11.2" />
      </>
    ),
  binocular: (active) =>
    active ? (
      <>
        <path
          d="M4.2 14L6.8 6.5H9.8L10.3 14.5H4.2Z"
          fill="#a86234"
          stroke={EQUIP_ACTIVE_RIM}
          strokeWidth="1.15"
        />
        <path
          d="M19.8 14L17.2 6.5H14.2L13.7 14.5H19.8Z"
          fill="#a86234"
          stroke={EQUIP_ACTIVE_RIM}
          strokeWidth="1.15"
        />
        <rect
          x="9.8"
          y="8.8"
          width="4.4"
          height="2.6"
          rx="0.6"
          fill="#eab308"
          stroke={EQUIP_ACTIVE_RIM}
          strokeWidth="1"
        />
        <circle cx="7" cy="16" r="3.5" fill="#38bdf8" stroke="#eab308" strokeWidth="1.6" />
        <circle cx="17" cy="16" r="3.5" fill="#38bdf8" stroke="#eab308" strokeWidth="1.6" />
      </>
    ) : (
      <>
        <circle cx="7" cy="16" r="3.5" />
        <circle cx="17" cy="16" r="3.5" />
        <path d="M4.2 14L6.8 6.5H9.8L10.3 14.5M19.8 14L17.2 6.5H14.2L13.7 14.5" />
        <line x1="10" y1="10" x2="14" y2="10" />
      </>
    ),
};

// Minimalist two-state equipment slot icon
export const EquipmentSlotIcon: React.FC<
  IconProps & { slotKey: EquipmentSlotKey; active?: boolean }
> = ({ slotKey, active = false, size = 16, className = "", ...props }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={active ? undefined : EQUIP_EMPTY_STROKE}
    strokeWidth={active ? undefined : "1.65"}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={`western-icon western-icon--equip western-icon--equip-${slotKey} ${
      active ? "is-active" : "is-empty"
    } ${className}`.trim()}
    {...props}
  >
    {EQUIPMENT_GLYPHS[slotKey](active)}
  </svg>
);
