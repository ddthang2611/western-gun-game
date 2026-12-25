# Zone E: Đường ống hiệu ứng, kỹ năng, sự kiện và bản mở rộng

Tài liệu phân vùng mô tả thiết kế hiện hành, luồng thực thi thực tế, hợp đồng ranh giới và bất biến kiến trúc cho toàn bộ tầng luật chơi mở rộng của `western-gun-game`.

---

## 1. Thiết kế hiện hành và phạm vi sở hữu

Zone E tập trung toàn bộ dữ liệu khai báo luật, đường ống thực thi thẻ bài, ngăn xếp phản ứng, hệ thống kỹ năng nhân vật, động cơ sự kiện vòng và cơ chế đăng ký bản mở rộng. Kiến trúc tách biệt rõ phần khai báo dữ liệu tĩnh khỏi phần thực thi đột biến trạng thái `SimulationState`.

| Khối chức năng | Tệp mã nguồn sở hữu | Trách nhiệm cốt lõi |
| --- | --- | --- |
| Danh mục thẻ và kỹ năng | [card_registry.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/cards/card_registry.ts), [skill_registry.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/cards/skill_registry.ts) | Lưu định nghĩa `CardDefinition` cho mọi lá bài, xuất `ClientCardRuleCatalog` cho máy khách; lưu 31 `CharacterSkillDefinition` gồm chỉ số thụ động, thay thế lá bài, pha 1, kỹ năng chủ động và điều kiện phản ứng. |
| Quản lý bản mở rộng | [expansion_manifest.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/expansions/expansion_manifest.ts), [expansion_config.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/events/expansion_config.ts) | Định nghĩa `ExpansionManifestRegistry` cho các gói `base`, `dodge_city`, `high_noon`, `fistful_of_cards`; chuẩn hóa danh sách gói hợp lệ cho phòng chơi và xuất danh mục chọn gói. |
| Động cơ và quy tắc sự kiện | [event_engine.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/events/event_engine.ts), [event_rule_registry.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/events/event_rule_registry.ts), [event_rule_types.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/events/event_rule_types.ts), [high_noon_pack.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/events/packs/high_noon_pack.ts), [fistful_of_cards_pack.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/events/packs/fistful_of_cards_pack.ts) | Dựng bộ bài sự kiện cân bằng theo gói, lật sự kiện đầu vòng, áp dụng hiệu ứng đầu lượt và cuối lượt, nạp gói quy tắc sự kiện qua `EventRuleRegistry.registerPack` và cung cấp `EventCapabilities`. |
| Cổng điều phối tương tác | [interact_manager.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/interact_manager.ts), [interact_types.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/interact_types.ts), [playability_checker.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/playability_checker.ts) | Cổng vào duy nhất cho lệnh đánh thẻ, kích hoạt thẻ xanh, phản ứng, chọn thẻ chuỗi tương tác và dùng kỹ năng chủ động; kiểm tra khả năng đánh thẻ ở pha 2. |
| Đường ống thực thi thẻ | [card_execution_pipeline.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/card_execution_pipeline.ts), [effect_types.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/effects/effect_types.ts), [play_validator.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/effects/play_validator.ts), [arena_entry_recorder.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/effects/arena_entry_recorder.ts), [equip_effect_handler.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/effects/equip_effect_handler.ts), [heal_draw_effect_handler.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/effects/heal_draw_effect_handler.ts), [manipulation_effect_handler.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/effects/manipulation_effect_handler.ts), [combat_effect_handler.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/effects/combat_effect_handler.ts) | Xác thực lệnh thành `ExecutionPlan`, tiêu thụ thẻ, ghi diễn biến sàn bài, phát tín hiệu kỹ năng, chạy bộ xử lý tùy biến `EffectHandlerRegistry` rồi phân nhánh theo nhóm hiệu ứng. |
| Xử lý diện rộng và tác vụ nguyên tử | [aoe_pipeline.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/pipeline/aoe_pipeline.ts), [atomic_effects.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/primitives/atomic_effects.ts), [clockwise_traversal.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/primitives/clockwise_traversal.ts), [draft_store.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/handlers/draft_store.ts), [active_skills.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/handlers/active_skills.ts) | Duyệt người chơi theo chiều ghế, tạo hiệu ứng diện rộng tức thì, diện rộng phản ứng, `General Store` và `Brawl`; cung cấp phép rút, hủy, trộm, gây sát thương, hồi máu, tạo phản ứng và 4 kỹ năng chủ động. |
| Ngăn xếp phản ứng và trục kỹ năng | [reaction_resolver.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/reaction_resolver.ts), [reaction_shared.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/reactions/reaction_shared.ts), [near_death_resolver.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/reactions/near_death_resolver.ts), [event_reaction_resolver.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/reactions/event_reaction_resolver.ts), [draw_check_resolver.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/reactions/draw_check_resolver.ts), [combat_defense_resolver.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/reactions/combat_defense_resolver.ts), [skill_hooks.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/skill_hooks.ts), [skill_trigger_bus.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/skill_trigger_bus.ts) | Dọn phản ứng hết hiệu lực, phân phối xử lý phản ứng theo `ReactionHandlerRegistry` và loại phản ứng; đánh giá điều kiện kỹ năng thụ động, rút kiểm tra `Draw!`, phản ứng mất máu và trì hoãn lượt rút ngoài lượt. |

