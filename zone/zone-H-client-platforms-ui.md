# Zone H: Hai nền tảng giao diện tách biệt PC và Mobile

## 1. Thiết kế hiện hành và phạm vi sở hữu

Zone H sở hữu toàn bộ tầng hiển thị tách biệt hai cây DOM độc lập cho máy tính và điện thoại. Hai nền tảng dùng chung lõi nghiệp vụ, trạng thái phiên và bộ điều khiển bàn chơi từ Zone G, nhưng không dùng chung cây component màn hình hay bảng kiểu giao diện.

| Nhánh nền tảng | Phạm vi mã nguồn sở hữu | Vai trò kiến trúc |
| --- | --- | --- |
| PC (`@desktop/*`) | `client/src/platforms/desktop/DesktopApp.tsx`, `DesktopApp.scss`, `styles/_desktop-breakpoints.scss`, `components/{DesktopDialog,DesktopPopover}/*`, `screens/{DesktopAuth,DesktopLobby,DesktopGameTable,DesktopDevTest}/*` | Vỏ ứng dụng PC theo mật độ `compact`, `standard`, `wide`; bố cục bàn chơi màn hình ngang với vòng ghế 3 cánh, thanh bên cố định, bảng điều khiển 4 cột, hộp thoại trung tâm và popover chuột/bàn phím. |
| Mobile (`@mobile/*`) | `client/src/platforms/mobile/MobileApp.tsx`, `MobileApp.scss`, `components/{MobileBottomSheet,MobilePopover}/*`, `screens/{MobileAuth,MobileLobby,MobileGameTable,MobileDevTest}/*` | Vỏ ứng dụng điện thoại theo mật độ `phone-compact`, `phone-standard`, `tablet-portrait`; bố cục bàn chơi dọc với vòng ghế 5 vùng, dải bàn đấu, khay bài tự chồng lấn, bảng trượt dưới đáy và popover chạm giữ. |

Ghi chú hiện trạng thư mục: nhánh `mobile/` đặt biến mật độ trực tiếp trong [MobileApp.scss](../client/src/platforms/mobile/MobileApp.scss) và không có thư mục `styles/` riêng như nhánh `desktop/styles/_desktop-breakpoints.scss`.

Các quy ước thiết kế cốt lõi đang áp dụng:

