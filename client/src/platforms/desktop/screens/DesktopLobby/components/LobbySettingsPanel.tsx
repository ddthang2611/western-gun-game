import React, { useMemo } from "react";
import type { ExpansionOptionInfo, GameSettings } from "@core/domain/types";
import { resolveExpansionCatalog } from "@core/domain/expansions";
import { useI18n } from "@core/i18n";
import { ExpansionSelectorList } from "./ExpansionSelectorList";
import { LobbyInviteLinks } from "./LobbyInviteLinks";

export interface LobbySettingsPanelProps {
  settings: GameSettings;
  expansionOptions: ExpansionOptionInfo[];
  isHost: boolean;
  status: "waiting" | "in_game";
  humanCount: number;
  tunnelUrl: string | null;
  lanUrls: string[];
  copiedUrl: string | null;
  onChangeTargetPlayers: (targetPlayers: number) => void;
  onToggleAutoFillBots: (enabled: boolean) => void;
  onToggleExpansion: (expId: string, enabled: boolean) => void;
  onCopyUrl: (url: string) => void;
}

const TABLE_SIZE_OPTIONS = [3, 4, 5, 6, 7, 8] as const;

export const LobbySettingsPanel: React.FC<LobbySettingsPanelProps> = ({
  settings,
  expansionOptions,
  isHost,
  status,
  humanCount,
  tunnelUrl,
  lanUrls,
  copiedUrl,
  onChangeTargetPlayers,
  onToggleAutoFillBots,
  onToggleExpansion,
  onCopyUrl,
}) => {
  const { t } = useI18n();
  const catalog = useMemo(
    () => resolveExpansionCatalog(expansionOptions),
    [expansionOptions]
  );
  const targetPlayers = settings.targetPlayers || 5;
  const autoFillBots = settings.autoFillBots ?? true;
  const canEditSettings = isHost && status === "waiting";
  const permissionLabel =
    status === "in_game"
      ? t("lobby.expansionLockedInMatch")
      : isHost
      ? t("lobby.expansionHostControl")
      : t("lobby.expansionHostOnly");

  return (
    <div className="lobby-screen__panel">
      <div className="lobby-screen__panel-header">
        <div className="lobby-screen__panel-title-group">
          <h2 className="lobby-screen__panel-title">
            {t("lobby.settingsTitle")}
          </h2>
          <span className="lobby-screen__roster-summary">
            {t("lobby.singleCharNotice")}
          </span>
        </div>
      </div>
      <div className="lobby-screen__settings-form">
        <div className="lobby-screen__settings-row-2col">
          <div className="lobby-screen__form-group">
            <label
              htmlFor="lobby-settings-table-size"
              className="lobby-screen__label"
            >
              {t("lobby.tableSize")}
            </label>
            <select
              id="lobby-settings-table-size"
              value={targetPlayers}
              disabled={!canEditSettings}
              onChange={(e) => onChangeTargetPlayers(Number(e.target.value))}
              className="lobby-screen__select"
            >
              {TABLE_SIZE_OPTIONS.map((count) => (
                <option key={count} value={count} disabled={count < humanCount}>
                  {t(`lobby.sizeOption${count}`)}
                </option>
              ))}
            </select>
          </div>

          <div className="lobby-screen__form-group">
            <span className="lobby-screen__label">{t("lobby.botsLabel")}</span>
            <label
              className={`lobby-screen__checkbox-row lobby-screen__checkbox-box${
                !canEditSettings ? " lobby-screen__checkbox-row--disabled" : ""
              }`}
            >
              <input
                type="checkbox"
                checked={autoFillBots}
                disabled={!canEditSettings}
                onChange={(e) => onToggleAutoFillBots(e.target.checked)}
              />
              <span>{t("lobby.autoFillBots")}</span>
            </label>
          </div>
        </div>

        <div className="lobby-screen__form-group">
          <div className="lobby-screen__label-row">
            <span className="lobby-screen__label">{t("lobby.expansions")}</span>
            <span className="lobby-screen__permission-note">
              {permissionLabel}
            </span>
          </div>
          <ExpansionSelectorList
            catalog={catalog}
            selectedIds={settings.expansions || []}
            disabled={!canEditSettings}
            onToggle={(exp, enabled) => onToggleExpansion(exp.id, enabled)}
          />
        </div>

        <LobbyInviteLinks
          tunnelUrl={tunnelUrl}
          lanUrls={lanUrls}
          copiedUrl={copiedUrl}
          onCopyUrl={onCopyUrl}
        />
      </div>
    </div>
  );
};