---

## 2. Luồng code chạy thực tế (Runtime Flow)

```mermaid
flowchart LR
    GE["GameEngine.routeCommand"] --> IM["InteractManager"]
    GE --> EE["EventEngine"]

    IM --> CEP["CardExecutionPipeline.runLifecycle"]
    CEP --> PV["play_validator -> ExecutionPlan"]
    CEP --> CC["consumeCards + recordPlayArenaEntries"]
    CC --> STB["SkillTriggerBus.onHandCardsConsumed"]
    STB --> IMM["isImmuneShortcut -> SkillHooks"]
    IMM --> RE["resolveEffect: Custom -> Heal/Manip/Combat"]
    RE --> AOE["AoePipeline + AtomicEffects"]
    AOE --> PRQ["state.pendingReactions / state.activeChain"]

    IM --> RR["ReactionResolver.resolve"]
    RR --> PRU["pruneStaleReactions + check activeChain"]
    PRU --> RH["ReactionHandlerRegistry / NearDeath / Daltons / Barrel / Defense"]
    RH --> AE["AtomicEffects.applyDamage -> Elimination or NEAR_DEATH_RESCUE"]
    RH --> SH["SkillHooks: onTakeDamage + flushDeferredMollyDraws"]

    IM --> DS["DraftStore.*"]
    IM --> AS["ActiveSkills.handleActiveSkill"]
    EE --> ERR["EventRuleRegistry + Event Packs"]
    ERR --> SH
```

### Luồng 1: Đánh thẻ pha 2 và kích hoạt thẻ xanh

