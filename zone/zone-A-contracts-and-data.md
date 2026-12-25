# Zone A: Hợp đồng liên tầng và lưu trữ bền vững

Phân vùng nền tảng không phụ thuộc nội bộ bất kỳ phân vùng nào khác, chịu trách nhiệm định nghĩa hợp đồng gói tin WebSocket liên tầng, nạp cấu hình máy chủ, giải mã kho danh mục AES-256-GCM và quản trị hai cơ sở dữ liệu SQLite tách biệt.

---

## 1. Thiết kế hiện hành và phạm vi sở hữu

### Phạm vi tệp sở hữu

| Tệp nguồn | Vai trò chính | Ký hiệu xuất khẩu cốt lõi |
| --- | --- | --- |
| [ws_protocol.d.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/shared/contracts/ws_protocol.d.ts) | Hợp đồng kiểu gói tin WebSocket dùng chung giữa máy chủ và máy khách | `ClientMessageType`, `ServerMessageType`, `ClientMessage`, `ServerMessage`, `GameActionPayload`, `GameSettings`, `LobbyState`, `LobbyPlayer`, `ExpansionOptionInfo`, `CardRuleMeta`, `CardRuleCatalog`, `PlayerCapabilitySummary`, `ActiveSkillCapability`, `ArenaOriginZone`, `ArenaDestinationZone`, `ArenaEntryKind`, `TargetSelectionPayload` |
| [config.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/config.ts) | Nạp cấu hình theo thứ tự ưu tiên `process.env` > `config.json` > giá trị mặc định và chuẩn hóa đường dẫn tuyệt đối theo `BASE_DIR` | `CONFIG` |
| [vault_crypto.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/db/vault_crypto.ts) | Đóng gói và giải mã bộ đệm SQLite danh mục bằng `aes-256-gcm` kết hợp dẫn xuất khóa `scrypt` | `encryptVaultBuffer`, `decryptVaultBufferSync`, `decryptVaultBufferAsync` |
| [database.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/db/database.ts) | Quản lý kết nối tách biệt giữa kho danh mục và kho vận hành SQLite chế độ WAL, cơ chế mở khóa và đăng ký hook hậu mở khóa | `unlockCatalogDatabase`, `unlockCatalogDatabaseAsync`, `getCatalogDatabase`, `getRuntimeDatabase`, `getDatabase`, `getCatalogAssetBlob`, `onCatalogUnlocked`, `isDatabaseUnlocked`, `hasCatalogVaultFile` |
| [schema.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/db/schema.ts) | Định nghĩa interface TypeScript ánh xạ 1-1 các dòng bảng trong kho danh mục và kho vận hành | `DbMetaRow`, `SymbolLexiconRow`, `UiComponentRow`, `DbCardTacticalTag`, `CardTemplateRow`, `CardRow`, `CharacterRow`, `RoleRow`, `EventRow`, `GameSettingRow`, `PlayerSessionRow`, `ActiveRoomRow`, `MatchEventRow`, `ActiveSessionRow` |
| [catalog_repository.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/db/catalog_repository.ts) | Singleton nạp toàn bộ bảng danh mục vào bộ nhớ `Map` ngay khi kho danh mục mở khóa | `CatalogRepository`, `CatalogSummary` |
| [session_repository.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/db/session_repository.ts) | Singleton truy cập kho vận hành với prepared statement được cache, xác thực mã PIN bằng `scrypt`, băm token phiên bằng HMAC-SHA256 và ghi giao dịch nguyên tử | `SessionRepository`, `AuthenticatedSession`, `hashPin`, `hashPinAsync`, `verifyPin`, `verifyPinAsync` |

### Kiến trúc tách hai kho dữ liệu

