# Zone F: Hệ thống Bot AI và điều phối nhịp độ

Tài liệu phân vùng mô tả thiết kế hiện hành, luồng thực thi thực tế, hợp đồng phụ thuộc, bất biến bắt buộc và tiêu chí kiểm duyệt cho **Zone F** trong bản đồ 8 phân vùng tại [README.md](./README.md).

---

## 1. Thiết kế hiện hành và phạm vi sở hữu

Zone F chịu trách nhiệm lập lịch từng bước hành động của bot theo nhịp sàn đấu và tính toán lệnh `PlayerCommand` hợp lệ thuần trên góc nhìn Fog-of-War, hỗ trợ hai cấp độ suy luận `"normal"` và `"hard"` cùng chế độ phân bổ phòng `"mixed"`. Toàn bộ mã nguồn thuộc Zone F gồm 29 tệp chia thành tầng điều phối nhịp độ gắn phiên trận, tầng suy luận/chấm điểm lõi (`belief/*`, `scorer/*`) và tầng lập kế hoạch pha 2 tại `server/bot/planner/*`.

### Bảng danh mục mô-đun `server/bot/*`

| Tệp mã nguồn | Thành phần chính | Trách nhiệm cốt lõi |
| --- | --- | --- |
| [bot_runner.ts](../server/bot/bot_runner.ts) | `BotRunner`, `BotCommandExecutor`, `resolveBotDifficulties` | Phân bổ độ khó `normal`/`hard`/`mixed`, quản lý `BotDecisionEngine` theo phòng, cấu hình `thinkDelayMs`, lưu `lastTrace`, chờ khóa nhịp `arenaChain`, giới hạn thử lại theo `stateSeq` và sinh fallback chống kẹt lượt. |
| [index.ts](../server/bot/index.ts) | Barrel export nội bộ | Xuất `BotDecisionEngine`, `BotBeliefTracker`, `buildForcedCardFallback`, `hasSkill`, bộ chấm điểm thẻ/mục tiêu và kiểu dữ liệu bot. |
| [bot_decision_engine.ts](../server/bot/bot_decision_engine.ts) | `BotDecisionEngine` | Cổng quyết định `decideNextCommand` và `decideNextCommandWithTrace`, định tuyến pha 2 theo `difficulty`, theo dõi `selfPlacedJailCardIds`, đồng bộ `BotTurnMemory`, ghi nhận lệnh bị từ chối và ủy quyền `getExpectedActorIds`. |
| [bot_belief_tracker.ts](../server/bot/bot_belief_tracker.ts) | `BotBeliefTracker`, `SeenCardStats` | Tách nhánh `normal` và `hard`: `normal` chạy Bayes rời rạc + IPF 2 lượt; `hard` chuyển bằng chứng công khai cho `RoleInference` và `BotHandModel`; đồng thời theo dõi `seenHeartsCount`/`seenDeckTotal`/`seenRedCount`/`seenBlackCount`. |
| [bot_belief_models.ts](../server/bot/belief/bot_belief_models.ts) | `LIKELIHOOD_MATRIX`, `mapEventToEvidence`, `getTargetDistribution`, `enforceGlobalConstraints`, `couldTargetSheriff` | Bảng trọng số xác suất, bộ ánh xạ sự kiện công khai, IPF và quy tắc bỏ qua `Sheriff` phục vụ `BotBeliefTracker`. |
| [bot_role_inference.ts](../server/bot/belief/bot_role_inference.ts) | `RoleInference` | Suy luận phe cho `hard` bằng liệt kê chính xác mọi cách chia vai hợp lệ, dùng IPF làm dự phòng. |
| [bot_hand_model.ts](../server/bot/belief/bot_hand_model.ts) | `BotHandModel` | Ước lượng bài tay đối thủ cho `hard` từ lá đã lộ, bài giữ cuối lượt và phản ứng công khai; xuất `PlayerHandEstimate` vào `ctx.handEstimates`. |
| [bot_target_scorer.ts](../server/bot/bot_target_scorer.ts) | `computeHostility`, `computeThreat`, `resolveManipulationStance`, `scoreAttackTarget`, `scoreJailTarget`, `scoreHealTarget`, `pickBestManipulationArea` | Chấm điểm thù địch, áp dụng cổng 3 dải `ManipulationStance` chống vòng lặp `Jail`-thao túng, khóa an toàn vai trò và re-export nhóm hàm chiến lược từ `scorer/bot_strategic_scorer.ts`. |
| [bot_strategic_scorer.ts](../server/bot/scorer/bot_strategic_scorer.ts) | `computeHostility`, `computeThreat`, `computeSheriffThreatMetrics`, `computeLawEnemyShare`, `evaluateTargetStrategicModifiers` | Thù địch, đe dọa và hệ số chiến lược cho `hard`: `tempoBonus`, `bridgeBonus`, `protectSheriffBonus`, `collapseBonus`, `immediateWinBonus`, `uncertaintyPenalty`; phe cảnh sát chiết khấu theo khả năng mục tiêu là `Deputy`. |
| [bot_outlaw_strategy.ts](../server/bot/scorer/bot_outlaw_strategy.ts) | `computeOutlawStateValue`, `computeAllyWeight`, `computeOutlawSupremacy` | Giá trị thế trận của `Outlaw` theo xác suất cả phe hạ `Sheriff` trong hai cửa sổ lượt, gồm trường hợp hạ `Deputy` trước khi áp đảo. |
| [bot_renegade_strategy.ts](../server/bot/scorer/bot_renegade_strategy.ts) | `computeRenegadeHostility`, `computeRenegadeSheriffLock`, `computeRenegadeStateValue` | Cân bằng hai phe, hỗ trợ phe yếu và giữ `Sheriff` sống tới khi còn 2 người. |
| [bot_card_evaluator.ts](../server/bot/bot_card_evaluator.ts) | `evaluateCharacterForRole`, `evaluateKeepValue`, `evaluateInPlayCardValue`, `estimateTargetDefense`, `evaluateBlueCardForJose` | Đọc `aiMeta` từ `CardRegistry` và `SkillRegistry` để định giá tướng, giữ bài trên tay `0..100`, định giá bài trên bàn theo 3 dải `ManipulationStance` và ước lượng phòng thủ tuyến tính cho nhánh `normal`. |
| [bot_combat_math.ts](../server/bot/bot_combat_math.ts) | `computeHeartProbability`, `computeHandDefenseProb`, `computeAttackOutcome` | Xác suất lật cơ, cản đòn, sát thương và kết liễu; `AttackOutcome.branches` tách từng phản hồi của mục tiêu cho cây tìm kiếm. |
| [bot_team_burst_math.ts](../server/bot/bot_team_burst_math.ts) | `computeSeatShotProfile`, `computeTeamBurst`, `computeTwoWindowBurst`, `simulateRebuild`, `getSeatsBetween` | Dồn sát thương toàn phe theo thứ tự ghế bằng quy hoạch động trên máu, bài tay và lá xanh thủ. |
| [bot_risk_math.ts](../server/bot/bot_risk_math.ts) | `computeSelfRisk`, `computeSelfRiskPenalty`, `computeFireShare` | Rủi ro bot mất máu hoặc bị loại trước lượt kế tiếp. |
| [bot_phase1_turn_solver.ts](../server/bot/bot_phase1_turn_solver.ts) | `solveCharacterSelect`, `solveTurnStartChoice`, `solvePhase1Choice` | Giải quyết chọn tướng, lựa chọn đầu lượt (`Vera Custer`, `Blood Brothers`) và pha 1 (`PEYOTE_GUESS`, `KIT_CARLSON_PICK`, `RANCH_EXCHANGE` có lớp bảo vệ lá phòng thủ ở `hard`, `CHOOSE_DRAW_OPTION`). |
| [bot_reaction_solver.ts](../server/bot/bot_reaction_solver.ts) | `solveActiveChain`, `solveReaction`, `solveNearDeathRescue` | Xử lý chuỗi tương tác đang mở (`Lucky Duke`, `El Gringo`, `Brawl`, `General Store` với lookahead 3 bước và nhường bài cứu đồng minh ở `hard`) và phản ứng phòng thủ/cứu tử (`DUEL_RESPONSE` dùng xác suất nhị thức `computeHandDefenseProb` ở `hard`, `MISSED`, `INDIANS_DEFENSE`, `EVENT_DALTONS_DISCARD`, `EVENT_RUSSIAN_ROULETTE`). |
| [bot_state_utils.ts](../server/bot/bot_state_utils.ts) | `hasSkill`, `isEquipmentEffective`, `isImmuneToCard`, `calculateDistance`, `calculateVirtualDistance`, `getWeaponRange`, `getBangLimit`, `getPhase3HandLimit`, `isCardBlockedByEvent`, `buildCommandSignature` | Tập hàm thuần chỉ đọc tra cứu `SkillRegistry`, `CardRegistry` và `EventRuleRegistry` để tính khoảng cách thực và khoảng cách ảo trên `VirtualTurnState`, hạn mức bài pha 3, miễn nhiễm và chữ ký khử trùng lệnh. |
| [bot_types.ts](../server/bot/bot_types.ts) | `BotDifficulty`, `ManipulationStance`, `BotRoleBelief`, `BotTurnMemory`, `BotDecisionContext`, `VirtualTurnState`, `BotDecisionTrace`, `BOT_MAX_ACTIONS_PER_TURN` | Định nghĩa cấu trúc ngữ cảnh, bộ nhớ chống lặp `Jail`, trạng thái ảo `VirtualTurnState`, cấu trúc vết quyết định `BotDecisionTrace` và ngưỡng trần `BOT_MAX_ACTIONS_PER_TURN = 16`. |
| [bot_action_planner.ts](../server/bot/planner/bot_action_planner.ts) | `planPhase2Action`, `planNormalPhase2WithTrace`, `solvePhase3Discard` | Bộ lập kế hoạch tham lam 1 bước cho nhánh `normal`, xuất top 5 ứng viên vào `BotDecisionTrace` và tổng hợp ứng viên kỹ năng chủ động. |
| [bot_phase2_candidates.ts](../server/bot/planner/bot_phase2_candidates.ts) | `collectReadyGreenCandidates`, `collectHandCardCandidates` | Thu thập và chấm điểm ứng viên lá xanh sẵn sàng và bài trên tay cho bộ lập kế hoạch `normal`. |
| [bot_planner_helpers.ts](../server/bot/planner/bot_planner_helpers.ts) | `norm`, `pushCand`, `pickCheapestExtraDiscard`, `computeRangeUnlockBonus`, `scoreAoeAttack`, `scoreBrawlPlay`, `scoreSaloonPlay`, `evaluateEquipOrJudgement` | Tập hàm phụ trợ đánh giá trang bị, mở tầm bắn, bài diện rộng và chuẩn hóa tên thẻ cho `planner/*`. |
| [bot_forced_card_fallback.ts](../server/bot/planner/bot_forced_card_fallback.ts) | `solvePhase3Discard`, `buildForcedCardFallback` | Xả bài pha 3 có xử lý đảo thứ tự cho `Abandoned Mine` ở `hard`, miễn xả cho ma `isGhost`, và sinh lệnh fallback bắt buộc cho `Law of the West`. |
| [bot_candidate_collector.ts](../server/bot/planner/bot_candidate_collector.ts) | `collectVirtualCandidates`, `getVirtualWeaponRange`, `getVirtualBangLimit`, `buildVirtualPlayerView` | Quản lý khung nhìn ảo, lá xanh sẵn sàng, kỹ năng chủ động và điều phối thu thập ứng viên trên `VirtualTurnState` cho nhánh `hard`. |
| [bot_virtual_hand_candidates.ts](../server/bot/planner/bot_virtual_hand_candidates.ts) | `collectVirtualHandCandidates` | Thu thập và lọc ứng viên bài trên tay (`Wells Fargo`, trang bị, `Volcanic`, hồi máu, thao túng, `Brawl`, AOE, `Duel`, `BANG!`, `Ricochet`, `Sniper`) trên trạng thái ảo. |
| [bot_sequence_planner.ts](../server/bot/planner/bot_sequence_planner.ts) | `planHardPhase2WithTrace`, `searchWindow` | Tìm kiếm cửa sổ 4 nước cho `hard`: `ROOT_WIDTH = 4`, ba lượt mở rộng `PASS_WIDTHS`, ngân sách `WIDEN_BUDGET_MS = 14` và `HARD_BUDGET_MS = 18`, `MIN_SCORE_GAIN = 4.0`. |
| [bot_response_tree.ts](../server/bot/planner/bot_response_tree.ts) | `ResponseTree`, `groupResponses`, `resolveMatchResult`, `listWindowSeats` | Cây kỳ vọng theo phản hồi: `WINDOW_PLIES = 4`, tối đa 2 nhóm phản hồi thường mỗi nước, nhánh tử vong luôn giữ riêng, dừng nhánh khi ván kết thúc. |
| [bot_step_evaluator.ts](../server/bot/planner/bot_step_evaluator.ts) | `scoreStep`, `scoreSingleTargetAttack`, `computeCardOpportunityCost`, `computeSafetyLockPenalty` | Tính điểm từng bước (bắn, `Duel`, diện rộng, thao túng, trang bị, rút bài, hồi máu), thưởng 3 lá khi loại `Outlaw`, giá bài mất khi `Sheriff` loại `Deputy` và các khóa an toàn vai trò. |
| [bot_virtual_state.ts](../server/bot/planner/bot_virtual_state.ts) | `createInitialVirtualState`, `applyTransition`, `applyResponses`, `computeTerminalValue`, `buildTranspositionKey` | Chuyển trạng thái ảo theo nước đi và phản hồi, đánh giá cuối lượt kèm rủi ro bản thân, khử trùng nút. |

