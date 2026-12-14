import React from "react";

// Replace marker tokens with highlighted player nodes
export function renderWithPlayerHighlights(
  text: string,
  replacements: Array<{ marker: string; node: React.ReactNode }>
): React.ReactNode {
  let parts: React.ReactNode[] = [text];
  replacements.forEach(({ marker, node }, idx) => {
    const nextParts: React.ReactNode[] = [];
    parts.forEach((part, partIdx) => {
      if (typeof part !== "string") {
        nextParts.push(part);
        return;
      }
      const split = part.split(marker);
      split.forEach((segment, segIdx) => {
        if (segment) nextParts.push(segment);
        if (segIdx < split.length - 1) {
          nextParts.push(
            <React.Fragment key={`${idx}-${partIdx}-${segIdx}`}>
              {node}
            </React.Fragment>
          );
        }
      });
    });
    parts = nextParts;
  });
  return parts;
}
