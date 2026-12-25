# Zone G: Lõi máy khách dùng chung và Shared UI

Tài liệu này mô tả thiết kế hiện hành, luồng thực thi thực tế, hợp đồng vào/ra, bất biến kiến trúc và tiêu chí duyệt PR cho phân vùng `Zone G` của `western-gun-game`.

---

## 1. Thiết kế hiện hành và phạm vi sở hữu

`Zone G` chịu trách nhiệm toàn bộ tầng lõi phi giao diện nền tảng của ứng dụng máy khách và bộ thành phần UI nguyên tử dùng chung cho cả hai hệ giao diện `@desktop` và `@mobile` thuộc `Zone H`.

Kiến trúc phân lớp nội bộ gồm 3 nhóm tệp:

1. **Điểm vào và vỏ khởi chạy ứng dụng**:
   - [main.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/main.tsx): gắn `App` vào `#root` trong `StrictMode`.
   - [App.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/App.tsx): dựng cây Provider cố định `I18nProvider -> GameSocketProvider -> PlatformProvider -> SessionHostProvider`, kích hoạt `useVisualViewport` và tải lười `DesktopApp` hoặc `MobileApp` theo kết quả phân loại nền tảng và cờ biên dịch `__FORCE_PLATFORM__`.
   - [App.scss](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/App.scss), [index.css](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/index.css), [vite-env.d.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/vite-env.d.ts): biến CSS gốc, chiều cao `--app-vh` và khai báo kiểu `__FORCE_PLATFORM__`.

2. **Lõi ứng dụng (`client/src/core/*`)**:
   - `core/domain/*`: [types.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/domain/types.ts), [arenaLayout.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/domain/arenaLayout.ts), [cardTags.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/domain/cardTags.ts), [equipments.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/domain/equipments.ts), [expansions.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/domain/expansions.ts), [formatters.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/domain/formatters.ts) — tái xuất kiểu hợp đồng từ `Zone A` và chứa hàm thuần tính toán bố cục sàn bài, trang bị, danh mục bản mở rộng.
   - `core/i18n/*`: [I18nContext.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/i18n/I18nContext.tsx), [context.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/i18n/context.ts), [useI18n.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/i18n/useI18n.ts), [resolvers.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/i18n/resolvers.ts), [logFormatter.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/i18n/logFormatter.ts), [types.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/i18n/types.ts), [index.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/i18n/index.ts) và hai gói ngôn ngữ `locales/en/*`, `locales/vi/*` (`cards`, `characters`, `errors`, `events`, `logs`, `ui`).
   - `core/network/*`: [wsClient.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/network/wsClient.ts), [useGameSocket.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/network/useGameSocket.tsx), [useAuthSession.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/network/useAuthSession.ts) — quản lý kết nối WebSocket đơn bản thể tự kết nối lại, heartbeat `PING`/`PONG`, hàng đợi gửi khi đang nối và luồng xác thực HTTP + mở khóa Vault.
   - `core/platform/*`: [platformClassifier.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/platform/platformClassifier.ts), [PlatformContext.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/platform/PlatformContext.tsx), [useVisualViewport.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/platform/useVisualViewport.ts) — phân loại nền tảng `desktop` hoặc `mobile`, mật độ hiển thị và đồng bộ `--app-vh`.
   - `core/session/*`: [SessionHostContext.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/session/SessionHostContext.tsx), [useLobbySession.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/session/useLobbySession.ts), [useDocumentScreenTitle.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/session/useDocumentScreenTitle.ts) — giữ phiên đăng nhập, trạng thái phòng chờ và trạng thái bàn chơi sống xuyên suốt khi đổi nền tảng hiển thị.
   - `core/table/*`:
     - `hooks/*`: [useLiveTableSession.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/table/hooks/useLiveTableSession.ts), [useTableController.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/table/hooks/useTableController.ts), [useTableAnimations.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/table/hooks/useTableAnimations.ts), [useTableSelection.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/table/hooks/useTableSelection.ts), [useTableActions.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/table/hooks/useTableActions.ts), [useTableUi.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/table/hooks/useTableUi.ts), [useManagedTimeouts.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/table/hooks/useManagedTimeouts.ts), [useMockTableSimulation.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/table/hooks/useMockTableSimulation.ts).
     - `modals/*`: [types.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/table/modals/types.ts), [useTableModalActions.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/table/modals/useTableModalActions.ts), [useDefenseModal.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/table/modals/useDefenseModal.ts), [useCardPickerModal.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/table/modals/useCardPickerModal.ts), [useCharacterSelectModal.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/table/modals/useCharacterSelectModal.ts), [useTurnPromptModal.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/table/modals/useTurnPromptModal.ts).
     - `types/*` và `utils/*`: [tableSession.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/table/types/tableSession.ts), [tableSelectors.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/table/utils/tableSelectors.ts), [cardRules.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/table/utils/cardRules.ts), [actionHints.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/table/utils/actionHints.ts), [flightAnchors.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/table/utils/flightAnchors.ts), [gameEventChoreography.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/table/utils/gameEventChoreography.ts).

