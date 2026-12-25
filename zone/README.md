# Bản đồ phân vùng mã nguồn (`Zone A–H`)

Thư mục `zone/` là tài liệu mô tả sống giúp bạn nắm nhanh **thiết kế hiện hành**, **luồng code chạy thực tế** và các **điểm cần chú ý** của 8 phân vùng hoạt động chính trong `western-gun-game`. Các phân vùng dùng để tổ chức góc nhìn khi đọc hiểu và theo dõi công việc thay đổi mã nguồn, không nhằm áp đặt rào cản hành chính hay bắt bẻ vị trí tệp tin.

---

## 1. Quy tắc đồng bộ `zone/` khi làm việc với mã nguồn

1. **Đọc trước khi sửa**: Trước khi phân tích hoặc chỉnh sửa mã nguồn thuộc phân vùng nào, mở đọc tệp `zone/zone-<X>-*.md` tương ứng song song với truy vấn Astermesh để hiểu đúng thiết kế và luồng chạy đang có.
2. **Cập nhật ngay trong quá trình code**: Khi thay đổi làm biến đổi thiết kế, luồng thực thi, điểm vào, hợp đồng dữ liệu hoặc trạng thái quan trọng, cập nhật trực tiếp vào `zone/zone-<X>-*.md` trong cùng phiên làm việc để tài liệu luôn khớp với code thật.
3. **Khi nào cần và không cần cập nhật**:
   - **Cần cập nhật**: Thêm/xóa/đổi vai trò tệp chức năng; đổi luồng gọi hàm hoặc máy trạng thái; đổi hợp đồng gói tin/API/DB; thêm tính năng, bản mở rộng hoặc màn hình mới.
   - **Không cần cập nhật**: Sửa lỗi chính tả, chỉnh nhỏ CSS không đổi cấu trúc, hoặc tinh chỉnh cục bộ giữ nguyên thiết kế và luồng chạy.
4. **Khai báo khi bàn giao**: Khi báo cáo kết quả công việc, nêu rõ mã phân vùng chịu tác động (`Zone A` đến `Zone H`) và phần luồng chạy đã cập nhật để bạn đối chiếu nhanh.

---

## 2. Sơ đồ 8 phân vùng và các điểm kết nối chính

```mermaid
flowchart TD
    ZH["Zone H: Client Platforms UI (@desktop va @mobile)"] --> ZG["Zone G: Client Core va Shared UI"]
    ZG --> ZA["Zone A: Shared Contracts va Persistence"]
    ZG -. "HTTP va WS" .-> ZB["Zone B: Server Edge, Auth va Transport"]
    ZB --> ZC["Zone C: Lobby va Match Orchestration"]
    ZB --> ZA
    ZC --> ZD["Zone D: Simulation Engine Core"]
    ZC --> ZF["Zone F: Bot AI va Runner"]
    ZC --> ZA
    ZD --> ZE["Zone E: Rules, Effects va Expansions"]
    ZD --> ZA
    ZE --> ZD
    ZF -. "Doc Fog-of-War snapshot" .-> ZD
    ZF -. "Gui PlayerCommand qua cong chung" .-> ZC
```

---

## 3. Danh mục 8 phân vùng (`A–H`)