1. **Kho danh mục chỉ đọc**:
   - Ưu tiên tệp mã hóa `CONFIG.VAULT_PATH` với định dạng phong bì nhị phân `WGGVLT01` dài 8 byte, `salt` 32 byte, `iv` 12 byte, `authTag` 16 byte và phần `ciphertext` còn lại; toàn bộ phần đầu 52 byte được gắn làm AAD khi mã hóa và giải mã.
   - Sau khi giải mã, bộ đệm SQLite được nạp trực tiếp vào RAM qua `new Database(sqliteBuffer)` và không ghi tệp giải mã ra đĩa.
   - Khi không tồn tại tệp vault, hệ thống rơi về `CONFIG.DB_PATH`, đối chiếu `secret_key_scrypt_hash` và `secret_key_salt` trong bảng `db_meta` bằng `crypto.timingSafeEqual`, sau đó mở kết nối `readonly: true`.
   - Danh mục gồm 9 bảng tra cứu: `db_meta`, `symbol_lexicon`, `card_templates`, `cards`, `characters`, `roles`, `events`, `ui_components`, `game_settings` cùng bảng nhị phân `asset_blobs` phục vụ tài nguyên tĩnh qua `getCatalogAssetBlob`.
2. **Kho vận hành đọc ghi**:
   - Lưu tại `CONFIG.RUNTIME_DB_PATH`, bật `journal_mode = WAL`, `synchronous = NORMAL`, `foreign_keys = ON`, `busy_timeout = 5000`.
   - Khởi tạo 4 bảng vận hành ngay khi gọi `getRuntimeDatabase`: `player_sessions`, `active_rooms`, `match_events` kèm chỉ mục `idx_match_events_match_seq(match_id, seq)`, và `active_session`.
   - Tự động tạo và khử trùng lặp chỉ mục duy nhất `idx_player_sessions_name(player_name)` và `idx_player_sessions_player_id(player_id)` giữ bản ghi mới nhất theo `last_seen` và `rowid`.

---

## 2. Luồng code chạy thực tế (Runtime Flow)

```mermaid
flowchart LR
    ENV["Env va config.json"] --> CFG["server/config.ts: CONFIG"]
    CFG --> UNLOCK["server/db/database.ts: unlockCatalogDatabase / unlockCatalogDatabaseAsync"]
    UNLOCK -->|"Co tep vault"| VAULT["server/db/vault_crypto.ts: decryptVaultBufferSync / Async"]
    VAULT --> RAMDB["server/db/database.ts: openUnlockedCatalogFromBuffer"]
    UNLOCK -->|"Khong co vault"| RAWDB["server/db/database.ts: readCatalogSecretMetadata -> openUnlockedCatalog"]
    RAMDB --> HOOK["server/db/database.ts: notifyUnlockListeners"]
    RAWDB --> HOOK
    HOOK --> CATINIT["server/db/catalog_repository.ts: CatalogRepository.initialize"]
    CATINIT --> CATMAP["Map danh muc trong RAM"]

    CFG --> RTDB["server/db/database.ts: getRuntimeDatabase"]
    RTDB --> SCHEMA["Khoi tao 4 bang WAL va 2 unique index"]
    SCHEMA --> SESS["server/db/session_repository.ts: SessionRepository"]
    SESS --> AUTH["authenticatePlayer: scryptAsync + HMAC-SHA256 + transaction"]
    SESS --> TICK["saveMatchTick: transaction upsert active_session va insert match_events"]
```

### Luồng 1: Nạp cấu hình và mở khóa kho danh mục

1. [config.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/config.ts) -> `CONFIG`: xác định `BASE_DIR`, gọi `dotenv.config`, đọc `config.json` nếu có và xuất `DB_PATH`, `VAULT_PATH`, `RUNTIME_DB_PATH`, `DB_SECRET_KEY`, `SESSION_HMAC_SECRET`.
2. [catalog_repository.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/db/catalog_repository.ts) -> module init dòng 261–263: đăng ký sẵn callback qua `onCatalogUnlocked` để tự động gọi `CatalogRepository.getInstance().initialize()`.
3. [database.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/db/database.ts) -> `unlockCatalogDatabase` khi khởi động máy chủ hoặc `unlockCatalogDatabaseAsync` khi nhận lệnh mở khóa từ API:
   - Nếu `hasCatalogVaultFile()` đúng: đọc `CONFIG.VAULT_PATH`, gọi `decryptVaultBufferSync` hoặc `decryptVaultBufferAsync` trong [vault_crypto.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/db/vault_crypto.ts) để tách header qua `parseVaultEnvelope`, dẫn xuất khóa 32 byte bằng `scrypt`, giải mã qua `decipherWithKey`, rồi nạp vào RAM bằng `openUnlockedCatalogFromBuffer`.
   - Nếu không có tệp vault: gọi `readCatalogSecretMetadata`, băm `secretKey` với `salt`, kiểm tra bằng `verifySecretHash` và mở tệp chỉ đọc bằng `openUnlockedCatalog`.