3. **Giao diện dùng chung (`client/src/shared-ui/*`)**:
   - `shared-ui/primitives/*` xuất tập trung qua [index.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/shared-ui/primitives/index.ts): `Badge`, `BulletMeter`, `Button`, `CardFlightLayer`, `CardTooltipContent`, `CardPopoverProvider`/`useCardPopoverRenderer`, `CardView`, `CharacterPortrait`, `CombatLogEntryText`, `EventRevealToast`, `Icons`, `ImageZoomOverlay`, `InFlightChain`, `LanguageSwitcher`, `Panel`, `TargetingArrow`, `renderWithPlayerHighlights`, `VfxLayer`.
   - `shared-ui/tokens/*`: `_variables.scss`, `_mixins.scss`, `_animations.scss`, `_z-index.scss`.

---

## 2. Luồng code chạy thực tế (Runtime Flow)

```mermaid
flowchart LR
    M["main.tsx -> App"] --> P1["I18nProvider"]
    P1 --> P2["GameSocketProvider (wsClient)"]
    P2 --> P3["PlatformProvider (classifyPlatform)"]
    P3 --> P4["SessionHostProvider"]
    P4 --> S["PlatformViewportShell (DesktopApp / MobileApp)"]

    A["useAuthSession"] -->|"GET /api/status, /api/auth/me, POST /api/auth/session"| B["Zone B HTTP"]
    A -->|"handleAuthenticated"| P4
    P4 -->|"reconnectSocket + connectSocket"| WS["wsClient (/ws)"]
    WS <-->|"PING/PONG, SYNC_LOBBY, LOBBY_STATE"| L["useLobbySession"]
    L -->|"status=in_game -> onStartGame"| T["useLiveTableSession"]
    WS <-->|"RESTORE_SESSION, TABLE_STATE, GAME_EVENT, cmd"| T
    T -->|"tableSession + bind callbacks"| C["useTableController"]
    C --> VM["computeTableViewModel"]
    C --> AN["useTableAnimations + dispatchGameEventChoreography"]
    C --> SEL["useTableSelection + useTableActions"]
    C --> MOD["modalGates + useTableModalActions"]
```

Trình tự thực thi chi tiết theo từng chặng `tệp -> hàm`:

