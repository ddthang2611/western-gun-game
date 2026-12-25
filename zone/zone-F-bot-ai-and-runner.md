# Zone F: Hệ thống Bot AI và điều phối nhịp độ

Tài liệu phân vùng mô tả thiết kế hiện hành, luồng thực thi thực tế, hợp đồng phụ thuộc, bất biến bắt buộc và tiêu chí kiểm duyệt cho **Zone F** trong bản đồ 8 phân vùng tại [README.md](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/zone/README.md).

---

## 1. Thiết kế hiện hành và phạm vi sở hữu

Zone F chịu trách nhiệm lập lịch từng bước hành động của bot theo nhịp sàn đấu và tính toán lệnh `PlayerCommand` hợp lệ thuần trên góc nhìn Fog-of-War. Toàn bộ mã nguồn thuộc Zone F tách làm hai tầng rõ rệt: tầng điều phối nhịp độ gắn phiên trận và tầng trí tuệ ra quyết định phi giao vận.

| Tệp mã nguồn | Thành phần chính | Trách nhiệm cốt lõi |
| --- | --- | --- |
| [bot_runner.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/bot_runner.ts) | `BotRunner`, `BotCommandExecutor` | Quản lý danh sách `BotDecisionEngine` theo phòng, chờ khóa nhịp `arenaChain`, giới hạn thử lại theo `stateSeq` và sinh lệnh dự phòng chống kẹt lượt. |
| [index.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/index.ts) | Barrel export nội bộ | Xuất `BotDecisionEngine`, `BotBeliefTracker`, `buildForcedCardFallback`, `hasSkill`, bộ chấm điểm thẻ/mục tiêu và kiểu dữ liệu bot. |
| [bot_decision_engine.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_decision_engine.ts) | `BotDecisionEngine` | Cổng quyết định trung tâm `decideNextCommand`, đồng bộ bộ nhớ lượt `BotTurnMemory`, ghi nhận lệnh bị từ chối và xác định `getExpectedActorIds`. |
| [bot_belief_tracker.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_belief_tracker.ts) | `BotBeliefTracker` | Cập nhật xác suất phe ẩn theo Bayesian từ sự kiện công khai, chuẩn hóa ràng buộc toàn bàn bằng IPF hai lượt, theo dõi `swingScores` và đếm màu bài cho `Peyote`. |
| [bot_target_scorer.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_target_scorer.ts) | `computeHostility`, `computeThreat`, `scoreAttackTarget`, `scoreJailTarget`, `scoreHealTarget`, `pickBestManipulationArea` | Chấm điểm thù địch theo vai trò và chế độ 3 người chơi, áp khóa an toàn chống bắn nhầm đồng minh hoặc phá thế thắng, tính lookahead khi tước bài. |
| [bot_card_evaluator.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_card_evaluator.ts) | `HERO_ROLE_TABLE`, `evaluateCharacterForRole`, `evaluateKeepValue`, `evaluateInPlayCardValue`, `estimateTargetDefense`, `evaluateBlueCardForJose` | Định giá tướng theo vai trò, giá trị giữ bài trên tay `0..100`, giá trị bài trước mặt và ước lượng năng lực phòng thủ mục tiêu. |
| [bot_reaction_solver.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_reaction_solver.ts) | `solveCharacterSelect`, `solveTurnStartChoice`, `solvePhase1Choice`, `solveActiveChain`, `solveReaction`, `solveNearDeathRescue` | Giải quyết 5 điểm ngắt và lựa chọn ngoài pha đánh bài chính, gồm chọn tướng, đầu lượt, pha 1, chuỗi tương tác đang mở và phản ứng phòng thủ/cứu tử. |
| [bot_action_planner.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_action_planner.ts) | `planPhase2Action`, `solvePhase3Discard`, `buildForcedCardFallback` | Sinh toàn bộ ứng viên hợp lệ trong pha 2 từ lá xanh sẵn sàng, bài trên tay và kỹ năng chủ động; xử lý xả bài pha 3 và fallback bắt buộc cho `Law of the West`. |
| [bot_state_utils.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_state_utils.ts) | `hasSkill`, `isEquipmentEffective`, `isImmuneToCard`, `calculateDistance`, `getWeaponRange`, `getBangLimit`, `isCardBlockedByEvent`, `buildCommandSignature` | Tập hàm thuần chỉ đọc trên `SanitizedGameState` tính khoảng cách giả định, tầm súng, hạn mức `BANG!`, miễn nhiễm `Apache Kid` và chữ ký khử trùng lệnh. |
| [bot_types.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_types.ts) | `BotDifficulty`, `BotRoleBelief`, `BotTurnMemory`, `BotActionCandidate`, `BotDecisionContext`, `InPlayCardEntry`, `BOT_MAX_ACTIONS_PER_TURN` | Định nghĩa cấu trúc dữ liệu nội bộ Zone F và ngưỡng trần `BOT_MAX_ACTIONS_PER_TURN = 16`. |