### Sơ đồ phụ thuộc nội bộ và biên ngoài

```mermaid
flowchart TD
    ZC["Zone C: LobbyRoomService / GameSessionManager"] --> RUN["bot_runner.ts: BotRunner + resolveBotDifficulties"]
    RUN --> DEC["bot_decision_engine.ts: BotDecisionEngine"]
    DEC --> BEL["bot_belief_tracker.ts: BotBeliefTracker"]
    DEC --> P1["bot_phase1_turn_solver.ts"]
    DEC --> REA["bot_reaction_solver.ts"]
    DEC --> NORM["planner/bot_action_planner.ts"]
    DEC --> HARD["planner/bot_sequence_planner.ts"]
    DEC --> FCF["planner/bot_forced_card_fallback.ts"]
    P1 --> SCO["bot_target_scorer.ts"]
    P1 --> EVA["bot_card_evaluator.ts"]
    REA --> SCO
    REA --> EVA
    REA --> MATH["bot_combat_math.ts"]
    NORM --> P2C["planner/bot_phase2_candidates.ts"]
    NORM --> PHLP["planner/bot_planner_helpers.ts"]
    P2C --> PHLP
    P2C --> SCO
    PHLP --> SCO
    BEL --> BM["belief/bot_belief_models.ts"]
    BEL --> RI["belief/bot_role_inference.ts"]
    BEL --> HM["belief/bot_hand_model.ts"]
    SCO --> ST["scorer/bot_strategic_scorer.ts"]
    HARD --> TREE["planner/bot_response_tree.ts"]
    HARD --> VST["planner/bot_virtual_state.ts"]
    TREE --> VST
    TREE --> STEP["planner/bot_step_evaluator.ts"]
    TREE --> COLL["planner/bot_candidate_collector.ts"]
    TREE --> ROLE["scorer/bot_outlaw_strategy.ts + bot_renegade_strategy.ts"]
    TREE --> BURST["bot_team_burst_math.ts"]
    TREE --> RISK["bot_risk_math.ts"]
    ROLE --> BURST
    RISK --> BURST
    COLL --> VHC["planner/bot_virtual_hand_candidates.ts"]
    STEP --> MATH
    STEP --> SCO
    VST --> SCO
    HARD --> FCF
    COLL --> MATH
    COLL --> SCO
    VHC --> MATH
    VHC --> SCO
    SCO --> EVA
    BEL --> UTIL["bot_state_utils.ts"]
    EVA --> UTIL
    SCO --> UTIL
    MATH --> UTIL
    UTIL --> ZE["Zone E: CardRegistry / SkillRegistry / EventRuleRegistry"]
    DEC -. "SanitizedGameState va DomainEvent" .-> ZD["Zone D: GameEngine / FogOfWarFilter"]
```