1. **Khởi tạo cây Provider và chọn vỏ nền tảng**:
   - [main.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/main.tsx#L6-L10) kết xuất `App` trong [App.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/App.tsx#L52-L64).
   - `I18nProvider` ([I18nContext.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/i18n/I18nContext.tsx#L53-L114)) đọc ngôn ngữ ban đầu theo thứ tự ưu tiên `query ?lang -> localStorage wg_locale -> navigator.language`, đồng bộ `document.documentElement.lang` và cung cấp bộ hàm `t`, `tCard`, `tChar`, `tEvent`, `tRole`, `tError`, `tLog`, `tLogSegments`.
   - `GameSocketProvider` ([useGameSocket.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/network/useGameSocket.tsx#L31-L77)) chỉ đăng ký lắng nghe trạng thái từ `wsClient.subscribeStatus`, không mở socket khi chưa xác thực; khi unmount mới gọi `wsClient.disconnectSocket()`.
   - `PlatformProvider` ([PlatformContext.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/platform/PlatformContext.tsx#L57-L111)) gọi `readPlatformSnapshot -> classifyPlatform` ([platformClassifier.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/platform/platformClassifier.ts#L26-L77)), cập nhật qua `requestAnimationFrame` khi `visualViewport`/`window` đổi kích thước hoặc xoay màn hình, áp dụng vùng trễ 24px quanh mốc 768px cho thiết bị chuột.
   - `SessionHostProvider` ([SessionHostContext.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/session/SessionHostContext.tsx#L57-L235)) đặt màn hình khởi đầu qua `getInitialScreen()` (`"dev-test"` nếu đường dẫn là `/dev-test`, còn lại luôn là `"auth"`), gắn `useLobbySession`, `useLiveTableSession` và `useTableUi` ở tầng trên của `PlatformViewportShell`.
   - `PlatformViewportShell` ([App.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/App.tsx#L19-L50)) chạy `useVisualViewport()` ([useVisualViewport.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/platform/useVisualViewport.ts#L4-L41)) cập nhật `--app-vh`, dọn `window.location.hash` ngoài `/dev-test` và kết xuất lười `DesktopApp` hoặc `MobileApp`.

2. **Xác thực phiên và mở kết nối WebSocket**:
   - Màn hình đăng nhập gọi `useAuthSession` ([useAuthSession.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/network/useAuthSession.ts#L16-L180)): `initAuth` gọi `GET /api/status` để kiểm tra khóa Vault; nếu không khóa thì gọi `GET /api/auth/me` phục hồi phiên. Khi Vault đang khóa, hook vừa polling `/api/status` mỗi 2500ms vừa lắng nghe thông điệp `DATABASE_UNLOCKED` qua `wsClient.subscribe`.
   - Khi người dùng gửi biểu mẫu đăng nhập (`POST /api/auth/session`) hoặc phục hồi phiên thành công, `onAuthenticated` gọi `SessionHostProvider.handleAuthenticated` ([SessionHostContext.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/session/SessionHostContext.tsx#L88-L96)): gọi `reconnectSocket()` để tạo phiên bắt tay WS mới với cookie vừa cấp, đặt `currentUser` và chuyển `currentScreen` sang `"lobby"`.

3. **Vòng đời phòng chờ và tự động vào bàn**:
   - `useLobbySession` ([useLobbySession.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/session/useLobbySession.ts#L68-L136)) gắn vòng đời socket chặt vào `currentUser`: có người dùng và không bị khóa phiên thì gọi `connectSocket()`, khi `isConnected` thì gửi `SYNC_LOBBY`, đồng thời polling `GET /api/status` mỗi 4000ms để lấy `lanUrls`, `tunnelUrl`, `expansionCatalog`.
   - Khi nhận `AUTH_SUCCESS` có `playerId` khác `initialPlayerIdRef.current`, hook khóa tab hiện tại (`isSessionLocked = true`), ngắt socket và gọi `onKicked` để tránh xung đột cookie cùng trình duyệt.
   - Khi nhận `LOBBY_STATE` có `status === "in_game"` và người chơi là thành viên trong phòng, `shouldAutoTransition` kích hoạt `onStartGame -> SessionHostProvider.handleStartGame`, chuyển `currentScreen` sang `"table"`.

4. **Đồng bộ bàn chơi sống và điều phối hành động/hoạt ảnh**:
   - Khi `currentScreen === "table"`, `useLiveTableSession` ([useLiveTableSession.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/table/hooks/useLiveTableSession.ts#L108-L285)) gửi `RESTORE_SESSION` mỗi lần kết nối hoặc kết nối lại; nhận `TABLE_STATE` (hoặc `GAME_STATE` dự phòng trước khi có `TABLE_STATE`), gọi `applyTableSnapshot` để bảo toàn thứ tự lá bài trên tay (`kept + added`), phát hiện trận mới theo `matchId` và kích hoạt các callback đã gắn qua ref (`onHandReconcile`, `onNewHandCards`, `onGameEvent`, `onMatchReset`).
   - Mọi lệnh người chơi gửi ra đều đi qua `sendLiveCommand` ([useLiveTableSession.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/table/hooks/useLiveTableSession.ts#L287-L308)), tự động gắn `commandId` tăng dần theo `cmdSeqRef` và `expectedStateSeq` từ `stateSeqRef`.
   - Màn hình bàn chơi của `Zone H` gọi `useTableController` ([useTableController.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/table/hooks/useTableController.ts#L18-L427)): nối `useTableAnimations` (tính `visibleArenaCards`, `concealedHandCardIds`, `concealedInPlayCardIds`, `isStepAnimating`, `isArenaBlockingActions`), chạy `computeTableViewModel` ([tableSelectors.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/table/utils/tableSelectors.ts#L305-L628)), điều phối `useTableSelection`, `useTableActions`, `dispatchGameEventChoreography` ([gameEventChoreography.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/table/utils/gameEventChoreography.ts#L349-L356)) và tính bộ cổng `modalGates` theo thứ tự ưu tiên chặn lẫn nhau.

---

## 3. Lộ trình đọc mã nguồn nhanh (Read-First Path)

Đọc theo đúng thứ tự 5 tệp dưới đây để nắm trọn kiến trúc `Zone G` trong vài phút:

1. [App.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/App.tsx#L19-L64) — `PlatformViewportShell` và `App`: cây Provider chuẩn và cơ chế tải lười `@desktop` / `@mobile`.
2. [wsClient.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/network/wsClient.ts#L22-L255) — `GameWsClient` (`connectSocket`, `disconnectSocket`, `sendMessage`, `startHeartbeat`, `scheduleReconnect`): cơ chế giao vận WS, hàng đợi tối đa 50 gói khi đang `CONNECTING` và tái kết nối exponential backoff trần 5000ms.
3. [SessionHostContext.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/session/SessionHostContext.tsx#L57-L235) — `SessionHostProvider`: điểm giữ phiên duy nhất nâng trạng thái auth, lobby, live table và `tableUi` lên trên lớp đổi nền tảng.
4. [useLiveTableSession.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/table/hooks/useLiveTableSession.ts#L39-L308) — `applyTableSnapshot`, bộ chuyển mạch WS và `sendLiveCommand`: đồng bộ snapshot, thứ tự bài trên tay và gắn `commandId`/`expectedStateSeq`.
5. [useTableController.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/table/hooks/useTableController.ts#L18-L427) kết hợp [useTableAnimations.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/table/hooks/useTableAnimations.ts#L35-L473): luồng nối giữa dữ liệu phiên, `computeTableViewModel`, hoạt ảnh sàn bài `arenaChain` và thứ tự mở `modalGates`.

---

## 4. Hợp đồng vào/ra và ranh giới phụ thuộc

Đối chiếu với hệ 8 phân vùng trong [README.md](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/zone/README.md):

| Chiều liên kết | Phân vùng đích | Điểm chạm thực tế trong mã nguồn | Ghi chú ranh giới |
| --- | --- | --- | --- |
| **Nhập kiểu hợp đồng** | `Zone A` | [types.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/domain/types.ts#L1-L35) nhập `type` từ `@shared/contracts/ws_protocol` | Chỉ nhập kiểu tĩnh, không nhập runtime của server hay DB |
| **Giao tiếp mạng** | `Zone B` | HTTP `/api/status`, `/api/unlock`, `/api/auth/me`, `/api/auth/session`, `/api/auth/logout` trong `useAuthSession`, `useLobbySession`, `useLiveTableSession`; WS `/ws` trong `wsClient.ts` | Cookie `httpOnly` do trình duyệt tự gửi, không lưu token ở `localStorage`/`sessionStorage` |
| **Cung cấp lõi và UI nguyên tử** | `Zone H` | Xuất qua `@core/*` (`useSessionHost`, `usePlatform`, `useI18n`, `useAuthSession`, `useTableController`, `useTableModalActions`, các modal hook) và `@shared-ui/*` ([primitives/index.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/shared-ui/primitives/index.ts), `tokens/*`) | `Zone H` tiêu thụ `Zone G`; ngoại lệ duy nhất chiều ngược là `App.tsx` lazy-load `@desktop/DesktopApp` và `@mobile/MobileApp` tại gốc khởi chạy |
| **Dữ liệu giả lập cô lập** | `data/mock` | [useMockTableSimulation.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/table/hooks/useMockTableSimulation.ts#L20) nhập `@data/mock/mockGameTable` | Chỉ dùng cho màn hình `/dev-test`, không ảnh hưởng luồng live |
| **Phân vùng cấm phụ thuộc** | `Zone C, D, E, F` và `Zone H` (từ `core/*`, `shared-ui/*`) | Đã kiểm chứng 0 lệnh import từ `server/*`, `@desktop/*`, `@mobile/*` bên trong `client/src/core/*` và `client/src/shared-ui/*` | Bắt buộc giữ sạch tuyệt đối |

Hợp đồng đầu ra quan trọng sang `Zone H`:
- `SessionHostContextValue` ([SessionHostContext.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/session/SessionHostContext.tsx#L23-L40)): `currentScreen`, `currentUser`, `authNotice`, `lobbySession`, `tableSession`, `tableUi` và 4 hàm bind (`bindHandReconcile`, `bindNewHandCards`, `bindGameEvent`, `bindMatchReset`).
- `TableSessionController` và `GameTableViewProps` ([tableSession.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core/table/types/tableSession.ts#L70-L104)): hợp đồng chung giúp bàn chơi live và bàn chơi mock dùng chung một `useTableController`.
- `CardPopoverProvider` ([CardPopoverContext.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/shared-ui/primitives/CardView/CardPopoverContext.tsx#L17-L29)): cho phép mỗi nền tảng ở `Zone H` tiêm cơ chế popover riêng vào `CardView` mà `shared-ui` không cần import ngược từ `Zone H`.
- Hệ lớp `z-index` thống nhất tại [_z-index.scss](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/shared-ui/tokens/_z-index.scss#L1-L9): `$z-flight-layer: 930 < $z-targeting-arrow / $z-event-toast: 940 < $z-vfx-layer: 999 < $z-modal-overlay: 99999 < $z-popover: 100000 < $z-image-zoom: 100100 < $z-rotate-guard: 100200`.

---

## 5. Bất biến bắt buộc và các điểm dễ phát sinh lỗi

### Bất biến bắt buộc
1. **Thứ tự cây Provider bất biến**: `I18nProvider -> GameSocketProvider -> PlatformProvider -> SessionHostProvider` trong [App.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/App.tsx#L54-L62). Đưa `SessionHostProvider` xuống dưới `PlatformViewportShell` sẽ làm mất toàn bộ phiên, đóng socket và mất trạng thái bàn chơi mỗi khi xoay màn hình hoặc đổi ngưỡng `desktop`/`mobile`.
2. **Không tự mở WebSocket trước khi xác thực**: `GameSocketProvider` không gọi `connectSocket()` lúc mount; chỉ `SessionHostProvider.handleAuthenticated` (`reconnectSocket`) và `useLobbySession` khi có `currentUser` mới được mở kết nối `/ws`.
3. **Bảo toàn luồng điều hướng khởi đầu**: `getInitialScreen()` luôn trả `"auth"` (chỉ cho `"dev-test"` khi đường dẫn chính xác là `/dev-test`). Không hardcode bypass sang `"lobby"` hay `"table"`.
4. **Mọi lệnh live phải đi qua `sendLiveCommand`**: bảo đảm có `commandId` duy nhất và `expectedStateSeq` mới nhất để `Zone C` chống gửi trùng và phát hiện lệch phiên bản trạng thái.
5. **Khóa tab khi xung đột cookie cùng trình duyệt**: `useLobbySession` đối chiếu `AUTH_SUCCESS.playerId` với `initialPlayerIdRef`; nếu khác phải khóa tab (`isSessionLocked = true`) và ngắt socket ngay để tránh ghi đè phiên người chơi khác.
6. **Không chứa logic tính luật có thẩm quyền ở máy khách**: `cardRules.ts`, `tableSelectors.ts` và `useDefenseModal.ts` chỉ phục vụ gợi ý chọn bài, hiển thị phạm vi và lọc UI theo `cardRulesCatalog`/`myCapabilities` do server gửi xuống.
7. **Không lưu thông tin xác thực vào bộ nhớ trình duyệt**: `localStorage` trong `Zone G` chỉ được phép lưu `wg_locale` và `wg_bilingual_cards` tại `I18nContext.tsx`.

### Các điểm dễ phát sinh lỗi
- **Sai lệch `data-flight-anchor` giữa `Zone G` và `Zone H`**: `useTableAnimations` và `flightAnchors.ts` tìm tọa độ bay bài và tia VFX bằng bộ chọn DOM `[data-flight-anchor="arena-center"]`, `[data-flight-anchor="card-arena-tail"]`, `[data-flight-anchor="my-hand-last"]`, `[data-flight-anchor^="seat-"]`. Đổi tên thuộc tính ở `Zone H` mà không đồng bộ `flightAnchors.ts` sẽ làm mất hoạt ảnh bay bài hoặc làm kẹt `concealedHandCardIds`.
- **Rò rỉ timer hoạt ảnh khi đổi trận hoặc rời bàn**: mọi `setTimeout` trong `useTableAnimations` phải đăng ký qua `useManagedTimeouts` (`scheduleTimeout`) để `resetAnimations` và unmount dọn sạch; bỏ sót sẽ gây hiện tượng bài ma hoặc kẹt `isStepAnimating` ở trận kế tiếp.
- **Đảo thứ tự ưu tiên `modalGates` trong `useTableController`**: các hộp thoại `CardPicker -> BrawlPicker -> LuckyDuke -> ElGringo -> Defense` đang chặn lẫn nhau và cùng bị chặn khi `isArenaSettling || liveVm.isStepAnimating`. Nếu bỏ điều kiện chặn này, modal sẽ bật đè lên lúc bài đang bay hoặc hai modal mở chồng nhau.
- **Mất liên kết callback ref từ `SessionHostProvider` sang `useTableController`**: khi chuyển đổi `DesktopGameTable` sang `MobileGameTable`, component bàn chơi mới phải bind lại đủ 4 callback (`bindHandReconcile`, `bindNewHandCards`, `bindGameEvent`, `bindMatchReset`) nếu không sự kiện `GAME_EVENT` hoặc reset trận sẽ rơi vào `NOOP`.
- **Gọi `wsClient.sendMessage` khi socket chưa ở `OPEN`/`CONNECTING`**: hàm trả `false` và không xếp vào `outboundQueue` (hàng đợi chỉ nhận khi `readyState === CONNECTING`, tối đa 50 gói, bỏ qua `PING`). Các hook gọi gửi lệnh cần kiểm tra giá trị trả về `boolean`.

---

## 6. Quy tắc cập nhật zone và bảng kiểm duyệt PR

### Quy tắc cập nhật bắt buộc
- **Cập nhật ngay trong phiên code**: mọi thay đổi thêm/xóa/đổi tệp trong `client/src/core/*`, `client/src/shared-ui/*`, `App.tsx`, thay đổi thứ tự cây Provider, luồng `wsClient`, trạng thái `SessionHostProvider`, cơ chế `modalGates`, hợp đồng `TableSessionController` hoặc hệ `z-index` phải được cập nhật đồng bộ ngay vào tệp này trong cùng phiên lập trình, không chờ đến lúc mở PR.
- Chỉ được phép bỏ qua cập nhật khi chỉnh nhỏ CSS hoặc sửa lỗi chính tả không làm đổi thiết kế, luồng chạy, hợp đồng hay bất biến.

### 6 câu hỏi kiểm duyệt PR cho `Zone G`
1. Thay đổi có làm thay đổi thứ tự cây Provider trong `App.tsx` hoặc làm mất trạng thái phiên khi đổi nền tảng `desktop`/`mobile` không?
2. `client/src/core/*` và `client/src/shared-ui/*` có giữ sạch hoàn toàn việc không import từ `@desktop/*`, `@mobile/*` và `server/*` không?
3. Mọi gói tin gửi mới tới server đã khai báo kiểu trong `Zone A` (`@shared/contracts/ws_protocol`), tái xuất qua `core/domain/types.ts` và đi qua `sendLiveCommand` (với lệnh bàn chơi) chưa?
4. Có timer, listener `window`/`visualViewport` hoặc subscriber `wsClient` nào chưa được dọn sạch trong cleanup hoặc `useManagedTimeouts` không?
5. Thay đổi ở `useTableAnimations`, `flightAnchors.ts` hoặc `modalGates` có giữ đúng điều kiện chặn `isArenaSettling`/`isStepAnimating` và khớp `data-flight-anchor` của cả hai nền tảng `Zone H` không?
6. Các thay đổi về luồng chạy, hợp đồng hoặc bất biến đã được cập nhật khớp 100% vào tệp `zone/zone-G-client-core-and-shared.md` trong cùng PR chưa?

### Lệnh kiểm tra nhanh
```bash
cd /media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client && npx tsc -b --noEmit && npm run lint
```
Kiểm tra ranh giới phụ thuộc không import ngược từ `Zone H` hoặc `server/`:
```bash
grep -rnE 'from "(@desktop|@mobile|.*server/)' /media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/core /media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/shared-ui
```
(Kết quả hợp lệ phải rỗng.)
