import React from "react";
import type {
  Character,
  PlayerCapabilitySummary,
} from "@core/domain/types";
import { useI18n } from "@core/i18n";
import {
  BulletMeter,
  CardTooltipContent,
  CharacterPortrait,
} from "@shared-ui/primitives";
import { MobileCardPopover } from "../../../components/MobilePopover/MobileCardPopover";
import "./MobileSelfHud.scss";

export interface MobileSelfHudProps {
  characters: Character[];
  myHp: number;
  myMaxHp: number;
  myJudgements: { hasJail: boolean; hasDynamite: boolean };
  myCapabilities?: PlayerCapabilitySummary;
  isCurrentTurn?: boolean;
  isNearDeath?: boolean;
  isGhost?: boolean;
  isLocked?: boolean;
  isArenaLocked?: boolean;
  skillsSuppressed?: boolean;
  hasBlockingPrompt?: boolean;
  isSkillMode?: boolean;
  currentPhase?: number;
  isMock?: boolean;
  boardCount: number;
  onTriggerSkill: (characterId: string) => void;
  onOpenBoard: () => void;
}

export const MobileSelfHud: React.FC<MobileSelfHudProps> = ({
  characters,
  myHp,
  myMaxHp,
  myJudgements,
  myCapabilities,
  isCurrentTurn = false,
  isNearDeath = false,
  isGhost = false,
  isLocked = false,
  isArenaLocked = false,
  skillsSuppressed = false,
  hasBlockingPrompt = false,
  isSkillMode = false,
  currentPhase = 2,
  isMock = false,
  boardCount,
  onTriggerSkill,
  onOpenBoard,
}) => {
  const { t, tChar } = useI18n();
  const displayChars = characters.slice(0, 2);
  const activeSkills = characters.filter((c) => c.isActiveSkill);
  const isBlocked = isLocked || isArenaLocked;
  const canUseTurnSkill =
    !isBlocked &&
    !skillsSuppressed &&
    isCurrentTurn &&
    (isMock || currentPhase === 2);
  const canUseSidAnytime =
    !isBlocked &&
    !skillsSuppressed &&
    !hasBlockingPrompt &&
    myHp > 0 &&
    myHp < myMaxHp;

  const classes = [
    "m-self-hud",
    isGhost ? "m-self-hud--ghost" : "",
    isNearDeath && !isGhost
      ? "m-self-hud--near-death"
      : isCurrentTurn
      ? "m-self-hud--active-turn"
      : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <section className={classes} aria-label="Player HUD">
      <div
        className="m-self-hud__identity"
        data-flight-anchor="my-characters"
      >
        <div
          className={`m-self-hud__portraits${
            displayChars.length > 1 ? " m-self-hud__portraits--dual" : ""
          }`}
          data-target-origin="player"
        >
          {displayChars.map((ch) => {
            const loc = tChar(ch);
            return (
              <MobileCardPopover
                key={ch.id}
                touchMode="tap"
                title={loc.primary.name || ch.name}
                content={
                  <CardTooltipContent
                    primaryDesc={loc.primary.desc || ch.desc}
                    secondaryDesc={loc.secondary?.desc}
                  />
                }
              >
                <div className="m-self-hud__portrait-slot">
                  <CharacterPortrait character={ch} size="seat" />
                </div>
              </MobileCardPopover>
            );
          })}
        </div>

        <BulletMeter
          currentHp={myHp}
          maxHp={myMaxHp}
          size="small"
          orientation="vertical"
          showText={false}
        />
      </div>

      <div
        className="m-self-hud__meta"
        data-flight-anchor="my-judgements"
      >
        {myJudgements.hasJail && (
          <span className="m-self-hud__badge m-self-hud__badge--jail">
            {t("table.jailTag")}
          </span>
        )}
        {myJudgements.hasDynamite && (
          <span className="m-self-hud__badge m-self-hud__badge--dynamite">
            {t("table.dynamiteTag")}
          </span>
        )}
        <button
          type="button"
          onClick={onOpenBoard}
          className="m-self-hud__board-btn"
        >
          {t("mobile.boardTab", undefined, "Board")} ({boardCount})
        </button>
      </div>

      <div className="m-self-hud__skills">
        {activeSkills.map((ch) => {
          const cap = myCapabilities?.activeSkills.find(
            (s) => s.characterId === ch.id || s.characterName === ch.name
          );
          const isAnytime = cap
            ? Boolean(cap.allowOutOfTurn)
            : ch.name === "Sid Ketchum";
          const enabled = isAnytime ? canUseSidAnytime : canUseTurnSkill;
          return (
            <button
              key={ch.id}
              type="button"
              disabled={!enabled}
              onClick={() => onTriggerSkill(ch.id)}
              className={`m-self-hud__skill-btn${
                isSkillMode ? " m-self-hud__skill-btn--active" : ""
              }`}
            >
              {t("table.skillLabel", { name: ch.name })}
            </button>
          );
        })}
      </div>
    </section>
  );
};