1. **Tách biệt 2-DOM tại điểm vào**: [App.tsx](../client/src/App.tsx) chỉ tải lười một trong hai nhánh `DesktopApp` hoặc `MobileApp` theo `usePlatform().platform` và cờ biên dịch `__FORCE_PLATFORM__`. Tại mỗi thời điểm chỉ có đúng một cây DOM nền tảng tồn tại.
2. **Bơm cơ chế popover theo nền tảng**: `DesktopApp` và `MobileApp` đều bọc `CardPopoverProvider` của `@shared-ui/primitives` để tiêm `DesktopPopover` cho PC hoặc `MobileCardPopover` cho điện thoại mà không làm rò rỉ logic nền tảng vào `CardView`.
3. **Bố cục bàn chơi khác biệt theo thiết bị**:
   - PC ([DesktopGameTable.tsx](../client/src/platforms/desktop/screens/DesktopGameTable/DesktopGameTable.tsx)): thanh đỉnh `DesktopTopBar` (`WESTERN GUN`, dùng `resolveEventPackLabelKey` và `getActiveEventModifierFlags` từ `@core/domain/expansions`), vùng chính gồm `DesktopOpponentRing` (`opp-arena` `container-type: size`, bố cục vòng móng ngựa `"left top right" / "left center right"` thống nhất mọi độ phân giải PC với `--seat-w` và `--seat-h` co động theo `100cqi`/`100cqh` qua `data-top-count` và `data-wing-rows`, hỗ trợ `spotlightActive`/`spotlightPlayerIds`/`spotlightResponderId`, lọc mục tiêu `TEQUILA` chỉ người đang mất máu và `onOutOfRangeTap={actions.handleInvalidTargetTap}`) bọc các [OpponentSeat](../client/src/platforms/desktop/screens/DesktopGameTable/components/OpponentSeat/OpponentSeat.tsx) quanh `InFlightChain` đặt cạnh `DesktopTableSidebar` (tiêu đề `LOG` không kèm đuôi đếm `({logCount})`), tiếp theo là `DesktopTableActionBar` (dùng `useTurnCountdown` từ `@core/table/hooks/useTurnCountdown`, đồng hồ đếm ngược `.game-table__turn-timer` neo cố định góc trái `.game-table__action-left`) và `DesktopPlayerConsole` 4 khối (`EquipmentColumn`, `HandCardsFan`, `GreenDelayGrid`, `CharacterProfiles` cho phép bấm chân dung bản thân khi `canSelectSelf` bật để trả mục tiêu `TEQUILA` về tự hồi). `TargetingArrow` nhận `sourcePlayerId={state.myPlayerId}` và `hasSourceSelection` gồm cả `vm.forcedTargetMode`. `VfxLayer` nhận `hpPopups` từ `useTableController().animations`; `DesktopGameTable` dùng `vm.spotlightState` và `vm.canSelectTarget` trực tiếp từ `useTableController`. Mỗi `OpponentSeat` dùng `--seat-w-base` thu gọn theo 3 bậc mật độ (`compact`/`standard`/`wide`), chia `.opponent-seat__content` thành cột trái `.opponent-seat__main-col` với `.opponent-seat__body` chứa chân dung vuông `1:1` cắt cận mặt (phủ dấu `X` đỏ `.opponent-seat__dead-x` cùng vai trò `.opponent-seat__dead-role` khi bị loại và lớp phủ xanh `.opponent-seat__ghost-layer` khi là bóng ma) cùng `.opponent-seat__side-meta` neo `BulletMeter` sát mép trên qua `data-hp-anchor={player.id}` và `Distance` sát mép đáy trên hàng trang bị `3x2` `.opponent-seat__equip-rows` (chỉ hiện `D` và bỏ `title` khi `distance >= 99`, ẩn khi bị loại, hiển thị tầm bắn số `1`–`5` cho súng và tên bản địa hóa), cột phải `.opponent-seat__green-pane` chạy trọn chiều cao với `Math.max(6, greens.length)` khe bài xanh lá cây cuộn dọc và huy hiệu `J`/`D` căn tâm đúng biên trái khung ghế (`left: 0; transform: translateX(-50%); gap: 14px / 12px`). Trên `DesktopPlayerConsole`, `CharacterProfiles` gắn `data-hp-anchor="self"` và phủ `X` đỏ hoặc lớp phủ bóng ma lên chân dung bản thân; `EquipmentColumn` hiển thị số tầm bắn `1`–`5` cho vũ khí; cả `EquipmentColumn` và `GreenDelayGrid` dùng tên lá bài bản địa hóa.
   - Mobile ([MobileGameTable.tsx](../client/src/platforms/mobile/screens/MobileGameTable/MobileGameTable.tsx)): thanh đỉnh `MobileTopBar` (`WESTERN GUN`, cao `36px`/`34px`, khóa nút `Lobby`/`Reset Mock`/`End Match` cố định `72px`), lưới vòng ghế `MobileOpponentGrid` 5 vùng (`topCrown`, `upperLeft`, `upperRight`, `leftFlank`, `rightFlank`, đệm dọc `3px`, `shoulder 4px`), thẻ đối thủ `MobileOpponentCard` dùng cột phải `clamp(42px, 42%, 48px)` (căn trái `D` `18px` chỉ hiện `D` khi `distance >= 99` + `J`/`D` `12px`, `gap: 2px`), khung chân dung `.m-opp-card__chars` co giãn theo `container-type: size` (`width/height: min(100cqi, 100cqh)`, hỗ trợ `.m-opp-card__chars--dual`), đồng hồ `.m-opp-card__timer` đặt `bottom: 1px` tránh cắt mép, gắn `data-hp-anchor={player.id}` và hiển thị vai trò khi bị loại (`8px`), `TargetingArrow` nhận `sourcePlayerId={state.myPlayerId}` và `hasSourceSelection` gồm cả `vm.forcedTargetMode`, `InFlightChain` nhận `hasPendingCheckSource` mở ô phán xét ngay khi bay, `spotlightState` và `activeResponderId` lấy trực tiếp từ `useTableController` (`vm.spotlightState`, `vm.activeResponderId`), `MobileOpponentGrid` nhận `canTarget={vm.canSelectTarget}`, lọc `TEQUILA` chỉ người đang mất máu và `onOutOfRangeTap={actions.handleInvalidTargetTap}` (viền hổ phách `.m-opp-card--responding`, thêm `.m-table--spotlight-self` giữ sáng `.m-dock` và thanh thao tác khi chính mình phải phản ứng), `MobileHandDock` hỗ trợ `canSelectSelf` bấm chân dung để trả mục tiêu `TEQUILA` về tự hồi, tiếp theo là `MobileArenaStrip` (khóa slot lưới `22px` cố định, thanh mở rộng `57px` làm lớp phủ neo đáy mở lên trên để không xô ô đối thủ; gợi ý `.m-opp-ring__hint-overlay` đặt cách đáy `40px`; đã gỡ các prop không dùng `activeEvent` và `direction`), `MobileActionBar` (`28px`, dùng `useTurnCountdown` từ `@core/table/hooks/useTurnCountdown`) và `MobileHandDock` (thanh bài xanh `20px` cuộn ngang 4 slot / 4.5 slot, lưới trang bị `66px`, khay bài vừa khít khung giữa với đệm ngang an toàn `--m-hand-safe-x` không cuộn tràn, nâng bài đang chọn `-7px` và dịch hai lá kề `--m-hand-nudge`, gắn `data-hp-anchor="self"`). Đã xóa hai tệp không còn liên kết `MobileSelfHud.tsx`, `MobileSelfHud.scss`, helper cũ `getCircularMobileGridPlacement` trong `mobileGridLayout.ts` và tệp cũ `MobileGameTable/useTurnCountdown.ts`. Các màn hình phòng chờ PC và Mobile dùng chung `TABLE_SIZE_OPTIONS` từ `@core/domain/expansions`. `MobileApp.scss` đặt `--arena-card-w: 60px` cho `@media (max-height: 700px)`. `DesktopTopBar` khóa `.game-table__options-btn` `60px` và `.game-table__meta-tag`; `MobileLobby` khóa `.mobile-lobby__icon-btn` `68px` và `.mobile-lobby__logout-btn` `86px`. `VfxLayer` nhận `hpPopups` từ `useTableController().animations`.
