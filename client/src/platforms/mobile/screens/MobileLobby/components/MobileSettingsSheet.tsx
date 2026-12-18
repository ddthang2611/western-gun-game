import React from "react";
import type { ExpansionOptionInfo, GameSettings } from "@core/domain/types";
import { useI18n } from "@core/i18n";
import {
  MobileExpansionsGrid,
  TABLE_SIZE_OPTIONS,
} from "./MobileExpansionsGrid";

export interface MobileSettingsSheetProps {
  roomStatus: string;
  isHost: boolean;
  canEditSettings: boolean;
  targetPlayers: number;
  humanCount: number;
  autoFillBots: boolean;
  catalog: ExpansionOptionInfo[];
  selectedExpansions: string[];
  tunnelUrl: string | null;
  lanUrls: string[];
  copiedUrl: string | null;
  onUpdateSetting: <K extends keyof GameSettings>(
    key: K,
    value: GameSettings[K]
  ) => void;
  onToggleExpansion: (expansionId: string, enabled: boolean) => void;
  onCopyUrl: (url: string) => void;
}

export const MobileSettingsSheet: React.FC<MobileSettingsSheetProps> = ({
  roomStatus,
  isHost,
  canEditSettings,
  targetPlayers,
  humanCount,
  autoFillBots,
  catalog,
  selectedExpansions,
  tunnelUrl,
  lanUrls,
  copiedUrl,
  onUpdateSetting,
  onToggleExpansion,
  onCopyUrl,
}) => {
  const { t } = useI18n();

  return (
    <div className="mobile-lobby__panel">
      <div className="mobile-lobby__row-2col">
        <label className="mobile-lobby__field">
          <span className="mobile-lobby__label">{t("lobby.tableSize")}</span>
          <select
            value={targetPlayers}
            disabled={!canEditSettings}
            onChange={(e) =>
              onUpdateSetting("targetPlayers", Number(e.target.value))
            }
            className="mobile-lobby__select"
          >
            {TABLE_SIZE_OPTIONS.map((count) => (
              <option key={count} value={count} disabled={count < humanCount}>
                {t("mobile.lobby.playersOption", { count })}
              </option>
            ))}
          </select>
        </label>

        <div className="mobile-lobby__field">
          <span className="mobile-lobby__label">{t("lobby.botsLabel")}</span>
          <label
            className={`mobile-lobby__checkbox-box${
              !canEditSettings ? " mobile-lobby__checkbox-box--disabled" : ""
            }`}
          >
            <input
              type="checkbox"
              checked={autoFillBots}
              disabled={!canEditSettings}
              onChange={(e) =>
                onUpdateSetting("autoFillBots", e.target.checked)
              }
            />
            <span>{t("lobby.autoFillBots")}</span>
          </label>
        </div>
      </div>

      <p className="mobile-lobby__note mobile-lobby__role-split">
        {t(`mobile.lobby.roleSplit${targetPlayers}`)}
      </p>

      <div className="mobile-lobby__field">
        <div className="mobile-lobby__label-row">
          <span className="mobile-lobby__label">{t("lobby.expansions")}</span>
          {(roomStatus === "in_game" || !isHost) && (
            <span className="mobile-lobby__note">
              {roomStatus === "in_game"
                ? t("lobby.expansionLockedInMatch")
                : t("lobby.expansionHostOnly")}
            </span>
          )}
        </div>
        <MobileExpansionsGrid
          catalog={catalog}
          selectedIds={selectedExpansions}
          disabled={!canEditSettings}
          onToggle={(exp, enabled) => onToggleExpansion(exp.id, enabled)}
        />
      </div>

      {(tunnelUrl || lanUrls.length > 0) && (
        <div className="mobile-lobby__invites">
          {tunnelUrl && (
            <div className="mobile-lobby__invite-row">
              <code className="mobile-lobby__invite-code">{tunnelUrl}</code>
              <button
                type="button"
                onClick={() => onCopyUrl(tunnelUrl)}
                className="mobile-lobby__copy-btn"
              >
                {copiedUrl === tunnelUrl ? t("lobby.copied") : t("lobby.copy")}
              </button>
            </div>
          )}
          {lanUrls.map((url) => (
            <div key={url} className="mobile-lobby__invite-row">
              <code className="mobile-lobby__invite-code">{url}</code>
              <button
                type="button"
                onClick={() => onCopyUrl(url)}
                className="mobile-lobby__copy-btn"
              >
                {copiedUrl === url ? t("lobby.copied") : t("lobby.copy")}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
