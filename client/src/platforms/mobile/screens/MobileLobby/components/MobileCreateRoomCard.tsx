import React, { useMemo, useState } from "react";
import {
  TABLE_SIZE_OPTIONS,
  getDefaultSelectedExpansions,
  isExpansionHostToggleable,
  resolveExpansionCatalog,
} from "@core/domain/expansions";
import type { BotDifficultyMode, ExpansionOptionInfo } from "@core/domain/types";
import { useI18n } from "@core/i18n";
import { MobileExpansionsGrid } from "./MobileExpansionsGrid";

const BOT_DIFFICULTY_OPTIONS: readonly BotDifficultyMode[] = ["normal", "hard", "mixed"];

export interface MobileCreateRoomCardProps {
  isConnected: boolean;
  expansionOptions: ExpansionOptionInfo[];
  onCreateRoom: (payload: {
    roomName: string;
    targetPlayers: number;
    expansions: string[];
    autoFillBots: boolean;
    botDifficulty?: BotDifficultyMode;
  }) => void;
}

export const MobileCreateRoomCard: React.FC<MobileCreateRoomCardProps> = ({
  isConnected,
  expansionOptions,
  onCreateRoom,
}) => {
  const { t } = useI18n();
  const defaultRoomName = t(
    "lobby.roomNamePlaceholder",
    undefined,
    "Saloon Table #1"
  );
  const [roomName, setRoomName] = useState(defaultRoomName);
  const [createTargetPlayers, setCreateTargetPlayers] = useState(5);
  const [createAutoBots, setCreateAutoBots] = useState(true);
  const [createBotDifficulty, setCreateBotDifficulty] =
    useState<BotDifficultyMode>("normal");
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
            roomName: roomName.trim() || defaultRoomName,
            targetPlayers: createTargetPlayers,
            expansions: Array.from(new Set(["base", ...enabled])),
            autoFillBots: createAutoBots,
            botDifficulty: createBotDifficulty,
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

        <label className="mobile-lobby__field">
          <span className="mobile-lobby__label">{t("lobby.tableSize")}</span>
          <select
            value={createTargetPlayers}
            onChange={(e) => setCreateTargetPlayers(Number(e.target.value))}
            className="mobile-lobby__select"
          >
            {TABLE_SIZE_OPTIONS.map((count) => (
              <option key={count} value={count}>
                {t(`lobby.sizeOption${count}`)}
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

        <label className="mobile-lobby__field">
          <span className="mobile-lobby__label">{t("lobby.botDifficulty")}</span>
          <select
            value={createBotDifficulty}
            onChange={(e) =>
              setCreateBotDifficulty(e.target.value as BotDifficultyMode)
            }
            className="mobile-lobby__select"
          >
            {BOT_DIFFICULTY_OPTIONS.map((mode) => (
              <option key={mode} value={mode}>
                {t(`lobby.botDifficulty.${mode}`)}
              </option>
            ))}
          </select>
        </label>

        <div className="mobile-lobby__field">
          <div className="mobile-lobby__label-row">
            <span className="mobile-lobby__label">{t("lobby.expansions")}</span>
            <span className="mobile-lobby__note">
              {t("lobby.expansionHostControl")}
            </span>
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
