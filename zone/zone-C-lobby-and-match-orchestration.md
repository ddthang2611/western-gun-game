# Zone C: Phòng chờ và điều phối vòng đời trận đấu

Phân vùng này sở hữu tầng điều phối phiên phòng chờ, vòng đời trận đấu, hàng đợi xử lý gói tin tuần tự, đồng hồ quá giờ, lưu trữ ảnh chụp trạng thái, định dạng nhật ký chiến đấu và chiếu trạng thái bàn chơi theo từng người chơi.

---

## 1. Thiết kế hiện hành và phạm vi sở hữu

Zone C hoạt động như lớp điều phối có trạng thái giữa lớp giao vận WebSocket (`Zone B`), lõi mô phỏng (`Zone D`), hệ thống bot (`Zone F`) và tầng lưu trữ SQLite (`Zone A`). Hai thực thể đơn lệ trung tâm là `LobbyManager` và `GameSessionManager`, tách biệt rõ trách nhiệm quản trị phòng chờ với vòng đời phiên trận đấu.

| Tệp mã nguồn | Thành phần chính | Trách nhiệm cốt lõi |
| --- | --- | --- |
| [lobby_handler.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/lobby_handler.ts) | `LobbyManager` | Triển khai `RoomTransport`, quản lý hàng đợi thông điệp tuần tự trên từng socket, áp dụng `SocketRateLimiter(30, 2000, 20)`, điều tuyến lệnh phòng chờ và lệnh trận đấu, xử lý ngắt kết nối có trễ 1000 ms. |
| [lobby_room_service.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/lobby_room_service.ts) | `LobbyRoomService`, `LobbyCommandError`, `clampTargetPlayers` | Quản lý mô hình phòng đơn `western_main_room`, ghế người chơi và 7 bot `BOT_ROSTER`, kiểm tra bản mở rộng, xử lý đuổi người chơi, chuyển trạng thái `waiting`/`in_game`, lưu và khôi phục trạng thái phòng. |
| [game_handler.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/game_handler.ts) | `GameSessionManager` | Quản lý `engines`, `combatLogs`, `matchEventSeqs`, `matchIds`, `botRunners` theo `roomId`; khởi tạo và khôi phục phiên `GameEngine`; điều phối lệnh người chơi và bot; quản lý tạm dừng khi có người mất kết nối; phát sóng sự kiện và `TABLE_STATE`. |
| [character_shoe_service.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/character_shoe_service.ts) | `CharacterShoeService` | Quản lý hộp chia nhân vật không lặp theo phòng (`roomCharacterShoes`) và lịch sử nhân vật gần đây theo người chơi (`recentPlayerCharacters`) khi bắt đầu trận mới. |
| [match_timer_coordinator.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/match_timer_coordinator.ts) | `MatchTimerCoordinator`, `TurnTimerSnapshot` | Điều phối hai bộ hẹn giờ độc lập trên mỗi phòng: đồng hồ kết thúc sàn bài (`arenaTimers`) và đồng hồ quá giờ không thao tác (`inactivityTimers`, `inactivityDeadlines`). |
| [inactivity_timeout_service.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/inactivity_timeout_service.ts) | `InactivityTimeoutService` | Tự động giải quyết trạng thái chờ khi quá giờ bằng cách phát sinh `PlayerCommand` an toàn qua `engine.handleCommand` theo thứ tự ưu tiên trạng thái. |
| [match_persistence_service.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/match_persistence_service.ts) | `MatchPersistenceService`, `LoadedCatalogBundle` | Nạp danh mục thẻ, nhân vật, sự kiện từ `CatalogRepository`; chuẩn hóa đường dẫn tài nguyên; ghi giao dịch nguyên tử `match_events` và `game_states`; nạp lại và áp dụng che thông tin cho sự kiện gần nhất. |
| [table_state_presenter.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/table_state_presenter.ts) | `buildTableState`, `mapClientCard`, `mapClientEquipments`, `TableStatePayload` | Biến đổi `FilteredWorldSnapshot` thành gói `TABLE_STATE` riêng cho từng người chơi, gắn khoảng cách, tầm bắn, bộ đếm phe, năng lực kỹ năng, danh mục luật thẻ và đồng hồ lượt. |
| [combat_log_formatter.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/combat_log_formatter.ts) | `FORMATTER_PIPELINE`, `registerLogFormatter`, `formatEventToLog`, `getLogsForPlayer`, `getStructuredLogsForPlayer` | Chạy đường ống định dạng `DomainEvent` thành `StoredLogEntry` và lọc phiên bản công khai hoặc riêng tư theo `visibleTo` cho từng người chơi. |
| [log_formatters/*](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/log_formatters/log_formatter_types.ts) | `log_formatter_types.ts`, `turn_event_log_formatter.ts`, `combat_damage_log_formatter.ts`, `card_skill_log_formatter.ts` | Cung cấp ngữ cảnh `createLogFormatContext` (`pub`/`scoped`, `nextLogId`, `cardSummary`) và ba bộ định dạng theo nhóm sự kiện lượt, chiến đấu và thẻ kỹ năng. |

---

## 2. Luồng code chạy thực tế (Runtime Flow)

```mermaid
flowchart LR
    WS["WebSocket tu Zone B"] --> Q["LobbyManager.handleConnection - messageQueue"]
    Q --> HM["LobbyManager.handleMessage"]
    HM -->|"Lenh phong cho"| LRS["LobbyRoomService"]
    LRS --> DB1["SessionRepository.saveRoomState"]
    HM -->|"START_GAME"| SG["GameSessionManager.startGame"]
    SG --> MPS1["MatchPersistenceService.initializeMatchPersistence"]
    SG --> CS["CharacterShoeService"]
    SG --> GE["GameEngine - Zone D"]
    HM -->|"Lenh tran dau"| HPC["GameSessionManager.handlePlayerCommand"]
    HPC -->|"commandId va expectedStateSeq"| GE
    BR["BotRunner - Zone F"] -->|"handleBotCommand"| GE
    MTC["MatchTimerCoordinator"] -->|"Het han inactivity"| ITS["InactivityTimeoutService.executeFallbackStep"]
    ITS --> GE
    MTC -->|"Het han settleUntil"| GE
    GE -->|"events va stateSeq"| MPS2["MatchPersistenceService.persistEventsAndState"]
    MPS2 --> EDE["GameSessionManager.emitDomainEvents"]
    EDE --> CLF["combat_log_formatter va log_formatters"]
    EDE -->|"GAME_EVENT va COMBAT_LOG_UPDATE"| WSOut["RoomTransport"]
    EDE --> BGS["GameSessionManager.broadcastGameSnapshot"]
    BGS -->|"sync timers va BotRunner"| MTC
    BGS -->|"emitPlayerSnapshot"| TSP["buildTableState"]
    TSP -->|"TABLE_STATE"| WSOut
```

### Luồng 1: Hàng đợi lệnh tuần tự và điều tuyến phòng chờ

1. [server/index.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/index.ts#L261-L270) tiếp nhận kết nối WebSocket và gọi `LobbyManager.handleConnection(ws, ip, cookieToken)`.
2. [lobby_handler.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/lobby_handler.ts#L52-L123) đăng ký socket vào `SocketConnectionRegistry`, tự động khôi phục phiên qua `LobbyAuthService.recoverCookieSession` nếu có cookie, và gắn chuỗi promise `messageQueue` trên từng socket.
3. Mọi gói tin trong `ws.on("message")` được nối tuần tự vào `messageQueue`: phân tích JSON, kiểm tra định dạng qua `isValidClientMessage`, kiểm tra giới hạn tốc độ `wsRateLimiter.allow(ws, parsed.type)` rồi chờ `handleMessage(...)` hoàn tất trước khi xử lý gói kế tiếp. Ngoại lệ từ `LobbyCommandError` giữ nguyên `code` khi trả gói `ERROR`.
4. [lobby_handler.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/lobby_handler.ts#L125-L345) gọi các nghiệp vụ trên `LobbyRoomService` (`createRoom`, `joinRoom`, `leaveRoom`, `setReady`, `updateSettings`, `addBot`, `removeBot`, `fillBots`, `kickPlayer`, `resetMatchToWaiting`, `resetRoomToEmptyState`), lưu xuống `room_states` qua `persistLobbyState` và phát sóng `LOBBY_STATE`.
5. Khi mất kết nối, `LobbyManager.handleDisconnect` ([lobby_handler.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/lobby_handler.ts#L434-L463)) gỡ socket khỏi `SocketConnectionRegistry`; nếu người chơi vẫn còn socket mở trên thiết bị khác thì giữ trực tuyến, ngược lại hẹn bộ trễ 1000 ms để cập nhật DB ngoại tuyến, gọi `room.markPlayerOffline`, phát `LOBBY_STATE` và gọi `broadcastGameSnapshot` nhằm kích hoạt trạng thái tạm dừng trận đấu nếu cần.

### Luồng 2: Khởi tạo trận đấu và hộp nhân vật

1. Khi chủ phòng gửi `START_GAME`, `LobbyManager.handleMessage` ([lobby_handler.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/lobby_handler.ts#L268-L288)) gọi `LobbyRoomService.prepareStartGame(playerId)` để kiểm tra quyền chủ phòng, trạng thái sẵn sàng của toàn bộ người chơi trực tuyến, chuẩn hóa danh sách bản mở rộng, tự điền bot nếu bật `autoFillBots` và đảm bảo tối thiểu `minPlayers`.
2. `GameSessionManager.startGame` ([game_handler.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/game_handler.ts#L348-L460)) nạp danh mục qua `MatchPersistenceService.loadCatalogData`, gọi `CharacterShoeService.prepareDeal` để lọc nhân vật theo bản mở rộng và lấy tập `remainingIds` cùng `recentByPlayer`.
3. Hàm khởi tạo `new GameEngine(...)` với `enableArenaPacing: true` và chạy `engine.startMatch(...)`. Sau khi chia xong ứng viên nhân vật, `CharacterShoeService.commitDeal` loại các nhân vật vừa chia khỏi hộp phòng và cập nhật lịch sử gần đây.
4. `MatchPersistenceService.initializeMatchPersistence` ([match_persistence_service.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/match_persistence_service.ts#L175-L195)) xóa dữ liệu trận cũ, ghi các sự kiện khởi tạo với `seq` tăng từ 1 và lưu ảnh chụp khởi đầu trong cùng một giao dịch SQLite.
5. `GameSessionManager` lưu `engine`, khởi tạo `BotRunner` nếu có bot, đặt `combatLogs` mở đầu, gọi `emitDomainEvents` và `broadcastGameSnapshot`. Cuối cùng `LobbyManager` gọi `room.markInGame()` và `broadcastLobbyState()`.

### Luồng 3: Xử lý lệnh trận đấu, `commandId`, `expectedStateSeq` và `stateSeq`

1. `LobbyManager.handleMessage` ([lobby_handler.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/lobby_handler.ts#L347-L388)) tiếp nhận `GAME_COMMAND` hoặc 10 mã hành động trực tiếp (`SELECT_CHARACTERS`, `RESOLVE_TURN_START`, `RESOLVE_PHASE_1`, `PLAY_CARD`, `ACTIVATE_GREEN_CARD`, `DISCARD_CARD`, `RESOLVE_REACTION`, `END_TURN`, `USE_ACTIVE_SKILL`, `SELECT_STOLEN_CARD`), luôn ghi đè `playerId` từ phiên socket đã xác thực rồi chuyển sang `GameSessionManager.handlePlayerCommand`.
2. `GameSessionManager.handlePlayerCommand` ([game_handler.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/game_handler.ts#L463-L563)) chặn sớm nếu không có phiên hoặc `isMatchPaused` đúng, làm phẳng `nestedPayload` và `rawCmd` để trích xuất `commandId`, `expectedStateSeq`, `greenCardId` và gọi `engine.handleCommand(normalizedCommand)`. Mã nguồn không dùng trường tên `cmdSeq`; cơ chế chống lặp và đồng bộ thứ tự thực tế dùng `commandId` kết hợp `expectedStateSeq` đối chiếu với `stateSeq` của `GameEngine`, còn `matchEventSeqs` đánh số tuần tự `seq` cho bảng `match_events`.
3. Trong `GameEngine.handleCommand` ([game_engine.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/game_engine.ts#L238-L315)), khóa `${playerId}:${commandId}` chống thực thi trùng (`deduplicated: true`); với mọi lệnh trừ `SELECT_CHARACTERS`, sai lệch `expectedStateSeq !== state.stateSeq` sẽ bị từ chối; khi thành công `state.stateSeq` tăng thêm 1.
4. Nếu lệnh thất bại, `handlePlayerCommand` gửi `ERROR` và tự động gọi `sendPlayerSnapshot` khi `expectedStateSeq !== engine.getState().stateSeq` để kéo máy khách về trạng thái đúng.
5. Nếu lệnh thành công, hàm xóa `inactivityTimer`, gửi `GAME_ACTION_SUCCESS` kèm `stateSeq`. Trường hợp `result.deduplicated` chỉ gửi lại `sendPlayerSnapshot` cho người gọi rồi dừng; trường hợp bình thường gọi tuần tự `persistEventsAndState` -> `emitDomainEvents` -> `broadcastGameSnapshot`.
6. Lệnh từ bot đi qua `GameSessionManager.handleBotCommand` ([game_handler.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/game_handler.ts#L103-L129)), gán `commandId` bằng `crypto.randomUUID()` nếu thiếu và chạy chung đường ống `engine.handleCommand` -> `persistEventsAndState` -> `emitDomainEvents` -> `broadcastGameSnapshot`.

### Luồng 4: Bộ hẹn giờ quá giờ, sàn bài và phát sóng trạng thái

1. Mỗi lần gọi `broadcastGameSnapshot` ([game_handler.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/game_handler.ts#L614-L625)), `GameSessionManager` đồng bộ lần lượt `syncArenaTimer`, `refreshInactivityTimer` và `syncBotRunner`, sau đó lặp qua mọi `playerId` để chạy `emitPlayerSnapshot`.
2. `MatchTimerCoordinator.syncArenaTimer` ([match_timer_coordinator.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/match_timer_coordinator.ts#L51-L73)) đặt bộ hẹn theo `chain.settleUntil - Date.now()` khi `arenaChain.status === "SETTLING"`; khi hết giờ gọi `engine.completeArenaSettling()`, lưu sự kiện và phát sóng lại.
3. `MatchTimerCoordinator.refreshInactivityTimer` ([match_timer_coordinator.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/match_timer_coordinator.ts#L76-L117)) tính thời hạn 60 giây cho `CHARACTER_SELECT`, 20 giây nếu toàn bộ tác nhân đang chờ là bot, hoặc 180 giây cho người chơi, cộng thêm `stepLockMs` nếu sàn bài đang khóa bước. Khi hết hạn, `handleInactivityTimeout` gọi `InactivityTimeoutService.executeFallbackStep(engine)` ([inactivity_timeout_service.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/inactivity_timeout_service.ts#L9-L239)) để xử lý an toàn một bước chờ, rồi lưu và phát sóng lại.
4. `emitDomainEvents` ([game_handler.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/game_handler.ts#L628-L681)) cho `BotRunner.observeEvents` quan sát trước, định dạng từng sự kiện qua `formatEventToLog` và đẩy lên đầu mảng `combatLogs` tối đa 100 mục, gửi `GAME_EVENT` đã lọc qua `engine.filterEventForPlayer` nếu có `visibleTo` cho các người chơi thật, gửi `GAME_OVER` khi kết thúc trận, rồi gửi `COMBAT_LOG_UPDATE` riêng cho từng người chơi.
5. `emitPlayerSnapshot` ([game_handler.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/game_handler.ts#L566-L596)) bỏ qua bot và người ngoài trận, lấy `engine.getFilteredSnapshot(playerId)`, lọc nhật ký theo người chơi, dựng `TableStatePayload` qua `buildTableState` ([table_state_presenter.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/table_state_presenter.ts#L82-L377)) và gửi `TABLE_STATE`.

### Luồng 5: Khôi phục phòng và ảnh chụp trận đấu sau khởi động lại

1. Ngay khi cơ sở dữ liệu danh mục được mở khóa từ [server/index.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/index.ts#L59) hoặc endpoint `/api/unlock` tại [catalog_routes.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/api/catalog_routes.ts#L46), hệ thống gọi `LobbyManager.restoreFromPersistence()`.
2. `LobbyRoomService.restoreFromPersistence` ([lobby_room_service.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/lobby_room_service.ts#L586-L679)) đọc `room_states`, phục hồi danh sách ghế và cài đặt; nếu `row.status === "in_game"` thì gọi `GameSessionManager.restoreSessionFromDb(roomId, transport)`. Nếu khôi phục phiên thất bại, phòng tự hạ về trạng thái `waiting` và ghi đè DB.
3. `GameSessionManager.restoreSessionFromDb` ([game_handler.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/game_handler.ts#L242-L311)) nạp `SerializedEngineState` từ `SessionRepository.getGameState` và danh mục từ `MatchPersistenceService.loadCatalogData`, dựng lại `GameEngine.restoreState`, nạp tối đa 100 `match_events` mới nhất, chạy `MatchPersistenceService.hydrateRestoredEvents` để dựng `combatLogs`, khôi phục `matchEventSeqs` và áp dụng lại `visibleTo`/`maskedPayload` cho các sự kiện nhạy cảm, nạp ngược theo chiều thời gian cho `BotRunner.observeEvents`, rồi đồng bộ lại các bộ hẹn giờ.

---

## 3. Lộ trình đọc mã nguồn nhanh (Read-First Path)

1. [lobby_handler.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/lobby_handler.ts#L52-L409): Đọc `handleConnection` và `handleMessage` để nắm hàng đợi `messageQueue`, bộ giới hạn tốc độ, toàn bộ thông điệp WebSocket mà Zone C tiếp nhận và điểm nối sang `LobbyRoomService` cùng `GameSessionManager`.
2. [lobby_room_service.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/lobby_room_service.ts#L188-L679): Đọc `createRoom`, `updateSettings`, `prepareStartGame`, `resetMatchToWaiting` và `restoreFromPersistence` để nắm máy trạng thái phòng chờ và cơ chế lưu `room_states`.
3. [game_handler.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/game_handler.ts#L242-L681): Đọc `restoreSessionFromDb`, `startGame`, `handlePlayerCommand`, `broadcastGameSnapshot` và `emitDomainEvents` để nắm trọn vòng đời trận đấu và quy trình ghi/phát sóng.
4. [match_timer_coordinator.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/match_timer_coordinator.ts#L51-L209) và [inactivity_timeout_service.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/inactivity_timeout_service.ts#L9-L239): Đọc cơ chế định cỡ thời gian chờ, khóa bước sàn bài và chuỗi dự phòng quá giờ.
5. [table_state_presenter.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/table_state_presenter.ts#L82-L377) cùng [combat_log_formatter.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/combat_log_formatter.ts#L20-L97): Đọc hợp đồng dữ liệu đầu ra `TABLE_STATE` và cơ chế lọc nhật ký theo `visibleTo`.

---

## 4. Hợp đồng vào/ra và ranh giới phụ thuộc

### Giao tiếp theo hệ 8 phân vùng (`Zone A–H`)

| Chiều | Phân vùng liên quan | Hợp đồng cụ thể đã kiểm chứng trong mã nguồn |
| --- | --- | --- |
| Đầu vào vào Zone C | **Zone B** (`server/index.ts`, `auth_routes.ts`, `catalog_routes.ts`, `lobby_auth_service.ts`) | Gọi `LobbyManager.handleConnection`, `disconnectPlayerSockets`, `restoreFromPersistence`, `broadcastMessage`; `LobbyAuthService.syncAuthenticatedSocket` gọi `LobbyRoomService` và `GameSessionManager.broadcastGameSnapshot`/`sendPlayerSnapshot`. |
| Đầu vào vào Zone C | **Zone F** (`server/ws/bot_runner.ts`) | Gọi ngược callback `handleBotCommand(roomId, botId, command, transport)` được `GameSessionManager.syncBotRunner` truyền vào. |
| Đầu ra từ Zone C | **Zone A** (`shared/contracts/ws_protocol.d.ts`, `server/db/*`) | Dùng kiểu giao thức qua `server/ws/protocol.ts`; đọc danh mục qua `CatalogRepository`, đọc/ghi phòng, trận và sự kiện qua `SessionRepository` và giao dịch `getRuntimeDatabase().transaction(...)`; kiểm tra `isDatabaseUnlocked()`. |
| Đầu ra từ Zone C | **Zone B** (`socket_registry.ts`, `room_transport.ts`, `lobby_auth_service.ts`, `ws_utils.ts`) | `LobbyManager` triển khai `RoomTransport`, ủy quyền quản lý socket cho `SocketConnectionRegistry`, xác thực WS cho `LobbyAuthService`, kiểm tra khung tin và giới hạn tốc độ cho `ws_utils`. |
| Đầu ra từ Zone C | **Zone D** (`server/engine/game_engine.ts`, `types/*`, `board/distance_calculator.ts`, `deck/setup_dealer.ts`, `state/fog_of_war.ts`, `utils/inventory.ts`) | Khởi tạo/khôi phục `GameEngine`, gọi `startMatch`, `handleCommand`, `completeArenaSettling`, `getFilteredSnapshot`, `filterEventForPlayer`, `serializeState`, `DistanceCalculator`, `SetupDealer.filterByExpansions`, `pickFirstTargetCard`, `getAllEquippedCards`. |
| Đầu ra từ Zone C | **Zone F** (`server/ws/bot_runner.ts`) | `GameSessionManager` quản lý vòng đời `BotRunner` theo phòng, gọi `scheduleNextStep`, `observeEvents`, `isBot`, `hasBots`, `isScheduled`, `stop`. |
| Ngoại lệ phụ thuộc hiện hữu | **Zone E** (`expansion_config.ts`, `expansion_manifest.ts`, `card_registry.ts`, `skill_registry.ts`, `skill_hooks.ts`, `interact_manager.ts`, `event_rule_types.ts`) | Theo ma trận tại [README.md](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/zone/README.md#L60), Zone C không được phụ thuộc trực tiếp vào luật nội bộ của Zone E. Hiện mã nguồn đang gọi trực tiếp một tập hẹp gồm `getExpansionCatalog`, `ExpansionManifestRegistry`, `CardRegistry.exportClientRulesCatalog`, `SkillRegistry.getActiveDefinitions`, `SkillHooks` và `InteractManager.pruneStaleReactions`. Các điểm này chỉ được giữ ở mức đọc hợp đồng công khai hoặc chuyển qua mặt tiền của Zone D khi tái cấu trúc; tuyệt đối không mở rộng thêm phụ thuộc ghi trạng thái sang Zone E. |
| Cấm phụ thuộc | **Zone G, Zone H** | Tuyệt đối không import mã nguồn máy khách vào Zone C. |

### Hợp đồng gói tin WebSocket do Zone C quản trị

- **Nhận từ máy khách**: `AUTH_JOIN`, `RESTORE_SESSION`, `CREATE_ROOM`, `JOIN_ROOM`, `LEAVE_ROOM`, `SET_READY`, `UPDATE_SETTINGS`, `ADD_BOT`, `REMOVE_BOT`, `FILL_BOTS`, `KICK_PLAYER`, `START_GAME`, `RESET_LOBBY`, `RESET_ROOM`, `RETURN_TO_LOBBY`, `DELETE_MATCH`, `ABORT_MATCH`, `DELETE_ROOM`, `CLOSE_ROOM`, `SYNC_LOBBY`, `PING`, `GAME_COMMAND` và 10 loại lệnh hành động trực tiếp.
- **Phát ra cho máy khách**: `LOBBY_STATE`, `TABLE_STATE`, `GAME_EVENT`, `COMBAT_LOG_UPDATE`, `GAME_ACTION_SUCCESS`, `GAME_OVER`, `ERROR`, `AUTH_REQUIRED`, `PONG`, `DATABASE_UNLOCKED` (qua `broadcastMessage`).

---

## 5. Bất biến bắt buộc và các điểm dễ phát sinh lỗi

### Bất biến bắt buộc

1. **Định danh người chơi có thẩm quyền**: Mọi lệnh phòng chờ và lệnh trận đấu trong `LobbyManager.handleMessage` bắt buộc lấy `playerId` từ `SocketConnectionRegistry.resolvePlayerId(ws, currentToken)` và ghi đè lên payload trước khi gọi `GameSessionManager.handlePlayerCommand`.
2. **Đường thực thi duy nhất qua `GameEngine.handleCommand`**: Cả người chơi thật (`handlePlayerCommand`), bot (`handleBotCommand`) và cơ chế tự xử lý quá giờ (`InactivityTimeoutService.executeFallbackStep`) đều phải đi qua `engine.handleCommand` để giữ đồng bộ `stateSeq`, chống lặp `commandId` và luật sàn bài.
3. **Cách ly Fog-of-War khi phát sóng**: `emitPlayerSnapshot` chỉ gửi `TABLE_STATE` cho người chơi thật có mặt trong `engine.getState().players` dựa trên `engine.getFilteredSnapshot(playerId)`. `emitDomainEvents` bắt buộc gọi `engine.filterEventForPlayer(ev, pId)` khi `ev.visibleTo` khác rỗng và lọc nhật ký qua `getLogsForPlayer`/`getStructuredLogsForPlayer`.
4. **Tính nguyên tử khi lưu trận đấu**: `MatchPersistenceService.initializeMatchPersistence` và `persistEventsAndState` phải ghi toàn bộ lô `match_events` cùng `game_states` trong cùng một giao dịch SQLite để tránh lệch `seq` và ảnh chụp khi tiến trình dừng đột ngột.
5. **Tạm dừng toàn diện khi có người sống mất kết nối**: Khi `isMatchPaused` đúng (có ít nhất một người chơi chưa chết hoặc đang ở trạng thái ma ngoại tuyến), phải đồng thời chặn `handlePlayerCommand`, chặn `handleBotCommand`, dừng `BotRunner`, không đặt `inactivityTimer` và không giải phóng `arenaTimer` khi trận chưa kết thúc.
6. **Dọn sạch tài nguyên phòng khi kết thúc phiên**: `GameSessionManager.endSession` bắt buộc dọn đủ `inactivityTimer`, `arenaTimer`, `BotRunner`, các `Map` trong bộ nhớ và gọi `SessionRepository.deleteMatchData(roomId)`; riêng `clearRoomCharacterShoe` chỉ gọi khi tạo/xóa phòng hoặc đổi bản mở rộng để giữ tính không lặp nhân vật giữa các ván liên tiếp trong cùng phòng.

### Các điểm dễ phát sinh lỗi

- **Rò rỉ ngữ cảnh khi bỏ qua `messageQueue`**: Nếu thêm listener `ws.on("message")` hoặc xử lý bất đồng bộ ngoài chuỗi `messageQueue` trong `LobbyManager.handleConnection`, biến `currentToken` và trạng thái phòng có thể bị tranh chấp.
- **Lệch đồng bộ `expectedStateSeq` ở máy khách**: Mọi đường thoát thất bại có sai khác `expectedStateSeq` hoặc `result.deduplicated` đều phải gọi `sendPlayerSnapshot`, nếu bỏ sót máy khách sẽ kẹt ở `stateSeq` cũ.
- **Mất phạm vi che thông tin khi khôi phục nhật ký từ DB**: `match_events` lưu payload gốc trong SQLite; khi bổ sung loại sự kiện riêng tư mới trong Zone D/E mà quên cập nhật nhánh che thông tin trong `MatchPersistenceService.hydrateRestoredEvents` ([match_persistence_service.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/match_persistence_service.ts#L135-L156)) và bộ định dạng `scoped(...)` trong `server/ws/log_formatters/*`, thông tin bài ẩn có thể rò rỉ sau khi khởi động lại máy chủ.
- **Xử lý `InactivityTimeoutService` lệch thứ tự ưu tiên hoặc thiếu nhánh chờ mới**: Khi Zone D/E bổ sung loại trạng thái chờ mới vào `activeChain`, `pendingReactions`, `pendingTurnStartChoice` hoặc `pendingPhase1Choice` mà không đồng bộ `MatchTimerCoordinator.getExpectedActorIds` và `InactivityTimeoutService.executeFallbackStep`, trận đấu có thể treo vô hạn hoặc chọn sai thời hạn 20 giây so với 180 giây.
- **Đọc trực tiếp `simState` trong `buildTableState`**: `table_state_presenter.ts` dùng `simState` cho `DistanceCalculator`, `roleCounts` và `myCapabilities`; tuyệt đối không mở rộng việc đọc `simState` sang bài trên tay hoặc vai trò ẩn của người chơi khác.
- **Chưa giải phóng `forcedPlayCardId` khi hết giờ**: Trong `InactivityTimeoutService.executeFallbackStep` ([inactivity_timeout_service.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/inactivity_timeout_service.ts#L218-L220)), nhánh tự kết thúc lượt phải xóa `forcedPlayCardId` trực tiếp trước khi gọi `END_TURN` để tránh kẹt luật bắt buộc đánh bài.

---

## 6. Quy tắc cập nhật zone và bảng kiểm duyệt PR

### Quy tắc cập nhật đồng bộ

- Mọi thay đổi trong phiên lập trình chạm tới danh sách tệp Zone C, luồng `messageQueue`, danh sách thông điệp WebSocket, quy tắc phòng chờ, vòng đời `GameSessionManager`, chính sách `MatchTimerCoordinator`/`InactivityTimeoutService`, cấu trúc `TableStatePayload`, đường ống `combat_log_formatter` hoặc giao dịch `MatchPersistenceService` bắt buộc phải cập nhật đồng bộ tệp này ngay trong cùng phiên code trước khi hoàn tất tác vụ.
- Không để dồn việc cập nhật tài liệu sang giai đoạn review PR; bất kỳ khác biệt nào giữa mã nguồn thực thi và mô tả trong tệp này đều là lỗi `[Blocker]` theo [PR_REVIEW_PLAYBOOK.md](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/zone/PR_REVIEW_PLAYBOOK.md#L31).

### Bảng 6 câu hỏi kiểm duyệt PR

1. PR có giữ nguyên thẩm quyền định danh `playerId` từ `SocketConnectionRegistry` và chạy toàn bộ thông điệp qua hàng đợi tuần tự `messageQueue` trên từng socket không?
2. Mọi đường dẫn thay đổi trạng thái trận đấu (người chơi, bot, quá giờ, kết thúc sàn bài) có đi qua `GameEngine.handleCommand` hoặc `completeArenaSettling`, giữ đúng quy trình `persistEventsAndState` -> `emitDomainEvents` -> `broadcastGameSnapshot` không?
3. Lệnh bị từ chối do lệch `expectedStateSeq` hoặc `result.deduplicated` có gửi lại `sendPlayerSnapshot` và không ghi trùng `match_events` không?
4. Thay đổi ở `buildTableState`, `emitDomainEvents`, `log_formatters/*` hoặc `MatchPersistenceService.hydrateRestoredEvents` có nguy cơ làm lộ vai trò ẩn, bài trên tay hay sự kiện giới hạn `visibleTo` cho người không có quyền không?
5. Khi thêm trạng thái chờ mới hoặc sửa cơ chế tạm dừng, `isMatchPaused`, `MatchTimerCoordinator` (`syncArenaTimer`, `refreshInactivityTimer`, `getExpectedActorIds`) và `InactivityTimeoutService.executeFallbackStep` đã đồng bộ đầy đủ và gọi `clearAllTimers`/`clearBotRunner` khi `endSession` chưa?
6. Tài liệu [zone-C-lobby-and-match-orchestration.md](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/zone/zone-C-lobby-and-match-orchestration.md) đã được cập nhật khớp 100% với luồng chạy mới và không mở rộng thêm phụ thuộc ghi trạng thái trực tiếp sang Zone E, Zone G hoặc Zone H chưa?

### Lệnh kiểm tra khuyến nghị

```bash
npx tsc --noEmit -p tsconfig.json
npm test
npx tsx scripts/sandbox_game_connection_test.ts
npx tsx scripts/sandbox_security_penetration_test.ts
```
