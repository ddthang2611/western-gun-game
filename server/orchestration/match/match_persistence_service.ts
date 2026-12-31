import { GameEngine, SerializedEngineState } from "../../engine/game_engine";
import {
  CardBorder,
  CardCategory,
  CardTacticalTag,
  EngineCard,
  EngineEventCard,
  Rank,
  Suit,
} from "../../engine/types/cards";
import { DomainEvent } from "../../engine/types/actions";
import { EngineCharacter, EnginePlayer } from "../../engine/types/state";
import { CatalogRepository } from "../../db/catalog_repository";
import { SessionRepository } from "../../db/session_repository";
import { MatchEventRow } from "../../db/schema";
import { getRuntimeDatabase, isDatabaseUnlocked } from "../../db/database";
import { StoredLogEntry, formatEventToLog } from "../presentation/combat_log_formatter";

export interface LoadedCatalogBundle {
  engineCards: EngineCard[];
  allCharacters: (EngineCharacter & { pack?: string })[];
  engineEvents: EngineEventCard[];
}

export class MatchPersistenceService {
  // Normalize asset path for client
  public static toAssetUrl(rawPath?: string | null): string | undefined {
    if (!rawPath) return undefined;
    if (rawPath.startsWith("/")) return rawPath;
    return rawPath.startsWith("assets/") ? `/${rawPath}` : `/assets/${rawPath}`;
  }

  // Load catalog definitions for engine
  public static loadCatalogData(): LoadedCatalogBundle | null {
    if (!isDatabaseUnlocked()) return null;

    const catalog = CatalogRepository.getInstance();
    if (!catalog.isInitialized()) {
      catalog.initialize();
    }

    const catalogCards = catalog.getAllCards();
    if (catalogCards.length === 0) return null;

    const engineCards: EngineCard[] = catalogCards.map((c) => ({
      id: c.card_id,
      seq: c.seq,
      templateId: c.template_id,
      pack: c.pack,
      name: c.name_en,
      border: c.border as CardBorder,
      category: c.category as CardCategory,
      tacticalTag: (c.tactical_tag as CardTacticalTag) || undefined,
      weaponRange: c.weapon_range || undefined,
      rank: c.rank as Rank,
      suit: c.suit as Suit,
      desc: c.desc_en,
      image: this.toAssetUrl(c.image_path),
      effectIcon: this.toAssetUrl(c.effect_icon_path),
    }));

    const allCharacters = catalog.getAllCharacters().map((c) => ({
      id: c.character_id,
      name: c.name,
      baseHp: c.base_hp,
      desc: c.desc_en,
      image: this.toAssetUrl(c.image_path),
      isActiveSkill: c.ability_trigger === "active_in_turn",
      skillName: c.ability_code,
      pack: c.pack,
    })) as (EngineCharacter & { pack?: string })[];

    const engineEvents: EngineEventCard[] = catalog.getAllEvents().map((ev) => ({
      id: ev.event_id,
      pack: ev.pack,
      name: ev.name,
      isFinalCard: Boolean(ev.is_final_card),
      effectCode: ev.effect_code,
      desc: ev.desc_en,
      image: this.toAssetUrl(ev.image_path),
    }));

    return { engineCards, allCharacters, engineEvents };
  }

  // Load bounded recent match events
  public static loadRecentMatchEvents(roomId: string, limit: number): MatchEventRow[] {
    try {
      const db = getRuntimeDatabase();
      return db
        .prepare("SELECT * FROM match_events WHERE match_id = ? ORDER BY seq DESC LIMIT ?")
        .all(roomId, limit) as MatchEventRow[];
    } catch (err) {
      console.error("[MatchPersistenceService] Failed bounded event query:", err);
      const all = SessionRepository.getInstance().getMatchEvents(roomId);
      return all.slice(-limit).reverse();
    }
  }

  // Hydrate restored combat logs and events
  public static hydrateRestoredEvents(
    recentEvents: MatchEventRow[],
    players: Map<string, EnginePlayer>,
    limit: number
  ): {
    maxSeq: number;
    restoredLogs: StoredLogEntry[];
    restoredEvents: DomainEvent[];
  } {
    const maxSeq = recentEvents.reduce((max, row) => Math.max(max, row.seq), 0);
    const restoredLogs: StoredLogEntry[] = [];
    const restoredEvents: DomainEvent[] = [];

    for (const row of recentEvents) {
      let payload: Record<string, unknown> = {};
      try {
        const parsed = JSON.parse(row.payload_json);
        if (parsed && typeof parsed === "object") {
          payload = parsed as Record<string, unknown>;
        }
      } catch (err) {
        console.error("[MatchPersistenceService] Failed to parse event JSON:", err);
      }
      const timestamp = Date.parse(row.created_at) || Date.now();
      const entry = formatEventToLog(
        {
          type: row.event_type,
          payload,
          timestamp,
        },
        players
      );
      if (entry) restoredLogs.push(entry);

      let visibleTo: string[] | undefined;
      let maskedPayload: Record<string, unknown> | undefined;
      if (
        (row.event_type === "CARDS_DRAWN" ||
          (row.event_type === "PHASE_CHANGED" && Array.isArray(payload.drawnCards))) &&
        typeof payload.playerId === "string"
      ) {
        visibleTo = [payload.playerId];
        const { cards: _c, drawnCards: _d, ...rest } = payload;
        maskedPayload = rest;
      } else if (
        row.event_type === "EL_GRINGO_STOLEN" &&
        typeof payload.victimId === "string" &&
        typeof payload.attackerId === "string"
      ) {
        visibleTo = [payload.victimId, payload.attackerId];
        maskedPayload = {
          ...payload,
          card: { id: "SECRET", name: "Card from hand", suit: "UNKNOWN", rank: "UNKNOWN" },
        };
      }

      restoredEvents.push({
        type: row.event_type,
        payload,
        timestamp,
        visibleTo,
        maskedPayload,
      });
    }

    restoredEvents.reverse();
    return {
      maxSeq,
      restoredLogs: restoredLogs.slice(0, limit),
      restoredEvents,
    };
  }

  // Reset and persist initial match snapshot
  public static initializeMatchPersistence(
    roomId: string,
    initialEvents: DomainEvent[],
    engine: GameEngine
  ): number {
    const repo = SessionRepository.getInstance();
    const db = getRuntimeDatabase();
    const serialized = engine.serializeState();
    let seq = 0;

    db.transaction(() => {
      repo.deleteMatchData(roomId);
      for (const ev of initialEvents) {
        seq += 1;
        repo.logMatchEvent(roomId, seq, ev.type, ev.payload || {});
      }
      repo.saveGameState(roomId, serialized);
    })();

    return seq;
  }

  // Persist domain events and snapshot atomically
  public static persistEventsAndState(
    roomId: string,
    startSeq: number,
    events: DomainEvent[],
    engine: GameEngine
  ): number {
    let seq = startSeq;
    try {
      const repo = SessionRepository.getInstance();
      const db = getRuntimeDatabase();
      const serialized = engine.serializeState();

      db.transaction(() => {
        for (const ev of events) {
          seq += 1;
          repo.logMatchEvent(roomId, seq, ev.type, ev.payload || {});
        }
        repo.saveGameState(roomId, serialized);
      })();

      return seq;
    } catch (err) {
      console.error("[MatchPersistenceService] Failed to persist match state:", err);
      return startSeq;
    }
  }
}
