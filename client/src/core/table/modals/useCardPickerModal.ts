import { useMemo, useState } from "react";
import type { Player } from "@core/domain/types";
import { getAllEquipments } from "@core/domain/equipments";
import type { SelectedTargetCard } from "./types";

// Track target card selection across hand, equipment, green, and judgement zones
export function useCardPickerModal(targetPlayer: Player) {
  const [selected, setSelected] = useState<SelectedTargetCard | null>(null);

  const equippedCards = useMemo(
    () => getAllEquipments(targetPlayer.equipments),
    [targetPlayer.equipments]
  );

  const judgementEntries = useMemo(
    () =>
      targetPlayer.judgements && targetPlayer.judgements.length > 0
        ? targetPlayer.judgements
        : [
            ...(targetPlayer.hasJail ? [{ id: "jail", type: "JAIL" as const }] : []),
            ...(targetPlayer.hasDynamite
              ? [{ id: "dynamite", type: "DYNAMITE" as const }]
              : []),
          ],
    [targetPlayer.hasDynamite, targetPlayer.hasJail, targetPlayer.judgements]
  );

  return {
    selected,
    setSelected,
    equippedCards,
    judgementEntries,
  };
}
