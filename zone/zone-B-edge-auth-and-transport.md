# Zone B: Biên mạng, xác thực và giao vận thời gian thực

Tài liệu mô tả thiết kế hiện hành, luồng thực thi thực tế, hợp đồng phụ thuộc, bất biến và tiêu chí kiểm duyệt cho **Zone B** của `western-gun-game`.

---

## 1. Thiết kế hiện hành và phạm vi sở hữu

Zone B đóng vai trò cổng biên mạng duy nhất của máy chủ: khởi tạo Express và `WebSocketServer`, áp đặt chính sách bảo mật HTTP/CORS/Origin, xác thực phiên bằng cookie `httpOnly`, giới hạn tần suất chống dò mật khẩu và spam khung tin, quản lý ánh xạ đa thiết bị trên WebSocket và vận hành `Cloudflare Quick Tunnel`.

| Tệp mã nguồn | Thành phần chính | Vai trò cốt lõi |
| --- | --- | --- |
| [index.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/index.ts) | `startServer`, `getLocalLanIps` | Khởi động máy chủ, gắn middleware bảo mật, định tuyến `/assets`, `/api/*`, nâng cấp `/ws` và tắt tiến trình an toàn. |
| [auth_routes.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/api/auth_routes.ts) | `authRouter`, `buildSessionCookie` | Đăng nhập PIN (`POST /session`), kiểm tra phiên (`GET /me`), đăng xuất (`POST /logout`) và xóa phiên (`DELETE /me`). |
| [catalog_routes.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/api/catalog_routes.ts) | `catalogRouter`, `requireUnlockedDatabase` | Mở khóa cơ sở dữ liệu danh mục (`POST /unlock`) và phục vụ API danh mục thẻ, nhân vật, vai trò, sự kiện, ký hiệu. |
| [cookie_utils.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/api/cookie_utils.ts) | `parseCookies`, `extractSessionToken` | Phân tích tiêu đề `Cookie` chống ô nhiễm prototype và trích xuất `session_token`. |
| [rate_limiter.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/api/rate_limiter.ts) | `RateLimiter` | Bộ giới hạn tần suất và khóa IP theo bucket trong bộ nhớ (`pin_auth`, `db_unlock`). |
| [request_utils.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/api/request_utils.ts) | `isLoopbackPeer`, `getClientIp`, `isHttpsRequest` | Xác định IP thực và giao thức HTTPS bằng cách chỉ tin cậy tiêu đề proxy từ ngang hàng loopback. |
| [tunnel_manager.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/tunnel/tunnel_manager.ts) | `TunnelManager` | Tự tìm/tải nhị phân `cloudflared`, bật/dừng Quick Tunnel có thử lại và thẩm định `Origin` hợp lệ. |
| [socket_registry.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/socket_registry.ts) | `SocketConnectionRegistry` | Quản lý ánh xạ nhiều kết nối trên mỗi người chơi, đồng hồ trễ ngắt kết nối và gửi khung tin JSON. |
| [room_transport.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/room_transport.ts) | `RoomTransport` | Giao diện giao vận trừu tượng giúp Zone C gửi khung tin và đọc trạng thái kết nối mà không phụ thuộc trực tiếp vào `ws`. |
| [lobby_auth_service.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/lobby_auth_service.ts) | `LobbyAuthService`, `LobbyAuthDeps` | Khôi phục phiên từ cookie, xử lý `AUTH_JOIN`, `RESTORE_SESSION` và đồng bộ trạng thái phòng/trận đa thiết bị. |
| [ws_utils.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/ws_utils.ts) | `sendSocketJson`, `isValidClientMessage`, `SocketRateLimiter` | Gửi JSON an toàn, kiểm tra cấu trúc khung tin client và giới hạn tần suất khung tin theo từng socket. |
| [protocol.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/protocol.ts) | Tái xuất kiểu giao thức | Tái xuất toàn bộ kiểu hợp đồng WebSocket từ `shared/contracts/ws_protocol`. |

---

## 2. Luồng code chạy thực tế (Runtime Flow)