4. **Hệ hộp thoại PC đối ứng hệ bảng trượt Mobile**: cả `DesktopDialog` và `MobileBottomSheet` đều dựng trên phần tử native `<dialog>` với `showModal()` và `close()`. PC mở 8 modal qua [DesktopTableModals.tsx](../client/src/platforms/desktop/screens/DesktopGameTable/modals/DesktopTableModals.tsx); điện thoại mở 8 bảng trượt tương ứng cộng thêm xem chồng bài rút/bỏ qua [MobileTableModals.tsx](../client/src/platforms/mobile/screens/MobileGameTable/sheets/MobileTableModals.tsx) và bảng soi đối thủ [MobilePlayerInspectorSheet.tsx](../client/src/platforms/mobile/screens/MobileGameTable/sheets/MobilePlayerInspectorSheet.tsx). Hai nền tảng tái sử dụng các primitive chung của Zone G: `CombatLogList` cho [DesktopTableSidebar.tsx](../client/src/platforms/desktop/screens/DesktopGameTable/components/DesktopTableSidebar.tsx), `DesktopCombatLogModal`, `MobileCombatLogSheet`; `CharacterStatusOverlay` cho `CharacterProfiles`, `OpponentSeat`, `MobileOpponentCard`, `MobileHandDock`; `useActionBarState` + `ActiveSkillButtons` cho `DesktopTableActionBar` và `MobileActionBar`; `resolveSkillPromptView` cho [DesktopTurnPromptModal.tsx](../client/src/platforms/desktop/screens/DesktopGameTable/modals/DesktopTurnPromptModal.tsx) và [MobileTurnPromptSheet.tsx](../client/src/platforms/mobile/screens/MobileGameTable/sheets/MobileTurnPromptSheet.tsx); `useLuckyDukeModal` + `LuckyDukeChoiceList` cho `DesktopLuckyDukeModal` và `MobileLuckyDukeSheet`; `DefenseCardGrid` + `DefenseActionFooter` cho `DesktopDefenseModal` và `MobileDefenseSheet`. Hộp thoại chọn nhân vật trên cả PC và Mobile tính động số cột/hàng và `--modal-portrait-w` để không cần cuộn khi có từ `6` ứng viên trở xuống (chỉ cuộn khi `> 6`); riêng PC [DesktopCharacterSelectModal.tsx](../client/src/platforms/desktop/screens/DesktopGameTable/modals/DesktopCharacterSelectModal.tsx) hiển thị 1 cột `size="medium"`, xem kỹ năng qua `DesktopPopover` khi di chuột hoặc focus, đặt `BulletMeter` cùng nhãn `modals.charSelect.yourHp` ở `hint` của `DesktopDialog.Footer` và dùng nút `common.confirm`; nút hành động ở chân trang `MobileBottomSheet` cố định gọn (`112–164px`, nút picker `140x38px`) thay vì kéo full width.
5. **Môi trường thử nghiệm giao diện `/dev-test`**: `DesktopDevTest` (4 tab `table`, `characters`, `events`, `lobby`) và `MobileDevTest` (3 tab `table`, `characters`, `events`) lần lượt bọc `MockDesktopGameTable` và `MockMobileGameTable`, hỗ trợ bộ lọc xem trước gói sự kiện `all` / `high_noon` / `fistful_of_cards` từ `mockEventPreviewCatalog` qua prop `activeEventPreview`, dùng `useTableUi` và `useMockTableSimulation` dựng phiên giả lập `isMock: true` để kiểm tra bàn chơi và ép mở từng modal hoặc sheet.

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

