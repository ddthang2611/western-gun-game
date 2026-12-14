export interface MobileGridPlacement {
  row: number;
  col: string;
  isTopCenter: boolean;
}

// Place opponents in clockwise bottom-left -> top -> bottom-right arc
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
