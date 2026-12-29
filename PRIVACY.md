# Privacy, Data Protection, and Game IP Compliance

**Effective Date**: 2026-12-12  
**Project**: Western Gun Game  
**Distribution Model**: Self-hosted multiplayer server (local/LAN by default, optional Cloudflare Quick Tunnel)

## 1. Regulatory Alignment

This project implements privacy-by-design controls and documentation aligned with:

- **Vietnam Law on Personal Data Protection No. 91/2025/QH15** and **Decree No. 13/2023/ND-CP**.
- **Vietnam Law on Intellectual Property** (consolidated through **Law No. 131/2025/QH15**) and **Decree No. 17/2023/ND-CP**.
- **Vietnam Law on Artificial Intelligence No. 134/2025/QH15**.
- **Vietnam Decree No. 147/2024/ND-CP** on management, provision, and use of Internet services and online information (applicable if operated as a public online game service in Vietnam).
- **EU General Data Protection Regulation (GDPR)** principles for international users.

## 2. Personal Data Processed by a Self-Hosted Instance

The software contains no built-in telemetry, remote analytics, advertising SDKs, or external CDN asset trackers. When an operator runs a local or networked game server, the runtime SQLite database (`data/western_gun_runtime.db`) stores only the minimum data needed to run multiplayer sessions:

| Data Category | Classification | Stored Fields | Purpose & Lawful Basis | Retention |
| :--- | :--- | :--- | :--- | :--- |
| Player account session | Basic Personal Data | `player_id`, `player_name`, `ip_address`, `is_online`, `last_seen`, `created_at` | Session continuity, room membership, brute-force rate limiting (Service delivery / Consent) | Auto-pruned after 30 days offline, or deleted immediately upon erasure request |
| Authentication credentials | Sensitive Personal Data | `pin_hash` (scrypt), `pin_salt`, HMAC-SHA256 hashed `session_token` | Reconnection authentication without storing plaintext PINs or raw tokens | Auto-pruned after 30 days offline, or deleted immediately upon erasure request |
| Match recovery state | Gameplay Data | `active_rooms`, `active_session`, `match_events` | Authoritative match state recovery after disconnect | Deleted when match ends or room closes |
| Browser preferences | Non-Sensitive Local UI State | `localStorage` keys for `locale` (`en`/`vi`) and `bilingualCards` | Remembering UI language preference locally in the browser | Cleared via browser site data settings |

### Session Cookie Policy

- Authentication uses a single strictly necessary session cookie (`session_token`) configured with `HttpOnly`, `SameSite=Strict`, `Path=/`, `Max-Age=2592000` (30 days), and `Secure` over HTTPS.
- No authentication tokens or PINs are stored in `localStorage` or `sessionStorage`.

## 3. External Network Interactions and Cross-Border Transfers

- **Local / LAN Mode (`npm run start:local`)**: All HTTP, WebSocket, and SQLite traffic remains strictly on the host machine and local network with zero external data transfer.
- **Optional Cloudflare Quick Tunnel Mode (`npm start` / `--tunnel` / `ENABLE_TUNNEL=true`)**:
  - If `cloudflared` is not installed locally, the server downloads the official binary from `https://github.com/cloudflare/cloudflared/releases/latest`.
  - Enabling Quick Tunnel routes player HTTP/WebSocket traffic through Cloudflare's global edge network (`*.trycloudflare.com`), which may involve cross-border transmission outside Vietnam.
  - Operators deploying public instances serving Vietnamese citizens over cross-border infrastructure are responsible for disabling tunnel mode for local-only play or completing any required Cross-Border Data Transfer Impact Assessment under Law No. 91/2025/QH15.

## 4. Security Controls and Incident Readiness

- **Encryption & Hashing**: Player PINs are hashed with per-user salted `scrypt`; session tokens are stored as HMAC-SHA256 digests; catalog database unlock keys are verified with salted `scrypt` and constant-time comparison.
- **HTTP & WebSocket Hardening**: Strict `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, HSTS over HTTPS, dynamic Origin validation on CORS and WebSocket upgrades, per-IP brute-force rate limiting, and disabled production source maps (`sourcemap: false`).
- **Breach Notification**: Self-hosted operators exposing the service publicly must maintain incident response procedures capable of statutory 72-hour breach notification to competent authorities and affected users where required by Law No. 91/2025/QH15 and GDPR.

## 5. Data Subject Rights and Erasure

Players interacting with a running instance may exercise their rights as follows:

- **Access**: Query current authenticated profile via `GET /api/auth/me`.
- **Sign Out & Session Revocation**: Revoke active session token and disconnect sockets via `POST /api/auth/logout`.
- **Right to Erasure**: Permanently delete stored `player_sessions` credentials, display name, and IP record via `DELETE /api/auth/me` (requires active session cookie), which immediately disconnects active sockets, removes the database row, and expires the session cookie.
- **Operator Full Purge**: Deleting `data/western_gun_runtime.db` irreversibly erases all local runtime sessions, rooms, and match logs.

## 6. Game Intellectual Property, AI Assets, and Public Operation Notice

- **Source Code Authorship**: Original game engine architecture, server/client source code, and documentation in this repository are protected under the Law on Intellectual Property of Vietnam and international copyright treaties under the `MIT` license.
- **AI-Assisted Media Assets**: Selected artwork and visual templates in `assets/` were created with AI-assisted workflows under human creative direction and curation, in alignment with Law No. 131/2025/QH15 and Law No. 134/2025/QH15.
- **Third-Party Trademarks & Commercial Clearance**: This repository is distributed for non-commercial educational and software engineering purposes. Card, character, and expansion names inspired by classic Western tabletop games must be replaced with cleared original branding before any public commercial release.
- **No Real-Money Gambling**: In-game roles, cards, and match outcomes hold no monetary value and cannot be exchanged for real-world currency. Any public online commercial operation in Vietnam must independently obtain applicable regulatory approvals and implement age-rating and minor-protection controls under Decree No. 147/2024/ND-CP.
