import React, { useMemo, useState } from "react";
import {
  getDefaultSelectedExpansions,
  isExpansionHostToggleable,
  resolveExpansionCatalog,
} from "@core/domain/expansions";
import type { ExpansionOptionInfo } from "@core/domain/types";
import { useI18n } from "@core/i18n";
import {
  MobileExpansionsGrid,
  TABLE_SIZE_OPTIONS,
} from "./MobileExpansionsGrid";

export interface MobileCreateRoomCardProps {
  isConnected: boolean;
  expansionOptions: ExpansionOptionInfo[];
  onCreateRoom: (payload: {
    roomName: string;
    targetPlayers: number;
    expansions: string[];
    autoFillBots: boolean;
  }) => void;
}

export const MobileCreateRoomCard: React.FC<MobileCreateRoomCardProps> = ({
  isConnected,
  expansionOptions,
  onCreateRoom,
}) => {
  const { t } = useI18n();
  const [roomName, setRoomName] = useState("Saloon Table #1");
  const [createTargetPlayers, setCreateTargetPlayers] = useState(5);
  const [createAutoBots, setCreateAutoBots] = useState(true);
  const [customCreateExpansions, setCustomCreateExpansions] = useState<
    string[] | null
  >(null);

  const createCatalog = useMemo(
    () => resolveExpansionCatalog(expansionOptions),
    [expansionOptions]
  );
  const defaultCreateExpansions = useMemo(
    () => getDefaultSelectedExpansions(expansionOptions),
    [expansionOptions]
  );
  const selectedCreateExpansions =
    customCreateExpansions ?? defaultCreateExpansions;

  return (
    <div className="mobile-lobby__card">
      <h2 className="mobile-lobby__card-title">{t("lobby.createTitle")}</h2>
      <p className="mobile-lobby__subtitle">{t("lobby.createDesc")}</p>
      <form
        className="mobile-lobby__form"
        onSubmit={(e) => {
          e.preventDefault();
          const allowed = new Set(
            createCatalog
              .filter((exp) => isExpansionHostToggleable(exp))
              .map((exp) => exp.id)
          );
          const enabled = selectedCreateExpansions.filter((id) =>
            allowed.has(id)
          );
          onCreateRoom({
            roomName: roomName.trim() || "Saloon Table #1",
            targetPlayers: createTargetPlayers,
            expansions: Array.from(new Set(["base", ...enabled])),
            autoFillBots: createAutoBots,
          });
        }}
      >
        <label className="mobile-lobby__field">
          <span className="mobile-lobby__label">
            {t("lobby.roomNameLabel")}
          </span>
          <input
            type="text"
            value={roomName}
            onChange={(e) => setRoomName(e.target.value)}
            maxLength={32}
            placeholder={t("lobby.roomNamePlaceholder")}
            className="mobile-lobby__input"
          />
        </label>

        <div className="mobile-lobby__row-2col">
          <label className="mobile-lobby__field">
            <span className="mobile-lobby__label">{t("lobby.tableSize")}</span>
            <select
              value={createTargetPlayers}
              onChange={(e) => setCreateTargetPlayers(Number(e.target.value))}
              className="mobile-lobby__select"
            >
              {TABLE_SIZE_OPTIONS.map((count) => (
                <option key={count} value={count}>
                  {t("mobile.lobby.playersOption", { count })}
                </option>
              ))}
            </select>
          </label>

          <div className="mobile-lobby__field">
            <span className="mobile-lobby__label">{t("lobby.botsLabel")}</span>
            <label className="mobile-lobby__checkbox-box">
              <input
                type="checkbox"
                checked={createAutoBots}
                onChange={(e) => setCreateAutoBots(e.target.checked)}
              />
              <span>{t("lobby.autoFillBots")}</span>
            </label>
          </div>
        </div>

        <p className="mobile-lobby__note mobile-lobby__role-split">
          {t(`mobile.lobby.roleSplit${createTargetPlayers}`)}
        </p>

        <div className="mobile-lobby__field">
          <div className="mobile-lobby__label-row">
            <span className="mobile-lobby__label">{t("lobby.expansions")}</span>
          </div>
          <MobileExpansionsGrid
            catalog={createCatalog}
            selectedIds={selectedCreateExpansions}
            onToggle={(exp, checked) => {
              if (!isExpansionHostToggleable(exp)) return;
              const next = new Set(selectedCreateExpansions);
              if (checked) next.add(exp.id);
              else next.delete(exp.id);
              setCustomCreateExpansions(Array.from(next));
            }}
          />
        </div>

        <button
          type="submit"
          disabled={!isConnected}
          className="mobile-lobby__start-btn"
        >
          {t("lobby.createBtn")}
        </button>
      </form>
    </div>
  );
};
