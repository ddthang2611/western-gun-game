import { spawn, ChildProcess, execSync } from "child_process";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import https from "https";
import { CONFIG } from "../config";

const MAX_DOWNLOAD_REDIRECTS = 5;
const DOWNLOAD_TIMEOUT_MS = 30000;
const TUNNEL_STARTUP_TIMEOUT_MS = 25000;
const TUNNEL_ATTEMPT_PROTOCOLS: ReadonlyArray<"auto" | "http2"> = [
  "auto",
  "http2",
  "http2",
  "auto",
];
const TUNNEL_RETRY_BACKOFF_MS = [1500, 3000, 5000];
const MAX_CAPTURED_LINES = 40;
const MAX_LOG_TAIL_LINES = 8;
const MAX_TUNNEL_LOG_BYTES = 1024 * 1024;

interface TunnelLogRecord {
  ts: string;
  event: string;
  attempt?: number;
  maxAttempts?: number;
  protocol?: string;
  port?: number;
  exitCode?: number | null;
  signal?: NodeJS.Signals | null;
  url?: string;
  reason?: string;
  tail?: string[];
}

function isPrivateLanIpv4(host: string): boolean {
  const parts = host.split(".");
  if (parts.length !== 4) return false;
  const octets = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : -1));
  if (octets.some((n) => n < 0 || n > 255)) return false;

  const [a, b] = octets;
  if (a === 10) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

export class TunnelManager {
  private static instance: TunnelManager;
  private tunnelProcess: ChildProcess | null = null;
  private activeUrl: string | null = null;
  private startupTimeout: NodeJS.Timeout | null = null;
  private retryTimeout: NodeJS.Timeout | null = null;
  private retryCancel: (() => void) | null = null;
  private startupPromise: Promise<string> | null = null;
  private stopping = false;

  public static getInstance(): TunnelManager {
    if (!TunnelManager.instance) {
      TunnelManager.instance = new TunnelManager();
    }
    return TunnelManager.instance;
  }

  public getActiveUrl(): string | null {
    return this.activeUrl;
  }

  public getLogFilePath(): string {
    return path.join(CONFIG.LOGS_DIR, "tunnel.log");
  }

  // Append structured tunnel lifecycle log
  private writeTunnelLog(record: Omit<TunnelLogRecord, "ts">): void {
    try {
      fs.mkdirSync(CONFIG.LOGS_DIR, { recursive: true });
      const logPath = this.getLogFilePath();
      if (fs.existsSync(logPath) && fs.statSync(logPath).size >= MAX_TUNNEL_LOG_BYTES) {
        const prevPath = path.join(CONFIG.LOGS_DIR, "tunnel.prev.log");
        fs.renameSync(logPath, prevPath);
      }
      const line = JSON.stringify({
        ts: new Date().toISOString(),
        ...record,
      });
      fs.appendFileSync(logPath, `${line}\n`, "utf8");
    } catch {}
  }