---

## 2. Luồng code chạy thực tế (Runtime Flow)

Mỗi phòng có bot khởi tạo một thực thể `BotRunner` trong `GameSessionManager.startGame` hoặc `GameSessionManager.restoreSessionFromDb`; mọi bot runtime đều chạy ở mức `"hard"`. Sau mỗi lần phát trạng thái hoặc sự kiện, Zone C kích hoạt `BotRunner` lập lịch đúng một lệnh tiếp theo và thực thi qua cổng chung `GameEngine.handleCommand`.

```mermaid
flowchart LR
    C1["Zone C: GameSessionManager.broadcastGameSnapshot / emitDomainEvents"] --> R1["BotRunner.observeEvents"]
    R1 --> F1["GameEngine.filterEventForPlayer + getFilteredSnapshot"]
    F1 --> B1["BotDecisionEngine.observe -> BotBeliefTracker"]
    C1 --> R2["BotRunner.scheduleNextStep"]
    R2 --> G1{"Arena SETTLING, Phase0 hay stepLockUntil?"}
    G1 -- "Co" --> R2
    G1 -- "Khong" --> P1["Probe expectedActors qua getFilteredSnapshot(firstBotId)"]
    P1 --> T1["Timer DELAY_THINK_MS = 1400ms -> BotRunner.runSingleStep"]
    T1 --> F2["GameEngine.getFilteredSnapshot(activeBotId)"]
    F2 --> D1["BotDecisionEngine.decideNextCommand"]
    D1 --> S1["Point 1,4,5,2,3: bot_reaction_solver"]
    D1 --> S2["Point 6: planPhase2Action / solvePhase3Discard"]
    S1 --> E1["Zone C: handleBotCommand -> GameEngine.handleCommand"]
    S2 --> E1
    E1 -- "Thanh cong" --> C1
    E1 -- "That bai" --> K1["recordRejection + retryCounts <= 3 sau 120ms"]
    K1 -- "Con luot thu" --> T1
    K1 -- "Vuot 3 lan" --> FB["BotRunner.buildSafeFallback -> buildForcedCardFallback"]
    FB --> E1
```

Trình tự xử lý chi tiết theo từng bước `tệp -> hàm`:

1. **Khởi tạo và nạp lại phiên**: [game_handler.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/game_handler.ts#L431-L434) (`GameSessionManager.startGame`) tạo `new BotRunner(botIds)` khi phòng có bot; [game_handler.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/game_handler.ts#L296-L308) (`GameSessionManager.restoreSessionFromDb`) dựng lại `BotRunner` và nạp lại lịch sử sự kiện đã khôi phục qua `runner.observeEvents(restoredEvents, engine)` trước khi gọi `syncBotRunner`.
2. **Quan sát sự kiện công khai**: [game_handler.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/game_handler.ts#L634-L637) (`emitDomainEvents`) gọi [bot_runner.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/bot_runner.ts#L46-L58) (`BotRunner.observeEvents`). Với từng `botId`, hàm lọc từng sự kiện qua `engine.filterEventForPlayer(ev, botId)` rồi chuyển mảng sự kiện đã lọc kèm `engine.getFilteredSnapshot(botId)` vào [bot_decision_engine.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_decision_engine.ts#L58-L80) (`BotDecisionEngine.observe`).
3. **Cập nhật niềm tin phe ẩn và bộ đếm kỹ năng**: `BotDecisionEngine.observe` gọi `syncTurnMemory`, đồng bộ snapshot với `BotBeliefTracker.syncWithSnapshot`, cộng bộ đếm `docHolydayUsed`/`joseDelgadoUsed` theo sự kiện `ACTIVE_SKILL_USED` và `DOC_HOLYDAY_BANG`, sau đó chạy [bot_belief_tracker.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_belief_tracker.ts#L105-L121) (`BotBeliefTracker.observeEvents`). Tại đây `recordCardsFromEvent` cập nhật số lá đỏ/đen đã lộ, `processEventForBeliefs` nhân trọng số likelihood cho các hành vi công kích, tước bài, gắn `Jail`, hồi máu và AOE, rồi `enforceGlobalConstraints` chuẩn hóa xác suất bằng hai lượt IPF theo số ghế phe ẩn còn lại từ `SetupDealer.getRoleDistribution`.
4. **Lập lịch tôn trọng nhịp sàn đấu**: [game_handler.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/game_handler.ts#L72-L100) (`syncBotRunner`) gọi [bot_runner.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/bot_runner.ts#L61-L100) (`BotRunner.scheduleNextStep`). Nếu trận chưa kết thúc và không tạm dừng, `BotRunner` kiểm tra `arenaChain?.status === "SETTLING"`, `pendingPhase0Continuation` (chờ tối thiểu `120 ms` cộng `150 ms` sau `settleUntil`) hoặc `stepLockUntil > now` (chờ tối thiểu `120 ms` cộng `120 ms` sau `stepLockUntil`) rồi tự lên lịch lại. Khi sàn sẵn sàng, `BotRunner` lấy `probeSnap = engine.getFilteredSnapshot(firstBotId)`, tìm danh sách tác nhân đang cần hành động qua [bot_decision_engine.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_decision_engine.ts#L162-L186) (`BotDecisionEngine.getExpectedActorIds`), chọn `activeBotId` đầu tiên thuộc danh sách bot và đặt hẹn giờ `DELAY_THINK_MS = 1400` để chạy `runSingleStep`.
5. **Cổng quyết định 6 điểm ưu tiên**: [bot_runner.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/bot_runner.ts#L110-L161) (`BotRunner.runSingleStep`) kiểm tra lại điều kiện dừng và khóa nhịp, lấy `snap = engine.getFilteredSnapshot(botId)` rồi gọi [bot_decision_engine.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_decision_engine.ts#L97-L159) (`BotDecisionEngine.decideNextCommand`). Thứ tự phân nhánh bắt buộc như sau:
   - Điểm 1 (`matchPhase === "CHARACTER_SELECT"`): [bot_reaction_solver.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_reaction_solver.ts#L28-L51) (`solveCharacterSelect`) xếp hạng ứng viên bằng `evaluateCharacterForRole` và trả về `SELECT_CHARACTERS`.
   - Kiểm tra còn sống và dựng `BotDecisionContext` qua `buildContext`.
   - Điểm 4 (chuỗi ngắt `pendingLuckyDukePick`, `pendingElGringoPick`, `pendingBrawlPick`, `generalStore`): [bot_reaction_solver.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_reaction_solver.ts#L305-L400) (`solveActiveChain`) trả về `SELECT_STOLEN_CARD`, có cân nhắc đẩy lá giá trị thấp lên đầu chồng bỏ bài cho `Lucky Duke` và cộng điểm ngăn bài cho `General Store`.
   - Điểm 5 (phản ứng `pendingReactionTargets.length > 0 || myPendingReaction`): [bot_reaction_solver.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_reaction_solver.ts#L403-L607) (`solveReaction`) xử lý `NEAR_DEATH_RESCUE` (`solveNearDeathRescue`), `EVENT_DALTONS_DISCARD`, rút miễn phí `Barrel`/`Jourdonnais`, `EVENT_RUSSIAN_ROULETTE`, `DUEL_RESPONSE`, `INDIANS_DEFENSE` và bài chặn `MISSED` gồm khóa cam kết 2 `Missed!` cho `Slab the Killer`/`Sniper`.
   - Điểm 2 (`pendingTurnStartChoice`): [bot_reaction_solver.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_reaction_solver.ts#L54-L134) (`solveTurnStartChoice`) chọn tướng sao chép cho `Vera Custer` hoặc chuyển máu cho `Blood Brothers`.
   - Điểm 3 (`pendingPhase1Choice`): [bot_reaction_solver.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_reaction_solver.ts#L137-L302) (`solvePhase1Choice`) xử lý `PEYOTE_GUESS`, `KIT_CARLSON_PICK`, `RANCH_EXCHANGE` và `CHOOSE_DRAW_OPTION`.
   - Điểm 6 (lượt chính của bot): pha 3 gọi [bot_action_planner.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_action_planner.ts#L47-L66) (`solvePhase3Discard`) giữ bài theo `evaluateKeepValue` và tôn trọng trần tay 10 lá của `Sean Mallory`; pha 2 gọi [bot_action_planner.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_action_planner.ts#L69-L120) (`planPhase2Action`).
6. **Lập kế hoạch pha 2 và chấm điểm mục tiêu**: `planPhase2Action` kiểm tra trần `BOT_MAX_ACTIONS_PER_TURN = 16`, thu thập ứng viên từ `collectReadyGreenCandidates`, `collectHandCardCandidates` (bài rút, trang bị/phán xét qua `evaluateEquipOrJudgement`, hồi máu, cướp/hủy, AOE, `Duel`, `Punch`, `Springfield`, `BANG!`/`Ricochet`/`Sniper`) và `collectActiveSkillCandidates` (`Chuck Wengam`, `Jose Delgado`, `Sid Ketchum`, `Doc Holyday`). Điểm mục tiêu được tính qua [bot_target_scorer.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_target_scorer.ts#L95-L259) (`computeHostility`, `scoreAttackTarget`), ưu tiên cộng `+120` cho `forcedPlayCardId`, cộng `+35` nếu xả hết tay cho `Suzy Lafayette`, loại ứng viên có `score <= 4` hoặc nằm trong `turnMemory.rejectedSignatures`, và gọi `buildForcedCardFallback` nếu không có ứng viên khả thi khi đang bị ràng buộc `Law of the West`.
7. **Thực thi, thử lại và lớp dự phòng chống kẹt lượt**: `BotRunner.runSingleStep` gọi callback `executeCommand(botId, cmd)` trỏ tới [game_handler.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/game_handler.ts#L103-L129) (`GameSessionManager.handleBotCommand`). Nếu `engine.handleCommand` thành công, Zone C xóa đồng hồ chờ, lưu DB, phát sự kiện và broadcast snapshot để lặp lại bước 4. Nếu thất bại, `BotRunner` gọi `bot.recordRejection(snap.stateSeq, cmd)` và tăng `retryCounts` theo khóa `${snap.stateSeq}:${botId}`. Trong tối đa `MAX_RETRIES_PER_SEQ = 3` lần, bot thử lại sau `120 ms` với chữ ký bị từ chối đã được loại trừ; vượt quá 3 lần, `BotRunner` chuyển sang [bot_runner.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/bot_runner.ts#L163-L341) (`BotRunner.buildSafeFallback`) để phát lệnh giải kẹt tối thiểu hợp lệ, cuối cùng vẫn có lớp bảo vệ ngoài từ Zone C tại [match_timer_coordinator.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/match_timer_coordinator.ts#L13-L209) (`BOT_ACTION_TIMEOUT_MS = 20_000`).

---

## 3. Lộ trình đọc mã nguồn nhanh (Read-First Path)

Đọc theo đúng thứ tự 5 điểm sau để nắm toàn bộ Zone F trước khi thay đổi logic hoặc điều tra lỗi:

1. [bot_runner.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/bot_runner.ts#L46-L161) (`observeEvents`, `scheduleNextStep`, `runSingleStep`) và [bot_runner.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/bot_runner.ts#L163-L341) (`buildSafeFallback`): nắm nhịp lập lịch, khóa `arenaChain`, cơ chế retry `MAX_RETRIES_PER_SEQ = 3` và fallback chống deadlock.
2. [bot_decision_engine.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_decision_engine.ts#L58-L201) (`observe`, `recordRejection`, `decideNextCommand`, `getExpectedActorIds`, `syncTurnMemory`): nắm thứ tự ưu tiên 6 điểm ra quyết định và vòng đời bộ nhớ lượt theo `roundNumber:turnPlayerId` và `stateSeq`.
3. [bot_belief_tracker.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_belief_tracker.ts#L68-L121) và [bot_belief_tracker.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_belief_tracker.ts#L180-L379) (`processEventForBeliefs`, `enforceGlobalConstraints`): nắm cách cập nhật xác suất phe ẩn từ sự kiện công khai mà không đọc trạng thái nội bộ.
4. [bot_target_scorer.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_target_scorer.ts#L95-L259) (`computeHostility`, `scoreAttackTarget`) và [bot_target_scorer.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_target_scorer.ts#L329-L422) (`pickBestManipulationArea`, `computeStripUnlockBonus`): nắm chiến thuật theo 4 vai trò, luật 3 người chơi, các khóa an toàn chống bắn nhầm và tính toán tước bài mở tầm bắn.
5. [bot_reaction_solver.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_reaction_solver.ts#L305-L667) (`solveActiveChain`, `solveReaction`, `solveNearDeathRescue`) song song với [bot_action_planner.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_action_planner.ts#L47-L387) (`solvePhase3Discard`, `planPhase2Action`, `buildForcedCardFallback`): nắm toàn bộ quyết định phản ứng, lập kế hoạch pha 2 và xử lý lá bắt buộc đánh.

---

## 4. Hợp đồng vào/ra và ranh giới phụ thuộc

### Đầu vào và đầu ra của Zone F

- **Đầu vào từ Zone C tới `BotRunner`**: danh sách `botPlayerIds`, đối tượng `GameEngine`, danh sách `DomainEvent[]`, hàm kiểm tra tạm dừng `isPaused: () => boolean` và callback `executeCommand: BotCommandExecutor`.
- **Đầu vào từ Zone D tới `server/engine/bot/*`**: duy nhất bản chiếu đã lọc `SanitizedGameState` từ `GameEngine.getFilteredSnapshot(botId)` và sự kiện đã lọc `DomainEvent[]` từ `GameEngine.filterEventForPlayer(ev, botId)`.
- **Đầu ra của Zone F**: lệnh chuẩn `PlayerCommand` (gồm `SELECT_CHARACTERS`, `SELECT_STOLEN_CARD`, `RESOLVE_REACTION`, `RESOLVE_TURN_START`, `RESOLVE_PHASE_1`, `PLAY_CARD`, `ACTIVATE_GREEN_CARD`, `USE_ACTIVE_SKILL`, `DISCARD_CARD`, `END_TURN`) hoặc `null`, luôn nộp qua `BotCommandExecutor` để đi qua `GameEngine.handleCommand`.
- **Xuất khẩu cho công cụ kiểm thử**: [index.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/index.ts#L3-L9) tái xuất `BotDecisionEngine`, `BotBeliefTracker` và các kiểu liên quan để bộ benchmark [benchmark_bot_ai.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/scripts/benchmark_bot_ai.ts) chạy đối đầu độc lập không cần WebSocket.

### Đối chiếu ranh giới trong hệ 8 phân vùng A-H

| Phân vùng liên quan | Chiều tương tác thực tế với Zone F | Quy tắc biên |
| --- | --- | --- |
| **Zone A** (`shared/contracts/*`, `server/db/*`) | Không import trực tiếp từ `server/db/*` hoặc `server/config.ts`; sử dụng gián tiếp kiểu hợp đồng lệnh/sự kiện thông qua kiểu lõi Zone D. | Cấm truy cập SQLite, Vault hoặc cấu hình hạ tầng trong Zone F. |
| **Zone B** (Edge, Auth, Transport) | Không phụ thuộc. | Cấm import Express, WebSocket socket gốc, cookie, auth hay `RoomTransport` trong Zone F. |
| **Zone C** ([game_handler.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/game_handler.ts), [match_timer_coordinator.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/match_timer_coordinator.ts)) | Zone C sở hữu vòng đời `BotRunner` (`startGame`, `restoreSessionFromDb`, `syncBotRunner`, `handleBotCommand`, `emitDomainEvents`, `clearBotRunner`) và hỏi `hasBots`/`isBot` trong `MatchTimerCoordinator` để chọn `BOT_ACTION_TIMEOUT_MS = 20_000`. | Zone F không import ngược `GameSessionManager` hay `RoomTransport`; mọi thực thi lệnh phải đi qua callback `BotCommandExecutor`. |
| **Zone D** ([game_engine.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/game_engine.ts), [fog_of_war.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/state/fog_of_war.ts), `setup_dealer.ts`, `types/*`) | `server/engine/bot/*` chỉ đọc kiểu `SanitizedGameState`, `SanitizedPlayerState`, `DomainEvent`, `PlayerCommand`, `EngineCard`, `EngineCharacter`, `RoleType` và hàm tĩnh `SetupDealer.getRoleDistribution`. Riêng `BotRunner` đọc `engine.getState()` chỉ cho cờ nhịp/vòng đời (`gameOver`, `matchPhase`, `players.has`, `arenaChain`, `pendingPhase0Continuation`), rồi luôn lọc qua `getFilteredSnapshot` và `filterEventForPlayer`. | Tuyệt đối cấm truyền `SimulationState`, bài trên tay đối thủ hoặc vai trò chưa lộ vào bất kỳ hàm nào trong `server/engine/bot/*`; cấm mutate trạng thái engine trực tiếp. |
| **Zone E** ([card_registry.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/cards/card_registry.ts), [event_rule_registry.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/events/event_rule_registry.ts)) | `server/engine/bot/*` chỉ gọi truy vấn tĩnh chỉ đọc trên `CardRegistry` và `EventRuleRegistry` để đồng bộ luật lá bài và sự kiện vòng hiện hành. | Cấm gọi handler thực thi hiệu ứng hoặc thay đổi registry từ Zone F. |
| **Zone G, Zone H** (Client) | Không phụ thuộc. | Cấm mọi tham chiếu hai chiều giữa Zone F và `client/src/*`. |

---

## 5. Bất biến bắt buộc và các điểm dễ phát sinh lỗi

### Bất biến kiến trúc bắt buộc

1. **Cách ly Fog-of-War tuyệt đối**: Mọi mô-đun trong `server/engine/bot/*` chỉ nhận `SanitizedGameState` và `DomainEvent` đã lọc bởi `FogOfWarFilter`. Trong [bot_runner.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/bot_runner.ts), `engine.getState()` chỉ được dùng để kiểm tra trạng thái kết thúc trận, sự tồn tại của `botId` và khóa nhịp `arenaChain`/`pendingPhase0Continuation`, tuyệt đối không rò rỉ thông tin ẩn vào `BotDecisionEngine` hoặc `buildSafeFallback`.
2. **Thẩm định lệnh qua cổng chung duy nhất**: Bot không bao giờ gọi `routeCommand` nội bộ hay sửa trực tiếp `SimulationState`; mọi lệnh kể cả fallback bắt buộc đi qua `BotCommandExecutor` -> `GameSessionManager.handleBotCommand` -> `GameEngine.handleCommand`.
3. **Đảm bảo không kẹt lượt trên mọi pha**: Phải duy trì đầy đủ 4 lớp chống deadlock đồng bộ: bộ nhớ `rejectedSignatures` theo `stateSeq`, giới hạn `BOT_MAX_ACTIONS_PER_TURN = 16`, vòng thử lại tối đa `MAX_RETRIES_PER_SEQ = 3` rơi về `BotRunner.buildSafeFallback` (và `buildForcedCardFallback` cho `Law of the West`), cùng lưới an toàn cuối `BOT_ACTION_TIMEOUT_MS = 20_000` ở Zone C.
4. **Khớp thứ tự ưu tiên tác nhân giữa 3 nơi**: Thứ tự ưu tiên `CHARACTER_SELECT -> ActiveChain -> PendingReaction -> TurnStartChoice -> Phase1Choice -> TurnPlayer` phải đồng nhất giữa `BotDecisionEngine.decideNextCommand`, `BotDecisionEngine.getExpectedActorIds` và `MatchTimerCoordinator.getExpectedActorIds`.
5. **Khóa an toàn chiến thuật theo vai trò**: Các ngưỡng chặn trong `scoreAttackTarget` và `scoreAoeAttack` gồm `sheriff` không bắn kết liễu người có `pDeputy >= 0.28` hoặc AOE khi `pDeputy >= 0.35`, `renegade` không kết liễu `sheriff` khi còn `outlaw` sống, và chế độ 3 người không tự ý kết liễu mục tiêu ngoài con mồi khi con mồi còn khỏe phải được bảo toàn khi chỉnh trọng số.

### Các điểm dễ phát sinh lỗi khi chỉnh sửa

- **Lệch chữ ký phản hồi khi thêm loại lá, kỹ năng hoặc ngắt mới**: Thêm một loại `activeChain`, `pendingPhase1Choice`, `pendingTurnStartChoice` hoặc `PendingReaction` ở Zone D/E mà không cập nhật đồng thời `BotDecisionEngine.getExpectedActorIds`, `bot_reaction_solver.ts` và `BotRunner.buildSafeFallback` sẽ làm bot đứng im chờ `BOT_ACTION_TIMEOUT_MS = 20_000` mới bật fallback từ Zone C.
- **Lệch ngữ nghĩa `EventRuleRegistry.canPlayCard`**: Hàm `EventRuleRegistry.canPlayCard(snapshot, player, card)` trả về `string | null` với chuỗi khác rỗng mang nghĩa bị chặn, được bọc trong [bot_state_utils.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_state_utils.ts#L225-L239) (`isCardBlockedByEvent`). Đảo ngược điều kiện boolean sẽ khiến bot chặn nhầm mọi lá bài hoặc đánh bài phạm luật sự kiện.
- **Khác biệt loại lệnh xả bài pha 3 giữa đường chính và fallback**: [bot_action_planner.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_action_planner.ts#L61-L65) (`solvePhase3Discard`) gửi `DISCARD_CARD` kèm `discardCardIds`, còn [bot_runner.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/bot_runner.ts#L332) (`buildSafeFallback`) gửi `END_TURN` kèm `discardCardIds`. Mọi thay đổi hợp đồng pha 3 ở Zone D cần đối chiếu cả hai đường này.
- **Trình dò `firstBotId` trong `BotRunner.scheduleNextStep`**: [bot_runner.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/bot_runner.ts#L89-L95) dùng `engine.getFilteredSnapshot(firstBotId)` để đọc danh sách tác nhân kỳ vọng công khai. Nếu trường chờ mới trên `SanitizedGameState` chỉ được chiếu riêng cho từng người chơi thay vì chiếu công khai tới mọi người trong phòng, `probeSnap` sẽ không phát hiện ra bot thứ hai đang tới lượt.
- **Quên đồng bộ đếm kỹ năng giới hạn lượt hoặc `buildCommandSignature`**: `docHolydayUsed` và `joseDelgadoUsed` chỉ tăng khi `BotDecisionEngine.observe` nhận đúng tên sự kiện/kỹ năng; nếu đổi tên `payload.skill` ở Zone E hoặc thêm trường mới vào `PlayerCommand` mà không đưa vào [bot_state_utils.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_state_utils.ts#L288-L303) (`buildCommandSignature`), bot có thể lặp lệnh bị từ chối cho tới khi chạm `MAX_RETRIES_PER_SEQ`.
- **Rò rỉ timer khi dừng hoặc khôi phục phòng**: `BotRunner.armTimer` gọi `timer.unref?.()`, nhưng mọi đường hủy phòng, tạm dừng trận hoặc kết thúc trận đều phải gọi `BotRunner.stop()` để hủy timeout cũ và xóa `retryCounts`, tránh lệnh trễ bắn vào phiên trận mới.

---

## 6. Quy tắc cập nhật zone và bảng kiểm duyệt PR

### Quy tắc cập nhật ngay trong phiên code

- Bắt buộc cập nhật đồng bộ tệp [zone-F-bot-ai-and-runner.md](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/zone/zone-F-bot-ai-and-runner.md) ngay trong cùng phiên lập trình khi thay đổi bất kỳ mục nào sau: thêm/xóa tệp trong `server/engine/bot/*`, đổi nhịp hoặc cơ chế retry/fallback của `BotRunner`, đổi thứ tự ưu tiên 6 điểm trong `BotDecisionEngine`, thêm xử lý loại ngắt/kỹ năng/sự kiện mới, thay đổi mô hình suy luận phe ẩn hoặc thay đổi ranh giới với Zone C/D/E.
- Không dồn việc cập nhật tài liệu sang bước review PR; PR chỉ đạt chuẩn hoàn tất khi mã nguồn thực thi và mô tả trong tệp này khớp 100%, tuân thủ quy trình tại [PR_REVIEW_PLAYBOOK.md](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/zone/PR_REVIEW_PLAYBOOK.md).

### 6 câu hỏi kiểm duyệt PR bắt buộc cho Zone F

1. Mọi mã nguồn trong `server/engine/bot/*` có chỉ đọc `SanitizedGameState` và sự kiện đã qua `FogOfWarFilter`, hoàn toàn không rò rỉ vai trò ẩn hay bài trên tay đối thủ từ `SimulationState` không?
2. Mọi lệnh bot sinh ra ở cả nhánh quyết định chính lẫn `buildSafeFallback`/`buildForcedCardFallback` có đi qua cổng thẩm định chung `BotCommandExecutor` -> `GameEngine.handleCommand` không?
3. Nếu PR thêm trạng thái chờ, phản ứng, lá bài, kỹ năng hoặc sự kiện mới, cả 3 vị trí (`BotDecisionEngine.getExpectedActorIds`, `bot_reaction_solver.ts`/`bot_action_planner.ts`, `BotRunner.buildSafeFallback`) đã được cập nhật đồng bộ chưa?
4. `buildCommandSignature` và `BotTurnMemory.rejectedSignatures` có phân biệt đủ mọi tham số lệnh mới để ngăn vòng lặp retry trên cùng `stateSeq` và bảo đảm không phát sinh deadlock không?
5. Thay đổi trọng số ở `bot_belief_tracker.ts`, `bot_card_evaluator.ts` hoặc `bot_target_scorer.ts` có giữ nguyên các khóa an toàn theo vai trò và không tạo phụ thuộc ngược sang Zone B, Zone G hoặc Zone H không?
6. Tệp [zone-F-bot-ai-and-runner.md](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/zone/zone-F-bot-ai-and-runner.md) (và tệp zone liền kề nếu là Cross-Zone PR) đã được cập nhật đồng bộ với mã nguồn thực tế chưa?

### Lệnh kiểm tra khuyến nghị

- Kiểm tra kiểu dữ liệu TypeScript toàn máy chủ:

```bash
npx tsc --noEmit -p tsconfig.json
```

- Chạy bộ kiểm thử đơn vị chiến thuật và giả lập giải đấu bot không deadlock (yêu cầu danh mục DB đã giải khóa):

```bash
npx tsx scripts/benchmark_bot_ai.ts --matches=24
```

- So sánh A/B hiệu năng giữa cấu hình `"hard"` và `"normal"` khi thay đổi heuristic chấm điểm hoặc suy luận phe ẩn:

```bash
npx tsx scripts/benchmark_bot_ai.ts --compare-ab --matches=24
```
