# Zone D: Động cơ mô phỏng lõi (Authoritative Simulation Engine Core)

Tài liệu đặc tả thiết kế hiện hành, luồng thực thi, ranh giới phụ thuộc, bất biến và tiêu chuẩn kiểm duyệt cho phân vùng lõi mô phỏng của `western-gun-game`.

---

## 1. Thiết kế hiện hành và phạm vi sở hữu

`Zone D` là máy trạng thái mô phỏng có thẩm quyền chạy hoàn toàn trong bộ nhớ, độc lập với giao vận mạng và tầng lưu trữ. Toàn bộ lệnh của người chơi và bot đi qua cổng duy nhất `GameEngine.handleCommand`, biến đổi trực tiếp `SimulationState`, phát ra mảng `DomainEvent`, cập nhật chuỗi sàn bài `ArenaChainState` và xuất bản chiếu `SanitizedGameState` đã lọc qua `FogOfWarFilter`.

Phạm vi sở hữu gồm 23 tệp:

| Nhóm chức năng | Tệp mã nguồn | Trách nhiệm cốt lõi |
| --- | --- | --- |
| Điểm vào và bộ định tuyến | [game_engine.ts](../server/engine/game_engine.ts), [index.ts](../server/engine/index.ts) | Khởi tạo trận, chống trùng lệnh, kiểm tra `stateSeq`, định tuyến 10 loại lệnh, chốt điều kiện thắng, tuần tự hóa và phục hồi trạng thái; `index.ts` chỉ tái xuất `GameEngine`. |
| Hợp đồng kiểu nội bộ | [state.ts](../server/engine/types/state.ts), [actions.ts](../server/engine/types/actions.ts), [cards.ts](../server/engine/types/cards.ts), [interactions.ts](../server/engine/types/interactions.ts) | Định nghĩa `SimulationState` (gồm `pendingAoeQueue`), `EnginePlayer`, `PlayerCommand`, `CommandResult`, `DomainEvent`, `EngineCard`, `PendingReaction`, `PendingAoeQueueState` và `PendingInteraction`. |
| Vòng ghế và khoảng cách | [seat_manager.ts](../server/engine/core/board/seat_manager.ts), [distance_calculator.ts](../server/engine/core/board/distance_calculator.ts) | Duyệt người chơi còn sống mặc định theo chiều kim đồng hồ và theo chiều `direction` tại `getNextTurnPlayer`, phân tách người chơi hồn ma, tính khoảng cách bàn chơi và tầm bắn vũ khí hiệu lực. |
| Bộ bài và chia bài đầu trận | [deck_manager.ts](../server/engine/core/deck/deck_manager.ts), [setup_dealer.ts](../server/engine/core/deck/setup_dealer.ts) | Xáo bài bằng CSPRNG, rút bài, xáo lại chồng bài bỏ xuống đáy chồng rút, định tuyến nơi bỏ bài theo luật sự kiện, chia vai trò, tính `maxHp`, chọn nhân vật và phát bài khởi đầu. |
| Giới hạn bắn và kiểm tra mục tiêu | [bang_limiter.ts](../server/engine/core/combat/bang_limiter.ts), [target_validator.ts](../server/engine/core/combat/target_validator.ts) | Kiểm tra hạn mức `BANG!` trong lượt và thẩm định hợp lệ mục tiêu theo khoảng cách, tầm vũ khí, vùng bài `HAND`, `EQUIPMENT`, `GREEN`, `JUDGEMENT`. |
| Chu trình lượt và pha 0–3 | [turn_manager.ts](../server/engine/core/phases/turn_manager.ts), [judgement_phase.ts](../server/engine/core/phases/judgement_phase.ts), [phase1_draw_resolver.ts](../server/engine/core/phases/phase1_draw_resolver.ts), [phase1_draw_helpers.ts](../server/engine/core/phases/phase1_draw_helpers.ts), [phase3_discard_service.ts](../server/engine/core/phases/phase3_discard_service.ts) | Điều phối mở lượt, xét `Dynamite` và `Jail` ở pha 0, rút bài và lựa chọn tương tác ở pha 1, kiểm soát xả bài dư và kết thúc lượt ở pha 3. |
| Xét loại và điều kiện thắng | [elimination_handler.ts](../server/engine/core/elimination/elimination_handler.ts), [win_condition.ts](../server/engine/core/elimination/win_condition.ts) | Xử lý loại người chơi, nhặt bài Vulture Sam, thưởng truy nã Outlaw, hồi máu và rút bài phản ứng tử vong, phạt Sheriff bắn Deputy và xét thắng 3 người hoặc 4–8 người. |
| Sàn bài trung tâm | [arena_chain_manager.ts](../server/engine/core/arena/arena_chain_manager.ts) | Quản trị máy trạng thái `IDLE -> ACTIVE_CHAIN -> SETTLING -> IDLE`, dọn phán xét cũ qua `pruneResolvedChecks` với bộ đếm `arenaStepSeq` tăng đơn điệu, khóa nhịp theo từng bước bay bài (`ARENA_CHECK_READ_PAUSE_MS = 4200`, `ARENA_HOLD_CHECK_MS = 4500`, `ARENA_MULTI_CHECK_EXTRA_MS = 600`) và tự gỡ khóa khi hết thời gian chờ. |
| Bộ lọc thông tin ẩn và tác nhân chờ | [fog_of_war.ts](../server/engine/core/state/fog_of_war.ts), [expected_actors.ts](../server/engine/core/state/expected_actors.ts) | Chiếu `SimulationState` thành `SanitizedGameState` theo từng `targetPlayerId`, che giấu payload bí mật của `DomainEvent` và xác định danh sách người chơi cần hành động. |
| Tiện ích trang bị và vùng bài | [inventory.ts](../server/engine/core/utils/inventory.ts) | Chuẩn hóa tên trang bị, gom danh sách trang bị không trùng lặp, tháo trang bị theo mã thẻ và dò thẻ mục tiêu trên bàn. |

