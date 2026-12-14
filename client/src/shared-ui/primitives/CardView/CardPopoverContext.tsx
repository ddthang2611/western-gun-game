import React, { createContext, useContext } from "react";
import type { Card } from "@core/domain/types";

export interface CardPopoverOptions {
  card: Card;
  touchMode: "hold" | "tap";
  tooltipNode: React.ReactNode;
  children: React.ReactElement;
}

export type CardPopoverRenderer = (
  options: CardPopoverOptions
) => React.ReactElement;

const CardPopoverContext = createContext<CardPopoverRenderer | null>(null);

export const CardPopoverProvider: React.FC<{
  renderPopover: CardPopoverRenderer;
  children: React.ReactNode;
}> = ({ renderPopover, children }) => (
  <CardPopoverContext.Provider value={renderPopover}>
    {children}
  </CardPopoverContext.Provider>
);

// eslint-disable-next-line react-refresh/only-export-components
export function useCardPopoverRenderer(): CardPopoverRenderer | null {
  return useContext(CardPopoverContext);
}
