export type MobileRingZone =
  | "topCrown"
  | "upperLeft"
  | "upperRight"
  | "leftFlank"
  | "rightFlank";

export interface MobileRingSlot {
  zone: MobileRingZone;
  order: number;
}

export interface MobileGridPlacement {
  row: number;
  col: string;
  isTopCenter: boolean;
}

// Map opponents clockwise around central arena
export function getCircularMobileRingSlots(total: number): MobileRingSlot[] {
  if (total <= 1) {
    return total === 1 ? [{ zone: "topCrown", order: 0 }] : [];
  }
  if (total === 2) {
    return [
      { zone: "leftFlank", order: 0 },
      { zone: "rightFlank", order: 0 },
    ];
  }
  if (total === 3) {
    return [
      { zone: "leftFlank", order: 0 },
      { zone: "topCrown", order: 0 },
      { zone: "rightFlank", order: 0 },
    ];
  }
  if (total === 4) {
    return [
      { zone: "leftFlank", order: 0 },
      { zone: "upperLeft", order: 0 },
      { zone: "upperRight", order: 0 },
      { zone: "rightFlank", order: 0 },
    ];
  }
  if (total === 5) {
    return [
      { zone: "leftFlank", order: 0 },
      { zone: "upperLeft", order: 0 },
      { zone: "topCrown", order: 0 },
      { zone: "upperRight", order: 0 },
      { zone: "rightFlank", order: 0 },
    ];
  }
  if (total === 6) {
    return [
      { zone: "leftFlank", order: 0 },
      { zone: "upperLeft", order: 0 },
      { zone: "topCrown", order: 0 },
      { zone: "topCrown", order: 1 },
      { zone: "upperRight", order: 0 },
      { zone: "rightFlank", order: 0 },
    ];
  }
  // 7 opponents: 1 crown + 2 shoulders + 2x2 flanks
  return [
    { zone: "leftFlank", order: 1 },
    { zone: "leftFlank", order: 0 },
    { zone: "upperLeft", order: 0 },
    { zone: "topCrown", order: 0 },
    { zone: "upperRight", order: 0 },
    { zone: "rightFlank", order: 0 },
    { zone: "rightFlank", order: 1 },
  ];
}

// Legacy 2-column clockwise grid helper
export function getCircularMobileGridPlacement(
  index: number,
  total: number
): MobileGridPlacement {
  if (total <= 1) {
    return { row: 1, col: "1 / -1", isTopCenter: true };
  }
  const isOdd = total % 2 === 1;
  const totalRows = Math.ceil(total / 2);
  const mid = Math.floor(total / 2);

  if (isOdd && index === mid) {
    return { row: 1, col: "1 / -1", isTopCenter: true };
  }
  if (index < mid) {
    return { row: totalRows - index, col: "1", isTopCenter: false };
  }
  return { row: index - mid + 1, col: "2", isTopCenter: false };
}
