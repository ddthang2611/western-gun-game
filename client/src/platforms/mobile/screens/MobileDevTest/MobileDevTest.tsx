import React, { useState } from "react";
import type { Character } from "@core/domain/types";
import type { DevForcedModalType } from "@core/table/modals/types";
import { BulletMeter, LanguageSwitcher } from "@shared-ui/primitives";
import { allMockCharacters } from "@core/mock/mockCharacters";
import { initialMyCharacters } from "@core/mock/mockGameTable";
import {
  mockEventPreviewCatalog,
  mockGameOver,
  mockGeneralStore,
  mockPendingReaction,
  type MockEventPreviewEntry,
} from "@core/mock/mockDevScenarios";
import { MockMobileGameTable } from "./MockMobileGameTable";
import "./MobileDevTest.scss";

type DevTab = "table" | "characters" | "events";
type PackFilter = "all" | "base" | "dodge_city";
type EventPackFilter = "all" | "high_noon" | "fistful_of_cards";

export interface MobileDevTestProps {
  onExitDevTest?: () => void;
}

export const MobileDevTest: React.FC<MobileDevTestProps> = ({
  onExitDevTest,
}) => {
  const [activeTab, setActiveTab] = useState<DevTab>("table");
  const [packFilter, setPackFilter] = useState<PackFilter>("all");
  const [eventPackFilter, setEventPackFilter] = useState<EventPackFilter>("all");
  const [activeEventPreview, setActiveEventPreview] =
    useState<MockEventPreviewEntry | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [equippedCharacters, setEquippedCharacters] = useState<Character[]>(
    initialMyCharacters
  );
  const [forcedModal, setForcedModal] = useState<DevForcedModalType>(null);

  const filteredChars = allMockCharacters.filter((ch) => {
    const matchesPack = packFilter === "all" || ch.pack === packFilter;
    const matchesQuery =
      !searchQuery.trim() ||
      ch.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      ch.desc.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesPack && matchesQuery;
  });

  const filteredEvents = mockEventPreviewCatalog.filter(
    (entry) =>
      eventPackFilter === "all" || entry.event.pack === eventPackFilter
  );

  const assignCharacterSlot = (slotIndex: 0 | 1, character: Character) => {
    setEquippedCharacters((prev) => {
      const next = [...prev];
      next[slotIndex] = character;
      return next.slice(0, 2);
    });
    setActiveTab("table");
  };

  return (
    <div className="m-dev">
      <div className="m-dev__toolbar">
        <div className="m-dev__top-row">
          <span className="m-dev__badge">
            MOBILE DEV ({allMockCharacters.length})
          </span>
          <div className="m-dev__controls">
            <LanguageSwitcher compact />
            {onExitDevTest ? (
              <button
                type="button"
                onClick={onExitDevTest}
                className="m-dev__btn"
              >
                Auth
              </button>
            ) : (
              <a href="/" className="m-dev__btn">
                Auth
              </a>
            )}
          </div>
        </div>

        <div className="m-dev__controls">
          <button
            type="button"
            onClick={() => setActiveTab("table")}
            className={`m-dev__btn ${
              activeTab === "table" ? "m-dev__btn--active" : ""
            }`.trim()}
          >
            Mock Table
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("characters")}
            className={`m-dev__btn ${
              activeTab === "characters" ? "m-dev__btn--active" : ""
            }`.trim()}
          >
            Characters ({allMockCharacters.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("events")}
            className={`m-dev__btn ${
              activeTab === "events" ? "m-dev__btn--active" : ""
            }`.trim()}
          >
            Events ({mockEventPreviewCatalog.length})
          </button>
          {activeTab === "table" && (
            <>
              <button
                type="button"
                onClick={() => setForcedModal("char_select")}
                className="m-dev__btn m-dev__btn--modal"
              >
                Chars
              </button>
              <button
                type="button"
                onClick={() => setForcedModal("defense")}
                className="m-dev__btn m-dev__btn--modal"
              >
                Defense
              </button>
              <button
                type="button"
                onClick={() => setForcedModal("card_picker")}
                className="m-dev__btn m-dev__btn--modal"
              >
                Picker
              </button>
              <button
                type="button"
                onClick={() => setForcedModal("general_store")}
                className="m-dev__btn m-dev__btn--modal"
              >
                Store
              </button>
              <button
                type="button"
                onClick={() => setForcedModal("game_over")}
                className="m-dev__btn m-dev__btn--modal"
              >
                Over
              </button>
              {activeEventPreview && (
                <button
                  type="button"
                  onClick={() => setActiveEventPreview(null)}
                  className="m-dev__btn m-dev__btn--active"
                >
                  Clear Event
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {activeTab === "table" && (
        <div className="m-dev__table-wrap">
          <MockMobileGameTable
            key={equippedCharacters.map((c) => c.id).join("_")}
            externalCharacters={equippedCharacters}
            candidateCharactersOverride={allMockCharacters}
            forcedModal={forcedModal}
            onCloseForcedModal={() => setForcedModal(null)}
            mockScenarioReaction={mockPendingReaction}
            mockScenarioGeneralStore={mockGeneralStore}
            mockScenarioGameOver={mockGameOver}
            activeEventPreview={activeEventPreview}
            onBackToLobby={() => setActiveTab("characters")}
          />
        </div>
      )}

      {activeTab === "characters" && (
        <section className="m-dev__catalog">
          <div className="m-dev__controls">
            <button
              type="button"
              onClick={() => setPackFilter("all")}
              className={`m-dev__btn ${
                packFilter === "all" ? "m-dev__btn--active" : ""
              }`.trim()}
            >
              All ({allMockCharacters.length})
            </button>
            <button
              type="button"
              onClick={() => setPackFilter("base")}
              className={`m-dev__btn ${
                packFilter === "base" ? "m-dev__btn--active" : ""
              }`.trim()}
            >
              Base (16)
            </button>
            <button
              type="button"
              onClick={() => setPackFilter("dodge_city")}
              className={`m-dev__btn ${
                packFilter === "dodge_city" ? "m-dev__btn--active" : ""
              }`.trim()}
            >
              Dodge City (15)
            </button>
          </div>

          <input
            type="search"
            aria-label="Filter characters by name or skill"
            placeholder="Search character or ability..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="m-dev__search"
          />

          <div className="m-dev__grid">
            {filteredChars.map((ch) => (
              <article key={ch.id} className="m-dev__char-card">
                <div className="m-dev__char-top">
                  <img
                    src={ch.image}
                    alt={ch.name}
                    className="m-dev__char-img"
                  />
                  <div>
                    <h2 className="m-dev__char-name">{ch.name}</h2>
                    <BulletMeter
                      currentHp={ch.baseHp}
                      maxHp={ch.baseHp}
                      size="small"
                    />
                  </div>
                </div>
                <p className="m-dev__char-desc">{ch.desc}</p>
                <div className="m-dev__char-actions">
                  <button
                    type="button"
                    onClick={() => assignCharacterSlot(0, ch)}
                    className="m-dev__btn m-dev__btn--active"
                  >
                    Equip Slot 1
                  </button>
                  <button
                    type="button"
                    onClick={() => assignCharacterSlot(1, ch)}
                    className="m-dev__btn"
                  >
                    Equip Slot 2
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {activeTab === "events" && (
        <section className="m-dev__catalog">
          <div className="m-dev__controls">
            <button
              type="button"
              onClick={() => setEventPackFilter("all")}
              className={`m-dev__btn ${
                eventPackFilter === "all" ? "m-dev__btn--active" : ""
              }`.trim()}
            >
              All ({mockEventPreviewCatalog.length})
            </button>
            <button
              type="button"
              onClick={() => setEventPackFilter("high_noon")}
              className={`m-dev__btn ${
                eventPackFilter === "high_noon" ? "m-dev__btn--active" : ""
              }`.trim()}
            >
              High Noon (
              {
                mockEventPreviewCatalog.filter(
                  (e) => e.event.pack === "high_noon"
                ).length
              }
              )
            </button>
            <button
              type="button"
              onClick={() => setEventPackFilter("fistful_of_cards")}
              className={`m-dev__btn ${
                eventPackFilter === "fistful_of_cards"
                  ? "m-dev__btn--active"
                  : ""
              }`.trim()}
            >
              Fistful (
              {
                mockEventPreviewCatalog.filter(
                  (e) => e.event.pack === "fistful_of_cards"
                ).length
              }
              )
            </button>
            {activeEventPreview && (
              <button
                type="button"
                onClick={() => setActiveEventPreview(null)}
                className="m-dev__btn"
              >
                Clear
              </button>
            )}
          </div>

          <div className="m-dev__grid">
            {filteredEvents.map((entry) => {
              const isSelected = activeEventPreview?.event.id === entry.event.id;
              return (
                <article key={entry.event.id} className="m-dev__char-card">
                  <div>
                    <h2 className="m-dev__char-name">{entry.event.name}</h2>
                    <span>{(entry.event.pack || "").replace(/_/g, " ")}</span>
                  </div>
                  <p className="m-dev__char-desc">{entry.event.desc}</p>
                  <div className="m-dev__char-actions">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveEventPreview(entry);
                        setActiveTab("table");
                      }}
                      className="m-dev__btn m-dev__btn--active"
                    >
                      {isSelected ? "Active" : "Preview"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