4. [database.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/db/database.ts) -> `notifyUnlockListeners` kích hoạt `CatalogRepository.initialize()`, đọc toàn bộ 9 bảng từ `getCatalogDatabase()` vào các `Map` trong bộ nhớ và đặt cờ `initialized = true`.

### Luồng 2: Khởi tạo kho vận hành, xác thực phiên và lưu nhịp trận đấu

1. [database.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/db/database.ts) -> `getRuntimeDatabase()`: tạo thư mục nếu chưa tồn tại, mở `CONFIG.RUNTIME_DB_PATH`, cấu hình PRAGMA WAL, tạo 4 bảng và đảm bảo 2 chỉ mục duy nhất trên `player_sessions`.
2. [session_repository.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/db/session_repository.ts) -> `SessionRepository.authenticatePlayer()`:
   - Lấy bộ prepared statement qua `getStatements(db)`.
   - Nếu có `token`: băm bằng `hashSessionToken` sử dụng HMAC-SHA256, tra `selectByToken`, khớp tên và xác minh mã PIN bằng `verifyPinAsync`, cập nhật `is_online = 1`.
   - Nếu không khớp token nhưng tồn tại `player_name`: gọi `verifyAndRotateExisting` để xác minh mã PIN, cấp `UUID` mới và ghi đè `session_token` đã băm.
   - Nếu là người chơi mới: băm PIN bằng `hashPinAsync`, chạy giao dịch `insertTxn` để chống điều kiện tranh chấp đăng ký trùng tên và xử lý ngoại lệ qua `isUniqueConstraintError`.
3. [session_repository.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/db/session_repository.ts) -> `SessionRepository.saveMatchTick()`: gom `upsertGameState` vào bảng `active_session` và vòng lặp `insertMatchEvent` vào bảng `match_events` trong cùng một giao dịch `db.transaction`.

---

## 3. Lộ trình đọc mã nguồn nhanh (Read-First Path)

