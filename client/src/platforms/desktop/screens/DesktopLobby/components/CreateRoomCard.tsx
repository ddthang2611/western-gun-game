import React, { useMemo, useRef, useState } from "react";
import type { BotDifficultyMode, ExpansionOptionInfo } from "@core/domain/types";
import {
  TABLE_SIZE_OPTIONS,
  getDefaultSelectedExpansions,
  isExpansionHostToggleable,
  resolveExpansionCatalog,
} from "@core/domain/expansions";
import { useI18n } from "@core/i18n";
import type { CreateRoomPayload } from "@core/session/useLobbySession";
import { ExpansionSelectorList } from "./ExpansionSelectorList";

const BOT_DIFFICULTY_OPTIONS: readonly BotDifficultyMode[] = ["normal", "hard", "mixed"];

export interface CreateRoomCardProps {
  expansionOptions: ExpansionOptionInfo[];
  isConnected: boolean;
  onCreateRoom: (payload: CreateRoomPayload) => void;
}

export const CreateRoomCard: React.FC<CreateRoomCardProps> = ({
  expansionOptions,
  isConnected,
  onCreateRoom,
}) => {
  const { t } = useI18n();
  const catalog = useMemo(
    () => resolveExpansionCatalog(expansionOptions),
    [expansionOptions]
  );
  const [roomName, setRoomName] = useState("Saloon Table #1");
  const [targetPlayers, setTargetPlayers] = useState<number>(5);
  const [customExpansions, setCustomExpansions] = useState<string[] | null>(null);
  const [autoFillBots, setAutoFillBots] = useState<boolean>(true);
  const [botDifficulty, setBotDifficulty] = useState<BotDifficultyMode>("normal");
  const defaults = useMemo(
    () => getDefaultSelectedExpansions(expansionOptions),
    [expansionOptions]
  );
  const selectedExpansions = customExpansions ?? defaults;
  const interactedRef = useRef(false);

  const handleToggleExpansion = (exp: ExpansionOptionInfo, checked: boolean) => {
    if (!isExpansionHostToggleable(exp)) return;
    interactedRef.current = true;
    const next = new Set(selectedExpansions);
    if (checked) next.add(exp.id);
    else next.delete(exp.id);
    setCustomExpansions(Array.from(next));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const allowedIds = new Set(
      catalog.filter((exp) => isExpansionHostToggleable(exp)).map((exp) => exp.id)
    );
    const enabledToggleables = selectedExpansions.filter((id) => allowedIds.has(id));
    const cleanExpansions = Array.from(new Set(["base", ...enabledToggleables]));
    onCreateRoom({
      roomName: roomName.trim() || "Saloon Table #1",
      targetPlayers,
      expansions: cleanExpansions,
      autoFillBots,
      botDifficulty,
    });
  };

  return (
    <div className="lobby-screen__auth-card lobby-screen__create-card">
      <h2 className="lobby-screen__card-header">{t("lobby.createTitle")}</h2>
      <p className="lobby-screen__subtitle">{t("lobby.createDesc")}</p>
      <form onSubmit={handleSubmit} className="lobby-screen__form">
        <div className="lobby-screen__form-group">
          <label htmlFor="lobby-room-name" className="lobby-screen__label">
            {t("lobby.roomNameLabel")}
          </label>
          <input
            id="lobby-room-name"
            type="text"
            value={roomName}
            onChange={(e) => setRoomName(e.target.value)}
            placeholder={t("lobby.roomNamePlaceholder")}
            className="lobby-screen__input"
            maxLength={32}
          />
        </div>

        <div className="lobby-screen__settings-row-2col">
          <div className="lobby-screen__form-group">
            <label htmlFor="lobby-create-table-size" className="lobby-screen__label">
              {t("lobby.tableSize")}
            </label>
            <select
              id="lobby-create-table-size"
              value={targetPlayers}
              onChange={(e) => setTargetPlayers(Number(e.target.value))}
              className="lobby-screen__select"
            >
              {TABLE_SIZE_OPTIONS.map((count) => (
                <option key={count} value={count}>
                  {t(`lobby.sizeOption${count}`)}
                </option>
              ))}
            </select>
          </div>

          <div className="lobby-screen__form-group">
            <span className="lobby-screen__label">{t("lobby.botsLabel")}</span>
            <label className="lobby-screen__checkbox-row lobby-screen__checkbox-box">
              <input
                type="checkbox"
                checked={autoFillBots}
                onChange={(e) => setAutoFillBots(e.target.checked)}
              />
              <span>{t("lobby.autoFillBots")}</span>
            </label>
          </div>
        </div>

        <div className="lobby-screen__form-group">
          <label
            htmlFor="lobby-create-bot-difficulty"
            className="lobby-screen__label"
          >
            {t("lobby.botDifficulty")}
          </label>
          <select
            id="lobby-create-bot-difficulty"
            value={botDifficulty}
            onChange={(e) =>
              setBotDifficulty(e.target.value as BotDifficultyMode)
            }
            className="lobby-screen__select"
          >
            {BOT_DIFFICULTY_OPTIONS.map((mode) => (
              <option key={mode} value={mode}>
                {t(`lobby.botDifficulty.${mode}`)}
              </option>
            ))}
          </select>
        </div>

        <div className="lobby-screen__form-group">
          <div className="lobby-screen__label-row">
            <span className="lobby-screen__label">{t("lobby.expansions")}</span>
            <span className="lobby-screen__permission-note">
              {t("lobby.expansionHostControl")}
            </span>
          </div>
          <ExpansionSelectorList
            catalog={catalog}
            selectedIds={selectedExpansions}
            onToggle={handleToggleExpansion}
          />
        </div>

        <button
          type="submit"
          disabled={!isConnected}
          className="lobby-screen__btn lobby-screen__btn--start lobby-screen__btn--full"
        >
          {t("lobby.createBtn")}
        </button>
      </form>
    </div>
  );
};