---

## 2. Luồng code chạy thực tế và điều phối độ khó

### Điều phối `normal`, `hard` và `mixed` từ phòng chờ tới phiên trận

Cấu hình độ khó bot đi xuyên suốt từ hợp đồng phòng chờ tới từng thực thể `BotDecisionEngine`:

1. **Hợp đồng và lưu trữ phòng chờ**: [ws_protocol.d.ts](../shared/contracts/ws_protocol.d.ts#L81-L90) khai báo `BotDifficultyMode = "normal" | "hard" | "mixed"` trong `GameSettings.botDifficulty`. Tại [lobby_room_service.ts](../server/orchestration/lobby/lobby_room_service.ts#L67-L76), `getDefaultSettings()` đặt mặc định `botDifficulty: "normal"`, còn `createRoom`, `updateSettings` và `restoreFromPersistence` lọc giá trị hợp lệ qua `parseBotDifficulty` trước khi lưu xuống DB phòng. [lobby_handler.ts](../server/orchestration/lobby/lobby_handler.ts#L40-L42) xuất `LobbyManager.getBotDifficulty()` qua giao diện `RoomTransport`.
2. **Khởi tạo và nạp lại phiên tại Zone C**: Khi bắt đầu trận ở [game_handler.ts](../server/orchestration/match/game_handler.ts#L433-L438) (`GameSessionManager.startGame`), hệ thống đọc `settings.botDifficulty ?? "normal"`; khi khôi phục trận ở [game_handler.ts](../server/orchestration/match/game_handler.ts#L300-L306) (`GameSessionManager.restoreSessionFromDb`), hệ thống đọc `transport.getBotDifficulty?.() ?? "normal"`. Cả hai đường đều gọi [bot_runner.ts](../server/bot/bot_runner.ts#L20-L53) (`resolveBotDifficulties(botIds, mode)`) để tạo `Map<string, BotDifficulty>` truyền vào `new BotRunner(botIds, { difficulty: diffMap })`.
3. **Quy tắc phân bổ `resolveBotDifficulties`**:
   - Nếu `mode` là `"normal"` hoặc `"hard"`, toàn bộ bot dùng chung cấp độ đó.
   - Nếu `mode` là `"mixed"` với 1 bot, hàm chọn ngẫu nhiên `"normal"` hoặc `"hard"` bằng `crypto.randomInt(2)`.
   - Nếu `mode` là `"mixed"` với từ 2 bot trở lên, hàm chọn `hardCount = crypto.randomInt(1, botPlayerIds.length)`, xáo trộn danh sách bot theo Fisher-Yates dùng `crypto.randomInt` và gán `"hard"` cho `hardCount` bot đầu, `"normal"` cho phần còn lại để bảo đảm luôn có cả hai cấp độ trong bàn.

### Chu trình thực thi từng bước của `BotRunner` và `BotDecisionEngine`

```mermaid
flowchart LR
    C1["Zone C: GameSessionManager.broadcastGameSnapshot / emitDomainEvents"] --> R1["BotRunner.observeEvents"]
    R1 --> F1["GameEngine.filterEventForPlayer + getFilteredSnapshot"]
    F1 --> B1["BotDecisionEngine.observe -> BotBeliefTracker"]
    C1 --> R2["BotRunner.scheduleNextStep"]
    R2 --> G1{"Arena SETTLING, Phase0 hay stepLockUntil?"}
    G1 -- "Co" --> R2
    G1 -- "Khong" --> P1["Probe expectedActors qua getFilteredSnapshot(firstBotId)"]
    P1 --> T1["Timer thinkDelayMs mac dinh 1400ms -> BotRunner.runSingleStep"]
    T1 --> F2["GameEngine.getFilteredSnapshot(activeBotId)"]
    F2 --> D1["BotDecisionEngine.decideNextCommandWithTrace"]
    D1 --> S1["Diem 1,4,5,2,3: phase1_turn_solver / reaction_solver"]
    D1 --> S2{"Diem 6: Pha 2 hay Pha 3?"}
    S2 -- "Pha 3" --> P3["bot_forced_card_fallback.solvePhase3Discard"]
    S2 -- "Pha 2 normal" --> N2["bot_action_planner.planNormalPhase2WithTrace"]
    S2 -- "Pha 2 hard" --> H2["bot_sequence_planner.planHardPhase2WithTrace"]
    S1 --> E1["Zone C: handleBotCommand -> GameEngine.handleCommand"]
    P3 --> E1
    N2 --> E1
    H2 --> E1
    E1 -- "Thanh cong" --> C1
    E1 -- "That bai" --> K1["recordRejection + retryCounts <= 3 sau 120ms"]
    K1 -- "Con luot thu" --> T1
    K1 -- "Vuot 3 lan" --> FB["BotRunner.buildSafeFallback -> buildForcedCardFallback"]
    FB --> E1
```

Trình tự xử lý chi tiết theo từng bước `tệp -> hàm`:

1. **Khởi tạo và nạp lại phiên**: [game_handler.ts](../server/orchestration/match/game_handler.ts#L433-L438) (`GameSessionManager.startGame`) tạo `BotRunner` kèm bản đồ độ khó từ `resolveBotDifficulties`; [game_handler.ts](../server/orchestration/match/game_handler.ts#L295-L310) (`GameSessionManager.restoreSessionFromDb`) dựng lại `BotRunner` và nạp lại lịch sử sự kiện đã khôi phục qua `runner.observeEvents(restoredEvents, engine)` trước khi gọi `syncBotRunner`.
2. **Quan sát sự kiện công khai và phân nhánh suy luận phe ẩn**: [game_handler.ts](../server/orchestration/match/game_handler.ts#L637-L646) (`emitDomainEvents`) gọi [bot_runner.ts](../server/bot/bot_runner.ts#L120-L132) (`BotRunner.observeEvents`). Với từng `botId`, sự kiện đi qua `engine.filterEventForPlayer(ev, botId)` rồi vào [bot_decision_engine.ts](../server/bot/bot_decision_engine.ts#L64-L116) (`BotDecisionEngine.observe`), cập nhật `docHolydayUsed`, `joseDelgadoUsed`, `jailedTargetIdsThisTurn`, `freedJailTargetIdsThisTurn`, `selfPlacedJailCardIds` và chuyển tiếp vào [bot_belief_tracker.ts](../server/bot/bot_belief_tracker.ts#L176-L201) (`BotBeliefTracker.observeEvents`):
   - Cả hai cấp độ đếm lá đỏ/đen/cơ đã lộ (`seenRedCount`, `seenBlackCount`, `seenHeartsCount`, `seenDeckTotal`), đặt lại và nạp lại lá hiện hữu khi gặp `DECK_RESHUFFLED`.
   - Nhánh `"normal"` chạy `processEventForBeliefsDiscrete` và chuẩn hóa `enforceGlobalConstraints` với 2 lượt IPF.
   - Nhánh `"hard"` chạy `processEventForBeliefsHard`: chuyển bằng chứng theo từng vai của mục tiêu vào `RoleInference`, liệt kê mọi cách chia vai còn hợp lệ để cập nhật niềm tin và tự tính lại khi có người lộ vai; hành động bị ép không tính là bằng chứng. `evaluateSparedSheriff` xét kẻ bỏ qua `Sheriff` thấp máu trong tầm. `BotHandModel` cập nhật ước lượng bài tay.
3. **Lập lịch tôn trọng nhịp sàn đấu**: [game_handler.ts](../server/orchestration/match/game_handler.ts#L72-L100) (`syncBotRunner`) gọi [bot_runner.ts](../server/bot/bot_runner.ts#L135-L169) (`BotRunner.scheduleNextStep`). Nếu trận chưa kết thúc và không tạm dừng, `BotRunner` kiểm tra `arenaChain?.status === "SETTLING"`, `pendingPhase0Continuation` hoặc `stepLockUntil > now` rồi tự lên lịch lại; khi sàn sẵn sàng, `BotRunner` dò `resolveActiveBotId` qua `engine.getFilteredSnapshot(firstBotId)` và đặt hẹn giờ `this.thinkDelayMs` để chạy `runSingleStep` (nhánh harness/kiểm thử có thể chỉnh `setThinkDelayMs` hoặc gọi trực tiếp `executeImmediateStep`).
4. **Cổng quyết định 6 điểm ưu tiên và lưu vết**: [bot_runner.ts](../server/bot/bot_runner.ts#L248-L301) (`BotRunner.runSingleStep`) lấy `snap = engine.getFilteredSnapshot(botId)` rồi gọi `decideStepCommand` -> [bot_decision_engine.ts](../server/bot/bot_decision_engine.ts#L141-L221) (`BotDecisionEngine.decideNextCommandWithTrace`), cập nhật `this.lastTrace` khi có `trace`:
   - Điểm 1 (`matchPhase === "CHARACTER_SELECT"`): [bot_phase1_turn_solver.ts](../server/bot/bot_phase1_turn_solver.ts#L97-L123) (`solveCharacterSelect`) xếp hạng ứng viên bằng `evaluateCharacterForRole`.
   - Kiểm tra còn sống và dựng `BotDecisionContext` kèm `selfPlacedJailCardIds`.
   - Điểm 4 (chuỗi ngắt `pendingLuckyDukePick`, `pendingElGringoPick`, `pendingBrawlPick`, `generalStore`): [bot_reaction_solver.ts](../server/bot/bot_reaction_solver.ts#L32-L185) (`solveActiveChain`); ở `hard`, `General Store` cộng điểm ngăn bài nhìn trước tối đa 3 bước và nhường lá cứu nguy khi đồng minh kề sau có 1–2 máu.
   - Điểm 5 (`pendingReactionTargets.length > 0 || myPendingReaction`): [bot_reaction_solver.ts](../server/bot/bot_reaction_solver.ts#L188-L418) (`solveReaction`) xử lý `NEAR_DEATH_RESCUE`, `EVENT_DALTONS_DISCARD`, `Barrel`/`Jourdonnais`, `EVENT_RUSSIAN_ROULETTE`, `DUEL_RESPONSE` (nhánh `hard` dùng xác suất nhị thức `computeHandDefenseProb` đối chiếu giá trị máu và đạn tiêu hao), `INDIANS_DEFENSE` và `MISSED`.
   - Điểm 2 (`pendingTurnStartChoice`): [bot_phase1_turn_solver.ts](../server/bot/bot_phase1_turn_solver.ts#L126-L284) (`solveTurnStartChoice`) xử lý `Vera Custer` và `Blood Brothers`.
   - Điểm 3 (`pendingPhase1Choice`): [bot_phase1_turn_solver.ts](../server/bot/bot_phase1_turn_solver.ts#L287-L525) (`solvePhase1Choice`) xử lý `PEYOTE_GUESS`, `KIT_CARLSON_PICK`, `RANCH_EXCHANGE` và `CHOOSE_DRAW_OPTION`. Khi chỉ còn 2 người và cả hai là `Pat Brennan` hoặc `Vera Custer`, bot rút bài thường thay cho cướp trang bị để trận không lặp vô hạn (`isPatStealDuel`).
   - Điểm 6 (lượt chính): pha 3 gọi [bot_forced_card_fallback.ts](../server/bot/planner/bot_forced_card_fallback.ts#L25-L93) (`solvePhase3Discard`) miễn xả cho ma `isGhost` và xét thứ tự đỉnh bộ bài cho `Abandoned Mine` ở `hard`; pha 2 phân nhánh theo `this.difficulty`.
5. **Phân nhánh lập kế hoạch pha 2 (`normal` vs `hard`)**:
   - Nhánh `"normal"` gọi [bot_action_planner.ts](../server/bot/planner/bot_action_planner.ts#L115-L183) (`planNormalPhase2WithTrace`) đánh giá ứng viên 1 bước qua `collectReadyGreenCandidates`, `collectHandCardCandidates`, `collectActiveSkillCandidates`, áp dụng cổng 3 dải chống lặp `Jail` và các khóa an toàn vai trò, rồi ghi top 5 ứng viên vào `BotDecisionTrace`.
   - Nhánh `"hard"` gọi [bot_sequence_planner.ts](../server/bot/planner/bot_sequence_planner.ts) (`planHardPhase2WithTrace`) và chạy `searchWindow` trên [bot_response_tree.ts](../server/bot/planner/bot_response_tree.ts):
     - Mỗi nút lấy ứng viên từ [bot_candidate_collector.ts](../server/bot/planner/bot_candidate_collector.ts), chấm bằng [bot_step_evaluator.ts](../server/bot/planner/bot_step_evaluator.ts), rồi tách nhánh theo phản hồi của mục tiêu và chọn nước kế tiếp riêng cho từng nhánh.
     - Cửa sổ luôn đủ 4 nước: hết nước của bot thì lấp bằng lượt các ghế kế tiếp theo phép tính dồn sát thương và rủi ro. Chỉ dừng sớm khi ván kết thúc hoặc bot bị loại; `Sheriff` chết là dừng nhánh và chấm theo phe thắng.
     - Lá được chấm bằng `computeTerminalValue` cộng giá trị thế trận theo vai `Outlaw` hoặc `Renegade`.
     - Lượt hẹp hoàn tất trước, hai lượt rộng hơn chỉ dùng kết quả khi chạy trọn trong ngân sách. Bot đánh nước đầu có giá trị trên `4.0`, sau phản hồi thật thì tìm lại từ trạng thái mới.
   - Sau khi chọn lệnh, `recordPlannedCommandEffects` ghi nhớ ngay thẻ `JAIL` vừa tự đặt hoặc vừa tháo để tránh lặp trong cùng lượt.
6. **Thực thi, thử lại và lớp dự phòng chống kẹt lượt**: `BotRunner.runSingleStep` gọi `executeCommand(botId, cmd)` trỏ tới [game_handler.ts](../server/orchestration/match/game_handler.ts#L103-L129) (`GameSessionManager.handleBotCommand`). Nếu `decideNextCommandWithTrace` trả `null` trong khi `BotDecisionEngine.getExpectedActorIds(snap)` vẫn chứa `botId`, hoặc nếu thất bại vượt quá `MAX_RETRIES_PER_SEQ = 3` lần thử lại sau `120 ms`, `BotRunner` gọi [bot_runner.ts](../server/bot/bot_runner.ts#L303-L484) (`buildSafeFallback`) và `buildForcedCardFallback` để phát lệnh tối thiểu hợp lệ, cùng lớp bảo vệ ngoài từ [match_timer_coordinator.ts](../server/orchestration/match/match_timer_coordinator.ts) (`BOT_ACTION_TIMEOUT_MS = 20_000`).

---

## 3. Lộ trình đọc mã nguồn nhanh (Read-First Path)

Đọc theo đúng thứ tự 5 điểm sau để nắm toàn bộ Zone F trước khi thay đổi logic hoặc điều tra lỗi:

1. [bot_runner.ts](../server/bot/bot_runner.ts#L20-L53) (`resolveBotDifficulties`), [bot_runner.ts](../server/bot/bot_runner.ts#L120-L301) (`observeEvents`, `scheduleNextStep`, `executeImmediateStep`, `runSingleStep`) và [bot_runner.ts](../server/bot/bot_runner.ts#L303-L484) (`buildSafeFallback`): nắm phân bổ độ khó, nhịp lập lịch, khóa `arenaChain`, `lastTrace`, retry và fallback.
2. [bot_decision_engine.ts](../server/bot/bot_decision_engine.ts#L64-L289): nắm thứ tự ưu tiên 6 điểm, phân nhánh `normal`/`hard` ở pha 2, `selfPlacedJailCardIds` và vòng đời `BotTurnMemory`.
3. [bot_belief_tracker.ts](../server/bot/bot_belief_tracker.ts), [bot_role_inference.ts](../server/bot/belief/bot_role_inference.ts) và [bot_hand_model.ts](../server/bot/belief/bot_hand_model.ts): nắm Bayes rời rạc + IPF 2 lượt cho `normal`, liệt kê vai chính xác và ước lượng bài tay cho `hard`.
4. [bot_target_scorer.ts](../server/bot/bot_target_scorer.ts), [bot_card_evaluator.ts](../server/bot/bot_card_evaluator.ts), [bot_strategic_scorer.ts](../server/bot/scorer/bot_strategic_scorer.ts), [bot_outlaw_strategy.ts](../server/bot/scorer/bot_outlaw_strategy.ts) và [bot_renegade_strategy.ts](../server/bot/scorer/bot_renegade_strategy.ts): nắm `aiMeta` từ Registry, 3 dải `ManipulationStance`, khóa an toàn và chiến lược theo vai.
5. [bot_combat_math.ts](../server/bot/bot_combat_math.ts), [bot_team_burst_math.ts](../server/bot/bot_team_burst_math.ts), [bot_reaction_solver.ts](../server/bot/bot_reaction_solver.ts), [bot_action_planner.ts](../server/bot/planner/bot_action_planner.ts), [bot_sequence_planner.ts](../server/bot/planner/bot_sequence_planner.ts) và [bot_response_tree.ts](../server/bot/planner/bot_response_tree.ts): nắm nhánh phản hồi, dồn sát thương, phản ứng và khác biệt giữa bộ lập kế hoạch 1 bước với cửa sổ 4 nước.

---

## 4. Hợp đồng vào/ra và ranh giới phụ thuộc

### Đầu vào và đầu ra của Zone F

- **Đầu vào từ Zone C tới `BotRunner`**: danh sách `botPlayerIds`, `BotRunnerOptions` (`difficulty` từ `resolveBotDifficulties(botIds, settings.botDifficulty)` và `thinkDelayMs` tùy chọn), đối tượng `GameEngine`, danh sách `DomainEvent[]`, hàm kiểm tra tạm dừng `isPaused: () => boolean` và callback `executeCommand: BotCommandExecutor`.
- **Đầu vào từ Zone D tới `server/bot/*`**: duy nhất bản chiếu đã lọc `SanitizedGameState` từ `GameEngine.getFilteredSnapshot(botId)` và sự kiện đã lọc `DomainEvent[]` từ `GameEngine.filterEventForPlayer(ev, botId)`.
- **Đầu ra của Zone F**: lệnh chuẩn `PlayerCommand` hoặc `null`, luôn nộp qua `BotCommandExecutor` để đi qua `GameEngine.handleCommand`, kèm vết chẩn đoán `BotDecisionTrace` qua `decideNextCommandWithTrace` và `BotRunner.getLastTrace()`.
- **Xuất khẩu cho công cụ kiểm thử**: [index.ts](../server/bot/index.ts) xuất `BotDecisionEngine`, `BotBeliefTracker` và các hàm/kiểu dữ liệu để bộ benchmark [benchmark_bot_ai.ts](../scripts/tools/benchmark_bot_ai.ts) nhập trực tiếp.

### Đối chiếu ranh giới trong hệ 8 phân vùng A-H

| Phân vùng liên quan | Chiều tương tác thực tế với Zone F | Quy tắc biên |
| --- | --- | --- |
| **Zone A** (`shared/contracts/*`, `server/db/*`) | Dùng kiểu `BotDifficultyMode` từ [ws_protocol.d.ts](../shared/contracts/ws_protocol.d.ts#L81); không import từ `server/db/*` hay `server/config.ts`. | Cấm truy cập SQLite, Vault hoặc cấu hình hạ tầng trong Zone F. |
| **Zone B** (Edge, Auth, Transport) | Không phụ thuộc. | Cấm import Express, WebSocket gốc, cookie, auth hay `RoomTransport` trong Zone F. |
| **Zone C** ([lobby_room_service.ts](../server/orchestration/lobby/lobby_room_service.ts), [game_handler.ts](../server/orchestration/match/game_handler.ts), [match_timer_coordinator.ts](../server/orchestration/match/match_timer_coordinator.ts)) | Zone C sở hữu `GameSettings.botDifficulty`, gọi `resolveBotDifficulties` khi `startGame` và `restoreSessionFromDb`, điều phối vòng đời `BotRunner` và đọc `hasBots`/`isBot` cho `BOT_ACTION_TIMEOUT_MS = 20_000`. | Zone F không import ngược `LobbyRoomService`, `GameSessionManager` hay `RoomTransport`; mọi thực thi lệnh phải đi qua `BotCommandExecutor`. |
| **Zone D** ([game_engine.ts](../server/engine/game_engine.ts), [fog_of_war.ts](../server/engine/core/state/fog_of_war.ts), `core/deck/setup_dealer.ts`, `types/*`) | `server/bot/*` chỉ đọc kiểu chiếu Fog-of-War, sự kiện, lệnh, `SetupDealer.getRoleDistribution` và nguồn chân lý [expected_actors.ts](../server/engine/core/state/expected_actors.ts). `BotRunner` đọc `engine.getState()` chỉ cho cờ nhịp/vòng đời (`gameOver`, `matchPhase`, `players.has`, `arenaChain`, `pendingPhase0Continuation`). | Tuyệt đối cấm truyền `SimulationState`, bài trên tay đối thủ hoặc vai trò chưa lộ vào bất kỳ hàm nào trong `server/bot/*`; mọi mô phỏng sâu dùng `VirtualTurnState` chỉ trên dữ liệu công khai. |
| **Zone E** ([card_registry.ts](../server/engine/rules/cards/card_registry.ts), [skill_registry.ts](../server/engine/rules/cards/skill_registry.ts), [event_rule_registry.ts](../server/engine/rules/events/event_rule_registry.ts)) | `server/bot/*` chỉ gọi truy vấn tĩnh chỉ đọc trên `CardRegistry`, `SkillRegistry` (kể cả `aiMeta` và `getActiveDefinitions`) và `EventRuleRegistry`. | Cấm gọi handler thực thi hiệu ứng hoặc thay đổi registry từ Zone F. |
| **Zone G, Zone H** (Client) | Không phụ thuộc. | Cấm mọi tham chiếu hai chiều giữa Zone F và `client/src/*`. |

---

## 5. Bất biến bắt buộc và các điểm dễ phát sinh lỗi

### Bất biến kiến trúc bắt buộc

1. **Cách ly Fog-of-War tuyệt đối**: Mọi mô-đun trong `server/bot/*` và trạng thái ảo `VirtualTurnState` chỉ đọc `SanitizedGameState` và `DomainEvent` đã lọc bởi `FogOfWarFilter`. Trong [bot_runner.ts](../server/bot/bot_runner.ts), `engine.getState()` chỉ kiểm tra cờ kết thúc trận, sự tồn tại của `botId` và khóa nhịp `arenaChain`/`pendingPhase0Continuation`.
2. **Thẩm định lệnh qua cổng chung duy nhất**: Bot không bao giờ gọi `routeCommand` nội bộ hay sửa trực tiếp `SimulationState`; mọi lệnh kể cả fallback bắt buộc đi qua `BotCommandExecutor` -> `GameSessionManager.handleBotCommand` -> `GameEngine.handleCommand`.
3. **Đảm bảo không kẹt lượt trên mọi pha**: Phải duy trì đầy đủ 4 lớp chống deadlock: bộ nhớ `rejectedSignatures` theo `stateSeq`, giới hạn `BOT_MAX_ACTIONS_PER_TURN = 16`, vòng thử lại tối đa `MAX_RETRIES_PER_SEQ = 3` rơi về `BotRunner.buildSafeFallback` và `buildForcedCardFallback`, cùng lưới an toàn `BOT_ACTION_TIMEOUT_MS = 20_000` ở Zone C.
4. **Khớp thứ tự ưu tiên tác nhân giữa 3 nơi**: Thứ tự `CHARACTER_SELECT -> ActiveChain -> PendingReaction -> TurnStartChoice -> Phase1Choice -> TurnPlayer` dùng chung [expected_actors.ts](../server/engine/core/state/expected_actors.ts) cho `BotDecisionEngine.getExpectedActorIds`, `MatchTimerCoordinator.getExpectedActorIds` và `BotDecisionEngine.decideNextCommandWithTrace`.
5. **Khóa an toàn vai trò và chống vòng lặp `Jail`**: Các ngưỡng chặn trong `scoreAttackTarget` (`sheriff` không kết liễu người có `pDeputy >= 0.28` ở `normal` và `0.45` ở cửa sổ tìm kiếm `hard`, `renegade` không kết liễu `sheriff` khi còn từ 3 người ở `hard`, khi còn `outlaw` sống ở `normal`, luật 3 người không kết liễu ngoài con mồi còn khỏe) và cổng 3 dải `ManipulationStance` kết hợp `selfPlacedJailCardIds`, `jailedTargetIdsThisTurn`, `freedJailTargetIdsThisTurn` phải được bảo toàn trên cả `"normal"` lẫn `"hard"`.

### Các điểm dễ phát sinh lỗi khi chỉnh sửa

- **Lệch chữ ký phản hồi khi thêm loại lá, kỹ năng hoặc ngắt mới**: Thêm một loại `activeChain`, `pendingPhase1Choice`, `pendingTurnStartChoice` hoặc `PendingReaction` ở Zone D/E mà không cập nhật đồng thời `expected_actors.ts`, `bot_reaction_solver.ts`/`bot_phase1_turn_solver.ts` và `BotRunner.buildSafeFallback` sẽ làm bot chờ `BOT_ACTION_TIMEOUT_MS = 20_000`.
- **Sai lệch giữa `VirtualTurnState` và luật thực của `planner/bot_sequence_planner.ts`**: Nếu thêm thẻ hoặc kỹ năng ảnh hưởng tầm bắn, số `BANG!` hoặc hiệu lực trang bị mà chỉ sửa `bot_state_utils.ts` hoặc `bot_phase2_candidates.ts` nhưng quên cập nhật `collectVirtualCandidates`, `calculateVirtualDistance`, `applyTransition` và `computeTerminalValue`, nhánh `"hard"` sẽ đánh sai thứ tự hoặc tính sai `MIN_SCORE_GAIN`.
- **Lệch ngữ nghĩa `EventRuleRegistry.canPlayCard`**: Hàm trả về `string | null` với chuỗi khác rỗng mang nghĩa bị chặn, được bọc trong [bot_state_utils.ts](../server/bot/bot_state_utils.ts#L290-L306) (`isCardBlockedByEvent`); đảo điều kiện boolean sẽ làm bot chặn nhầm hoặc đánh phạm luật sự kiện.
- **Khác biệt loại lệnh xả bài pha 3 giữa đường chính và fallback**: [bot_forced_card_fallback.ts](../server/bot/planner/bot_forced_card_fallback.ts#L25-L93) (`solvePhase3Discard`) gửi `DISCARD_CARD` kèm `discardCardIds`, còn [bot_runner.ts](../server/bot/bot_runner.ts#L466-L476) (`buildSafeFallback`) gửi `END_TURN` kèm `discardCardIds`. Mọi thay đổi hợp đồng pha 3 ở Zone D cần đối chiếu cả hai đường này.
- **Trình dò `firstBotId` và `parseBotDifficulty` ở biên Zone C**: `resolveActiveBotId` dùng `engine.getFilteredSnapshot(firstBotId)` để đọc tác nhân kỳ vọng công khai, và `parseBotDifficulty` tại `lobby_room_service.ts` chỉ chấp nhận `"normal" | "hard" | "mixed"`. Nếu bổ sung chế độ độ khó mới hoặc trường chờ riêng tư mới trên snapshot, cả hai điểm đều phải đồng bộ.
- **Rò rỉ timer khi dừng hoặc khôi phục phòng**: `BotRunner.armTimer` gọi `timer.unref?.()`, nhưng mọi đường hủy phòng, tạm dừng trận hoặc kết thúc trận đều phải gọi `BotRunner.stop()` để hủy timeout cũ và xóa `retryCounts`.

---

## 6. Quy tắc cập nhật zone và bảng kiểm duyệt PR

### Quy tắc cập nhật ngay trong phiên code

- Bắt buộc cập nhật đồng bộ tệp [zone-F-bot-ai-and-runner.md](./zone-F-bot-ai-and-runner.md) ngay trong cùng phiên lập trình khi thay đổi bất kỳ mục nào sau: thêm/xóa tệp trong `server/bot/*`, đổi hợp đồng `BotDifficultyMode` hoặc `resolveBotDifficulties`, đổi nhịp hoặc cơ chế retry/fallback của `BotRunner`, đổi thứ tự ưu tiên 6 điểm trong `BotDecisionEngine`, thêm xử lý ngắt/kỹ năng/sự kiện mới, thay đổi mô hình suy luận `BotBeliefTracker`/`bot_combat_math.ts`/`bot_sequence_planner.ts` hoặc thay đổi ranh giới với Zone C/D/E.
- Không dồn việc cập nhật tài liệu sang bước review PR; PR chỉ đạt chuẩn hoàn tất khi mã nguồn thực thi và mô tả trong tệp này khớp 100%, tuân thủ quy trình tại [PR_REVIEW_PLAYBOOK.md](./PR_REVIEW_PLAYBOOK.md).

### 6 câu hỏi kiểm duyệt PR bắt buộc cho Zone F

1. Mọi mã nguồn trong `server/bot/*` (kể cả `VirtualTurnState` và `bot_combat_math.ts`) có chỉ đọc `SanitizedGameState` và sự kiện đã qua `FogOfWarFilter`, hoàn toàn không rò rỉ vai trò ẩn hay bài trên tay đối thủ từ `SimulationState` không?
2. Mọi lệnh bot sinh ra ở cả nhánh `"normal"`, `"hard"` lẫn `buildSafeFallback`/`buildForcedCardFallback` có đi qua cổng thẩm định chung `BotCommandExecutor` -> `GameEngine.handleCommand` không?
3. Nếu PR thêm trạng thái chờ, phản ứng, lá bài, kỹ năng hoặc sự kiện mới, cả đường `"normal"` (`bot_phase2_candidates.ts`), đường `"hard"` (`bot_candidate_collector.ts` + `bot_sequence_planner.ts`), `bot_reaction_solver.ts`/`bot_phase1_turn_solver.ts` và `BotRunner.buildSafeFallback` đã được cập nhật đồng bộ chưa?
4. `buildCommandSignature` và `BotTurnMemory.rejectedSignatures` có phân biệt đủ mọi tham số lệnh mới để ngăn vòng lặp retry trên cùng `stateSeq` và bảo đảm không phát sinh deadlock không?
5. Thay đổi trọng số ở `bot_belief_tracker.ts`, `bot_card_evaluator.ts`, `bot_target_scorer.ts` hoặc `bot_sequence_planner.ts` có giữ nguyên các khóa an toàn theo vai trò, khóa chống lặp `Jail` và không tạo phụ thuộc ngược sang Zone B, Zone G hoặc Zone H không?
6. Tệp [zone-F-bot-ai-and-runner.md](./zone-F-bot-ai-and-runner.md) (và tệp zone liền kề nếu là thay đổi liên phân vùng) đã được cập nhật đồng bộ với mã nguồn thực tế chưa?

### Lệnh kiểm tra khuyến nghị

- Kiểm tra kiểu dữ liệu TypeScript toàn máy chủ:

```bash
npx tsc --noEmit -p tsconfig.json
```

- Chạy bộ kiểm thử đơn vị chiến thuật và giả lập giải đấu bot không deadlock:

```bash
npx tsx scripts/tools/benchmark_bot_ai.ts --matches=24
```

- So sánh A/B hiệu năng giữa cấu hình `"hard"` và `"normal"`:

```bash
npx tsx scripts/tools/benchmark_bot_ai.ts --compare-ab --matches=24
```

- Đấu `"hard"` hiện tại với một bản bot lưu riêng, thay `<baseline-bot-dir>` bằng thư mục chứa bản đó:

```bash
npx tsx scripts/tools/benchmark_bot_ai.ts --duel=outlaw --matches=6 --baseline=<baseline-bot-dir> --jobs=1 --skip-units
```

- `--duel` nhận `outlaw`, `renegade`, `law` hoặc `faction`. Mỗi tiến trình `--jobs` tốn thêm bộ nhớ, giữ ở mức thấp khi máy đang chạy ứng dụng khác.
