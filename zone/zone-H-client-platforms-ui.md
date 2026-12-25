# Zone H: Hai nền tảng giao diện tách biệt PC và Mobile

## 1. Thiết kế hiện hành và phạm vi sở hữu

Zone H sở hữu toàn bộ tầng hiển thị tách biệt hai cây DOM độc lập cho máy tính và điện thoại. Hai nền tảng dùng chung lõi nghiệp vụ, trạng thái phiên và bộ điều khiển bàn chơi từ Zone G, nhưng không dùng chung cây component màn hình hay bảng kiểu giao diện.

| Nhánh nền tảng | Phạm vi mã nguồn sở hữu | Vai trò kiến trúc |
| --- | --- | --- |
| PC (`@desktop/*`) | `client/src/platforms/desktop/DesktopApp.tsx`, `DesktopApp.scss`, `styles/_desktop-breakpoints.scss`, `components/{DesktopDialog,DesktopPopover}/*`, `screens/{DesktopAuth,DesktopLobby,DesktopGameTable,DesktopDevTest}/*` | Vỏ ứng dụng PC theo mật độ `compact`, `standard`, `wide`; bố cục bàn chơi màn hình ngang với vòng ghế 3 cánh, thanh bên cố định, bảng điều khiển 4 cột, hộp thoại trung tâm và popover chuột/bàn phím. |
| Mobile (`@mobile/*`) | `client/src/platforms/mobile/MobileApp.tsx`, `MobileApp.scss`, `components/{MobileBottomSheet,MobilePopover}/*`, `screens/{MobileAuth,MobileLobby,MobileGameTable,MobileDevTest}/*` | Vỏ ứng dụng điện thoại theo mật độ `phone-compact`, `phone-standard`, `tablet-portrait`; màn chắn nhắc xoay dọc; bố cục bàn chơi dọc với vòng ghế 5 vùng, dải bàn đấu, khay bài tự chồng lấn, bảng trượt dưới đáy và popover chạm giữ. |

Ghi chú hiện trạng thư mục: nhánh `mobile/` đặt biến mật độ trực tiếp trong [MobileApp.scss](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/mobile/MobileApp.scss) và không có thư mục `styles/` riêng như nhánh `desktop/styles/_desktop-breakpoints.scss`.

Các quy ước thiết kế cốt lõi đang áp dụng:

1. **Tách biệt 2-DOM tại điểm vào**: [App.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/App.tsx) chỉ tải lười một trong hai nhánh `DesktopApp` hoặc `MobileApp` theo `usePlatform().platform` và cờ biên dịch `__FORCE_PLATFORM__`. Tại mỗi thời điểm chỉ có đúng một cây DOM nền tảng tồn tại.
2. **Bơm cơ chế popover theo nền tảng**: `DesktopApp` và `MobileApp` đều bọc `CardPopoverProvider` của `@shared-ui/primitives` để tiêm `DesktopPopover` cho PC hoặc `MobileCardPopover` cho điện thoại mà không làm rò rỉ logic nền tảng vào `CardView`.
3. **Bố cục bàn chơi khác biệt theo thiết bị**:
   - PC ([DesktopGameTable.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/desktop/screens/DesktopGameTable/DesktopGameTable.tsx)): thanh đỉnh `DesktopTopBar`, vùng chính gồm `DesktopOpponentRing` (3 cánh trái, trên, phải quanh `InFlightChain`) đặt cạnh `DesktopTableSidebar`, tiếp theo là `DesktopTableActionBar` và `DesktopPlayerConsole` 4 khối (`EquipmentColumn`, `HandCardsFan`, `GreenDelayGrid`, `CharacterProfiles`).
   - Mobile ([MobileGameTable.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/mobile/screens/MobileGameTable/MobileGameTable.tsx)): thanh đỉnh `MobileTopBar`, lưới vòng ghế `MobileOpponentGrid` 5 vùng (`topCrown`, `upperLeft`, `upperRight`, `leftFlank`, `rightFlank`) tính từ `getCircularMobileRingSlots` trong [mobileGridLayout.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/mobile/screens/MobileGameTable/mobileGridLayout.ts), có cơ chế `spotlightState` làm nổi bật lượt kiểm tra và lá diện rộng (`GATLING`, `INDIANS!`, `HOWITZER`), tiếp theo là `MobileArenaStrip`, `MobileActionBar` và `MobileHandDock` tự tính độ chồng lấn `--m-hand-overlap`.
