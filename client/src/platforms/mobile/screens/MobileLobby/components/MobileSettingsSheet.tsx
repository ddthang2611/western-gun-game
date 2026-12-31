import React from "react";
import { TABLE_SIZE_OPTIONS } from "@core/domain/expansions";
import type {
  BotDifficultyMode,
  ExpansionOptionInfo,
  GameSettings,
} from "@core/domain/types";
import { useI18n } from "@core/i18n";
import { MobileExpansionsGrid } from "./MobileExpansionsGrid";

const BOT_DIFFICULTY_OPTIONS: readonly BotDifficultyMode[] = ["normal", "hard", "mixed"];

export interface MobileSettingsSheetProps {
  roomStatus: string;
  isHost: boolean;
  canEditSettings: boolean;
  targetPlayers: number;
  humanCount: number;
  autoFillBots: boolean;
  botDifficulty: BotDifficultyMode;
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
  botDifficulty,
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
              {t(`lobby.sizeOption${count}`)}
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

      <label className="mobile-lobby__field">
        <span className="mobile-lobby__label">{t("lobby.botDifficulty")}</span>
        <select
          value={botDifficulty}
          disabled={!canEditSettings}
          onChange={(e) =>
            onUpdateSetting("botDifficulty", e.target.value as BotDifficultyMode)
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
            {roomStatus === "in_game"
              ? t("lobby.expansionLockedInMatch")
              : isHost
              ? t("lobby.expansionHostControl")
              : t("lobby.expansionHostOnly")}
          </span>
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
