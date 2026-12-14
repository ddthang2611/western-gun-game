import fs from "fs";
import http from "http";
import os from "os";
import path from "path";
import readline from "readline";
import express from "express";
import cors from "cors";
import { WebSocketServer } from "ws";
import { CONFIG } from "./config";
import {
  getCatalogAssetBlob,
  getRuntimeDatabase,
  hasCatalogVaultFile,
  isDatabaseUnlocked,
  unlockCatalogDatabase,
} from "./db/database";
import { CatalogRepository } from "./db/catalog_repository";
import { SessionRepository } from "./db/session_repository";
import { LobbyManager } from "./ws/lobby_handler";
import { TunnelManager } from "./tunnel/tunnel_manager";
import { getExpansionCatalog } from "./engine/events/expansion_config";
import { authRouter } from "./api/auth_routes";
import { catalogRouter } from "./api/catalog_routes";
import { parseCookies } from "./api/cookie_utils";
import { getClientIp, isHttpsRequest } from "./api/request_utils";
import { AllBotArenaService } from "./harness/all_bot_arena_service";
import {
  createBotArenaRouter,
  isHarnessRequestAuthorized,
} from "./harness/all_bot_routes";

export { parseCookies };

function getLocalLanIps(): string[] {
  const interfaces = os.networkInterfaces();
  const ips: string[] = [];
  for (const name of Object.keys(interfaces)) {
    for (const net of interfaces[name] || []) {
      if (net.family === "IPv4" && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

async function startServer() {
  // Initialize Runtime Database
  try {
    getRuntimeDatabase();
    SessionRepository.getInstance().pruneStaleSessions(30);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("Runtime database initialization failure:", message);
  }

  // Attempt auto-unlock using DB_SECRET_KEY in environment
  const autoUnlockResult = unlockCatalogDatabase(CONFIG.DB_SECRET_KEY || "");
  if (autoUnlockResult.success) {
    const summary = CatalogRepository.getInstance().getSummary();
    console.log(
      `Database auto-unlocked successfully: ${summary.cardsCount} cards, ${summary.charactersCount} characters, ${summary.rolesCount} roles (Schema v${summary.schemaVersion})`
    );
    LobbyManager.getInstance().restoreFromPersistence();
  } else {
    console.log("=======================================================");
    console.log("[Western Gun] Catalog database is currently LOCKED.");
    console.log("[Western Gun] Reason: " + autoUnlockResult.message);
    console.log("[Western Gun] Enter DB Secret Key in terminal or open Web UI to unlock.");
    console.log("=======================================================");

    // Initialize terminal readline prompt for direct console unlocking
    if (process.stdin.isTTY) {
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      rl.question("Enter DB Secret Key: ", (answer) => {
        const manualResult = unlockCatalogDatabase(answer.trim());
        if (manualResult.success) {
          const summary = CatalogRepository.getInstance().getSummary();
          console.log(`Database unlocked from terminal: ${summary.cardsCount} cards loaded.`);
          LobbyManager.getInstance().restoreFromPersistence();
          LobbyManager.getInstance().broadcastMessage("DATABASE_UNLOCKED", summary);
          rl.close();
        } else {
          console.error("Incorrect DB Secret Key: " + manualResult.message);
          rl.close();
        }
      });
    }
  }

  const app = express();
  app.disable("x-powered-by");

  // Security Headers (SEC-02 & OWASP Top 10)
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' ws: wss:; frame-ancestors 'none'; object-src 'none'; base-uri 'self';"
    );
    if (isHttpsRequest(req)) {
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    next();
  });

  // Dynamic origin validation preventing credential theft via reflected CORS (VULN-02)
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || TunnelManager.getInstance().isOriginAllowed(origin)) {
          callback(null, true);
        } else {
          callback(new Error("CORS policy violation: Untrusted origin blocked"));
        }
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: "16kb" }));

  // Serve unlocked assets from RAM vault or local fallback
  const localAssetsStatic = fs.existsSync(CONFIG.ASSETS_DIR)
    ? express.static(CONFIG.ASSETS_DIR)
    : null;
  app.use("/assets", (req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      return res.status(405).end();
    }

    let decodedSubPath = "";
    try {
      decodedSubPath = decodeURIComponent(req.path || "/");
    } catch {
      return res.status(400).end();
    }

    if (
      decodedSubPath.includes("..") ||
      decodedSubPath.includes("\\") ||
      decodedSubPath.includes("\0")
    ) {
      return res.status(403).end();
    }

    if (!isDatabaseUnlocked()) {
      return res.status(423).json({
        code: "DATABASE_LOCKED",
        error: "Database is locked. Please unlock first.",
      });
    }

    const normalizedSub = path.posix.normalize(decodedSubPath).replace(/^\/+/, "");
    if (!normalizedSub || normalizedSub.startsWith("..")) {
      return res.status(404).end();
    }

    const blob = getCatalogAssetBlob(`assets/${normalizedSub}`);
    if (blob) {
      res.setHeader("Content-Type", blob.mimeType);
      res.setHeader("Cache-Control", "private, max-age=3600");
      return res.send(blob.content);
    }

    if (!hasCatalogVaultFile() && localAssetsStatic) {
      return localAssetsStatic(req, res, next);
    }
    return res.status(404).end();
  });

  app.use(express.static(CONFIG.CLIENT_DIST));

  // Health check & Server Status
  app.get("/api/status", (_req, res) => {
    const unlocked = isDatabaseUnlocked();
    res.json({
      status: unlocked ? "ready" : "locked",
      requiresUnlock: !unlocked,
      port: CONFIG.PORT,
      timestamp: Date.now(),
      lanIps: getLocalLanIps(),
      tunnelUrl: TunnelManager.getInstance().getActiveUrl(),
      expansionCatalog: getExpansionCatalog(),
    });
  });

  app.get("/api/health", (_req, res) => {
    const unlocked = isDatabaseUnlocked();
    res.json({
      status: unlocked ? "ok" : "locked",
      port: CONFIG.PORT,
      timestamp: Date.now(),
      lanIps: getLocalLanIps(),
      tunnelUrl: TunnelManager.getInstance().getActiveUrl(),
      expansionCatalog: getExpansionCatalog(),
    });
  });

  // Modular API routes
  app.use("/api/auth", authRouter);
  app.use("/api", catalogRouter);
  app.use("/api/dev/bot-arena", createBotArenaRouter());

  // SPA fallback for /bot-arena dev harness
  app.get("/bot-arena", (req, res) => {
    const auth = isHarnessRequestAuthorized(req);
    if (!auth.allowed) {
      return res.status(auth.status).end();
    }
    const indexHtml = path.join(CONFIG.CLIENT_DIST, "index.html");
    if (fs.existsSync(indexHtml)) {
      res.sendFile(indexHtml);
      return;
    }
    res.status(404).send("Client build not found. Run npm --prefix client run build or open Vite dev server at /bot-arena.");
  });

  // SPA fallback for /dev-test UI sandbox route
  app.get("/dev-test", (_req, res) => {
    const indexHtml = path.join(CONFIG.CLIENT_DIST, "index.html");
    if (fs.existsSync(indexHtml)) {
      res.sendFile(indexHtml);
      return;
    }
    res.status(404).send("Client build not found. Run npm --prefix client run build or open Vite dev server at /dev-test.");
  });

  // Mask internal error details in JSON responses
  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) {
      return next(err);
    }
    const errObj = err && typeof err === "object" ? (err as { message?: unknown; type?: unknown; status?: unknown }) : undefined;
    if (typeof errObj?.message === "string" && errObj.message.includes("CORS policy violation")) {
      return res.status(403).json({ success: false, message: "Origin not allowed." });
    }
    if (errObj?.type === "entity.parse.failed" || (err instanceof SyntaxError && "body" in err)) {
      return res.status(400).json({ success: false, message: "Malformed JSON request body." });
    }
    if (errObj?.type === "entity.too.large") {
      return res.status(413).json({ success: false, message: "Request payload too large." });
    }
    const status = typeof errObj?.status === "number" && errObj.status >= 400 && errObj.status < 500 ? errObj.status : 500;
    return res.status(status).json({
      success: false,
      message: status < 500 ? "Invalid request." : "Internal server error.",
    });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  const arenaWss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
  const lobbyManager = LobbyManager.getInstance();
  const tunnelManager = TunnelManager.getInstance();

  // Validate Origin and authenticate WebSocket upgrade (SEC-02)
  server.on("upgrade", (req, socket, head) => {
    const reqPath = (req.url || "/").split("?")[0];
    if (reqPath === "/ws/bot-arena") {
      const auth = isHarnessRequestAuthorized(req);
      if (!auth.allowed) {
        const line = auth.status === 404 ? "404 Not Found" : "403 Forbidden";
        socket.write(`HTTP/1.1 ${line}\r\n\r\n`);
        socket.destroy();
        return;
      }
      const origin = req.headers.origin;
      if (origin && !tunnelManager.isOriginAllowed(origin)) {
        socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
        socket.destroy();
        return;
      }
      arenaWss.handleUpgrade(req, socket, head, (ws) => {
        arenaWss.emit("connection", ws, req);
      });
      return;
    }

    if (reqPath !== "/" && reqPath !== "/ws") {
      socket.write("HTTP/1.1 404 Not Found\r\n\r\n");
      socket.destroy();
      return;
    }

    const origin = req.headers.origin;
    if (!origin || !tunnelManager.isOriginAllowed(origin)) {
      socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req);
    });
  });

  arenaWss.on("connection", (ws) => {
    AllBotArenaService.getInstance().addSubscriber(ws);
    ws.on("message", () => {
      // Read-only stream ignores incoming frames
    });
  });

  const aliveSockets = new WeakMap<any, boolean>();

  wss.on("connection", (ws, req) => {
    try {
      aliveSockets.set(ws, true);
      ws.on("pong", () => {
        aliveSockets.set(ws, true);
      });
      const ip = getClientIp(req);
      const cookies = parseCookies(req.headers.cookie);
      const cookieToken = cookies.session_token;
      lobbyManager.handleConnection(ws, ip, cookieToken);
    } catch {
      try {
        ws.close(1008, "Connection rejected.");
      } catch {
        ws.terminate();
      }
    }
  });

  // Reclaim stale half-open WebSocket connections
  const heartbeatInterval = setInterval(() => {
    wss.clients.forEach((client) => {
      if (aliveSockets.get(client) === false) {
        client.terminate();
        return;
      }
      aliveSockets.set(client, false);
      if (client.readyState === client.OPEN) {
        client.ping();
      }
    });
  }, 25000);
  heartbeatInterval.unref?.();

  wss.on("close", () => {
    clearInterval(heartbeatInterval);
  });

  server.on("error", (err: NodeJS.ErrnoException) => {
    console.error("Server error:", err.code || err.message);
    tunnelManager.stopTunnel();
    process.exit(1);
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[Western Gun] Received ${signal}. Shutting down cleanly...`);
    clearInterval(heartbeatInterval);
    tunnelManager.stopTunnel();

    for (const client of wss.clients) {
      try {
        client.close(1001, "Server shutting down");
      } catch {
        client.terminate();
      }
    }
    for (const client of arenaWss.clients) {
      try {
        client.close(1001, "Server shutting down");
      } catch {
        client.terminate();
      }
    }

    const forceExitTimer = setTimeout(() => {
      process.exit(0);
    }, 3000);
    forceExitTimer.unref?.();

    arenaWss.close();

    wss.close(() => {
      server.close(() => {
        clearTimeout(forceExitTimer);
        process.exit(0);
      });
      server.closeIdleConnections?.();
    });
  };

  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));

  server.listen(CONFIG.PORT, CONFIG.HOST, async () => {
    const lanIps = getLocalLanIps();
    console.log("=======================================================");
    console.log(`Western-gun-game Server is RUNNING on Port: ${CONFIG.PORT}`);
    console.log(`- Local Access:   http://localhost:${CONFIG.PORT}`);
    for (const ip of lanIps) {
      console.log(`- LAN (Wi-Fi):    http://${ip}:${CONFIG.PORT}`);
    }

    if (CONFIG.ENABLE_TUNNEL) {
      try {
        console.log("- Cloudflare:     Initializing Quick Tunnel...");
        const tunnelUrl = await tunnelManager.startTunnel(CONFIG.PORT);
        console.log(`- Cloudflare:     ${tunnelUrl} (Public Internet Access)`);
        console.log(`- Tunnel Log:     ${tunnelManager.getLogFilePath()}`);
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        console.warn(`- Cloudflare:     Failed to initialize tunnel (${message})`);
        console.warn(`- Tunnel Log:     ${tunnelManager.getLogFilePath()}`);
      }
    }
    console.log("=======================================================");
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err?.message || err);
  process.exit(1);
});