4. **Hệ hộp thoại PC đối ứng hệ bảng trượt Mobile**: cả `DesktopDialog` và `MobileBottomSheet` đều dựng trên phần tử native `<dialog>` với `showModal()` và `close()`. PC mở 8 modal qua [DesktopTableModals.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/desktop/screens/DesktopGameTable/modals/DesktopTableModals.tsx); điện thoại mở 8 bảng trượt tương ứng cộng thêm xem chồng bài rút/bỏ qua [MobileTableModals.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/mobile/screens/MobileGameTable/sheets/MobileTableModals.tsx) và bảng soi đối thủ [MobilePlayerInspectorSheet.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/mobile/screens/MobileGameTable/sheets/MobilePlayerInspectorSheet.tsx).
5. **Môi trường thử nghiệm giao diện `/dev-test`**: `DesktopDevTest` (3 tab `table`, `characters`, `lobby`) và `MobileDevTest` (2 tab `table`, `characters`) lần lượt bọc `MockDesktopGameTable` và `MockMobileGameTable`, dùng `useTableUi` và `useMockTableSimulation` dựng phiên giả lập `isMock: true` để kiểm tra bàn chơi và ép mở từng modal hoặc sheet.

---

## 2. Luồng code chạy thực tế (Runtime Flow)

```mermaid
flowchart LR
    A["App.tsx: PlatformViewportShell"] -->|"platform = desktop"| B["DesktopApp.tsx: DesktopApp"]
    A -->|"platform = mobile"| C["MobileApp.tsx: MobileApp"]
    B --> D["SessionHostContext: useSessionHost"]
    C --> D
    B -->|"CardPopoverProvider"| BP["DesktopPopover"]
    C -->|"CardPopoverProvider"| MP["MobileCardPopover"]
    B -->|"auth / lobby / table / dev-test"| BS["DesktopAuth / DesktopLobby / DesktopGameTable / DesktopDevTest"]
    C -->|"auth / lobby / table / dev-test"| MS["MobileAuth / MobileLobby / MobileGameTable / MobileDevTest"]
    BS -->|"table"| DT["DesktopGameTable -> useTableController -> DesktopTableModals"]
    MS -->|"table"| MT["MobileGameTable -> useTableController -> MobileTableModals"]
    BS -->|"dev-test"| DD["DesktopDevTest -> MockDesktopGameTable -> DesktopGameTable"]
    MS -->|"dev-test"| MD["MobileDevTest -> MockMobileGameTable -> MobileGameTable"]
```

Luồng thực thi chi tiết từng bước:

1. **Chọn nhánh nền tảng**: [App.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/App.tsx) -> `PlatformViewportShell` gọi `usePlatform()` từ Zone G, chọn `DesktopApp` hoặc `MobileApp` qua `React.lazy`, đặt trong `<Suspense>`.
2. **Nối phiên và tiêu đề tài liệu**:
   - [DesktopApp.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/desktop/DesktopApp.tsx) -> `DesktopApp` gọi `usePlatform().density`, `useSessionHost()` và `useDocumentScreenTitle(currentScreen)`, gán `data-density={density}` lên `.platform-desktop`, tiêm `DesktopPopover` với `delayMs={300}` vào `CardPopoverProvider`.
   - [MobileApp.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/mobile/MobileApp.tsx) -> `MobileApp` gọi `usePlatform()` lấy `density` và `showRotateToPortraitGuard`, gọi `useSessionHost()` và `useDocumentScreenTitle(currentScreen)`, gán `data-density={density}` lên `.platform-mobile`, tiêm `MobileCardPopover` với `touchMode="hold"` vào `CardPopoverProvider` và hiển thị lớp nhắc xoay dọc nếu màn hình đang nằm ngang.
