import express from "express";
import type { IncomingMessage } from "http";
import { isLoopbackPeer } from "../api/request_utils";
import { CONFIG } from "../config";
import { TunnelManager } from "../tunnel/tunnel_manager";
import {
  AllBotArenaService,
  type ArenaBotMode,
  type ArenaBreakpoint,
} from "./all_bot_arena_service";

// Verify loopback-only and non-tunnel access
export function isHarnessRequestAuthorized(req: IncomingMessage): {
  allowed: boolean;
  status: number;
  reason?: string;
} {
  if (process.env.ALL_BOT_HARNESS !== "1") {
    return { allowed: false, status: 404, reason: "Not found." };
  }
  if (CONFIG.ENABLE_TUNNEL || TunnelManager.getInstance().getActiveUrl()) {
    return { allowed: false, status: 403, reason: "Bot arena is disabled when tunnel is active." };
  }
  if (!isLoopbackPeer(req)) {
    return { allowed: false, status: 403, reason: "Bot arena is restricted to loopback." };
  }
  return { allowed: true, status: 200 };
}

export function createBotArenaRouter(): express.Router {
  const router = express.Router();
  const arena = AllBotArenaService.getInstance();

  router.use((req, res, next) => {
    const check = isHarnessRequestAuthorized(req);
    if (!check.allowed) {
      return res.status(check.status).json({ success: false, message: check.reason });
    }
    return next();
  });

  router.get("/state", (_req, res) => {
    return res.json({ success: true, ...arena.getFullState() });
  });

  router.get("/trace", (_req, res) => {
    return res.json({ success: true, ...arena.getTraces() });
  });

  router.post("/start", (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const botMode =
      body.botMode === "normal" || body.botMode === "hard" || body.botMode === "mixed"
        ? (body.botMode as ArenaBotMode)
        : "mixed";
    const result = arena.startMatch({
      botMode,
      seatCount: typeof body.seatCount === "number" ? body.seatCount : undefined,
      expansions: Array.isArray(body.expansions) ? body.expansions.map(String) : undefined,
      dualCharacterEnabled:
        typeof body.dualCharacterEnabled === "boolean" ? body.dualCharacterEnabled : undefined,
      dualCharacterHpRule:
        body.dualCharacterHpRule === "strict" ||
        body.dualCharacterHpRule === "balanced" ||
        body.dualCharacterHpRule === "juggernaut"
          ? body.dualCharacterHpRule
          : undefined,
      thinkDelayMs: typeof body.thinkDelayMs === "number" ? body.thinkDelayMs : undefined,
      povPlayerId: typeof body.povPlayerId === "string" ? body.povPlayerId : undefined,
      autoPause: typeof body.autoPause === "boolean" ? body.autoPause : undefined,
    });
    if (!result.success) {
      return res.status(400).json({ success: false, message: result.message });
    }
    return res.json({ success: true, ...result.state });
  });

  router.post("/pause", (_req, res) => {
    return res.json({ success: true, meta: arena.pause() });
  });

  router.post("/resume", (_req, res) => {
    return res.json({ success: true, meta: arena.resume() });
  });

  router.post("/step", (_req, res) => {
    return res.json({ success: true, ...arena.stepOnce(), ...arena.getFullState() });
  });

  router.post("/pov", (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const povPlayerId = typeof body.povPlayerId === "string" ? body.povPlayerId : "";
    const out = arena.setPov(povPlayerId);
    if (!out.success) {
      return res.status(400).json({ success: false, message: out.message });
    }
    return res.json({ success: true, ...arena.getFullState() });
  });

  router.post("/fast-forward", (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const bp = typeof body.breakpoint === "string" ? (body.breakpoint as ArenaBreakpoint) : undefined;
    const maxSteps = typeof body.maxSteps === "number" ? body.maxSteps : 300;
    const out = arena.fastForward(bp, maxSteps);
    return res.json({ success: true, ...out, ...arena.getFullState() });
  });

  return router;
}
