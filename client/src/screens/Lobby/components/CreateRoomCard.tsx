import React, { useEffect, useMemo, useRef, useState } from "react";
import type { ExpansionOptionInfo } from "../../../types/game";
import {
  BASE_EXPANSION_INFO,
  getDefaultSelectedExpansions,
  isExpansionHostToggleable,
  resolveExpansionCatalog,
} from "../../../constants/expansions";
import { useI18n } from "../../../i18n";

export interface CreateRoomPayload {
  roomName: string;
  targetPlayers: number;
  expansions: string[];
  autoFillBots: boolean;
}

export interface CreateRoomCardProps {
  expansionOptions: ExpansionOptionInfo[];
  isConnected: boolean;
  onCreateRoom: (payload: CreateRoomPayload) => void;
}

const TABLE_SIZE_OPTIONS = [3, 4, 5, 6, 7, 8] as const;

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
  const [selectedExpansions, setSelectedExpansions] = useState<string[]>(() =>
    getDefaultSelectedExpansions(expansionOptions)
  );
  const userToggledExpansionsRef = useRef(false);
  const [autoFillBots, setAutoFillBots] = useState<boolean>(true);

  useEffect(() => {
    if (userToggledExpansionsRef.current) return;
    setSelectedExpansions(getDefaultSelectedExpansions(expansionOptions));
  }, [expansionOptions]);

  const handleToggleExpansion = (exp: ExpansionOptionInfo, checked: boolean) => {
    if (!isExpansionHostToggleable(exp)) return;
    userToggledExpansionsRef.current = true;
    setSelectedExpansions((prev) => {
      const next = new Set(prev);
      if (checked) {
        next.add(exp.id);
      } else {
        next.delete(exp.id);
      }
      return Array.from(next);
    });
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
          <div className="lobby-screen__label-row">
            <span className="lobby-screen__label">{t("lobby.expansions")}</span>
            <span className="lobby-screen__permission-note">
              {t("lobby.expansionHostControl")}
            </span>
          </div>
          <div className="lobby-screen__expansions-list">
            <label className="lobby-screen__expansion-row lobby-screen__checkbox-row lobby-screen__checkbox-row--disabled">
              <span className="lobby-screen__expansion-left">
                <input type="checkbox" checked={true} disabled={true} readOnly />
                <span>{BASE_EXPANSION_INFO.label}</span>
              </span>
              <span className="lobby-screen__expansion-badge lobby-screen__expansion-badge--core">
                {t("lobby.expansionCoreBadge")}
              </span>
            </label>

            {catalog.map((exp) => {
              const canToggle = isExpansionHostToggleable(exp);
              const isChecked = canToggle && selectedExpansions.includes(exp.id);
              const badgeKey = !exp.active
                ? "lobby.expansionLockedBadge"
                : isChecked
                ? "lobby.expansionEnabledBadge"
                : "lobby.expansionOffBadge";
              const badgeModifier = !exp.active
                ? "locked"
                : isChecked
                ? "active"
                : "off";

              return (
                <label
                  key={exp.id}
                  className={`lobby-screen__expansion-row lobby-screen__checkbox-row${
                    !canToggle ? " lobby-screen__checkbox-row--disabled" : ""
                  }`}
                >
                  <span className="lobby-screen__expansion-left">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      disabled={!canToggle}
                      onChange={(e) => handleToggleExpansion(exp, e.target.checked)}
                    />
                    <span>{exp.label}</span>
                  </span>
                  <span
                    className={`lobby-screen__expansion-badge lobby-screen__expansion-badge--${badgeModifier}`}
                  >
                    {t(badgeKey)}
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        <div className="lobby-screen__form-group">
          <span className="lobby-screen__label">{t("lobby.botsLabel")}</span>
          <label className="lobby-screen__checkbox-row">
            <input
              type="checkbox"
              checked={autoFillBots}
              onChange={(e) => setAutoFillBots(e.target.checked)}
            />
            <span>{t("lobby.autoFillBots")}</span>
          </label>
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