1. **Chọn nhánh nền tảng**: [App.tsx](../client/src/App.tsx) -> `PlatformViewportShell` gọi `usePlatform()` từ Zone G, chọn `DesktopApp` hoặc `MobileApp` qua `React.lazy`, đặt trong `<Suspense>`.
2. **Nối phiên và tiêu đề tài liệu**:
   - [DesktopApp.tsx](../client/src/platforms/desktop/DesktopApp.tsx) -> `DesktopApp` gọi `usePlatform().density`, `useSessionHost()` và `useDocumentScreenTitle(currentScreen)`, gán `data-density={density}` lên `.platform-desktop`, tiêm `DesktopPopover` với `delayMs={300}` vào `CardPopoverProvider`.
   - [MobileApp.tsx](../client/src/platforms/mobile/MobileApp.tsx) -> `MobileApp` gọi `usePlatform().density`, `useSessionHost()` và `useDocumentScreenTitle(currentScreen)`, gán `data-density={density}` lên `.platform-mobile` và tiêm `MobileCardPopover` với `touchMode="hold"` vào `CardPopoverProvider`.
3. **Điều phối 4 màn hình theo `currentScreen`**:
   - `auth`: [DesktopAuth.tsx](../client/src/platforms/desktop/screens/DesktopAuth/DesktopAuth.tsx) hoặc [MobileAuth.tsx](../client/src/platforms/mobile/screens/MobileAuth/MobileAuth.tsx) gọi `useAuthSession`, chuyển tiếp `onAuthenticated` về `handleAuthenticated` của `useSessionHost`.
   - `lobby`: [DesktopLobby.tsx](../client/src/platforms/desktop/screens/DesktopLobby/DesktopLobby.tsx) hoặc [MobileLobby.tsx](../client/src/platforms/mobile/screens/MobileLobby/MobileLobby.tsx) nhận `lobbySession` từ `useSessionHost`. PC bố trí phòng chờ 2 cột (`LobbyPlayerList`, `LobbySettingsPanel`) và hộp thoại xác nhận `LobbyConfirmModal`; điện thoại tách 2 tab `players` và `settings` kèm `MobileConfirmSheet`.
   - `table`: [DesktopGameTable.tsx](../client/src/platforms/desktop/screens/DesktopGameTable/DesktopGameTable.tsx) hoặc [MobileGameTable.tsx](../client/src/platforms/mobile/screens/MobileGameTable/MobileGameTable.tsx) gọi `useTableController(props)`, nhận `vm`, `animations`, `selection`, `actions` và truyền xuống các vùng hiển thị cùng cụm modal/sheet.
   - `dev-test`: [DesktopDevTest.tsx](../client/src/platforms/desktop/screens/DesktopDevTest/DesktopDevTest.tsx) -> `MockDesktopGameTable` hoặc [MobileDevTest.tsx](../client/src/platforms/mobile/screens/MobileDevTest/MobileDevTest.tsx) -> `MockMobileGameTable` khởi tạo `useTableUi` và `useMockTableSimulation`, tạo đối tượng `TableSessionController` với `isMock: true` rồi tái sử dụng chính `DesktopGameTable` hoặc `MobileGameTable`.