1. [ws_protocol.d.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/shared/contracts/ws_protocol.d.ts#L1-L207): đọc toàn bộ để nắm 32 `ClientMessageType`, 17 `ServerMessageType`, cấu trúc `GameActionPayload`, `CardRuleMeta`, `PlayerCapabilitySummary` và `LobbyState`.
2. [config.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/config.ts#L20-L45): kiểm tra nguồn biến môi trường và đường dẫn vật lý của 3 tệp kho dữ liệu.
3. [vault_crypto.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/db/vault_crypto.ts#L6-L85): nắm bố cục nhị phân của tệp `.vault` tại `parseVaultEnvelope` và cơ chế AAD trong `encryptVaultBuffer`, `decipherWithKey`.
4. [database.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/db/database.ts#L105-L278): đọc `unlockCatalogDatabaseAsync`, `unlockCatalogDatabase`, `getCatalogAssetBlob` và toàn bộ phần khởi tạo lược đồ WAL trong `getRuntimeDatabase`.
5. [session_repository.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/db/session_repository.ts#L85-L223) và [session_repository.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/db/session_repository.ts#L314-L405): đọc bộ statement cache, luồng `authenticatePlayer`, `invalidateSession`, `saveMatchTick` và `deleteMatchData`.

---

## 4. Hợp đồng vào/ra và ranh giới phụ thuộc

### Vị trí trong hệ 8 phân vùng A–H

- **Chiều phụ thuộc đi ra của Zone A**: không được phép import từ bất kỳ phân vùng nào trong `B, C, D, E, F, G, H`. Chỉ phụ thuộc thư viện chuẩn Node.js, `better-sqlite3` và `dotenv`.
- **Các phân vùng phụ thuộc vào Zone A**:

| Phân vùng tiêu thụ | Tệp gọi đã xác minh | Hợp đồng sử dụng từ Zone A |
| --- | --- | --- |
| **Zone B** | `server/index.ts`, `server/api/catalog_routes.ts`, `server/api/auth_routes.ts`, `server/ws/lobby_auth_service.ts`, `server/ws/protocol.ts`, `server/tunnel/tunnel_manager.ts` | `CONFIG`, `unlockCatalogDatabase`, `unlockCatalogDatabaseAsync`, `isDatabaseUnlocked`, `getCatalogAssetBlob`, `CatalogRepository`, `SessionRepository`, tái xuất toàn bộ kiểu từ `shared/contracts/ws_protocol.d.ts` |
| **Zone C** | `server/ws/lobby_handler.ts`, `server/ws/lobby_room_service.ts`, `server/ws/game_handler.ts`, `server/ws/match_persistence_service.ts` | `CatalogRepository`, `SessionRepository` cho lưu phòng, khôi phục trận, ghi tick sự kiện và xóa dữ liệu trận; các kiểu `LobbyState`, `GameSettings`, `GameActionPayload` |
| **Zone D, E, F** | Tầng lõi mô phỏng, quy tắc và bot thông qua kiểu dữ liệu chia sẻ | Kiểu `CardRow`, `CharacterRow`, `RoleRow`, `EventRow`, `GameSettings`, `CardRuleCatalog`, `PlayerCapabilitySummary`, `ArenaOriginZone`, `ArenaDestinationZone`, `ArenaEntryKind` |
| **Zone G** | `client/src/core/network/wsClient.ts`, `client/src/core/session/useLobbySession.ts`, `client/src/core/table/modals/useTableModalActions.ts`, `client/src/core/table/modals/useTurnPromptModal.ts` | Chỉ import kiểu TypeScript từ `shared/contracts/ws_protocol.d.ts` tại thời điểm biên dịch; tuyệt đối không import mã runtime từ `server/*` |

### Hợp đồng vào/ra chủ chốt

- **Đầu vào mở khóa danh mục**: chuỗi `secretKey` truyền vào `unlockCatalogDatabase` hoặc `unlockCatalogDatabaseAsync`; đầu ra là `{ success: boolean; message: string }` cùng kích hoạt đồng bộ toàn bộ listener đã đăng ký qua `onCatalogUnlocked`.
- **Đầu vào truy xuất tài nguyên nhị phân**: `assetPath` truyền vào `getCatalogAssetBlob`; đầu ra `{ mimeType: string; content: Buffer } | null`, tự động chặn đường dẫn chứa `..`.
- **Đầu vào xác thực phiên**: `(name, pin, token?, ip?)` truyền vào `SessionRepository.authenticatePlayer`; đầu ra `AuthenticatedSession` chứa `sessionToken` dạng thô chỉ trả về đúng một lần cho máy khách, trong khi kho vận hành chỉ lưu giá trị băm HMAC-SHA256.

---

## 5. Bất biến bắt buộc và các điểm dễ phát sinh lỗi

### Các bất biến kiến trúc bắt buộc

1. **Không bao giờ lưu token thô hoặc mã PIN thô xuống SQLite**: mọi `session_token` trong `player_sessions` phải đi qua `hashSessionToken`; mọi mã PIN phải đi qua `hashPinAsync` với `salt` ngẫu nhiên 16 byte và đối chiếu bằng `crypto.timingSafeEqual`.
2. **Không chặn Event Loop ở luồng HTTP/WS trực tuyến**: đường dẫn mở khóa từ API phải dùng `unlockCatalogDatabaseAsync` và xác thực người chơi phải dùng `authenticatePlayer` chạy `scryptAsync` trên Libuv threadpool; hàm đồng bộ `unlockCatalogDatabase` chỉ dùng lúc khởi động máy chủ hoặc CLI.
3. **Không tồn tại tệp danh mục giải mã trên đĩa**: khi `CONFIG.VAULT_PATH` tồn tại, bộ đệm giải mã chỉ được giữ trong RAM qua `openUnlockedCatalogFromBuffer`.
4. **Tính nguyên tử của nhịp trận đấu và xóa trận**: mọi cập nhật trạng thái kèm sự kiện phải đi qua `saveMatchTick` trong một giao dịch duy nhất; xóa dữ liệu trận phải đi qua `deleteMatchData` để tránh trạng thái mồ côi giữa `active_session` và `match_events`.
5. **Một nguồn sự thật cho hợp đồng WS**: mọi thay đổi tên gói tin hoặc trường payload phải cập nhật trước tại [ws_protocol.d.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/shared/contracts/ws_protocol.d.ts); tệp `server/ws/protocol.ts` chỉ tái xuất, không định nghĩa trùng lặp.

### Các điểm dễ phát sinh lỗi

- **Rơi về khóa HMAC tạm thời khi thiếu `SESSION_HMAC_SECRET`**: trong [session_repository.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/db/session_repository.ts#L9-L13), nếu không thiết lập biến môi trường `SESSION_HMAC_SECRET`, hệ thống sinh `runtimeFallbackSecret` ngẫu nhiên mỗi lần khởi động lại, làm toàn bộ cookie phiên đang lưu trong `player_sessions` mất hiệu lực sau khi restart máy chủ.
- **Lệch `schema.ts` với cấu trúc bảng thực tế**: `CatalogRepository.initialize` dùng `SELECT *` ép kiểu sang các row interface trong [schema.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/db/schema.ts); thêm hoặc đổi tên cột trong script seed mà không cập nhật `schema.ts` sẽ gây lỗi runtime ngầm.
- **Gọi `getCatalogDatabase()` trước khi mở khóa**: hàm sẽ ném lỗi ngay lập tức nếu `isCatalogUnlocked` đang là `false`; mọi tuyến phục vụ danh mục phải kiểm tra `isDatabaseUnlocked()` trước.
- **Khử trùng lặp im lặng trên `player_sessions`**: `ensureUniquePlayerIndex` trong [database.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/db/database.ts#L246-L270) xóa bản ghi cũ hơn nếu phát hiện trùng `player_name` hoặc `player_id` khi nâng cấp kho cũ; không được bỏ qua hai chỉ mục duy nhất này vì `authenticatePlayer` dựa vào lỗi `SQLITE_CONSTRAINT_UNIQUE` để xử lý tranh chấp.
- **Cache `CatalogRepository` chỉ nạp một lần**: `initialize()` trả sớm nếu `this.initialized` đã là `true`; nạp lại danh mục nóng mà không đặt lại trạng thái khởi tạo sẽ giữ dữ liệu cũ trong `Map`.

---

## 6. Quy tắc cập nhật zone và bảng kiểm duyệt PR

### Quy tắc cập nhật bắt buộc

- Mọi chỉnh sửa làm thay đổi gói tin trong `ws_protocol.d.ts`, thêm hoặc sửa cột bảng SQLite, đổi luồng mở khóa vault, đổi khóa cấu hình trong `CONFIG`, hoặc thêm phương thức giao dịch mới trên `CatalogRepository` và `SessionRepository` phải được cập nhật ngay vào [zone-A-contracts-and-data.md](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/zone/zone-A-contracts-and-data.md) trong cùng phiên lập trình, không trì hoãn sang bước review PR.

### Bảng kiểm duyệt PR cho Zone A

1. Thay đổi trong `shared/contracts/ws_protocol.d.ts` có giữ tương thích ngược hoặc đã cập nhật đồng bộ cả máy chủ và máy khách ở Zone B, C, G chưa?
2. Có bất kỳ import nào từ Zone A trỏ ngược vào Zone B–H vi phạm ma trận phụ thuộc không?
3. Các thao tác `scrypt` trên đường dẫn HTTP hoặc WebSocket trực tuyến có dùng phiên bản bất đồng bộ (`unlockCatalogDatabaseAsync`, `hashPinAsync`, `verifyPinAsync`) để tránh khóa Event Loop không?
4. Thay đổi lược đồ trong `database.ts` hoặc script seed có khớp hoàn toàn với các interface trong `schema.ts` và prepared statement trong `session_repository.ts` không?
5. Thao tác ghi nhiều bảng vận hành có được bọc trong `db.transaction` và dùng tham số hóa truy vấn SQL thay vì nối chuỗi không?
6. Tài liệu [zone-A-contracts-and-data.md](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/zone/zone-A-contracts-and-data.md) đã được cập nhật khớp 100% với mã nguồn mới ngay trong phiên code chưa?

### Lệnh kiểm tra sau chỉnh sửa

```bash
npx tsc --noEmit -p tsconfig.json
npm run client:build
npm test
```