1. [game_engine.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/game_engine.ts#L480-L510) -> `GameEngine.routeCommand` kiểm tra `pendingReactions` và `activeChain` đang rỗng, đúng lượt và pha 2, rồi chuyển tới [interact_manager.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/interact_manager.ts#L13-L67) -> `InteractManager.resolveCardPlay` hoặc `resolveActivateGreenCard`.
2. [card_execution_pipeline.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/card_execution_pipeline.ts#L29-L60) -> `executeHandPlay` gọi `validateHandPlay` và `executeGreenActivation` gọi `validateGreenActivation` trong [play_validator.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/effects/play_validator.ts#L19-L459) để kiểm tra chặn sự kiện, `CardRegistry`, khoảng cách `TargetValidator`, giới hạn `BangLimiter`, lá bỏ kèm và tạo `ExecutionPlan`.
3. [card_execution_pipeline.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/card_execution_pipeline.ts#L75-L183) -> `runLifecycle` thực thi theo thứ tự cố định: lưu `prevBangCount` -> gọi `consumeCards` xóa thẻ khỏi tay hoặc vùng thẻ xanh và tăng `bangCountThisTurn` -> gọi `recordPlayArenaEntries` -> nếu nguồn từ tay thì gọi `SkillTriggerBus.onHandCardsConsumed` kiểm tra `Suzy Lafayette` -> nếu `plan.isImmuneShortcut` đúng thì gọi `SkillHooks.checkAndEmitCardImmunity` và kết thúc sớm -> gọi `resolveEffect`.
4. [card_execution_pipeline.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/card_execution_pipeline.ts#L186-L224) -> `resolveEffect` ưu tiên nhánh đặt trang bị qua `resolveEquipPlacement`, sau đó duyệt danh sách `EffectHandlerRegistry.getCustomHandlers()`, cuối cùng đi lần lượt qua `resolveHealAndDrawEffect`, `resolveManipulationEffect` và `resolveCombatEffect`.
5. Các hiệu ứng diện rộng đi qua [aoe_pipeline.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/pipeline/aoe_pipeline.ts#L23-L257) (`executeInstantAoe`, `executeReactionAoe`, `executeDraftStoreAoe`, `executeBrawlAoe`) kết hợp [clockwise_traversal.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/primitives/clockwise_traversal.ts#L7-L25) và [atomic_effects.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/primitives/atomic_effects.ts#L38-L524). Sau khi `runLifecycle` hoàn tất với đánh thẻ trên tay, `clearForcedPlayIfMatched` xóa cờ `forcedPlayCardId`.

### Luồng 2: Xử lý phản ứng và chuỗi cứu nguy

1. [game_engine.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/game_engine.ts#L388-L395) -> `InteractManager.resolveReaction` -> [reaction_resolver.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/reaction_resolver.ts#L51-L154) -> `ReactionResolver.resolve`.
2. `pruneStaleReactions` lọc bỏ phản ứng có mục tiêu chết, `DUEL_RESPONSE` mất đối thủ hoặc `EVENT_DALTONS_DISCARD` không còn thẻ xanh dương. Hàm chặn ngay nếu `state.activeChain.length > 0` hoặc `command.playerId` khác `state.pendingReactions[0].targetPlayerId`.
3. Bộ phân nhánh kiểm tra lần lượt: `ReactionHandlerRegistry.get(reaction.type)` -> `resolveNearDeathRescue` -> `resolveDaltonsDiscard` -> `resolveBarrelCheckAction` -> `resolveGreenCardDefense` -> `resolveHandCardDefense` -> `resolveTakeDamagePenalty`.
4. Khi mục tiêu nhận sát thương qua [atomic_effects.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/primitives/atomic_effects.ts#L251-L412) -> `AtomicEffects.applyDamage`: nếu `hp <= 0` nhưng có thể cứu bằng `BEER` hoặc `Sid Ketchum`, hệ thống chèn `NEAR_DEATH_RESCUE` vào đầu `state.pendingReactions` bằng `unshift`; nếu còn `hp > 0` thì gọi `SkillHooks.onTakeDamage` và `checkSuzyLafayette`; nếu không thể cứu thì chuyển sang `EliminationHandler.handleElimination`.
5. Khi phản ứng né đòn, `Duel` hoặc `NEAR_DEATH_RESCUE` khép lại, hệ thống xả lượt rút trì hoãn của `Molly Stark` qua `SkillHooks.flushDeferredMollyDraws`.

### Luồng 3: Chọn thẻ trong `activeChain` và kỹ năng chủ động

1. Lệnh `SELECT_STOLEN_CARD` đi từ `GameEngine.routeCommand` -> `InteractManager.resolveDraftSelection` ([interact_manager.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/interact_manager.ts#L79-L100)) -> phân nhánh theo `state.activeChain[0].type` tới `DraftStore.handleBrawlSelect`, `handleLuckyDukeSelect`, `handleElGringoSelect` hoặc `handleDraftSelect`.
2. Lệnh `USE_ACTIVE_SKILL` kiểm tra quyền dùng ngoài lượt qua `SkillRegistry.getActiveSkillSpec(rawSkill)?.allowOutOfTurn` tại `GameEngine.routeCommand`, sau đó vào `InteractManager.executeActiveSkill` -> [active_skills.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/handlers/active_skills.ts#L24-L61) -> `ActiveSkills.handleActiveSkill` để điều phối 4 kỹ năng: `SID_KETCHUM_HEAL`, `CHUCK_WENGAM_HP`, `JOSE_DELGADO_DRAW`, `DOC_HOLYDAY_BANG`.

### Luồng 4: Vòng đời sự kiện vòng và bản mở rộng

1. Khởi tạo trận: `GameEngine.startMatch` gọi [event_engine.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/events/event_engine.ts#L27-L88) -> `EventEngine.setupEventDeck`, lọc gói có `active && providesEvents` từ `ExpansionManifestRegistry`, trộn cân bằng theo định mức gói và đặt lá sự kiện cuối cùng ở đáy `eventDeck[0]`.
2. Đầu vòng từ vòng 2 trở đi: `TurnManager.startTurn` gọi `EventEngine.advanceRoundEvent` rút lá trên cùng bằng `pop()`, khôi phục `direction = 1`, gắn `state.activeEvent` và gọi `applyEntryEffect` thực thi `rule.onRevealEntry`.
3. Đầu lượt và cuối lượt: `EventEngine.prepareTurnStart` xử lý `resolveDeadPlayerTurnEntry` cho `Dead Man` hoặc `Ghost Town`, tính mối nguy đầu lượt (`High Noon`, `Fistful of Cards`) và xếp lựa chọn đầu lượt (`Vera Custer`, `Blood Brothers`); `EventEngine.onTurnEnd` dọn thẻ khi rời trạng thái ma hoặc chạy `rule.onTurnEnd` cho `Vendetta`.

---

## 3. Lộ trình đọc mã nguồn nhanh (Read-First Path)

Đọc đúng 5 tệp trọng tâm sau theo thứ tự để nắm toàn bộ kiến trúc Zone E trong dưới 10 phút:

1. [card_execution_pipeline.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/card_execution_pipeline.ts#L27-L225): đọc `executeHandPlay` (dòng 29–43), `executeGreenActivation` (dòng 46–60), `runLifecycle` (dòng 75–133), `consumeCards` (dòng 136–183) và `resolveEffect` (dòng 186–224) để nắm chu trình thực thi thẻ và điểm cắm `EffectHandlerRegistry`.
2. [reaction_resolver.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/reaction_resolver.ts#L51-L154) cùng [reaction_shared.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/reactions/reaction_shared.ts#L25-L60): nắm thứ tự ưu tiên phân nhánh phản ứng, cơ chế khóa theo `pendingReactions[0]`, dọn phản ứng thừa và điểm cắm `ReactionHandlerRegistry`.
3. [atomic_effects.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/primitives/atomic_effects.ts#L251-L524) cùng [aoe_pipeline.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/pipeline/aoe_pipeline.ts#L21-L257): nắm cách gây sát thương, xếp hàng `NEAR_DEATH_RESCUE`, bảo vệ Fog-of-War khi trộm/hủy bài và tạo phản ứng diện rộng.
4. [skill_hooks.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/skill_hooks.ts#L18-L503) cùng [skill_trigger_bus.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/interact/skill_trigger_bus.ts#L8-L69): nắm quy tắc áp chế kỹ năng, vô hiệu hóa trang bị, kiểm tra `Draw!` của `Lucky Duke`, kích hoạt mất máu và cơ chế dồn rút bài ngoài lượt của `Molly Stark`.
5. [event_rule_registry.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/events/event_rule_registry.ts#L21-L195), [event_engine.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/events/event_engine.ts#L25-L206) và [expansion_manifest.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/expansions/expansion_manifest.ts#L66-L131): nắm cách đóng gói luật bản mở rộng, nạp gói sự kiện và ánh xạ sang `EventCapabilities`.

---

## 4. Hợp đồng vào/ra và ranh giới phụ thuộc

Đối chiếu theo ma trận 8 phân vùng `Zone A–H` trong [README.md](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/zone/README.md#L54-L66):

### Đầu vào gọi vào Zone E

| Nguồn gọi | Ký hiệu Zone E được gọi | Hợp đồng trao đổi |
| --- | --- | --- |
| **Zone D** ([game_engine.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/game_engine.ts), `phases/*`, `board/*`, `combat/*`, `deck/*`, `elimination/*`, `state/fog_of_war.ts`) | `InteractManager.*`, `EventEngine.*`, `EventRuleRegistry.*`, `SkillHooks.*`, `SkillRegistry.*`, `CardRegistry.*`, `filterActiveExpansions` | Truyền `SimulationState`, `EnginePlayer`, `PlayerCommand` và nhận về `CommandResult`, `DomainEvent[]`, `DrawContext`, `EventCapabilities` hoặc cờ điều kiện luật. |
| **Zone C** ([table_state_presenter.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/table_state_presenter.ts), [lobby_room_service.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/lobby_room_service.ts), [game_handler.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/game_handler.ts), [inactivity_timeout_service.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/ws/inactivity_timeout_service.ts)) | `CardRegistry.exportClientRulesCatalog`, `SkillRegistry`, `ExpansionManifestRegistry`, `getExpansionCatalog`, `InteractManager.isCardPlayableInPhase2` | Chỉ đọc danh mục luật tĩnh, danh sách bản mở rộng cho phòng chờ và kiểm tra khả năng đánh thẻ cho bước fallback hết giờ; không đột biến trạng thái mô phỏng trực tiếp. |
| **Zone B** ([index.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/index.ts)) | `getExpansionCatalog` | Chỉ đọc danh mục bản mở rộng công khai phục vụ API khởi tạo; không gọi logic mô phỏng. |
| **Zone F** ([bot_action_planner.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_action_planner.ts), [bot_card_evaluator.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_card_evaluator.ts), [bot_reaction_solver.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_reaction_solver.ts), [bot_state_utils.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_state_utils.ts), [bot_belief_tracker.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/bot/bot_belief_tracker.ts)) | `CardRegistry.*`, `EventRuleRegistry.*` (chỉ qua `RuleStateView` từ `SanitizedGameState`) | Chỉ tra cứu siêu dữ liệu thẻ bài và hàm đọc thuần theo lát cắt Fog-of-War; không gọi pipeline đột biến `SimulationState`. |

### Phụ thuộc đi ra hợp lệ và vùng cấm của Zone E

- **Được phép phụ thuộc**:
  - **Zone A**: kiểu hợp đồng chia sẻ nếu cần.
  - **Zone D**: các kiểu lõi tại `server/engine/types/*` và các dịch vụ mô phỏng thuần gồm `DeckManager`, `SeatManager`, `DistanceCalculator`, `TargetValidator`, `BangLimiter`, `EliminationHandler`, `ArenaChainManager`, `JudgementPhase`, `TurnManager` và `utils/inventory.ts`.
- **Cấm phụ thuộc trực tiếp**:
  - **Zone B, Zone C, Zone F, Zone G, Zone H**: tuyệt đối không import Express, WebSocket, SQLite, cấu hình hạ tầng, lớp điều phối phòng, logic bot hay mã nguồn máy khách.

---

## 5. Bất biến bắt buộc và các điểm dễ phát sinh lỗi

1. **Thứ tự bất biến của `CardExecutionPipeline.runLifecycle`**: Thẻ chính và thẻ chi phí bắt buộc phải bị rút khỏi tay hoặc vùng thẻ xanh trong `consumeCards` và ghi vào sàn bài qua `recordPlayArenaEntries` trước khi kiểm tra `Suzy Lafayette` (`SkillTriggerBus.onHandCardsConsumed`) và trước khi xét miễn nhiễm `Apache Kid` (`isImmuneShortcut`). Nếu đánh trúng nhánh miễn nhiễm, thẻ vẫn đã bị tiêu thụ và không chạy `resolveEffect`.
2. **Thứ tự ưu tiên hàng đợi `pendingReactions` và `activeChain`**: `ReactionResolver.resolve` luôn yêu cầu `activeChain.length === 0` và chỉ chấp nhận lệnh từ `pendingReactions[0].targetPlayerId`. Phản ứng tấn công thường đẩy vào cuối bằng `push` trong `AtomicEffects.createReaction`, riêng `NEAR_DEATH_RESCUE` bắt buộc chèn đầu bằng `unshift` trong `AtomicEffects.applyDamage` để giải quyết sống còn trước khi chuyển sang mục tiêu kế tiếp của đòn diện rộng.
3. **Trì hoãn kỹ năng phản ứng theo trạng thái sống sót**: `SkillHooks.onTakeDamage` (`Bart Cassidy`, `El Gringo`) không được kích hoạt khi nạn nhân đang ở `hp <= 0` chờ `NEAR_DEATH_RESCUE`; nó chỉ chạy tại `AtomicEffects.applyDamage` khi `victim.hp > 0` hoặc trong `resolveNearDeathRescue` sau khi nạn nhân hồi lên `hp > 0`. Lượt rút ngoài lượt của `Molly Stark` trong phản ứng nhiều bước (`DUEL_RESPONSE`, `requiredCount > 1`, cứu nguy) phải cộng dồn vào `reaction.deferredMollyDraws` và chỉ xả qua `SkillHooks.flushDeferredMollyDraws` khi phản ứng hoàn tất hoặc chuyển tiếp sang `NEAR_DEATH_RESCUE`.
4. **Bảo toàn Fog-of-War và tính ngẫu nhiên mật mã**: Khi trộm hoặc hủy thẻ trên tay đối thủ tại `AtomicEffects.extractTargetCard`, bắt buộc dùng `crypto.randomInt` và phát sự kiện có `visibleTo: [actor.id, victim.id]` kèm `maskedPayload` ẩn danh tính thẻ đối với người quan sát. Tại `EventEngine.setupEventDeck`, lá sự kiện cuối cùng phải chọn bằng `crypto.randomInt` và đặt ở chỉ mục `0` của mảng `eventDeck` vì `EventEngine.advanceRoundEvent` rút lá bằng `pop()`.
5. **Quy tắc áp chế kỹ năng, vô hiệu trang bị và trễ thẻ xanh**: Mọi truy vấn kỹ năng phải đi qua `SkillRegistry.getActiveDefinitions` hoặc `SkillHooks.hasSkill` để tôn trọng `EventRuleRegistry.suppressesSkills` (`EVENT_HN_HANGOVER`). Mọi kiểm tra trang bị hoặc thẻ xanh phải qua `SkillHooks.isEquipmentEffective` để tôn trọng `EventRuleRegistry.negatesEquipment` (`EVENT_FOC_LASSO`) và kỹ năng vô hiệu hóa trang bị đối thủ trong lượt của người đang đi lượt. Thẻ xanh mới đặt qua `resolveEquipPlacement` mang cờ `isDelay: true` và bị `validateGreenActivation` chặn kích hoạt trong cùng lượt.
6. **Xử lý trạng thái ma `Ghost Town`**: Người chơi có `isGhost = true` được miễn nhiễm sát thương chết người tại `AtomicEffects.applyDamage`, không thể hồi máu tại `AtomicEffects.applyHeal` hoặc kích hoạt `CANTEEN`, và bị dọn sạch toàn bộ thẻ trên tay, trang bị, thẻ xanh, phán xét với `DiscardReason = "EVENT_CLEANUP"` khi kết thúc lượt trong `EventEngine.onTurnEnd`.
7. **Thứ tự nạp registry và vòng phụ thuộc cần kiểm soát**:
   - `EventRuleRegistry` tự đăng ký `HIGH_NOON_PACK` và `FISTFUL_OF_CARDS_PACK` ở cuối tệp [event_rule_registry.ts](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/server/engine/events/event_rule_registry.ts#L194-L195); khi thêm gói sự kiện mới phải đăng ký đồng bộ ở cả `ExpansionManifestRegistry` lẫn `EventRuleRegistry`.
   - `EffectHandlerRegistry.register` chèn vào đầu mảng bằng `unshift`, vì vậy bộ xử lý tùy biến phải trả `null` khi không khớp thẻ để không nuốt nhánh xử lý mặc định.
   - Hiện có chu trình phụ thuộc biên giữa Zone D và Zone E đã được Astermesh ghi nhận: `distance_calculator.ts -> skill_hooks.ts -> active_skills.ts -> target_validator.ts -> distance_calculator.ts`. Không được truy cập giá trị lớp này ở top-level khởi tạo module để tránh lỗi tham chiếu chưa khởi tạo khi tải CommonJS.

---

## 6. Quy tắc cập nhật zone và bảng kiểm duyệt PR

### Quy tắc đồng bộ tài liệu phân vùng

- Bắt buộc đọc tài liệu này song song với truy vấn Astermesh trước khi sửa mã trong Zone E.
- Mọi thay đổi thêm thẻ bài, kỹ năng, gói sự kiện, bản mở rộng, đổi thứ tự bước trong `CardExecutionPipeline.runLifecycle`, đổi ưu tiên trong `ReactionResolver`, hoặc đổi bất biến `SkillHooks` / `AtomicEffects` bắt buộc phải được cập nhật ngay vào tệp [zone-E-rules-effects-and-expansions.md](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/zone/zone-E-rules-effects-and-expansions.md) trong cùng phiên lập trình, không trì hoãn sang bước review PR.
- Nếu PR đồng thời thay đổi hợp đồng sang Zone D hoặc Zone A, áp dụng quy tắc Cross-Zone PR trong [PR_REVIEW_PLAYBOOK.md](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/zone/PR_REVIEW_PLAYBOOK.md) và cập nhật đồng thời tệp zone liên quan.

### Bảng kiểm duyệt PR (6 câu hỏi bắt buộc cho Zone E)

1. Thẻ bài, kỹ năng hoặc sự kiện mới đã khai báo đầy đủ trong `CardRegistry`, `SkillRegistry`, `EventRuleRegistry` và `ExpansionManifestRegistry` thay vì rải điều kiện `if/else` cứng trên chuỗi tên ở nhiều tệp chưa?
2. Thay đổi trong `CardExecutionPipeline` hoặc các effect handler có giữ đúng thứ tự 7 bước (xác thực -> tiêu thụ thẻ -> ghi sàn bài -> `Suzy Lafayette` -> miễn nhiễm `Apache Kid` -> giải hiệu ứng -> xóa `forcedPlayCardId`) hay không?
3. Các phản ứng mới hoặc chỉnh sửa trong `ReactionResolver` có tôn trọng khóa `pendingReactions[0]`, kiểm tra `activeChain.length > 0`, chèn đầu cho `NEAR_DEATH_RESCUE` và xả đúng `deferredMollyDraws` hay không?
4. Mọi kiểm tra kỹ năng và trang bị mới có đi qua `SkillRegistry.getActiveDefinitions` / `SkillHooks.hasSkill` và `SkillHooks.isEquipmentEffective` để không vượt rào `EVENT_HN_HANGOVER`, `EVENT_FOC_LASSO` và trạng thái `isGhost` hay không?
5. Thao tác rút/trộm/hủy bài ẩn có dùng `crypto.randomInt` và gán `visibleTo` + `maskedPayload` để tránh rò rỉ Fog-of-War không, đồng thời có không tạo thêm import cấm từ Zone B, C, F, G, H hoặc làm nặng thêm vòng phụ thuộc `distance_calculator.ts <-> skill_hooks.ts` không?
6. Tệp [zone-E-rules-effects-and-expansions.md](file:///media/ddthang/LEARNING/DATA/Game-creator/western-gun-game/zone/zone-E-rules-effects-and-expansions.md) đã được cập nhật khớp 100% với mã nguồn thay đổi ngay trong phiên code chưa?

### Lệnh kiểm tra khuyến nghị

```bash
# Kiểm tra kiểu TypeScript
npx tsc --noEmit -p tsconfig.json

# Chạy kiểm thử lõi mô phỏng
npm test
```

Trước khi gộp PR chạm các hub dùng chung như `SkillHooks`, `CardRegistry`, `EventRuleRegistry` hoặc `AtomicEffects`, chạy kiểm tra phạm vi ảnh hưởng qua MCP Astermesh (`get_impact_radius`, `trace_path` với `workspace_path: "/media/ddthang/LEARNING/DATA/Game-creator/western-gun-game"`) để xác nhận không phát sinh tác động ngoài phân vùng dự kiến.