4. **Cơ chế mở hộp thoại và popover trên Top Layer**:
   - `DesktopTableModals` và `MobileTableModals` gọi chung `useTableModalActions(props)` để lấy cổng mở `modalGates` và các handler hành động, rồi render `DesktopDialog` hoặc `MobileBottomSheet` kích hoạt `<dialog>.showModal()`.
   - Khi người dùng di chuột hoặc focus trên PC, [DesktopPopover.tsx](../client/src/platforms/desktop/components/DesktopPopover/DesktopPopover.tsx) -> `openAtAnchor` tìm `closest("dialog") || document.body` làm đích `createPortal`, đo tọa độ và đẩy khung ra trên hoặc dưới neo, né `.game-table__action-bar` khi neo thuộc `.game-table__player-console`, đồng thời hỗ trợ chạm giữ ở con trỏ không phải chuột qua `handlePointerDown` (`TOUCH_HOLD_MS = 260`).
   - Khi người dùng chạm giữ hoặc chạm ngắn trên điện thoại (bao gồm ứng viên trong [MobileCharacterSelectSheet.tsx](../client/src/platforms/mobile/screens/MobileGameTable/sheets/MobileCharacterSelectSheet.tsx), huy hiệu `JAIL`/`DYNAMITE` trên `MobileHandDock`, `MobileOpponentCard` và `MobilePlayerInspectorSheet`), [MobileCardPopover.tsx](../client/src/platforms/mobile/components/MobilePopover/MobileCardPopover.tsx) đặt hẹn giờ `TOUCH_HOLD_MS = 220`, tách riêng `handlePointerCancel` để chỉ hủy hẹn giờ không tự mở popover, đồng bộ mở duy nhất một popover qua sự kiện `"wg-mobile-popover-open"`, dùng mốc thời gian `suppressClickUntilRef` chặn click rò rỉ sau hold hoặc khi chạm đóng, hỗ trợ `stopPropagation` cho huy hiệu nằm trong nút cha, cho phép `touchMode="tap"` mở bằng cả chạm ngắn lẫn chạm giữ, portal vào `closest("dialog") || document.body` và khóa `user-select: none` cùng `-webkit-touch-callout: none`.
   - Khóa chống nhảy layout khi đổi ngôn ngữ `EN <-> VI` và trạng thái lỗi trên `DesktopAuth` (cố định `.auth-screen__dev-link` `min-width: 164px; height: 20px; line-height: 20px`), `MobileAuth` (khung `.mobile-auth__alert-slot` cố định chiều cao tối thiểu), `DesktopLobby` (tiêu đề `"WESTERN GUN"` 1 dòng `height: 28px`, khóa `min-width` tiêu đề panel, cố định bề rộng huy hiệu `host 68px`, `bot/me 34px`, `offline 66px`, `ready 62px`, `kick 68px`, dòng `Expansions`/`Host Toggle` không xuống dòng), `MobileLobby` (tiêu đề `"WESTERN GUN"` 1 dòng, khóa độ rộng nút header, ô chọn cỡ bàn một dòng, cố định bề rộng huy hiệu `host 78px`, `bot/me 42px`, `offline 68px`, `ready 72px`, `kick 74px`), `DesktopTopBar` `compact` (khóa bề rộng cố định 5 thẻ `room 168px`, `host 132px`, `round 78px`, `phase 122px`, `turn 146px` và nút `88px`), `DesktopTableSidebar` (lưới vai trò 3 cột đều và nhãn chồng bài căn giữa), `MobileActionBar` (`repeat(4, minmax(56px, 68px))` để `END TURN` không cắt chữ), `MobileCharacterSelectSheet` (khóa chiều cao thanh HP, lưới động không cuộn cho `<= 6` ứng viên) và `MobileCardPickerSheet` (nhãn nút xác nhận ngắn cố định `140x38px`).

---

## 3. Lộ trình đọc mã nguồn nhanh (Read-First Path)