```mermaid
flowchart LR
    Boot["index.ts: startServer"] --> DBInit["Zone A: getRuntimeDatabase va unlockCatalogDatabase"]
    Boot --> Express["Express middleware: Headers, CORS, JSON 16kb"]
    Express --> AuthAPI["auth_routes.ts: /api/auth/*"]
    Express --> CatAPI["catalog_routes.ts: /api/unlock va /api/catalog/*"]
    Express --> Assets["index.ts: /assets RAM vault"]
    AuthAPI --> RL["rate_limiter.ts: RateLimiter"]
    CatAPI --> RL
    AuthAPI --> Cookie["cookie_utils.ts va request_utils.ts"]
    Boot --> Tunnel["tunnel_manager.ts: startTunnel va isOriginAllowed"]
    Boot --> Upgrade["index.ts: server.on upgrade / va /ws"]
    Tunnel -. "Kiem tra Origin" .-> Express
    Tunnel -. "Kiem tra Origin" .-> Upgrade
    Upgrade --> WSConn["index.ts: wss.on connection + heartbeat 25s"]
    WSConn --> LobbyConn["Zone C: LobbyManager.handleConnection"]
    LobbyConn --> WSRL["ws_utils.ts: isValidClientMessage va SocketRateLimiter"]
    LobbyConn --> WSAuth["lobby_auth_service.ts: recoverCookieSession / handleAuthJoin"]
    WSAuth --> Reg["socket_registry.ts: SocketConnectionRegistry"]
    Reg -. "Thuc thi RoomTransport" .-> LobbyConn
```

### Diễn giải chi tiết từng bước

