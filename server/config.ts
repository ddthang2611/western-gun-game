import fs from "fs";
import path from "path";
import dotenv from "dotenv";

const BASE_DIR = fs.existsSync(path.resolve(__dirname, "..", "package.json"))
  ? path.resolve(__dirname, "..")
  : path.resolve(__dirname, "..", "..");
dotenv.config({ path: path.join(BASE_DIR, ".env") });

let fileConfig: Record<string, any> = {};
const configJsonPath = path.join(BASE_DIR, "config.json");
if (fs.existsSync(configJsonPath)) {
  try {
    fileConfig = JSON.parse(fs.readFileSync(configJsonPath, "utf-8"));
  } catch {
    fileConfig = {};
  }
}

function cleanEnvSecret(value: string | undefined, placeholder: string): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed || trimmed === placeholder) {
    return undefined;
  }
  return trimmed;
}

function parseDevClientPorts(): string[] {
  const raw = process.env.DEV_CLIENT_PORTS || "";
  const ports = new Set(
    raw
      .split(",")
      .map((item) => item.trim())
      .filter((item) => /^\d+$/.test(item))
  );
  const viteDevPort = process.env.VITE_DEV_PORT?.trim();
  if (viteDevPort && /^\d+$/.test(viteDevPort)) {
    ports.add(viteDevPort);
  }
  if (ports.size === 0) {
    ports.add("5173");
    ports.add("4173");
  }
  return Array.from(ports);
}

export const CONFIG = {
  HOST: process.env.HOST || fileConfig.server?.host || "0.0.0.0",
  PORT: Number(process.env.PORT || fileConfig.server?.port || 2611),
  DB_PATH: path.resolve(BASE_DIR, process.env.DB_PATH || fileConfig.database?.path || "./data/western_gun.db"),
  VAULT_PATH: path.resolve(
    BASE_DIR,
    process.env.VAULT_PATH || fileConfig.database?.vault_path || "./data/western_gun.vault"
  ),
  RUNTIME_DB_PATH: path.resolve(
    BASE_DIR,
    process.env.RUNTIME_DB_PATH || fileConfig.database?.runtime_path || "./data/western_gun_runtime.db"
  ),
  DB_SECRET_KEY: cleanEnvSecret(process.env.DB_SECRET_KEY, "YOUR_SECRET_KEY_HERE"),
  SESSION_HMAC_SECRET: cleanEnvSecret(process.env.SESSION_HMAC_SECRET, "YOUR_RANDOM_HMAC_SECRET_HERE"),
  MIN_PLAYERS: Number(process.env.MIN_PLAYERS || fileConfig.game_rules?.min_players || 3),
  DEV_CLIENT_PORTS: parseDevClientPorts(),
  CLOUDFLARED_SHA256: process.env.CLOUDFLARED_SHA256 || fileConfig.server?.cloudflared_sha256,
  ENABLE_TUNNEL:
    process.argv.includes("--tunnel") ||
    (process.env.ENABLE_TUNNEL !== "false" &&
      (process.env.ENABLE_TUNNEL === "true" || fileConfig.server?.enable_tunnel === true)),
  TUNNEL_DOMAIN: process.env.TUNNEL_DOMAIN || fileConfig.server?.tunnel_domain || null,
  BASE_DIR,
  CLIENT_DIST: path.join(BASE_DIR, "client", "dist"),
  ASSETS_DIR: path.join(BASE_DIR, "assets"),
  BIN_DIR: path.join(BASE_DIR, "bin"),
  LOGS_DIR: path.join(BASE_DIR, "logs"),
};
