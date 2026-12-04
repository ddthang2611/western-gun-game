import Database from "better-sqlite3";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { promisify } from "util";
import { CONFIG } from "../config";

const scryptAsync = promisify(crypto.scrypt);

let catalogDbInstance: Database.Database | null = null;
let runtimeDbInstance: Database.Database | null = null;
let isCatalogUnlocked = false;
const catalogUnlockListeners = new Set<() => void>();

// Register post-unlock catalog hook
export function onCatalogUnlocked(listener: () => void): void {
  catalogUnlockListeners.add(listener);
  if (isCatalogUnlocked) {
    listener();
  }
}

export function isDatabaseUnlocked(): boolean {
  return isCatalogUnlocked;
}

function readCatalogSecretMetadata(): { salt: string; storedHash: string } | null {
  const inspectDb = new Database(CONFIG.DB_PATH, { readonly: true, fileMustExist: true });
  try {
    const row = inspectDb
      .prepare("SELECT value FROM db_meta WHERE key = 'secret_key_scrypt_hash'")
      .get() as { value: string } | undefined;
    const saltRow = inspectDb
      .prepare("SELECT value FROM db_meta WHERE key = 'secret_key_salt'")
      .get() as { value: string } | undefined;

    if (!row || !saltRow) {
      return null;
    }
    return { salt: saltRow.value, storedHash: row.value };
  } finally {
    inspectDb.close();
  }
}

function openUnlockedCatalog(): void {
  if (!isCatalogUnlocked || !catalogDbInstance) {
    catalogDbInstance = new Database(CONFIG.DB_PATH, { readonly: true, fileMustExist: true });
    isCatalogUnlocked = true;
    for (const listener of catalogUnlockListeners) {
      listener();
    }
  }
}

function verifySecretHash(computedBuf: Buffer, storedHash: string): boolean {
  const expectedBuf = Buffer.from(storedHash, "hex");
  return computedBuf.length === expectedBuf.length && crypto.timingSafeEqual(computedBuf, expectedBuf);
}

// Asynchronous unlock running on Libuv threadpool to prevent Event Loop starvation (VULN-03)
export async function unlockCatalogDatabaseAsync(
  secretKey: string
): Promise<{ success: boolean; message: string }> {
  if (!fs.existsSync(CONFIG.DB_PATH)) {
    return { success: false, message: "Catalog database unavailable." };
  }

  try {
    const metadata = readCatalogSecretMetadata();
    if (!metadata) {
      return { success: false, message: "Database metadata missing security keys." };
    }

    const computedBuf = (await scryptAsync(secretKey, metadata.salt, 32)) as Buffer;
    if (verifySecretHash(computedBuf, metadata.storedHash)) {
      openUnlockedCatalog();
      return { success: true, message: "Database unlocked successfully." };
    }

    // Factory key auto-migration removed to prevent unauthorized override (VULN-01)
    return { success: false, message: "Invalid secret key. Access denied." };
  } catch {
    return { success: false, message: "Catalog database unavailable." };
  }
}

// Synchronous unlock for initial server startup and CLI prompt
export function unlockCatalogDatabase(
  secretKey: string
): { success: boolean; message: string } {
  if (!fs.existsSync(CONFIG.DB_PATH)) {
    return { success: false, message: "Catalog database unavailable." };
  }

  try {
    const metadata = readCatalogSecretMetadata();
    if (!metadata) {
      return { success: false, message: "Database metadata missing security keys." };
    }

    const computedBuf = crypto.scryptSync(secretKey, metadata.salt, 32);
    if (verifySecretHash(computedBuf, metadata.storedHash)) {
      openUnlockedCatalog();
      return { success: true, message: "Database unlocked successfully." };
    }

    // Factory key auto-migration removed to prevent unauthorized override (VULN-01)
    return { success: false, message: "Invalid secret key. Access denied." };
  } catch {
    return { success: false, message: "Catalog database unavailable." };
  }
}

export function getCatalogDatabase(): Database.Database {
  if (!isCatalogUnlocked || !catalogDbInstance) {
    throw new Error("Catalog database is currently LOCKED. Please unlock with master secret key first.");
  }
  return catalogDbInstance;
}

export function getRuntimeDatabase(): Database.Database {
  if (runtimeDbInstance) return runtimeDbInstance;

  const runtimeDir = path.dirname(CONFIG.RUNTIME_DB_PATH);
  if (!fs.existsSync(runtimeDir)) {
    fs.mkdirSync(runtimeDir, { recursive: true });
  }

  const db = new Database(CONFIG.RUNTIME_DB_PATH);
  db.pragma("journal_mode = WAL");
  db.pragma("synchronous = NORMAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");

  db.exec(`
    CREATE TABLE IF NOT EXISTS player_sessions (
      session_token TEXT PRIMARY KEY,
      player_id TEXT NOT NULL,
      player_name TEXT NOT NULL,
      pin_hash TEXT NOT NULL,
      pin_salt TEXT NOT NULL,
      ip_address TEXT,
      is_online INTEGER NOT NULL DEFAULT 1,
      last_seen TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS active_rooms (
      room_id TEXT PRIMARY KEY,
      host_id TEXT NOT NULL,
      status TEXT NOT NULL,
      settings_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS match_events (
      event_id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id TEXT NOT NULL,
      seq INTEGER NOT NULL,
      event_type TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_match_events_match_seq ON match_events(match_id, seq);

    CREATE TABLE IF NOT EXISTS active_session (
      match_id TEXT PRIMARY KEY,
      state_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  const ensureUniquePlayerIndex = (indexName: string, columnName: "player_name" | "player_id") => {
    try {
      db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS ${indexName} ON player_sessions(${columnName})`);
    } catch {
      try {
        db.exec(`
          DELETE FROM player_sessions
          WHERE EXISTS (
            SELECT 1 FROM player_sessions AS newer
            WHERE newer.${columnName} = player_sessions.${columnName}
              AND (
                newer.last_seen > player_sessions.last_seen
                OR (newer.last_seen = player_sessions.last_seen AND newer.rowid > player_sessions.rowid)
              )
          )
        `);
        db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS ${indexName} ON player_sessions(${columnName})`);
      } catch {
        // Keep booting on legacy DB constraints
      }
    }
  };

  ensureUniquePlayerIndex("idx_player_sessions_name", "player_name");
  ensureUniquePlayerIndex("idx_player_sessions_player_id", "player_id");

  runtimeDbInstance = db;
  return runtimeDbInstance;
}

export function getDatabase(): Database.Database {
  return getRuntimeDatabase();
}
