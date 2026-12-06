import React from "react";
import type { Character } from "../../../../types/game";
import { CardTooltipContent, useI18n } from "../../../../i18n";
import { BulletMeter, CharacterPortrait } from "../../../../components/game";
import { DebouncedPopover } from "../../../../components/ui";

export interface CharacterProfilesProps {
  characters: Character[];
  myHp?: number;
  myMaxHp?: number;
}

export const CharacterProfiles: React.FC<CharacterProfilesProps> = ({
  characters,
  myHp,
  myMaxHp,
}) => {
  const { tChar } = useI18n();
  const displayCharacters = characters.slice(0, 2);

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
              <DebouncedPopover
                content={
                  <CardTooltipContent
                    primaryDesc={charLoc.primary.desc}
                    secondaryDesc={charLoc.secondary?.desc}
                  />
                }
                delayMs={250}
                touchMode="tap"
              >
                <div className="game-table__character-portrait-wrap">
                  <CharacterPortrait
                    character={character}
                    size="console"
                    showActiveBadge={false}
                  />
                </div>
              </DebouncedPopover>
            </div>
          );
        })}
      </div>

      {myHp !== undefined && myMaxHp !== undefined && (
        <div className="game-table__character-hp-col">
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