| Mã | Tài liệu phân vùng | Phạm vi mã nguồn chính | Vai trò cốt lõi |
| --- | --- | --- | --- |
| **Zone A** | [zone-A-contracts-and-data.md](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/zone/zone-A-contracts-and-data.md) | `shared/contracts/*`, `server/db/*`, `server/config.ts` | Hợp đồng gói tin WS/API, lược đồ SQLite WAL, Vault AES-256-GCM và tầng Repository. |
| **Zone B** | [zone-B-edge-auth-and-transport.md](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/zone/zone-B-edge-auth-and-transport.md) | `server/index.ts`, `server/api/*`, `server/tunnel/*`, `server/ws/{socket_registry,room_transport,lobby_auth_service,ws_utils,protocol}.ts` | Khởi động máy chủ, xác thực cookie `httpOnly`, bảo vệ biên, giao vận WebSocket và tunnel. |
| **Zone C** | [zone-C-lobby-and-match-orchestration.md](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/zone/zone-C-lobby-and-match-orchestration.md) | `server/ws/{lobby_handler,lobby_room_service,game_handler,character_shoe_service,match_timer_coordinator,inactivity_timeout_service,match_persistence_service,table_state_presenter,combat_log_formatter}.ts`, `server/ws/log_formatters/*` | Phòng chờ, vòng đời trận đấu, hàng đợi lệnh, đồng hồ lượt, phục hồi snapshot và chiếu trạng thái. |
| **Zone D** | [zone-D-simulation-engine-core.md](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/zone/zone-D-simulation-engine-core.md) | `server/engine/{game_engine,index}.ts`, `server/engine/{types,board,deck,combat,phases,elimination,arena,state,utils}/*` | Lõi mô phỏng có thẩm quyền, vòng ghế, pha 0–3, bộ bài, xét loại, sàn bài và Fog-of-War. |
| **Zone E** | [zone-E-rules-effects-and-expansions.md](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/zone/zone-E-rules-effects-and-expansions.md) | `server/engine/{cards,events,expansions,interact}/*` | Registry thẻ/kỹ năng/bản mở rộng, sự kiện vòng, đường ống thực thi thẻ và ngăn xếp phản ứng. |
| **Zone F** | [zone-F-bot-ai-and-runner.md](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/zone/zone-F-bot-ai-and-runner.md) | `server/engine/bot/*`, `server/ws/bot_runner.ts` | Lập lịch nhịp độ bot, suy luận phe ẩn, chấm điểm mục tiêu và ra quyết định thuần theo Fog-of-War. |
| **Zone G** | [zone-G-client-core-and-shared.md](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/zone/zone-G-client-core-and-shared.md) | `client/src/{App.tsx,App.scss,main.tsx,index.css,vite-env.d.ts}`, `client/src/core/*`, `client/src/shared-ui/*` | Lõi máy khách, mạng WS, giữ phiên xuyên nền tảng, hoạt ảnh, `i18n` và primitive dùng chung. |
| **Zone H** | [zone-H-client-platforms-ui.md](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/zone/zone-H-client-platforms-ui.md) | `client/src/platforms/desktop/*`, `client/src/platforms/mobile/*` | Hai hệ giao diện 2-DOM tách biệt cho PC và điện thoại. |

---

## 4. Điểm giao tiếp liên phân vùng đang tồn tại (để nắm bức tranh thực tế)

Một số điểm liên kết chéo hiện đang chạy ổn định trong dự án, được ghi chú rõ tại đây để bạn không bất ngờ khi đọc luồng code:

1. `Zone B -> Zone E`: [server/index.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/index.ts#L21) đọc `getExpansionCatalog` từ `expansion_config.ts` để trả danh mục bản mở rộng cho `/api/status` và `/api/health`.
2. `Zone C -> Zone E`: các dịch vụ điều phối (`lobby_room_service.ts`, `table_state_presenter.ts`, `game_handler.ts`, `inactivity_timeout_service.ts`) đọc trực tiếp siêu dữ liệu tĩnh từ `CardRegistry`, `SkillRegistry`, `ExpansionManifestRegistry`, `SkillHooks` và `InteractManager.pruneStaleReactions`.
3. Vòng gọi `Zone D <-> Zone E`: `distance_calculator.ts -> skill_hooks.ts -> active_skills.ts -> target_validator.ts -> distance_calculator.ts` (lưu ý chỉ gọi trong thân hàm, không gọi ở mức khởi tạo module).
4. `Zone D -> Zone F`: [server/engine/index.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/index.ts#L3-L9) tái xuất `BotDecisionEngine` và `BotBeliefTracker` để tiện dùng cho script benchmark.

Xem thêm hướng dẫn đọc review nhanh theo phân vùng tại [PR_REVIEW_PLAYBOOK.md](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/zone/PR_REVIEW_PLAYBOOK.md).