1. [DesktopApp.tsx](../client/src/platforms/desktop/DesktopApp.tsx#L31-L101) và [MobileApp.tsx](../client/src/platforms/mobile/MobileApp.tsx#L31-L109): điểm nối duy nhất của Zone H với `useSessionHost`, nơi gán `data-density`, bọc `CardPopoverProvider` và rẽ nhánh 4 màn hình.
2. [DesktopGameTable.tsx](../client/src/platforms/desktop/screens/DesktopGameTable/DesktopGameTable.tsx#L20-L221), [DesktopOpponentRing.tsx](../client/src/platforms/desktop/screens/DesktopGameTable/components/DesktopOpponentRing.tsx#L43-L140) và [OpponentSeat.tsx](../client/src/platforms/desktop/screens/DesktopGameTable/components/OpponentSeat/OpponentSeat.tsx#L214-L407): cấu trúc bàn chơi PC, quy tắc chia 3 cánh trái, trên, phải theo `100cqi`/`100cqh` và bố cục ghế đối thủ 2 cột `__main-col` + `__green-pane` kèm `data-hp-anchor={player.id}`.
3. [MobileGameTable.tsx](../client/src/platforms/mobile/screens/MobileGameTable/MobileGameTable.tsx#L24-L297) và [mobileGridLayout.ts](../client/src/platforms/mobile/screens/MobileGameTable/mobileGridLayout.ts#L20-L74): cấu trúc bàn chơi điện thoại, logic `spotlightState`, phân vùng 5 khu vực vòng ghế và luồng mở `MobilePlayerInspectorSheet`.
4. [DesktopDialog.tsx](../client/src/platforms/desktop/components/DesktopDialog/DesktopDialog.tsx#L73-L127), [MobileBottomSheet.tsx](../client/src/platforms/mobile/components/MobileBottomSheet/MobileBottomSheet.tsx#L69-L122), [DesktopPopover.tsx](../client/src/platforms/desktop/components/DesktopPopover/DesktopPopover.tsx#L55-L162) và [MobileCardPopover.tsx](../client/src/platforms/mobile/components/MobilePopover/MobileCardPopover.tsx#L58-L176): bộ nền tảng modal, bottom sheet và popover xử lý Top Layer của `<dialog>`.
5. [MockDesktopGameTable.tsx](../client/src/platforms/desktop/screens/DesktopDevTest/MockDesktopGameTable.tsx#L31-L80) và [MockMobileGameTable.tsx](../client/src/platforms/mobile/screens/MobileDevTest/MockMobileGameTable.tsx#L26-L74): cách lắp ghép môi trường `/dev-test` tái sử dụng trực tiếp màn hình bàn chơi thật.

---

## 4. Hợp đồng vào/ra và ranh giới phụ thuộc

Đối chiếu trong hệ 8 phân vùng A đến H:

| Chiều quan hệ | Phân vùng liên quan | Hợp đồng vào/ra cụ thể |
| --- | --- | --- |
| Đầu vào điều phối | Zone G (`client/src/App.tsx`, `@core/session/*`, `@core/platform/*`) | Nhận quyết định mount từ `PlatformViewportShell`; tiêu thụ `useSessionHost()` (`currentScreen`, `currentUser`, `lobbySession`, `tableSession`, `tableUi`, các hàm chuyển màn hình và bộ `bind*`) cùng `usePlatform()` (`platform`, `density`). |
| Đầu vào nghiệp vụ và hiển thị | Zone G (`@core/table/*`, `@core/domain/*`, `@core/i18n`, `@core/network/useAuthSession`, `@shared-ui/primitives`, `@core/mock/*`) | Dùng `useTableController`, `useTableModalActions`, `useTableUi`, `useMockTableSimulation`, `useAuthSession`, các helper luật chọn mục tiêu và bộ primitive (`Button`, `Badge`, `Panel`, `CardView`, `CharacterPortrait`, `BulletMeter`, `InFlightChain`, `CardFlightLayer`, `VfxLayer`, `TargetingArrow`, `EventRevealToast`, `CardPopoverProvider`, `LanguageSwitcher`). Riêng các tệp trong `DesktopDevTest` và `MobileDevTest` đọc dữ liệu giả từ `@core/mock/*`. |
| Đầu ra người dùng | Zone G -> Zone B | Mọi tương tác người dùng trên PC và điện thoại chỉ phát lệnh thông qua callback từ `useAuthSession`, `lobbySession`, `useTableController().actions` và `useTableModalActions`; Zone H không tự mở WebSocket, không tự gọi HTTP và không tự tính toán luật mô phỏng. |
| Phụ thuộc bị cấm | Zone A đến Zone F; import chéo giữa `@desktop/*` và `@mobile/*` | Không import trực tiếp từ `shared/contracts/*` hay `server/*`; tuyệt đối không import qua lại giữa `client/src/platforms/desktop/*` và `client/src/platforms/mobile/*`. |

---

## 5. Bất biến bắt buộc và các điểm dễ phát sinh lỗi

1. **Cách ly tuyệt đối hai nhánh nền tảng**: không được import bất kỳ component, hook hay tệp SCSS nào từ `@desktop/*` sang `@mobile/*` hoặc ngược lại. Mọi phần tử dùng chung phải được đưa xuống `@shared-ui/*` hoặc `@core/*` ở Zone G.
2. **Bảo toàn Top Layer của `<dialog>` cho popover**: cả `DesktopDialog` và `MobileBottomSheet` mở bằng `dialog.showModal()`. Mọi popover dùng bên trong modal hoặc sheet bắt buộc phải `createPortal` vào `containerRef.current.closest("dialog") || document.body`; nếu portal thẳng vào `document.body` thì tooltip sẽ bị chìm phía sau backdrop của `<dialog>`.
3. **Đồng bộ tính năng bàn chơi giữa PC và Mobile**: mọi modal mới thêm vào `useTableModalActions` ở Zone G phải được nối đầy đủ ở cả [DesktopTableModals.tsx](../client/src/platforms/desktop/screens/DesktopGameTable/modals/DesktopTableModals.tsx) và [MobileTableModals.tsx](../client/src/platforms/mobile/screens/MobileGameTable/sheets/MobileTableModals.tsx). Thiếu một bên sẽ làm treo lượt chờ phản hồi trên nền tảng tương ứng.
4. **Không phá vỡ chạm cảm ứng bằng sự kiện hover giả**: `MobileCardPopover` sử dụng `onPointerDown` kết hợp hẹn giờ `TOUCH_HOLD_MS = 220`, tách riêng `onPointerCancel`, đồng bộ một popover qua `"wg-mobile-popover-open"` và dùng `suppressClickUntilRef` để triệt tiêu click phát sinh sau chạm giữ hoặc khi chạm đóng. Thay đổi cơ chế này mà không chặn click sau hold sẽ làm chạm giữ đọc lá bài hoặc huy hiệu `JAIL`/`DYNAMITE` vô tình kích hoạt phần tử nền.
5. **Giữ đúng mật độ CSS và vùng an toàn thao tác**: `DesktopApp.scss` phụ thuộc thuộc tính `data-density` (`compact`, `standard`, `wide`) kết hợp mixin trong `_desktop-breakpoints.scss`; `MobileApp.scss` phụ thuộc `data-density` (`phone-compact`, `phone-standard`, `tablet-portrait`) và kích thước chạm tối thiểu `--m-touch-min: 44px`. Đổi tên hoặc bỏ `data-density` trên nút gốc sẽ làm vỡ toàn bộ tỷ lệ lá bài và vòng ghế.
6. **Không can thiệp luồng điều hướng chuẩn qua `/dev-test`**: `DesktopDevTest` và `MobileDevTest` chỉ được truy cập qua `openDevTest` và thoát qua `exitDevTest` của `useSessionHost()`. Không được hardcode màn hình khởi đầu trỏ vào `MockDesktopGameTable` hoặc `MockMobileGameTable`.
7. **Tính lại độ chồng lấn khay bài điện thoại**: `MobileHandDock` đo bề ngang từ `handRef` (`.m-dock__hand`), đặt `--m-hand-nudge` (`8px`/`5px`) và `--m-hand-safe-x` (`nudgePx + 2`), cập nhật `--m-hand-overlap` trong `useLayoutEffect` để mọi lá bài luôn nằm gọn trong khung giữa không tràn sang lá nhân vật (`overflow: visible`), nâng lá đang chọn `translateY(-7px)` và dịch hai lá kề không chọn `translateX(±var(--m-hand-nudge))`. Nếu đổi tên lớp `.game-card` hoặc đo nhầm từ `fanRef` sẽ gây vòng lặp resize hoặc cắt mép bài trên điện thoại.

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
cd client && npm run build && npm run lint
```

Kiểm tra nhanh không có import chéo giữa hai nền tảng:

```bash
grep -rnE 'from "(@mobile|.*platforms/mobile)' client/src/platforms/desktop || true
grep -rnE 'from "(@desktop|.*platforms/desktop)' client/src/platforms/mobile || true
```
