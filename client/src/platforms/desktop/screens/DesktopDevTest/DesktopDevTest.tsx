import React, { useState } from "react";
import type { Character } from "@core/domain/types";
import type { DevForcedModalType } from "@core/table/modals/types";
import { BulletMeter, LanguageSwitcher } from "@shared-ui/primitives";
import { allMockCharacters } from "@core/mock/mockCharacters";
import {
  initialMyCharacters,
  type MockPlayerCount,
} from "@core/mock/mockGameTable";
import {
  mockEventPreviewCatalog,
  mockGameOver,
  mockGeneralStore,
  mockPendingReaction,
  type MockEventPreviewEntry,
} from "@core/mock/mockDevScenarios";
import { MockDesktopGameTable } from "./MockDesktopGameTable";
import "../DesktopLobby/DesktopLobby.scss";
import "./DesktopDevTest.scss";

type DevTab = "table" | "characters" | "events" | "lobby";
type PackFilter = "all" | "base" | "dodge_city";
type EventPackFilter = "all" | "high_noon" | "fistful_of_cards";

interface MockLobbySeat {
  id: string;
  name: string;
  isHost: boolean;
  isReady: boolean;
}

const INITIAL_MOCK_LOBBY: MockLobbySeat[] = [
  { id: "p1", name: "Sheriff Host", isHost: true, isReady: true },
  { id: "p2", name: "Calamity Janet", isHost: false, isReady: true },
  { id: "p3", name: "Billy The Kid", isHost: false, isReady: false },
  { id: "p4", name: "El Gringo", isHost: false, isReady: true },
  { id: "p5", name: "Slab Killer", isHost: false, isReady: false },
];

export interface DesktopDevTestProps {
  onExitDevTest?: () => void;
}

