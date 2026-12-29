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
