import React from "react";
import type { Character } from "@core/domain/types";
import { useI18n } from "@core/i18n";
import {
  BulletMeter,
  CardTooltipContent,
  CharacterPortrait,
  CharacterStatusOverlay,
} from "@shared-ui/primitives";
import { DesktopPopover } from "../../../../components/DesktopPopover/DesktopPopover";

export interface CharacterProfilesProps {
  characters: Character[];
  myHp?: number;
  myMaxHp?: number;
  isGhost?: boolean;
  isNearDeath?: boolean;
}

export const CharacterProfiles: React.FC<CharacterProfilesProps> = ({
  characters,
  myHp,
  myMaxHp,
  isGhost = false,
  isNearDeath = false,
}) => {
  const { tChar } = useI18n();
  const displayCharacters = characters.slice(0, 2);
  const isDead = !isGhost && !isNearDeath && (myHp ?? 0) <= 0;

  return (
    <div
      className="game-table__console-characters"
      data-flight-anchor="my-characters"
    >
      <div
        className="game-table__character-columns-player"
        data-target-origin="player"
      >
        {displayCharacters.map((character) => {
          const charLoc = tChar(character);
          return (
            <div key={character.id} className="game-table__character-card">
              <DesktopPopover
                content={
                  <CardTooltipContent
                    primaryDesc={charLoc.primary.desc}
                    secondaryDesc={charLoc.secondary?.desc}
                  />
                }
                delayMs={250}
              >
                <div
                  className={`game-table__character-portrait-wrap${
                    isDead ? " game-table__character-portrait-wrap--dead" : ""
                  }`}
                >
                  <CharacterPortrait
                    character={character}
                    size="console"
                    showActiveBadge={false}
                  />
                  <CharacterStatusOverlay
                    isDead={isDead}
                    isGhost={isGhost}
                    deadXClassName="game-table__character-dead-x"
                    ghostClassName="game-table__character-ghost-layer"
                  />
                </div>
              </DesktopPopover>
            </div>
          );
        })}
      </div>

      {myHp !== undefined && myMaxHp !== undefined && (
        <div className="game-table__character-hp-col" data-hp-anchor="self">
          <BulletMeter
            currentHp={myHp}
            maxHp={myMaxHp}
            size="medium"
            orientation="vertical"
            showText={false}
          />
        </div>
      )}
    </div>
  );
};