export const DesktopDevTest: React.FC<DesktopDevTestProps> = ({
  onExitDevTest,
}) => {
  const [activeTab, setActiveTab] = useState<DevTab>("table");
  const [packFilter, setPackFilter] = useState<PackFilter>("all");
  const [eventPackFilter, setEventPackFilter] = useState<EventPackFilter>("all");
  const [activeEventPreview, setActiveEventPreview] =
    useState<MockEventPreviewEntry | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [playerCount, setPlayerCount] = useState<MockPlayerCount>(4);
  const [equippedCharacters, setEquippedCharacters] = useState<Character[]>(
    initialMyCharacters
  );
  const [forcedModal, setForcedModal] = useState<DevForcedModalType>(null);
  const [mockLobbyPlayers, setMockLobbyPlayers] =
    useState<MockLobbySeat[]>(INITIAL_MOCK_LOBBY);
  const [kickFeedback, setKickFeedback] = useState<string>(
    "Ready. Use Host Kick buttons below to verify removal state."
  );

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

  const handleMockKick = (player: MockLobbySeat) => {
    setMockLobbyPlayers((prev) => prev.filter((p) => p.id !== player.id));
    setKickFeedback(`Host kicked "${player.name}" from waiting room.`);
  };

  return (
    <div
      className={`dev-test ${
        activeTab === "table" ? "dev-test--table" : ""
      }`.trim()}
    >
      <div className="dev-test__toolbar">
        <div className="dev-test__brand-row">
          <span className="dev-test__badge">DEV UI SANDBOX</span>
          <span className="dev-test__title">
            /dev-test ({allMockCharacters.length} Characters + Mock Game Data)
          </span>
        </div>

        <div className="dev-test__controls">
          <button
            type="button"
            onClick={() => setActiveTab("table")}
            className={`dev-test__tab-btn ${
              activeTab === "table" ? "dev-test__tab-btn--active" : ""
            }`.trim()}
          >
            Mock Game Table
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("characters")}
            className={`dev-test__tab-btn ${
              activeTab === "characters" ? "dev-test__tab-btn--active" : ""
            }`.trim()}
          >
            All Characters ({allMockCharacters.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("events")}
            className={`dev-test__tab-btn ${
              activeTab === "events" ? "dev-test__tab-btn--active" : ""
            }`.trim()}
          >
            Events ({mockEventPreviewCatalog.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("lobby")}
            className={`dev-test__tab-btn ${
              activeTab === "lobby" ? "dev-test__tab-btn--active" : ""
            }`.trim()}
          >
            Lobby Kick Preview
          </button>

          {activeTab === "table" && (
            <>
              {([4, 6, 8] as const).map((count) => (
                <button
                  key={count}
                  type="button"
                  onClick={() => setPlayerCount(count)}
                  className={`dev-test__tab-btn ${
                    playerCount === count ? "dev-test__tab-btn--active" : ""
                  }`.trim()}
                >
                  {count}P
                </button>
              ))}
              <button
                type="button"
                onClick={() => setForcedModal("char_select")}
                className="dev-test__modal-btn"
              >
                Character Select (31)
              </button>
              <button
                type="button"
                onClick={() => setForcedModal("defense")}
                className="dev-test__modal-btn"
              >
                Defense Modal
              </button>
              <button
                type="button"
                onClick={() => setForcedModal("card_picker")}
                className="dev-test__modal-btn"
              >
                Card Picker
              </button>
              <button
                type="button"
                onClick={() => setForcedModal("general_store")}
                className="dev-test__modal-btn"
              >
                General Store
              </button>
              <button
                type="button"
                onClick={() => setForcedModal("game_over")}
                className="dev-test__modal-btn"
              >
                Game Over
              </button>
              {activeEventPreview && (
                <button
                  type="button"
                  onClick={() => setActiveEventPreview(null)}
                  className="dev-test__tab-btn dev-test__tab-btn--active"
                >
                  Clear Event ({activeEventPreview.event.name})
                </button>
              )}
            </>
          )}

          <LanguageSwitcher compact />
          {onExitDevTest ? (
            <button
              type="button"
              onClick={onExitDevTest}
              className="dev-test__home-link"
            >
              Normal Auth (/)
            </button>
          ) : (
            <a href="/" className="dev-test__home-link">
              Normal Auth (/)
            </a>
          )}
        </div>
      </div>

      {activeTab === "table" && (
        <div className="dev-test__table-wrap">
          <MockDesktopGameTable
            key={`${equippedCharacters.map((c) => c.id).join("_")}_${playerCount}`}
            externalCharacters={equippedCharacters}
            playerCount={playerCount}
            candidateCharactersOverride={allMockCharacters}
            forcedModal={forcedModal}
            onCloseForcedModal={() => setForcedModal(null)}
            mockScenarioReaction={mockPendingReaction}
            mockScenarioGeneralStore={mockGeneralStore}
            mockScenarioGameOver={mockGameOver}
            activeEventPreview={activeEventPreview}
            onBackToLobby={() => setActiveTab("lobby")}
          />
        </div>
      )}

      {activeTab === "characters" && (
        <section className="dev-test__catalog">
          <div className="dev-test__filter-bar">
            <div className="dev-test__controls">
              <button
                type="button"
                onClick={() => setPackFilter("all")}
                className={`dev-test__tab-btn ${
                  packFilter === "all" ? "dev-test__tab-btn--active" : ""
                }`.trim()}
              >
                All ({allMockCharacters.length})
              </button>
              <button
                type="button"
                onClick={() => setPackFilter("base")}
                className={`dev-test__tab-btn ${
                  packFilter === "base" ? "dev-test__tab-btn--active" : ""
                }`.trim()}
              >
                Base Game (16)
              </button>
              <button
                type="button"
                onClick={() => setPackFilter("dodge_city")}
                className={`dev-test__tab-btn ${
                  packFilter === "dodge_city" ? "dev-test__tab-btn--active" : ""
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
              className="dev-test__search-input"
            />
          </div>

          <div className="dev-test__grid">
            {filteredChars.map((ch) => (
              <article key={ch.id} className="dev-test__char-card">
                <div className="dev-test__char-top">
                  <img
                    src={ch.image}
                    alt={ch.name}
                    className="dev-test__char-img"
                  />
                  <div className="dev-test__char-info">
                    <h2 className="dev-test__char-name">{ch.name}</h2>
                    <span className="dev-test__char-pack">
                      {ch.pack.replace("_", " ")}
                    </span>
                    <BulletMeter
                      currentHp={ch.baseHp}
                      maxHp={ch.baseHp}
                      size="small"
                    />
                    {ch.isActiveSkill && (
                      <span className="dev-test__char-skill-tag">
                        {ch.skillName || "Active Skill"}
                      </span>
                    )}
                  </div>
                </div>
                <p className="dev-test__char-desc">{ch.desc}</p>
                <div className="dev-test__char-actions">
                  <button
                    type="button"
                    onClick={() => assignCharacterSlot(0, ch)}
                    className="dev-test__equip-btn"
                  >
                    Equip Character 1
                  </button>
                  <button
                    type="button"
                    onClick={() => assignCharacterSlot(1, ch)}
                    className="dev-test__equip-btn"
                  >
                    Equip Character 2
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {activeTab === "events" && (
        <section className="dev-test__catalog">
          <div className="dev-test__filter-bar">
            <div className="dev-test__controls">
              <button
                type="button"
                onClick={() => setEventPackFilter("all")}
                className={`dev-test__tab-btn ${
                  eventPackFilter === "all" ? "dev-test__tab-btn--active" : ""
                }`.trim()}
              >
                All ({mockEventPreviewCatalog.length})
              </button>
              <button
                type="button"
                onClick={() => setEventPackFilter("high_noon")}
                className={`dev-test__tab-btn ${
                  eventPackFilter === "high_noon"
                    ? "dev-test__tab-btn--active"
                    : ""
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
                className={`dev-test__tab-btn ${
                  eventPackFilter === "fistful_of_cards"
                    ? "dev-test__tab-btn--active"
                    : ""
                }`.trim()}
              >
                Fistful of Cards (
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
                  className="dev-test__tab-btn"
                >
                  Clear Event
                </button>
              )}
            </div>
          </div>

          <div className="dev-test__grid">
            {filteredEvents.map((entry) => {
              const isSelected = activeEventPreview?.event.id === entry.event.id;
              return (
                <article key={entry.event.id} className="dev-test__char-card">
                  <div className="dev-test__char-info">
                    <h2 className="dev-test__char-name">{entry.event.name}</h2>
                    <span className="dev-test__char-pack">
                      {(entry.event.pack || "").replace(/_/g, " ")}
                    </span>
                    {entry.event.isFinalCard && (
                      <span className="dev-test__char-skill-tag">
                        Final Card
                      </span>
                    )}
                  </div>
                  <p className="dev-test__char-desc">{entry.event.desc}</p>
                  <div className="dev-test__char-actions">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveEventPreview(entry);
                        setActiveTab("table");
                      }}
                      className="dev-test__equip-btn"
                    >
                      {isSelected ? "Active on Table" : "Preview on Table"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {activeTab === "lobby" && (
        <section className="dev-test__lobby-preview">
          <div className="dev-test__lobby-header">
            <h2 className="lobby-screen__panel-title">
              Mock Lobby Room (Host Kick Preview - {mockLobbyPlayers.length}/8)
            </h2>
            <button
              type="button"
              onClick={() => {
                setMockLobbyPlayers(INITIAL_MOCK_LOBBY);
                setKickFeedback("Mock lobby reset to initial 5 players.");
              }}
              className="dev-test__tab-btn dev-test__tab-btn--active"
            >
              Reset Room Players
            </button>
          </div>

          <div role="status" className="dev-test__kick-log">
            {kickFeedback}
          </div>

          <div className="lobby-screen__player-list">
            {mockLobbyPlayers.map((p) => (
              <div
                key={p.id}
                className={`lobby-screen__player-item ${
                  p.isHost ? "lobby-screen__player-item--me" : ""
                }`}
              >
                <div className="lobby-screen__player-meta">
                  <span className="lobby-screen__player-name">{p.name}</span>
                  {p.isHost && (
                    <span className="lobby-screen__host-badge">HOST</span>
                  )}
                </div>
                <div className="lobby-screen__player-actions">
                  {!p.isHost && (
                    <>
                      <span
                        className={`lobby-screen__status-tag ${
                          p.isReady
                            ? "lobby-screen__status-tag--ready"
                            : "lobby-screen__status-tag--not-ready"
                        }`}
                      >
                        {p.isReady ? "READY" : "NOT READY"}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleMockKick(p)}
                        aria-label={`Kick ${p.name} from room`}
                        className="lobby-screen__kick-btn"
                      >
                        Kick
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