---

## 2. Luồng code chạy thực tế (Runtime Flow)

```mermaid
flowchart LR
    CMD["PlayerCommand"] --> HC["GameEngine.handleCommand"]
    HC --> GUARD["Kiem tra player, commandId, gameOver, stateSeq"]
    GUARD --> AG["ArenaChainManager.checkCommandAllowed"]
    AG --> RC["GameEngine.routeCommand"]

    RC -->|"SELECT_CHARACTERS"| SD["SetupDealer.resolveCharacterSelection"]
    RC -->|"RESOLVE_REACTION / SELECT_STOLEN_CARD"| IM1["InteractManager (Zone E)"]
    RC -->|"RESOLVE_TURN_START"| EE["EventEngine.resolveTurnStartChoice (Zone E)"]
    RC -->|"RESOLVE_PHASE_1"| P1["TurnManager.resolvePhase1Choice"]
    RC -->|"PLAY_CARD / ACTIVATE_GREEN_CARD / USE_ACTIVE_SKILL"| IM2["InteractManager (Zone E)"]
    RC -->|"DISCARD_CARD / END_TURN"| P3["TurnManager / Phase3DiscardService"]

    SD -->|"Du nguoi chon"| ST["TurnManager.startTurn"]
    P3 -->|"Ket luot"| ANT["TurnManager.advanceToNextTurn"]
    ANT --> ST
    ST --> P0["JudgementPhase.executePhase0"]
    P0 -->|"Khong cho pacing"| P1E["Phase1DrawResolver.executePhase1"]
    P0 -->|"Co arena pacing"| P0C["pendingPhase0Continuation"]
    P0C -->|"completeArenaSettling"| P1E

    IM1 --> POST["appendWinEventIfNeeded -> resumePhase0IfReady"]
    EE --> POST
    P1 --> POST
    IM2 --> POST
    P1E --> POST
    POST --> DEAD["Tu chuyen luot neu turnPlayer.isDead"]
    DEAD --> FIN["ArenaChainManager.finalizeAfterCommand"]
    FIN --> SEQ["Tang stateSeq -> recordCommandId"]
    SEQ --> FOW["FogOfWarFilter.projectStateForPlayer / filterEventForPlayer"]
```

Chi tiết từng chặng `tệp -> hàm`:

1. **Khởi tạo trận đấu**:
   - [game_engine.ts](../server/engine/game_engine.ts#L100-L217) `GameEngine.startMatch` đặt lại toàn bộ biến trạng thái, dựng chồng bài qua [setup_dealer.ts](../server/engine/core/deck/setup_dealer.ts#L109-L111) `SetupDealer.buildDeck`, dựng chồng sự kiện qua `EventEngine.setupEventDeck` và phân vai, chỗ ngồi, ứng viên nhân vật qua [setup_dealer.ts](../server/engine/core/deck/setup_dealer.ts#L189-L363) `SetupDealer.initializePlayers`.
   - Nếu bật chọn nhân vật, `matchPhase` đặt là `"CHARACTER_SELECT"` và phát `CHARACTER_SELECT_STARTED`. Nếu tắt, `matchPhase` đặt là `"PLAYING"`, gọi [turn_manager.ts](../server/engine/core/phases/turn_manager.ts#L53-L131) `TurnManager.startTurn` cho `sheriffId`, gọi `appendWinEventIfNeeded` và `ArenaChainManager.finalizeAfterCommand`.
2. **Cổng thẩm định trước định tuyến**:
   - [game_engine.ts](../server/engine/game_engine.ts#L238-L275) `GameEngine.handleCommand` kiểm tra lần lượt: tồn tại `playerId`, trùng lặp khóa `${playerId}:${commandId}` trong `processedCommandSet`, trận đã kết thúc, khớp `expectedStateSeq` với `state.stateSeq` trừ lệnh `SELECT_CHARACTERS`, và khóa sàn bài tại [arena_chain_manager.ts](../server/engine/core/arena/arena_chain_manager.ts#L264-L314) `ArenaChainManager.checkCommandAllowed`.
3. **Định tuyến theo tầng ưu tiên trong `GameEngine.routeCommand`**:
   - [game_engine.ts](../server/engine/game_engine.ts#L347-L542) `GameEngine.routeCommand` ép thứ tự ưu tiên nghiêm ngặt:
     - `SELECT_CHARACTERS` gọi [setup_dealer.ts](../server/engine/core/deck/setup_dealer.ts#L366-L478) `SetupDealer.resolveCharacterSelection`; khi đủ người chọn, chia bài khởi đầu qua `SetupDealer.dealStartingHands` và khởi động lượt đầu của `sheriffId`.
     - Kiểm tra `matchPhase === "PLAYING"` và `!player.isDead`.
     - `RESOLVE_REACTION` chuyển cho `InteractManager.resolveReaction`; `SELECT_STOLEN_CARD` chuyển cho `InteractManager.resolveDraftSelection`.
     - Gọi `InteractManager.pruneStaleReactions`; nếu còn `pendingReactions` hoặc `activeChain`, chặn mọi lệnh phía sau.
     - `RESOLVE_TURN_START` chuyển cho `EventEngine.resolveTurnStartChoice`; nếu còn `pendingTurnStartChoice`, chặn mọi lệnh phía sau.
     - `RESOLVE_PHASE_1` chuyển cho [turn_manager.ts](../server/engine/core/phases/turn_manager.ts#L263-L269) `TurnManager.resolvePhase1Choice` -> [phase1_draw_resolver.ts](../server/engine/core/phases/phase1_draw_resolver.ts#L201-L706) `Phase1DrawResolver.resolvePhase1Choice`; nếu còn `pendingPhase1Choice`, chặn mọi lệnh phía sau.
     - `END_TURN` gọi [turn_manager.ts](../server/engine/core/phases/turn_manager.ts#L344-L376) `TurnManager.endTurn` -> [phase3_discard_service.ts](../server/engine/core/phases/phase3_discard_service.ts#L105-L247) `Phase3DiscardService.validateAndPrepareTurnEnd`.
     - `DISCARD_CARD` chỉ cho phép ở pha 3 của người đang giữ lượt, gọi [phase3_discard_service.ts](../server/engine/core/phases/phase3_discard_service.ts#L12-L102) `Phase3DiscardService.discardExcessPhase3Cards`.
     - `PLAY_CARD`, `ACTIVATE_GREEN_CARD` chỉ cho phép ở pha 2 của người giữ lượt; `USE_ACTIVE_SKILL` cho phép ngoài lượt nếu `SkillRegistry.getActiveSkillSpec(rawSkill)?.allowOutOfTurn` bật.
4. **Chu trình pha 0 -> pha 1 -> pha 2 -> pha 3**:
   - [turn_manager.ts](../server/engine/core/phases/turn_manager.ts) `TurnManager.startTurn` đặt `currentPhase = 0`, mở khóa `greenCards`, lật sự kiện vòng từ vòng 2 trở đi, chạy `EventEngine.resolveDeadPlayerTurnEntry`, đặt `state.pendingTurnStartStep = "CHOICES"` rồi gọi `TurnManager.advanceTurnStartFlow` để giải quyết xong `pendingReactions`/`activeChain` đầu vòng trước lựa chọn `Vera Custer`/`Blood Brothers`, sau đó mới áp mối nguy đầu lượt (`High Noon`/`Fistful of Cards`) và gọi `TurnManager.continueTurnAfterTurnStart` -> [judgement_phase.ts](../server/engine/core/phases/judgement_phase.ts#L231-L316) `JudgementPhase.executePhase0`.
   - Nếu `arenaPacingEnabled` bật và pha 0 sinh mục sàn bài mới, lưu `state.pendingPhase0Continuation` (dùng `outcome = "CONTINUE_PHASE_0"` qua `TurnManager.runPhase0Step` khi còn phán xét kế tiếp sau `DYNAMITE` để tách bạch 2 nhịp `DYNAMITE -> JAIL`) và tạm dừng cho đến khi [game_engine.ts](../server/engine/game_engine.ts#L318-L340) `GameEngine.completeArenaSettling` kích hoạt `TurnManager.completePhase0Continuation`.
   - Khi vượt qua pha 0, [phase1_draw_resolver.ts](../server/engine/core/phases/phase1_draw_resolver.ts#L41-L198) `Phase1DrawResolver.executePhase1` xử lý ghi đè sự kiện hoặc lựa chọn rút bài, sau đó [phase1_draw_helpers.ts](../server/engine/core/phases/phase1_draw_helpers.ts#L146-L302) `finalizePhase1` chạy Black Jack, Law of the West, Train Arrival, Ranch và chuyển `currentPhase = 2`.
   - Khi kết lượt hợp lệ, `TurnManager.endTurn` chạy `EventEngine.onTurnEnd` rồi cấp lượt thêm hoặc gọi [turn_manager.ts](../server/engine/core/phases/turn_manager.ts#L272-L324) `TurnManager.advanceToNextTurn` chọn người tiếp theo qua [seat_manager.ts](../server/engine/core/board/seat_manager.ts#L51-L87) `SeatManager.getNextTurnPlayer`.
5. **Hậu xử lý, chốt sàn bài và chiếu Fog-of-War**:
   - [game_engine.ts](../server/engine/game_engine.ts#L286-L338) chạy `appendWinEventIfNeeded`, `InteractManager.pruneStaleReactions`, mở mục tiêu tiếp theo trong `pendingAoeQueue` qua `AoePipeline.advanceReactionAoeQueue` khi `activeChain` và `pendingReactions` đều rỗng, sau đó gọi `resumePhase0IfReady`, tự chuyển lượt nếu `turnPlayer.isDead` khi không còn tương tác treo, chốt `ArenaChainManager.finalizeAfterCommand`, tăng `state.stateSeq` và ghi `recordCommandId`.
   - `appendWinEventIfNeeded` xóa `pendingAoeQueue = null` khi kết thúc trận; `restoreState` khôi phục `pendingAoeQueue ?? null`.
   - Tầng điều phối gọi [game_engine.ts](../server/engine/game_engine.ts) `getFilteredSnapshot` (tự gọi `InteractManager.pruneStaleReactions` khi còn phản ứng, `activeChain` hoặc `pendingAoeQueue` để tự dọn nút chết và đẩy lượt kế tiếp) và `filterEventForPlayer` ủy quyền cho [fog_of_war.ts](../server/engine/core/state/fog_of_war.ts#L150-L475) `FogOfWarFilter`. `expected_actors.ts` fallback sang mục tiêu sống đầu tiên trong `pendingAoeQueue.remainingTargetIds` nếu `pendingReactions` chưa có bản ghi sống.

---

## 3. Lộ trình đọc mã nguồn nhanh (Read-First Path)

Đọc theo đúng 5 điểm sau để nắm toàn bộ khung chạy của `Zone D` trước khi sửa mã:

1. [game_engine.ts](../server/engine/game_engine.ts#L238-L590): `GameEngine.handleCommand`, `GameEngine.completeArenaSettling`, `GameEngine.routeCommand`, `GameEngine.resumePhase0IfReady`. Nắm trọn cổng kiểm tra đầu vào, thứ tự ưu tiên 10 lệnh và trình tự hậu xử lý.
2. [state.ts](../server/engine/types/state.ts#L108-L203): `EnginePlayer`, `PendingTurnStartChoice`, `PendingPhase1Choice`, `PendingPhase0Continuation`, `SimulationState`. Nắm toàn bộ cấu trúc trạng thái lõi.
3. [turn_manager.ts](../server/engine/core/phases/turn_manager.ts#L53-L376): `TurnManager.startTurn`, `continueTurnAfterTurnStart`, `completePhase0Continuation`, `advanceToNextTurn`, `endTurn`. Nắm máy trạng thái chu trình lượt và điểm nối pha 0–3.
4. [arena_chain_manager.ts](../server/engine/core/arena/arena_chain_manager.ts#L130-L314): `ArenaChainManager.appendBatch`, `finalizeAfterCommand`, `completeSettling`, `checkCommandAllowed`. Nắm cơ chế khóa nhịp sàn bài và giải tỏa khóa.
5. [fog_of_war.ts](../server/engine/core/state/fog_of_war.ts#L150-L475): `FogOfWarFilter.projectStateForPlayer`, `FogOfWarFilter.filterEventForPlayer`. Nắm toàn bộ quy tắc ẩn vai trò, bài tay, lựa chọn đang chờ và sự kiện có `visibleTo`.

---

## 4. Hợp đồng vào/ra và ranh giới phụ thuộc

### Hợp đồng công khai của `Zone D`

- **Đầu vào chính**:
  - `GameEngine.startMatch(playerList, allCharacters, dualCharacterMode, hpRule, options)` nhận danh sách người chơi, danh mục thẻ và tùy chọn bàn chơi.
  - `GameEngine.handleCommand(command: PlayerCommand)` nhận lệnh chuẩn hóa từ `Zone C` với 10 giá trị `CommandType`: `SELECT_CHARACTERS`, `RESOLVE_TURN_START`, `RESOLVE_PHASE_1`, `PLAY_CARD`, `ACTIVATE_GREEN_CARD`, `DISCARD_CARD`, `END_TURN`, `USE_ACTIVE_SKILL`, `RESOLVE_REACTION`, `SELECT_STOLEN_CARD`.
  - `GameEngine.completeArenaSettling()` nhận tín hiệu hết thời gian `settleUntil` từ bộ hẹn giờ của `Zone C`.
  - `GameEngine.restoreState(saved, initialCards, eventCards, options)` phục hồi phiên từ bản chụp JSON đã lưu.
- **Đầu ra chính**:
  - `CommandResult`: `{ success, message?, events?, deduplicated? }`.
  - `FilteredWorldSnapshot` tức `SanitizedGameState`: bản chiếu trạng thái theo góc nhìn từng `playerId` từ `GameEngine.getFilteredSnapshot(playerId)`.
  - `DomainEvent` đã lọc từ `GameEngine.filterEventForPlayer(event, targetPlayerId)`.
  - `SerializedEngineState` từ `GameEngine.serializeState()` chuyển đổi `Map` sang mảng cặp khóa-giá trị để lưu trữ.
- **Điểm mở rộng có kiểm soát**:
  - `Phase1DrawResolver.registerChoiceHandler(mode, handler)` trong [phase1_draw_resolver.ts](../server/engine/core/phases/phase1_draw_resolver.ts#L33-L38) cho phép đăng ký bộ xử lý chế độ pha 1 tùy chỉnh.

### Ma trận ranh giới phụ thuộc trong hệ 8 phân vùng (`Zone A–H`)

| Hướng quan hệ | Phân vùng đối tác | Hợp đồng thực tế đã kiểm chứng | Quy tắc ranh giới |
| --- | --- | --- | --- |
| `Zone D` phụ thuộc | `Zone A` | [state.ts](../server/engine/types/state.ts#L34-L38) import các kiểu `ArenaDestinationZone`, `ArenaEntryKind`, `ArenaOriginZone` từ `shared/contracts/ws_protocol`. | Hợp lệ. Không import lớp SQLite hay Vault từ `server/db/*`. |
| `Zone D` phụ thuộc | `Zone E` | Gọi `InteractManager`, `EventEngine`, `EventRuleRegistry`, `filterActiveExpansions`, `SkillHooks`, `AtomicEffects`, `PlayabilityChecker`, `CardRegistry`, `SkillRegistry`. | Hợp lệ theo chiều `D <-> E`. Không còn chu trình phụ thuộc vòng (`0` cycle). |
| `Zone C` gọi vào `Zone D` | `Zone C` | `GameSessionManager`, `MatchTimerCoordinator`, `InactivityTimeoutService`, `MatchPersistenceService`, `table_state_presenter.ts` gọi `GameEngine` và `DistanceCalculator`. | `Zone D` cấm import ngược `Zone C`. |
| `Zone E` gọi vào `Zone D` | `Zone E` | Gọi `DeckManager`, `SeatManager`, `DistanceCalculator`, `TargetValidator`, `BangLimiter`, `EliminationHandler`, `ArenaChainManager`, `TurnManager`, `inventory.ts`, `types/*`. | Hợp lệ. Giữ chữ ký phương thức ổn định để không gãy đường ống thẻ và phản ứng. |
| `Zone F` tiêu thụ `Zone D` | `Zone F` | `BotRunner` chỉ đọc `getFilteredSnapshot` và `filterEventForPlayer`, gửi lệnh qua callback `executeCommand`. | [index.ts](../server/engine/index.ts) chỉ xuất `GameEngine`, không tái xuất từ `Zone F`; cấm `Zone D` import từ `Zone F`. |
| Cấm tuyệt đối | `Zone B`, `Zone G`, `Zone H` | Không có import từ HTTP, Express, WebSocket, tunnel hay mã nguồn client trong `Zone D`. | Mọi import tới `Zone B`, `Zone G`, `Zone H` hoặc `server/db/*` là lỗi chặn PR. |

---

## 5. Bất biến bắt buộc và các điểm dễ phát sinh lỗi

### Bất biến bắt buộc

1. **Tính duy nhất và thứ tự lệnh**: `GameEngine.handleCommand` lưu tối đa `MAX_PROCESSED_COMMANDS = 200` khóa `${playerId}:${commandId}` theo cơ chế FIFO. Lệnh trùng trả `{ success: true, events: [], deduplicated: true }` mà không tăng `stateSeq`. Mọi lệnh trừ `SELECT_CHARACTERS` đều bắt buộc khớp `expectedStateSeq === state.stateSeq` nếu có truyền `expectedStateSeq`. `stateSeq` chỉ tăng khi lệnh thành công hoặc `completeArenaSettling` có thay đổi trạng thái.
2. **Thứ tự ưu tiên định tuyến**: Trong [game_engine.ts](../server/engine/game_engine.ts#L347-L542), không lệnh pha 2 hoặc pha 3 nào được chạy khi còn `pendingReactions`, `activeChain`, `pendingTurnStartChoice` hoặc `pendingPhase1Choice`. Trước khi kiểm tra chặn, bắt buộc chạy `InteractManager.pruneStaleReactions(this.state)`.
3. **Thứ tự xét pha 0**: [judgement_phase.ts](../server/engine/core/phases/judgement_phase.ts#L241-L246) luôn xét `DYNAMITE` trước `JAIL`; cùng loại thì xét theo `attachedSeq` giảm dần. Khi `arenaPacingEnabled` bật, `DYNAMITE` và `JAIL` được tách thành 2 nhịp tuần tự qua `hasMoreJudgements` và `outcome = "CONTINUE_PHASE_0"`. `Dynamite` nổ ở chất hiệu lực `spades` với hạng `2`–`9` gây 3 sát thương; không nổ thì chuyển cho người sống tiếp theo cùng chiều chưa có `DYNAMITE` và tăng `attachedSeqCounter`. `Jail` thoát ở chất hiệu lực `hearts`. Người chơi hồn ma bỏ qua toàn bộ pha 0.
4. **Tính nguyên tử của bộ bài**: [deck_manager.ts](../server/engine/core/deck/deck_manager.ts#L18-L45) chỉ dùng `crypto.randomInt` cho xáo bài Fisher-Yates. Khi xáo lại chồng bài bỏ vào chồng rút, bài vừa xáo được đặt dưới các lá còn lại của `drawDeck` bằng phép ghép `[...shuffled, ...existing]` và giữ nguyên tham chiếu mảng bằng `length = 0` và `push`. Mọi thao tác bỏ bài phải đi qua `discardCardWithRule` để tôn trọng đích `DECK_TOP` của Abandoned Mine.
5. **Khoảng cách và vòng ghế**: [seat_manager.ts](../server/engine/core/board/seat_manager.ts#L25-L40) tách rõ `getAlivePlayers(..., true)` có tính hồn ma cho tính khoảng cách và `getLivingContenders` loại trừ hồn ma cho xét thắng. [distance_calculator.ts](../server/engine/core/board/distance_calculator.ts#L19-L77) trả `0` với chính mình, `Infinity` nếu một trong hai đã chết, và kẹp giá trị tối thiểu bằng `1` khi áp dụng trang bị và kỹ năng. Khi `Ambush` kích hoạt, `baseDistance = 1` và bỏ qua kỹ năng khoảng cách Paul Regret, Rose Doolan.
6. **Trình tự loại người chơi và xét thắng**: [elimination_handler.ts](../server/engine/core/elimination/elimination_handler.ts#L35-L245) giữ thứ tự: ghi nhận hồn ma rời bàn (bỏ bài tay qua `EVENT_CLEANUP`, chuyển bài trên bàn cho `Vulture Sam` qua [vulture_sam_dual_scavenge.ts](../server/engine/rules/interact/special/vulture_sam_dual_scavenge.ts), không kích hoạt thưởng hay xét thắng) -> ghi `firstEliminatedPlayerId` -> phát `PLAYER_ELIMINATED` -> gọi `VultureSamDualScavenge.distribute` xét người sống không phải hồn ma theo chiều kim đồng hồ bắt đầu từ `deadPlayer.id` (nếu có từ 2 người cùng sở hữu `Vulture Sam` và còn bài trên bàn khi chưa kết thúc trận thì tách 2 vùng đệm `handPool` ẩn và `tablePool` mở trong `state.activeChain` để chọn luân phiên qua `SELECT_STOLEN_CARD`; ngược lại tự chia luân phiên bằng `crypto.randomInt`) -> thưởng 3 lá khi hạ Outlaw -> Greg Digger và Herb Hunter theo `aliveOrder` từ `turnPlayerId` -> phạt Sheriff mất bài tay, trang bị, bài xanh khi hạ Deputy (hoãn sang sau khi chia xong nếu có `VULTURE_SAM_DUAL_SCAVENGE`) rồi kiểm tra Suzy Lafayette -> gọi `WinConditionEvaluator.evaluate(state, lastKill)`. Tại `EventEngine.onTurnEnd` nhánh `player.isGhost`, bài tay cũng bỏ qua `EVENT_CLEANUP` còn bài trên bàn đi qua cùng `VultureSamDualScavenge.distribute`. Trong [win_condition.ts](../server/engine/core/elimination/win_condition.ts#L49-L128), biến thể 3 người ưu tiên kiểm tra hạ đúng mục tiêu vòng tròn `deputy -> renegade -> outlaw -> deputy` trước điều kiện sống sót cuối cùng; chế độ 4–8 người chỉ cho `RENEGADE` thắng khi Sheriff đã chết và chỉ còn duy nhất 1 `renegade` sống.
7. **An toàn Fog-of-War**: [fog_of_war.ts](../server/engine/core/state/fog_of_war.ts#L150-L481) tuyệt đối không xuất `handCards` của người khác, ẩn `role` thành `"UNKNOWN"` khi chưa đủ điều kiện công khai, ẩn `characters`, `hp`, `maxHp` của người khác trong `CHARACTER_SELECT`, cắt `previewCards` và `drawnSoFar` khỏi `pendingPhase1Choice` với người không sở hữu, cắt `availableCharacters` và `eligibleTargetIds` khỏi `pendingTurnStartChoice` với người không sở hữu, chỉ lộ `myPendingReaction` khi `activeChain` rỗng và phần tử đầu hàng đợi thuộc `targetPlayerId`, ép rỗng toàn bộ phản ứng và chuỗi chờ khi `state.gameOver || state.matchPhase === "FINISHED"`, ẩn `sourceCard` ở `NEAR_DEATH_RESCUE`, và lọc `DomainEvent` theo `visibleTo` hoặc `maskedPayload`.
8. **Chống kẹt và dọn phán xét sàn bài**: [arena_chain_manager.ts](../server/engine/core/arena/arena_chain_manager.ts) tự xóa chuỗi `SETTLING` khi quá `settleUntil` hoặc tắt pacing, tự đưa `ACTIVE_CHAIN` về `IDLE` nếu `pendingReactions` lẫn `activeChain` đều rỗng, và gọi `pruneResolvedChecks` khi nối lá không phải phán xét hoặc mở `CHECK_SOURCE` mới sau phán xét đã kết thúc (cũng gọi trong `resolveTakeDamagePenalty`) với ID bước tăng đơn điệu theo `arenaStepSeq` và `arenaPrunedSinceSnapshot`.

### Các điểm dễ phát sinh lỗi đã xác minh trong mã nguồn

- **Kiểm soát phụ thuộc biên `Zone D <-> Zone E`**: Đồ thị Astermesh ghi nhận `0` chu trình phụ thuộc vòng; giữ `skill_hooks.ts` độc lập khỏi `handlers/active_skills.ts`.
- **Ghi đè siêu dữ liệu kết thúc trận tại `appendWinEventIfNeeded`**: [elimination_handler.ts](../server/engine/core/elimination/elimination_handler.ts#L207-L224) gán `state.gameOver` có `outcomeCode` và `outcomeParams` nhưng chưa đặt `state.matchPhase = "FINISHED"`; sau đó [game_engine.ts](../server/engine/game_engine.ts#L593-L615) `appendWinEventIfNeeded` đặt `matchPhase = "FINISHED"` và dọn hàng đợi treo, nhưng khi gán lại `this.state.gameOver` chỉ giữ `winner` và `message`, dễ làm rơi `outcomeCode` và `outcomeParams` trên `state.gameOver` nếu không cẩn thận khi chỉnh sửa hai hàm này.
- **Hai chế độ API song song của `DeckManager`**: [deck_manager.ts](../server/engine/core/deck/deck_manager.ts#L11-L253) tồn tại cả phương thức tĩnh thao tác trực tiếp trên `SimulationState` lẫn phương thức thực thể cho bài kiểm thử cũ. Truyền nhầm hoặc lệch `deckManager` khiến `state.drawDeck` và `state.discardPile` mất đồng bộ.
- **Trạng thái không bền vững khi `restoreState`**: [game_engine.ts](../server/engine/game_engine.ts#L645-L690) không khôi phục `processedCommandIds` và mặc định `arenaPacingEnabled` thành `options?.enableArenaPacing ?? false`. Nếu tầng điều phối quên truyền `enableArenaPacing: true` lúc khôi phục trận, nhịp sàn bài và nhánh `pendingPhase0Continuation` sẽ lệch với phiên trước khi khởi động lại.
- **Tăng số vòng khi Sheriff đã chết**: [turn_manager.ts](../server/engine/core/phases/turn_manager.ts#L304-L321) dựa vào `TurnManager.didCrossSeat` để phát hiện bước nhảy qua ghế `sheriffId` khi Sheriff không còn đủ điều kiện đi lượt và bật `forceAdvanceRoundEvent = true`; sửa logic đổi chiều `direction` hoặc ghế ngồi phải giữ nguyên bất biến này để sự kiện vòng không bị kẹt.
- **Phân nhánh `END_TURN` từ pha 2 sang pha 3**: [phase3_discard_service.ts](../server/engine/core/phases/phase3_discard_service.ts#L200-L236) trả `{ success: true }` khi người chơi nhấn kết lượt ở pha 2 mà vượt quá `handLimit` để chuyển sang pha 3; chỉ khi đang ở pha 3 mà vẫn dư bài mới trả `{ success: false }`.

---

## 6. Quy tắc cập nhật zone và bảng kiểm duyệt PR

### Quy tắc đồng bộ bắt buộc

Tuân thủ [README.md](./README.md) và [PR_REVIEW_PLAYBOOK.md](./PR_REVIEW_PLAYBOOK.md):

- **Cập nhật ngay trong phiên code**: Mọi thay đổi trong `Zone D` liên quan đến danh sách tệp, thứ tự định tuyến lệnh trong `GameEngine.routeCommand`, máy trạng thái pha 0–3, quy tắc bỏ bài, khoảng cách, xét loại, điều kiện thắng, sàn bài `ArenaChainManager`, cấu trúc `SimulationState` hoặc trường che giấu trong `FogOfWarFilter` phải cập nhật đồng bộ ngay vào tệp này trước khi kết thúc phiên làm việc.
- **Cờ đỏ chặn PR**: Không gộp PR nếu mã nguồn `Zone D` đổi luồng thực thi mà tệp này chưa cập nhật, có import từ `Zone B`/`Zone C`/`Zone F`/`Zone G`/`Zone H` hoặc `server/db/*`, làm rò rỉ dữ liệu ẩn qua `FogOfWarFilter`, hoặc phá vỡ thứ tự kiểm tra trong `handleCommand` và `routeCommand`.

### 6 câu hỏi kiểm duyệt PR bắt buộc cho `Zone D`

1. Lệnh mới hoặc nhánh sửa trong `GameEngine.handleCommand` và `GameEngine.routeCommand` có giữ đúng thứ tự chặn `commandId`, `expectedStateSeq`, `ArenaChainManager.checkCommandAllowed`, `pendingReactions`/`activeChain`, `pendingTurnStartChoice`, `pendingPhase1Choice` hay không?
2. Thay đổi ở pha 0–3 có bảo toàn thứ tự `DYNAMITE` trước `JAIL`, nhánh tạm dừng `pendingPhase0Continuation` khi bật `arenaPacingEnabled`, xử lý `forcedPlayCardId`, và điều kiện tăng `roundNumber` khi Sheriff đã chết hay không?
3. Mọi thao tác rút hoặc bỏ bài có đi qua `DeckManager.drawCards` và `DeckManager.discardCardWithRule` bằng CSPRNG, giữ nguyên tham chiếu mảng và tôn trọng Abandoned Mine hay không?
4. Thay đổi trên `SimulationState`, `PendingPhase1Choice`, `PendingTurnStartChoice`, `PendingReaction` hoặc `DomainEvent` mới phát sinh đã được lọc đầy đủ trong `FogOfWarFilter.projectStateForPlayer` và `FogOfWarFilter.filterEventForPlayer` để không rò rỉ vai trò hay bài tay chưa?
5. Trình tự trong `EliminationHandler.handleElimination` và điều kiện thắng trong `WinConditionEvaluator.evaluate` có bảo toàn đầy đủ cả biến thể 3 người, chế độ 4–8 người, hồn ma Ghost Town, Vulture Sam và phạt Sheriff hay không?
6. Thay đổi có phát sinh phụ thuộc cấm ngoài `Zone A` và `Zone E`, làm rộng chu trình phụ thuộc `distance_calculator.ts <-> target_validator.ts`, hoặc làm lệch cấu trúc `serializeState`/`restoreState` không?

### Lệnh kiểm tra khuyến nghị

Kiểm tra kiểu dữ liệu TypeScript toàn dự án server:

```bash
npx tsc --noEmit -p tsconfig.json
```

Chạy bộ kiểm thử tổng hợp động cơ mô phỏng:

```bash
npm test
```

Đo phạm vi ảnh hưởng bằng Astermesh trước khi thay đổi các hub trung tâm như `SimulationState`, `GameEngine`, `TurnManager`, `DeckManager`, `ArenaChainManager`, `FogOfWarFilter`:

```bash
astermesh query "GameEngine" -p .
```