3. **Điều phối 4 màn hình theo `currentScreen`**:
   - `auth`: [DesktopAuth.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/desktop/screens/DesktopAuth/DesktopAuth.tsx) hoặc [MobileAuth.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/mobile/screens/MobileAuth/MobileAuth.tsx) gọi `useAuthSession`, chuyển tiếp `onAuthenticated` về `handleAuthenticated` của `useSessionHost`.
   - `lobby`: [DesktopLobby.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/desktop/screens/DesktopLobby/DesktopLobby.tsx) hoặc [MobileLobby.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/mobile/screens/MobileLobby/MobileLobby.tsx) nhận `lobbySession` từ `useSessionHost`. PC bố trí phòng chờ 2 cột (`LobbyPlayerList`, `LobbySettingsPanel`) và hộp thoại xác nhận `LobbyConfirmModal`; điện thoại tách 2 tab `players` và `settings` kèm `MobileConfirmSheet`.
   - `table`: [DesktopGameTable.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/desktop/screens/DesktopGameTable/DesktopGameTable.tsx) hoặc [MobileGameTable.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/mobile/screens/MobileGameTable/MobileGameTable.tsx) gọi `useTableController(props)`, nhận `vm`, `animations`, `selection`, `actions` và truyền xuống các vùng hiển thị cùng cụm modal/sheet.
   - `dev-test`: [DesktopDevTest.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/desktop/screens/DesktopDevTest/DesktopDevTest.tsx) -> `MockDesktopGameTable` hoặc [MobileDevTest.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/mobile/screens/MobileDevTest/MobileDevTest.tsx) -> `MockMobileGameTable` khởi tạo `useTableUi` và `useMockTableSimulation`, tạo đối tượng `TableSessionController` với `isMock: true` rồi tái sử dụng chính `DesktopGameTable` hoặc `MobileGameTable`.
4. **Cơ chế mở hộp thoại và popover trên Top Layer**:
   - `DesktopTableModals` và `MobileTableModals` gọi chung `useTableModalActions(props)` để lấy cổng mở `modalGates` và các handler hành động, rồi render `DesktopDialog` hoặc `MobileBottomSheet` kích hoạt `<dialog>.showModal()`.
   - Khi người dùng di chuột hoặc focus trên PC, [DesktopPopover.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/desktop/components/DesktopPopover/DesktopPopover.tsx) -> `openAtAnchor` tìm `closest("dialog") || document.body` làm đích `createPortal`, đo tọa độ và đẩy khung ra trên hoặc dưới neo, đồng thời né `.game-table__action-bar` khi neo thuộc `.game-table__player-console`.
   - Khi người dùng chạm giữ trên điện thoại, [MobileCardPopover.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/mobile/components/MobilePopover/MobileCardPopover.tsx) -> `handlePointerDown` đặt hẹn giờ `TOUCH_HOLD_MS = 260`, hủy nếu ngón tay trượt quá `TOUCH_DRAG_PX = 12`, chặn sự kiện click kế tiếp qua `handleClickCapture`, portal vào `closest("dialog") || document.body`, và đóng khi chạm ra ngoài hoặc xoay màn hình.

---

## 3. Lộ trình đọc mã nguồn nhanh (Read-First Path)