1. **Khởi động máy chủ và mở khóa cơ sở dữ liệu**
   - [index.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/index.ts#L42-L84) -> `startServer`: khởi tạo `getRuntimeDatabase()`, dọn phiên cũ qua `SessionRepository.getInstance().pruneStaleSessions(30)`, sau đó thử mở khóa tự động bằng `unlockCatalogDatabase(CONFIG.DB_SECRET_KEY || "")`.
   - Nếu mở khóa thành công, gọi `LobbyManager.getInstance().restoreFromPersistence()`. Nếu thất bại và có TTY, mở giao diện dòng lệnh `readline` để nhập khóa thủ công và phát sự kiện `DATABASE_UNLOCKED`.
2. **Đường ống HTTP biên mạng**
   - [index.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/index.ts#L86-L119) -> `startServer`: tắt `x-powered-by`, gắn tiêu đề bảo mật (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Content-Security-Policy`, và `Strict-Transport-Security` khi `isHttpsRequest(req)` đúng), áp dụng CORS động qua `TunnelManager.getInstance().isOriginAllowed(origin)` với `credentials: true` và giới hạn thân JSON `16kb`.
   - [index.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/index.ts#L124-L167): phục vụ `/assets` từ RAM vault `getCatalogAssetBlob` sau khi chặn path traversal (`..`, `\`, `\0`) và kiểm tra `isDatabaseUnlocked()` (trả mã `423` khi đang khóa).
   - [index.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/index.ts#L172-L231): khai báo `/api/status`, `/api/health`, gắn `authRouter` tại `/api/auth`, `catalogRouter` tại `/api`, fallback `/dev-test` và middleware che chi tiết lỗi nội bộ.
3. **Xác thực HTTP và quản lý cookie `httpOnly`**
   - [auth_routes.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/api/auth_routes.ts#L30-L95) -> `POST /api/auth/session`: lấy IP qua `getClientIp(req)`, kiểm tra bucket `pin_auth` trên `RateLimiter`, xác thực qua `SessionRepository.authenticatePlayer`, thất bại ghi nhận khóa tối đa 5 lần trong 15 phút; thành công đặt `Set-Cookie` từ `buildSessionCookie(token, 2592000, isHttpsRequest(req))` với cờ `HttpOnly; SameSite=Strict; Path=/`.
   - [auth_routes.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/api/auth_routes.ts#L97-L150): `GET /me` đọc `parseCookies(req.headers.cookie).session_token`; `POST /logout` và `DELETE /me` thu hồi/xóa phiên trong `SessionRepository`, gọi `LobbyManager.getInstance().disconnectPlayerSockets(...)` và xóa cookie bằng `Max-Age=0`.
   - [catalog_routes.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/api/catalog_routes.ts#L17-L68): `POST /api/unlock` bảo vệ bằng bucket `db_unlock` (3 lần sai khóa 30 phút), gọi `unlockCatalogDatabaseAsync`, đồng bộ `restoreFromPersistence()` và phát `DATABASE_UNLOCKED`. Các tuyến `/api/catalog/*` đi qua `requireUnlockedDatabase`.
4. **Nâng cấp WebSocket, heartbeat và xác thực phiên trên socket**
   - [index.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/index.ts#L234-L257) -> `server.on("upgrade")`: chỉ cho phép đường dẫn `/` hoặc `/ws` (khác trả `404`), bắt buộc có tiêu đề `Origin` hợp lệ theo `tunnelManager.isOriginAllowed(origin)` (khác trả `403`), rồi gọi `wss.handleUpgrade` với `maxPayload: 64 * 1024`.
   - [index.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/index.ts#L261-L297) -> `wss.on("connection")`: đánh dấu `aliveSockets`, lắng nghe `pong`, trích `ip = getClientIp(req)` và `cookieToken = parseCookies(req.headers.cookie).session_token`, bàn giao cho `lobbyManager.handleConnection(ws, ip, cookieToken)`. Vòng lặp heartbeat 25 giây gửi `ping()` và `terminate()` các socket nửa mở.
   - [lobby_handler.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/lobby_handler.ts#L52-L123) phối hợp với [lobby_auth_service.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/lobby_auth_service.ts#L21-L208) và [ws_utils.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/ws_utils.ts#L15-L68): đăng ký socket vào `SocketConnectionRegistry.registerRawSocket`, tự khôi phục bằng `recoverCookieSession` nếu có cookie, xếp hàng xử lý tuần tự khung tin qua `isValidClientMessage` và `SocketRateLimiter.allow(ws, parsed.type)` (30 tin / 2 giây, 20 `PING` / 2 giây).
   - Khi xác thực thành công qua `recoverCookieSession`, `handleAuthJoin` hoặc `handleRestoreSession`, [lobby_auth_service.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/lobby_auth_service.ts#L168-L208) -> `syncAuthenticatedSocket` gắn socket bằng `SocketConnectionRegistry.bindSocket`, gửi `AUTH_SUCCESS`, phát lại trạng thái phòng và đẩy snapshot trận đấu đang chạy.
5. **Khởi chạy và tắt `TunnelManager`**
   - [index.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/index.ts#L338-L360) -> `server.listen`: nếu `CONFIG.ENABLE_TUNNEL` bật, gọi `tunnelManager.startTunnel(CONFIG.PORT)`.
   - [tunnel_manager.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/tunnel/tunnel_manager.ts#L128-L506): `ensureBinary` kiểm tra PATH, thư mục `CONFIG.BIN_DIR`, hoặc tải HTTPS từ GitHub Release qua `downloadFile` (kiểm tra `CLOUDFLARED_SHA256` nếu cấu hình); `startTunnel` thử tối đa 4 lượt theo chuỗi giao thức `["auto", "http2", "http2", "auto"]` với backoff `[1500, 3000, 5000]` ms kèm jitter và timeout 25 giây mỗi lượt; ghi nhật ký JSONL vào `logs/tunnel.log` (xoay vòng ở 1 MB).
   - [index.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/index.ts#L305-L336) -> `shutdown`: bắt `SIGINT`/`SIGTERM`, dừng heartbeat, gọi `tunnelManager.stopTunnel()`, đóng mọi socket mã `1001` và thiết lập bộ hẹn thoát cưỡng bức 3 giây.

---

## 3. Lộ trình đọc mã nguồn nhanh (Read-First Path)

1. [index.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/index.ts#L42-L336) — hàm `startServer`: nắm toàn bộ thứ tự khởi tạo DB, middleware bảo mật, nâng cấp `/ws`, heartbeat và cơ chế tắt máy chủ.
2. [auth_routes.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/api/auth_routes.ts#L15-L150) và [request_utils.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/api/request_utils.ts#L6-L50) — kiểm tra cách dựng cookie `httpOnly`, giải mã IP thực và phát hiện HTTPS qua proxy loopback.
3. [lobby_auth_service.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/lobby_auth_service.ts#L21-L208) — đọc `recoverCookieSession`, `handleAuthJoin`, `handleRestoreSession` và `syncAuthenticatedSocket` để hiểu luồng đồng bộ phiên đa thiết bị.
4. [socket_registry.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/socket_registry.ts#L59-L215) — đọc `bindSocket`, `unbindSocket`, `removePlayerSockets` và `releaseTokenMapping` để nắm cách ánh xạ nhiều socket cho cùng một `playerId` và xử lý độ trễ ngắt kết nối.
5. [tunnel_manager.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/tunnel/tunnel_manager.ts#L287-L582) — đọc `startTunnel`, `spawnTunnelAttempt` và `isOriginAllowed` để hiểu chính sách cho phép nguồn kết nối và vòng đời tiến trình con `cloudflared`.

---

## 4. Hợp đồng vào/ra và ranh giới phụ thuộc

### Đầu vào và đầu ra công khai của Zone B

- **Đầu vào từ Zone G (qua mạng HTTP/WS)**:
  - HTTP: `GET /api/status`, `GET /api/health`, `GET /assets/*`, `POST /api/auth/session`, `GET /api/auth/me`, `POST /api/auth/logout`, `DELETE /api/auth/me`, `POST /api/unlock`, `GET /api/catalog/{summary,cards,characters,roles,events,symbols}`.
  - WebSocket: nâng cấp tại `/` hoặc `/ws` kèm tiêu đề `Origin` hợp lệ và cookie `session_token`; các khung tin xác thực `AUTH_JOIN`, `RESTORE_SESSION`.
- **Đầu ra cung cấp cho Zone C**:
  - Hợp đồng giao vận `RoomTransport` ([room_transport.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/room_transport.ts#L1-L7)).
  - Tiện ích kết nối và bảo vệ khung tin: `SocketConnectionRegistry`, `LobbyAuthService`, `SocketRateLimiter`, `isValidClientMessage`, `sendSocketJson` và kiểu giao thức từ `protocol.ts`.

### Đối chiếu ranh giới trong hệ 8 phân vùng (`A–H`)

| Chiều phụ thuộc | Đối tượng thực tế trong mã nguồn | Trạng thái theo ma trận `Zone A–H` |
| --- | --- | --- |
| **Zone B -> Zone A** | `server/config.ts`, `server/db/{database,catalog_repository,session_repository}.ts`, `shared/contracts/ws_protocol` | Hợp lệ. |
| **Zone B -> Zone C** | `LobbyManager` (từ `index.ts`, `auth_routes.ts`, `catalog_routes.ts`), `LobbyRoomService` và `GameSessionManager` (từ `lobby_auth_service.ts`) | Hợp lệ. |
| **Zone C -> Zone B** | `LobbyManager` triển khai `RoomTransport`, dùng `SocketConnectionRegistry`, `LobbyAuthService`, `SocketRateLimiter`, `ws_utils.ts`, `protocol.ts` | Hợp lệ (tiện ích giao vận của B). |
| **Zone B -> Zone E (ngoại lệ đang tồn tại)** | [index.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/index.ts#L21) import trực tiếp `getExpansionCatalog` từ `server/engine/events/expansion_config` để trả về trong `/api/status` và `/api/health` | Ngoại lệ cần lưu ý: vượt ranh giới chuẩn `B -> A, C`; không được mở rộng thêm phụ thuộc tương tự vào Zone D/E/F. |
| **Zone B -> Zone D, F, G, H** | Không có import trực tiếp | Hợp lệ (cấm tuyệt đối). |

---

## 5. Bất biến bắt buộc và các điểm dễ phát sinh lỗi

### Bất biến bắt buộc

1. **Cookie phiên an toàn**: `session_token` chỉ được phát hành qua `buildSessionCookie` với `HttpOnly; SameSite=Strict; Path=/`; cờ `Secure` tự bật khi `isHttpsRequest(req)` trả `true`. Không bao giờ trả `sessionToken` trong body JSON của HTTP response.
2. **Tin cậy tiêu đề proxy có điều kiện**: `getClientIp` và `isHttpsRequest` chỉ đọc `cf-connecting-ip`, `x-forwarded-for`, `x-forwarded-proto` khi ngang hàng là loopback (`127.0.0.1`, `::1`, `::ffff:127.0.0.1`). Kết nối LAN trực tiếp không thể giả mạo IP để né `RateLimiter` hoặc bật/tắt cờ `Secure`.
3. **Khóa chặt `Origin` trên cả CORS và WebSocket upgrade**: cả Express CORS lẫn `server.on("upgrade")` dùng chung `TunnelManager.isOriginAllowed`. Yêu cầu nâng cấp WebSocket thiếu tiêu đề `Origin` luôn bị từ chối `403`.
4. **Phân tách và giới hạn bộ nhớ cho rate limiter**:
   - `RateLimiter` HTTP/WS auth dùng chung bucket `pin_auth` (5 lần sai khóa 15 phút) và `db_unlock` (3 lần sai khóa 30 phút), trần `MAX_BUCKET_SIZE = 5000` kèm dọn định kỳ tránh rò rỉ bộ nhớ.
   - `SocketRateLimiter` dùng `WeakMap<WebSocket, SocketWindowState>` (30 tin hoặc 20 `PING` trong 2000 ms) để tự thu hồi bộ nhớ khi socket đóng.
5. **Chống lộ thông tin lỗi nội bộ**: mọi lỗi Express đều đi qua middleware che lỗi tại [index.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/index.ts#L212-L231); lỗi đăng nhập và mở khóa chỉ trả thông điệp thuộc danh sách trắng `SAFE_AUTH_ERRORS` và `SAFE_UNLOCK_MESSAGES`.
6. **Toàn vẹn đa thiết bị trong `SocketConnectionRegistry`**: một `playerId` có thể giữ nhiều socket đồng thời; khi một socket đóng, `releaseTokenMapping` phải chuyển ánh xạ `connections` sang socket khác còn mở cùng token nếu có, và `scheduleDisconnectTimer` phải kiểm tra lại `hasOpenSocket(playerId)` trước khi xác nhận ngoại tuyến.

### Các điểm dễ phát sinh lỗi

- **Điều kiện tranh chấp khi socket đóng trong lúc `authenticatePlayer` đang chạy bất đồng bộ**: [lobby_auth_service.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/lobby_auth_service.ts#L99-L108) kiểm tra lại `ws.readyState !== WebSocket.OPEN` sau `await` và đặt ngoại tuyến nếu không còn socket mở nào khác. Sửa hàm này mà bỏ kiểm tra sẽ tạo phiên ma trực tuyến.
- **Lệch danh sách cổng cho phép ở môi trường phát triển và sản phẩm**: `TunnelManager.isOriginAllowed` chỉ mở cổng `5173` và `4173` khi `process.env.NODE_ENV !== "production"`; đổi cổng Vite hoặc chạy qua reverse proxy ngoài localhost cần rà soát kỹ hàm này.
- **Khóa tài nguyên `/assets` trước khi mở khóa vault**: bỏ qua kiểm tra `isDatabaseUnlocked()` hoặc bỏ qua chặn `..`, `\`, `\0` sẽ làm rò rỉ tài nguyên hoặc lỗi đọc tệp cục bộ.
- **Ghi đè hoặc làm mất đồng bộ `kickedPlayerIds`**: `recoverCookieSession` và `handleRestoreSession` phải chặn người chơi bị đuổi bằng mã đóng `4003`; chỉ `handleAuthJoin` mới xóa trạng thái bị đuổi sau khi xác thực lại bằng PIN hợp lệ.
- **Rò rỉ tiến trình con `cloudflared` hoặc timer chưa `unref`**: mọi `setInterval`/`setTimeout` nền trong `index.ts`, `rate_limiter.ts`, `socket_registry.ts`, `tunnel_manager.ts` đều gọi `.unref?.()` và dọn dẹp khi tắt máy chủ để tránh treo tiến trình Node.js.

---

## 6. Quy tắc cập nhật zone và bảng kiểm duyệt PR

### Quy tắc cập nhật bắt buộc

- **Cập nhật ngay trong phiên code**: mọi thay đổi thêm/bớt tuyến HTTP, sửa tiêu đề bảo mật/CORS/CSP, đổi chính sách cookie, đổi ngưỡng `RateLimiter`/`SocketRateLimiter`, thay đổi đường dẫn/mã đóng WebSocket, sửa cơ chế ánh xạ socket hoặc đổi luồng `TunnelManager` bắt buộc cập nhật đồng bộ tệp [zone-B-edge-auth-and-transport.md](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/zone/zone-B-edge-auth-and-transport.md) trong cùng phiên làm việc, không để dồn sang lúc duyệt PR.
- Nếu thay đổi làm biến đổi kiểu khung tin trong `protocol.ts` hoặc hợp đồng `RoomTransport`, phải cập nhật đồng thời `Zone A` hoặc `Zone C` theo đúng quy trình tại [PR_REVIEW_PLAYBOOK.md](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/zone/PR_REVIEW_PLAYBOOK.md).

### Bảng 6 câu hỏi kiểm duyệt PR cho Zone B

1. **Tài liệu phân vùng đã đồng bộ chưa?** Tệp `zone-B-edge-auth-and-transport.md` đã phản ánh chính xác 100% tuyến API, luồng nâng cấp WS, hằng số giới hạn và bất biến mới chưa?
2. **Ranh giới phụ thuộc có bị phá vỡ không?** Thay đổi có giữ nguyên chiều phụ thuộc `B -> A, C` và không đưa thêm import trực tiếp từ Zone D, E, F, G, H không?
3. **Biên bảo mật HTTP và WS có được bảo toàn không?** Tiêu đề bảo mật, `express.json` `16kb`, `maxPayload` `64KB`, kiểm tra `Origin` trên CORS/WS upgrade và che lỗi nội bộ có còn nguyên vẹn không?
4. **Cookie phiên và chống giả mạo IP có an toàn không?** Cookie vẫn giữ `HttpOnly; SameSite=Strict`, không rò rỉ `sessionToken` ra JSON body, và tiêu đề proxy vẫn chỉ được tin cậy từ peer loopback?
5. **Giới hạn tần suất và tài nguyên có chặn được DoS/rò rỉ bộ nhớ không?** Các điểm cuối xác thực/mở khóa vẫn qua `RateLimiter`, khung tin WS vẫn qua `SocketRateLimiter`, và mọi timer nền/tiến trình con `cloudflared` đều có cơ chế dọn dẹp sạch?
6. **Ánh xạ đa thiết bị và đồng bộ phiên có an toàn tương tranh không?** `bindSocket`, `unbindSocket`, `releaseTokenMapping`, `scheduleDisconnectTimer` và kiểm tra `ws.readyState` sau thao tác `await` có giữ đúng trạng thái trực tuyến/ngoại tuyến không?

### Lệnh kiểm tra khuyến nghị

- Biên dịch kiểm tra kiểu toàn bộ máy chủ và hợp đồng: `npx tsc --noEmit -p tsconfig.json`
- Biên dịch đầy đủ bản dựng sản phẩm (client + server): `npm run build`
- Kiểm tra nhanh đồ thị phụ thuộc và phạm vi ảnh hưởng bằng Astermesh trước khi chốt thay đổi trên `RoomTransport`, `SocketConnectionRegistry`, `TunnelManager` hoặc `RateLimiter`.