  // Extract most informative cloudflared failure line
  private summarizeFailureTail(lines: string[]): string {
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i];
      if (/\bERR\b|failed|error|429|502|503|timeout|denied|refused/i.test(line)) {
        return line.slice(0, 220);
      }
    }
    return lines.length > 0 ? lines[lines.length - 1].slice(0, 220) : "";
  }

  // Interruptible backoff delay with jitter
  private waitBeforeRetry(baseMs: number): Promise<void> {
    const delayMs = baseMs + crypto.randomInt(0, 600);
    return new Promise((resolve, reject) => {
      if (this.stopping) {
        reject(new Error("Tunnel startup cancelled."));
        return;
      }
      this.retryCancel = () => {
        this.retryCancel = null;
        reject(new Error("Tunnel startup cancelled."));
      };
      this.retryTimeout = setTimeout(() => {
        this.retryTimeout = null;
        this.retryCancel = null;
        if (this.stopping) {
          reject(new Error("Tunnel startup cancelled."));
          return;
        }
        resolve();
      }, delayMs);
      this.retryTimeout.unref?.();
    });
  }

  // Locate cloudflared binary or download to bin/
  private async ensureBinary(): Promise<string> {
    const isWindows = process.platform === "win32";
    const binName = isWindows ? "cloudflared.exe" : "cloudflared";
    const localBinPath = path.join(CONFIG.BIN_DIR, binName);

    // 1. Check system PATH
    try {
      const checkCmd = isWindows ? `where ${binName}` : `which ${binName}`;
      const pathResult = execSync(checkCmd, { stdio: "pipe" }).toString().trim().split("\n")[0];
      if (pathResult && fs.existsSync(pathResult)) {
        return pathResult;
      }
    } catch {}

    // 2. Check local binary in western-gun-game/bin/
    if (fs.existsSync(localBinPath)) {
      return localBinPath;
    }

    // 3. Download standalone binary from Cloudflare GitHub Release
    fs.mkdirSync(CONFIG.BIN_DIR, { recursive: true });
    console.log(`[Tunnel] Binary 'cloudflared' not found. Downloading for platform ${process.platform}...`);

    let downloadUrl = "";
    if (isWindows) {
      downloadUrl = "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe";
    } else if (process.platform === "darwin") {
      downloadUrl =
        process.arch === "arm64"
          ? "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-darwin-arm64"
          : "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-darwin-amd64";
    } else {
      downloadUrl =
        process.arch === "arm64"
          ? "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-arm64"
          : "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64";
    }

    await this.downloadFile(downloadUrl, localBinPath);
    if (!isWindows) {
      fs.chmodSync(localBinPath, 0o755);
    }
    console.log(`[Tunnel] Successfully downloaded cloudflared to bin/${binName}`);
    return localBinPath;
  }

  private downloadFile(url: string, dest: string, redirectDepth = 0): Promise<void> {
    if (redirectDepth > MAX_DOWNLOAD_REDIRECTS) {
      return Promise.reject(new Error("Too many redirects while downloading cloudflared."));
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
    } catch {
      return Promise.reject(new Error("Invalid download URL."));
    }
    if (parsedUrl.protocol !== "https:") {
      return Promise.reject(new Error("Refusing non-HTTPS download URL for cloudflared."));
    }

    return new Promise((resolve, reject) => {
      let settled = false;
      const tempDest = `${dest}.tmp-${process.pid}-${Date.now()}`;

      const cleanupTemp = () => {
        try {
          if (fs.existsSync(tempDest)) {
            fs.unlinkSync(tempDest);
          }
        } catch {}
      };

      const fail = (err: Error) => {
        if (settled) return;
        settled = true;
        cleanupTemp();
        reject(err);
      };

      const req = https.get(parsedUrl, { timeout: DOWNLOAD_TIMEOUT_MS }, (res) => {
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          try {
            const nextUrl = new URL(res.headers.location, parsedUrl).toString();
            this.downloadFile(nextUrl, dest, redirectDepth + 1).then(resolve, reject);
          } catch (err: unknown) {
            fail(err instanceof Error ? err : new Error("Invalid redirect location."));
          }
          return;
        }

        if (status !== 200) {
          res.resume();
          fail(new Error(`Failed to download binary: HTTP ${status}`));
          return;
        }

        const hash = crypto.createHash("sha256");
        const fileStream = fs.createWriteStream(tempDest);

        res.on("data", (chunk: Buffer) => {
          hash.update(chunk);
        });
        res.on("error", (err) => {
          fileStream.destroy();
          fail(err instanceof Error ? err : new Error("Download response stream failed."));
        });
        fileStream.on("error", (err) => {
          res.destroy();
          fail(err instanceof Error ? err : new Error("Failed writing binary to disk."));
        });

        res.pipe(fileStream);

        fileStream.on("finish", () => {
          fileStream.close((closeErr) => {
            if (closeErr) {
              fail(closeErr);
              return;
            }
            if (settled) return;

            const expectedSha = (CONFIG.CLOUDFLARED_SHA256 || "").trim().toLowerCase();
            if (expectedSha) {
              const actualSha = hash.digest("hex").toLowerCase();
              const actualBuf = Buffer.from(actualSha, "utf8");
              const expectedBuf = Buffer.from(expectedSha, "utf8");
              const matches =
                actualBuf.length === expectedBuf.length &&
                crypto.timingSafeEqual(actualBuf, expectedBuf);
              if (!matches) {
                fail(new Error("cloudflared SHA256 checksum verification failed."));
                return;
              }
            }

            try {
              fs.renameSync(tempDest, dest);
              settled = true;
              resolve();
            } catch (renameErr: unknown) {
              fail(renameErr instanceof Error ? renameErr : new Error("Failed finalizing downloaded binary."));
            }
          });
        });
      });

      req.on("timeout", () => {
        req.destroy(new Error("Timed out downloading cloudflared binary."));
      });
      req.on("error", (err) => {
        fail(err instanceof Error ? err : new Error("Download request failed."));
      });
    });
  }

  // Launch Quick Tunnel with retries and protocol fallback
  public async startTunnel(port: number): Promise<string> {
    if (this.activeUrl) return this.activeUrl;
    if (this.startupPromise) return this.startupPromise;

    this.stopping = false;
    const run = (async () => {
      const binPath = await this.ensureBinary();
      const maxAttempts = TUNNEL_ATTEMPT_PROTOCOLS.length;
      let lastError: Error | null = null;

      for (let i = 0; i < maxAttempts; i++) {
        if (this.stopping) {
          throw new Error("Tunnel startup cancelled.");
        }
        const attempt = i + 1;
        const protocol = TUNNEL_ATTEMPT_PROTOCOLS[i];
        if (attempt > 1) {
          console.log(
            `- Cloudflare:     Retrying Quick Tunnel (${attempt}/${maxAttempts}, protocol=${protocol})...`
          );
        }

        try {
          const url = await this.spawnTunnelAttempt(
            binPath,
            port,
            protocol,
            attempt,
            maxAttempts
          );
          return url;
        } catch (err: unknown) {
          lastError = err instanceof Error ? err : new Error(String(err));
          if (this.stopping) {
            throw lastError;
          }
          if (attempt < maxAttempts) {
            const backoffMs =
              TUNNEL_RETRY_BACKOFF_MS[Math.min(i, TUNNEL_RETRY_BACKOFF_MS.length - 1)];
            await this.waitBeforeRetry(backoffMs);
          }
        }
      }

      this.writeTunnelLog({
        event: "TUNNEL_EXHAUSTED",
        maxAttempts,
        port,
        reason: lastError?.message || "Unknown tunnel initialization error",
      });
      throw lastError || new Error("Failed to initialize Cloudflare Quick Tunnel.");
    })();

    this.startupPromise = run.finally(() => {
      if (this.startupPromise === run) {
        this.startupPromise = null;
      }
    });
    return this.startupPromise;
  }

  // Spawn one cloudflared Quick Tunnel attempt
  private spawnTunnelAttempt(
    binPath: string,
    port: number,
    protocol: "auto" | "http2",
    attempt: number,
    maxAttempts: number
  ): Promise<string> {
    const args = ["tunnel", "--url", `http://127.0.0.1:${port}`, "--no-autoupdate"];
    if (protocol !== "auto") {
      args.push("--protocol", protocol);
    }

    this.writeTunnelLog({
      event: "ATTEMPT_START",
      attempt,
      maxAttempts,
      protocol,
      port,
    });

    return new Promise((resolve, reject) => {
      const child = spawn(binPath, args, {
        stdio: ["ignore", "pipe", "pipe"],
      });

      this.tunnelProcess = child;
      let settled = false;
      const capturedLines: string[] = [];

      const recordOutput = (data: Buffer) => {
        const text = data.toString("utf8");
        for (const rawLine of text.split(/\r?\n/)) {
          const clean = rawLine.trim();
          if (!clean) continue;
          capturedLines.push(clean);
          if (capturedLines.length > MAX_CAPTURED_LINES) {
            capturedLines.shift();
          }
        }
        const match = text.match(/https:\/\/[a-zA-Z0-9-]+\.trycloudflare\.com/);
        if (match && !settled) {
          settled = true;
          clearStartupTimer();
          this.activeUrl = match[0];
          this.writeTunnelLog({
            event: "ATTEMPT_READY",
            attempt,
            maxAttempts,
            protocol,
            port,
            url: this.activeUrl,
          });
          resolve(this.activeUrl);
        }
      };

      const clearStartupTimer = () => {
        if (this.startupTimeout) {
          clearTimeout(this.startupTimeout);
          this.startupTimeout = null;
        }
      };

      const terminateChild = () => {
        try {
          child.kill("SIGTERM");
        } catch {}
        if (this.tunnelProcess === child) {
          this.tunnelProcess = null;
        }
      };

      this.startupTimeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          terminateChild();
          const detail = this.summarizeFailureTail(capturedLines);
          const reason = detail
            ? `Timeout (${TUNNEL_STARTUP_TIMEOUT_MS / 1000}s): ${detail}`
            : `Timeout (${TUNNEL_STARTUP_TIMEOUT_MS / 1000}s) waiting for Cloudflare Tunnel public URL.`;
          this.writeTunnelLog({
            event: "ATTEMPT_TIMEOUT",
            attempt,
            maxAttempts,
            protocol,
            port,
            reason,
            tail: capturedLines.slice(-MAX_LOG_TAIL_LINES),
          });
          reject(new Error(reason));
        }
      }, TUNNEL_STARTUP_TIMEOUT_MS);
      this.startupTimeout.unref?.();

      child.stderr.on("data", recordOutput);
      child.stdout.on("data", recordOutput);

      child.on("error", (err) => {
        clearStartupTimer();
        if (this.tunnelProcess === child) {
          this.tunnelProcess = null;
        }
        this.activeUrl = null;
        this.writeTunnelLog({
          event: "ATTEMPT_ERROR",
          attempt,
          maxAttempts,
          protocol,
          port,
          reason: err.message,
          tail: capturedLines.slice(-MAX_LOG_TAIL_LINES),
        });
        if (!settled) {
          settled = true;
          reject(err);
        }
      });

      child.on("close", (code, signal) => {
        clearStartupTimer();
        if (this.tunnelProcess === child) {
          this.tunnelProcess = null;
        }
        const wasActive = Boolean(this.activeUrl);
        this.activeUrl = null;

        if (!settled) {
          settled = true;
          const detail = this.summarizeFailureTail(capturedLines);
          const reason = detail
            ? `Cloudflared exited with code ${code} (${detail})`
            : `Cloudflared exited prematurely with code: ${code}`;
          this.writeTunnelLog({
            event: "ATTEMPT_EXIT",
            attempt,
            maxAttempts,
            protocol,
            port,
            exitCode: code,
            signal,
            reason,
            tail: capturedLines.slice(-MAX_LOG_TAIL_LINES),
          });
          reject(new Error(reason));
        } else if (wasActive && !this.stopping) {
          this.writeTunnelLog({
            event: "TUNNEL_CLOSED_UNEXPECTEDLY",
            attempt,
            protocol,
            port,
            exitCode: code,
            signal,
            tail: capturedLines.slice(-MAX_LOG_TAIL_LINES),
          });
        }
      });
    });
  }

  public stopTunnel(): void {
    this.stopping = true;
    if (this.startupTimeout) {
      clearTimeout(this.startupTimeout);
      this.startupTimeout = null;
    }
    if (this.retryTimeout) {
      clearTimeout(this.retryTimeout);
      this.retryTimeout = null;
    }
    if (this.retryCancel) {
      this.retryCancel();
    }
    if (this.tunnelProcess) {
      try {
        this.tunnelProcess.kill("SIGTERM");
      } catch {}
      this.tunnelProcess = null;
    }
    this.activeUrl = null;
  }

  // Validates Origin header for incoming WebSocket connections (SEC-02)
  public isOriginAllowed(originHeader?: string): boolean {
    if (!originHeader || typeof originHeader !== "string") return false;

    try {
      const url = new URL(originHeader);
      if (url.protocol !== "http:" && url.protocol !== "https:") {
        return false;
      }

      if (this.activeUrl) {
        const activeOrigin = new URL(this.activeUrl).origin;
        if (url.origin === activeOrigin) return true;
      }

      const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");

      if (CONFIG.TUNNEL_DOMAIN) {
        const rawDomain = String(CONFIG.TUNNEL_DOMAIN).trim();
        const expectedHost = rawDomain.includes("://")
          ? new URL(rawDomain).hostname.toLowerCase()
          : rawDomain.toLowerCase().replace(/:\d+$/, "");
        if (
          url.protocol === "https:" &&
          host === expectedHost &&
          (url.port === "" || url.port === "443")
        ) {
          return true;
        }
      }

      const isLocalOrLan =
        host === "localhost" ||
        host === "127.0.0.1" ||
        host === "::1" ||
        isPrivateLanIpv4(host);

      if (isLocalOrLan) {
        const allowedPorts = new Set<string>([String(CONFIG.PORT), ""]);
        if (process.env.NODE_ENV !== "production") {
          for (const devPort of CONFIG.DEV_CLIENT_PORTS) {
            allowedPorts.add(devPort);
          }
        }
        if (allowedPorts.has(url.port)) {
          return true;
        }
      }

      return false;
    } catch {
      return false;
    }
  }
}