1. [DesktopApp.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/desktop/DesktopApp.tsx#L31-L101) và [MobileApp.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/mobile/MobileApp.tsx#L31-L138): điểm nối duy nhất của Zone H với `useSessionHost`, nơi gán `data-density`, bọc `CardPopoverProvider`, quản lý màn chắn xoay dọc điện thoại và rẽ nhánh 4 màn hình.
2. [DesktopGameTable.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/desktop/screens/DesktopGameTable/DesktopGameTable.tsx#L20-L221) và [DesktopOpponentRing.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/desktop/screens/DesktopGameTable/components/DesktopOpponentRing.tsx#L43-L140): cấu trúc bàn chơi PC, cách nối `useTableController` và quy tắc chia đối thủ vào 3 cánh trái, trên, phải.
3. [MobileGameTable.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/mobile/screens/MobileGameTable/MobileGameTable.tsx#L24-L297) và [mobileGridLayout.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/mobile/screens/MobileGameTable/mobileGridLayout.ts#L20-L74): cấu trúc bàn chơi điện thoại, logic `spotlightState`, phân vùng 5 khu vực vòng ghế và luồng mở `MobilePlayerInspectorSheet`.
4. [DesktopDialog.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/desktop/components/DesktopDialog/DesktopDialog.tsx#L73-L127), [MobileBottomSheet.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/mobile/components/MobileBottomSheet/MobileBottomSheet.tsx#L69-L122), [DesktopPopover.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/desktop/components/DesktopPopover/DesktopPopover.tsx#L55-L162) và [MobileCardPopover.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/mobile/components/MobilePopover/MobileCardPopover.tsx#L58-L176): bộ nền tảng modal, bottom sheet và popover xử lý Top Layer của `<dialog>`.
5. [MockDesktopGameTable.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/desktop/screens/DesktopDevTest/MockDesktopGameTable.tsx#L31-L80) và [MockMobileGameTable.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/mobile/screens/MobileDevTest/MockMobileGameTable.tsx#L26-L74): cách lắp ghép môi trường `/dev-test` tái sử dụng trực tiếp màn hình bàn chơi thật.

---

## 4. Hợp đồng vào/ra và ranh giới phụ thuộc

Đối chiếu trong hệ 8 phân vùng A đến H:

| Chiều quan hệ | Phân vùng liên quan | Hợp đồng vào/ra cụ thể |
| --- | --- | --- |
| Đầu vào điều phối | Zone G (`client/src/App.tsx`, `@core/session/*`, `@core/platform/*`) | Nhận quyết định mount từ `PlatformViewportShell`; tiêu thụ `useSessionHost()` (`currentScreen`, `currentUser`, `lobbySession`, `tableSession`, `tableUi`, các hàm chuyển màn hình và bộ `bind*`) cùng `usePlatform()` (`platform`, `density`, `showRotateToPortraitGuard`). |
| Đầu vào nghiệp vụ và hiển thị | Zone G (`@core/table/*`, `@core/domain/*`, `@core/i18n`, `@core/network/useAuthSession`, `@shared-ui/primitives`, `@data/mock/*`) | Dùng `useTableController`, `useTableModalActions`, `useTableUi`, `useMockTableSimulation`, `useAuthSession`, các helper luật chọn mục tiêu và bộ primitive (`Button`, `Badge`, `Panel`, `CardView`, `CharacterPortrait`, `BulletMeter`, `InFlightChain`, `CardFlightLayer`, `VfxLayer`, `TargetingArrow`, `EventRevealToast`, `CardPopoverProvider`, `LanguageSwitcher`). Riêng 4 tệp trong `DesktopDevTest` và `MobileDevTest` đọc dữ liệu giả từ `@data/mock/*`. |
| Đầu ra người dùng | Zone G -> Zone B | Mọi tương tác người dùng trên PC và điện thoại chỉ phát lệnh thông qua callback từ `useAuthSession`, `lobbySession`, `useTableController().actions` và `useTableModalActions`; Zone H không tự mở WebSocket, không tự gọi HTTP và không tự tính toán luật mô phỏng. |
| Phụ thuộc bị cấm | Zone A đến Zone F; import chéo giữa `@desktop/*` và `@mobile/*` | Không import trực tiếp từ `shared/contracts/*` hay `server/*`; tuyệt đối không import qua lại giữa `client/src/platforms/desktop/*` và `client/src/platforms/mobile/*`. |

---

## 5. Bất biến bắt buộc và các điểm dễ phát sinh lỗi

1. **Cách ly tuyệt đối hai nhánh nền tảng**: không được import bất kỳ component, hook hay tệp SCSS nào từ `@desktop/*` sang `@mobile/*` hoặc ngược lại. Mọi phần tử dùng chung phải được đưa xuống `@shared-ui/*` hoặc `@core/*` ở Zone G.
2. **Bảo toàn Top Layer của `<dialog>` cho popover**: cả `DesktopDialog` và `MobileBottomSheet` mở bằng `dialog.showModal()`. Mọi popover dùng bên trong modal hoặc sheet bắt buộc phải `createPortal` vào `containerRef.current.closest("dialog") || document.body`; nếu portal thẳng vào `document.body` thì tooltip sẽ bị chìm phía sau backdrop của `<dialog>`.
3. **Đồng bộ tính năng bàn chơi giữa PC và Mobile**: mọi modal mới thêm vào `useTableModalActions` ở Zone G phải được nối đầy đủ ở cả [DesktopTableModals.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/desktop/screens/DesktopGameTable/modals/DesktopTableModals.tsx) và [MobileTableModals.tsx](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/mobile/screens/MobileGameTable/sheets/MobileTableModals.tsx). Thiếu một bên sẽ làm treo lượt chờ phản hồi trên nền tảng tương ứng.
4. **Không phá vỡ chạm cảm ứng bằng sự kiện hover giả**: `MobileCardPopover` sử dụng `onPointerDown` kết hợp hẹn giờ `TOUCH_HOLD_MS = 260`, ngưỡng trượt `TOUCH_DRAG_PX = 12` và `onClickCapture` để triệt tiêu click phát sinh sau chạm giữ. Thay đổi cơ chế này mà không chặn click sau hold sẽ làm chạm giữ đọc lá bài vô tình chọn hoặc đánh nhầm lá bài trên `MobileHandDock`.
5. **Giữ đúng mật độ CSS và vùng an toàn thao tác**: `DesktopApp.scss` phụ thuộc thuộc tính `data-density` (`compact`, `standard`, `wide`) kết hợp mixin trong `_desktop-breakpoints.scss`; `MobileApp.scss` phụ thuộc `data-density` (`phone-compact`, `phone-standard`, `tablet-portrait`) và kích thước chạm tối thiểu `--m-touch-min: 44px`. Đổi tên hoặc bỏ `data-density` trên nút gốc sẽ làm vỡ toàn bộ tỷ lệ lá bài và vòng ghế.
6. **Không can thiệp luồng điều hướng chuẩn qua `/dev-test`**: `DesktopDevTest` và `MobileDevTest` chỉ được truy cập qua `openDevTest` và thoát qua `exitDevTest` của `useSessionHost()`. Không được hardcode màn hình khởi đầu trỏ vào `MockDesktopGameTable` hoặc `MockMobileGameTable`.
7. **Tính lại độ chồng lấn khay bài điện thoại**: `MobileHandDock` cập nhật biến CSS `--m-hand-overlap` trong `useLayoutEffect` theo số lá hiển thị sau khi lọc `concealedCardIds`. Nếu đổi tên lớp `.game-card` hoặc phá cấu trúc chiều rộng của `fanRef` sẽ khiến lá bài tràn màn hình ngang trên điện thoại.

---

## 6. Quy tắc cập nhật zone và bảng kiểm duyệt PR

### Quy tắc cập nhật bắt buộc

- Mọi thay đổi thuộc Zone H làm thêm/xóa/di chuyển màn hình, đổi bố cục bàn chơi, đổi danh sách modal hoặc sheet, đổi cơ chế popover, đổi bậc mật độ `data-density` hoặc đổi ranh giới phụ thuộc đều phải cập nhật trực tiếp vào tệp này ngay trong cùng phiên lập trình.
- Không cần cập nhật tài liệu này khi chỉ chỉnh màu sắc, khoảng đệm nhỏ hoặc sửa lỗi chính tả không làm thay đổi cấu trúc DOM và luồng thực thi.

### Bảng kiểm duyệt PR cho Zone H

1. Có xuất hiện bất kỳ import chéo nào giữa `client/src/platforms/desktop/*` và `client/src/platforms/mobile/*`, hoặc import trực tiếp sang `shared/contracts/*` hay `server/*` không?
2. Thay đổi ở `DesktopGameTable` hoặc `DesktopTableModals` đã được đối ứng đầy đủ ở `MobileGameTable` và `MobileTableModals` chưa?
3. Mọi modal hoặc bottom sheet mới có dùng `DesktopDialog` hoặc `MobileBottomSheet` với `<dialog>.showModal()` và giữ đúng khả năng hiển thị popover trên Top Layer không?
4. Thay đổi tương tác lá bài trên điện thoại có xung đột giữa chạm chọn bài, cuộn/kéo tay và chạm giữ mở `MobileCardPopover` không?
5. Biến mật độ `data-density` trên `.platform-desktop` và `.platform-mobile` có còn khớp với giá trị trả về từ `usePlatform()` ở Zone G không?
6. Thay đổi trong `DesktopDevTest` hoặc `MobileDevTest` có giữ cô lập dữ liệu giả lập `isMock: true` và bảo toàn luồng khởi đầu chuẩn `auth -> lobby -> table` không?

### Lệnh kiểm tra khuyến nghị

Chạy kiểm tra kiểu TypeScript, đóng gói và kiểm tra ranh giới import:

```bash
cd /media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client && npm run build && npm run lint
```

Kiểm tra nhanh không có import chéo giữa hai nền tảng:

```bash
grep -rnE 'from "(@mobile|.*platforms/mobile)' /media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/desktop || true
grep -rnE 'from "(@desktop|.*platforms/desktop)' /media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/client/src/platforms/mobile || true
```
