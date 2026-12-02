"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.GameSessionManager = void 0;
const crypto_1 = __importDefault(require("crypto"));
const ws_1 = require("ws");
const game_engine_1 = require("../engine/game_engine");
const interact_manager_1 = require("../engine/interact/interact_manager");
const skill_hooks_1 = require("../engine/interact/skill_hooks");
const inventory_1 = require("../engine/utils/inventory");
const catalog_repository_1 = require("../db/catalog_repository");
const session_repository_1 = require("../db/session_repository");
const database_1 = require("../db/database");
const expansion_config_1 = require("../engine/events/expansion_config");
const combat_log_formatter_1 = require("./combat_log_formatter");
const table_state_presenter_1 = require("./table_state_presenter");
const setup_dealer_1 = require("../engine/deck/setup_dealer");
const bot_runner_1 = require("./bot_runner");
class GameSessionManager {
    static instance;
    static INACTIVITY_TIMEOUT_MS = 30_000;
    static CHARACTER_SELECT_TIMEOUT_MS = 60_000;
    static MAX_RESTORED_EVENTS = 100;
    engines = new Map();
    combatLogs = new Map();
    matchEventSeqs = new Map();
    matchIds = new Map();
    inactivityTimers = new Map();
    inactivityDeadlines = new Map();
    arenaTimers = new Map();
    botRunners = new Map();
    recentPlayerCharacters = new Map();
    roomCharacterShoes = new Map();
    static getInstance() {
        if (!GameSessionManager.instance) {
            GameSessionManager.instance = new GameSessionManager();
        }
        return GameSessionManager.instance;
    }
    hasActiveSession(roomId) {
        return this.engines.has(roomId);
    }
    getSession(roomId) {
        return this.engines.get(roomId);
    }
    // Clear room inactivity timer
    clearInactivityTimer(roomId) {
        const existing = this.inactivityTimers.get(roomId);
        if (existing) {
            clearTimeout(existing);
            this.inactivityTimers.delete(roomId);
        }
        this.inactivityDeadlines.delete(roomId);
    }
    // Track dealt candidates symmetrically to avoid immediate repeats
    recordRecentPlayerCharacters(playerId, dealtIds, poolSize) {
        if (dealtIds.length === 0)
            return;
        const prev = this.recentPlayerCharacters.get(playerId) || [];
        const seen = new Set(prev);
        const merged = [...prev];
        for (const id of dealtIds) {
            if (!seen.has(id)) {
                seen.add(id);
                merged.push(id);
            }
        }
        const maxHistory = Math.max(dealtIds.length, Math.min(poolSize - dealtIds.length, dealtIds.length * 2));
        this.recentPlayerCharacters.set(playerId, merged.slice(-maxHistory));
    }
    // Stop and remove room bot runner
    clearBotRunner(roomId) {
        const existing = this.botRunners.get(roomId);
        if (existing) {
            existing.stop();
            this.botRunners.delete(roomId);
        }
    }
    // Synchronize bot scheduler with current state
    syncBotRunner(roomId, engine, lobbyManager, forceReschedule = true) {
        const runner = this.botRunners.get(roomId);
        if (!runner || !runner.hasBots() || !lobbyManager)
            return;
        const simState = engine.getState();
        if (simState.gameOver ||
            simState.matchPhase === "FINISHED" ||
            this.isMatchPaused(engine, lobbyManager)) {
            runner.stop();
            return;
        }
        if (!forceReschedule && runner.isScheduled()) {
            return;
        }
        runner.scheduleNextStep(engine, () => this.isMatchPaused(engine, lobbyManager), (botId, cmd) => this.handleBotCommand(roomId, botId, cmd, lobbyManager));
    }
    // Execute bot command through authoritative session pipeline
    handleBotCommand(roomId, botId, command, lobbyManager) {
        const engine = this.engines.get(roomId);
        if (!engine)
            return false;
        if (this.isMatchPaused(engine, lobbyManager))
            return false;
        const normalizedCommand = {
            ...command,
            playerId: botId,
            commandId: command.commandId || crypto_1.default.randomUUID(),
        };
        const result = engine.handleCommand(normalizedCommand);
        if (!result.success)
            return false;
        this.clearInactivityTimer(roomId);
        const events = result.events || [];
        this.persistEventsAndState(roomId, events, engine);
        if (events.length > 0) {
            this.emitDomainEvents(roomId, events, engine, lobbyManager);
        }
        this.broadcastGameSnapshot(roomId, engine, lobbyManager);
        return true;
    }
    // Clear room Card Arena settle timer
    clearArenaTimer(roomId) {
        const existing = this.arenaTimers.get(roomId);
        if (existing) {
            clearTimeout(existing);
            this.arenaTimers.delete(roomId);
        }
    }
    // Synchronize authoritative Card Arena settle timer
    syncArenaTimer(roomId, engine, lobbyManager) {
        this.clearArenaTimer(roomId);
        if (!lobbyManager || !engine.isArenaPacingEnabled())
            return;
        const simState = engine.getState();
        const chain = simState.arenaChain;
        if (!chain || chain.status !== "SETTLING") {
            return;
        }
        if (!simState.gameOver && this.isMatchPaused(engine, lobbyManager)) {
            return;
        }
        const remainingMs = Math.max(0, (chain.settleUntil || 0) - Date.now());
        const timer = setTimeout(() => {
            this.arenaTimers.delete(roomId);
            if (this.engines.get(roomId) !== engine)
                return;
            const currentState = engine.getState();
            if (!currentState.gameOver && this.isMatchPaused(engine, lobbyManager)) {
                return;
            }
            const cleared = engine.completeArenaSettling();
            if (cleared.changed) {
                const events = cleared.events || [];
                this.persistEventsAndState(roomId, events, engine);
                if (events.length > 0) {
                    this.emitDomainEvents(roomId, events, engine, lobbyManager);
                }
                this.broadcastGameSnapshot(roomId, engine, lobbyManager);
            }
        }, remainingMs);
        timer.unref?.();
        this.arenaTimers.set(roomId, timer);
    }
    // Schedule room inactivity timer when active
    refreshInactivityTimer(roomId, engine, lobbyManager) {
        this.clearInactivityTimer(roomId);
        if (!lobbyManager)
            return;
        const simState = engine.getState();
        if (simState.gameOver || simState.matchPhase === "FINISHED") {
            return;
        }
        if (simState.arenaChain?.status === "SETTLING" || simState.pendingPhase0Continuation) {
            return;
        }
        if (this.isMatchPaused(engine, lobbyManager)) {
            return;
        }
        const now = Date.now();
        const stepLockMs = simState.arenaChain?.status === "ACTIVE_CHAIN" &&
            (simState.arenaChain.stepLockUntil || 0) > now
            ? (simState.arenaChain.stepLockUntil || 0) - now
            : 0;
        const durationMs = simState.matchPhase === "CHARACTER_SELECT"
            ? GameSessionManager.CHARACTER_SELECT_TIMEOUT_MS
            : GameSessionManager.INACTIVITY_TIMEOUT_MS;
        const totalWaitMs = durationMs + stepLockMs;
        this.inactivityDeadlines.set(roomId, {
            deadlineAt: now + totalWaitMs,
            durationMs,
        });
        const timer = setTimeout(() => {
            this.handleInactivityTimeout(roomId, engine, lobbyManager);
        }, totalWaitMs);
        timer.unref?.();
        this.inactivityTimers.set(roomId, timer);
    }
    // Compute remaining turn timer for client display
    getTurnTimerSnapshot(roomId, engine, lobbyManager) {
        const simState = engine.getState();
        if (simState.gameOver || simState.matchPhase !== "PLAYING") {
            return null;
        }
        const paused = this.isMatchPaused(engine, lobbyManager);
        const entry = this.inactivityDeadlines.get(roomId);
        if (!entry) {
            return {
                remainingMs: GameSessionManager.INACTIVITY_TIMEOUT_MS,
                durationMs: GameSessionManager.INACTIVITY_TIMEOUT_MS,
                isPaused: paused || simState.arenaChain?.status === "SETTLING",
            };
        }
        const remainingMs = Math.max(0, Math.min(entry.durationMs, entry.deadlineAt - Date.now()));
        return {
            remainingMs,
            durationMs: entry.durationMs,
            isPaused: paused || simState.arenaChain?.status === "SETTLING",
        };
    }
    // Auto-pass or auto-skip on inactivity
    handleInactivityTimeout(roomId, engine, lobbyManager) {
        this.inactivityTimers.delete(roomId);
        if (this.engines.get(roomId) !== engine)
            return;
        const simState = engine.getState();
        if (simState.gameOver || simState.matchPhase === "FINISHED")
            return;
        if (this.isMatchPaused(engine, lobbyManager))
            return;
        if (simState.arenaChain?.status === "SETTLING") {
            this.syncArenaTimer(roomId, engine, lobbyManager);
            return;
        }
        const collectedEvents = [];
        let mutated = false;
        if (simState.matchPhase === "CHARACTER_SELECT") {
            const pendingEntries = Array.from(simState.pendingCharacterSelect.values());
            for (const entry of pendingEntries) {
                if (entry.selectedCharacterIds?.length)
                    continue;
                const autoIds = entry.candidates
                    .slice(0, entry.requiredCount)
                    .map((c) => c.id);
                const res = engine.handleCommand({
                    playerId: entry.playerId,
                    type: "SELECT_CHARACTERS",
                    characterIds: autoIds,
                });
                if (res.success) {
                    mutated = true;
                    if (res.events?.length)
                        collectedEvents.push(...res.events);
                }
            }
        }
        else {
            interact_manager_1.InteractManager.pruneStaleReactions(simState);
            if (simState.activeChain.length > 0) {
                const head = simState.activeChain[0];
                if (head?.type === "BRAWL_CARD_PICK") {
                    const target = simState.players.get(head.currentTargetId);
                    const pick = target ? (0, inventory_1.pickFirstTargetCard)(target) : null;
                    if (target && pick) {
                        const res = engine.handleCommand({
                            playerId: head.actorPlayerId,
                            type: "SELECT_STOLEN_CARD",
                            targetPlayerId: target.id,
                            targetArea: pick.targetArea,
                            targetCardId: pick.targetCardId,
                        });
                        if (res.success) {
                            mutated = true;
                            if (res.events?.length)
                                collectedEvents.push(...res.events);
                        }
                    }
                }
                else if (head?.type === "LUCKY_DUKE_PICK") {
                    const preferred = head.drawnCards.find((c) => skill_hooks_1.SkillHooks.isDrawCheckSuccess(head.reason, c, simState)) || head.drawnCards[0];
                    if (preferred) {
                        const res = engine.handleCommand({
                            playerId: head.playerId,
                            type: "SELECT_STOLEN_CARD",
                            cardId: preferred.id,
                        });
                        if (res.success) {
                            mutated = true;
                            if (res.events?.length)
                                collectedEvents.push(...res.events);
                        }
                    }
                }
                else if (head?.type === "EL_GRINGO_PICK") {
                    const res = engine.handleCommand({
                        playerId: head.victimId,
                        type: "SELECT_STOLEN_CARD",
                        targetPlayerId: head.attackerId,
                        targetArea: "HAND",
                    });
                    if (res.success) {
                        mutated = true;
                        if (res.events?.length)
                            collectedEvents.push(...res.events);
                    }
                }
                else if (head && "storePool" in head) {
                    const pickerId = head.draftOrder?.[head.currentPickerIndex];
                    const cardId = head.storePool?.[0]?.id;
                    if (pickerId && cardId) {
                        const res = engine.handleCommand({
                            playerId: pickerId,
                            type: "SELECT_STOLEN_CARD",
                            cardId,
                        });
                        if (res.success) {
                            mutated = true;
                            if (res.events?.length)
                                collectedEvents.push(...res.events);
                        }
                    }
                }
            }
            else if (simState.pendingReactions.length > 0) {
                const head = simState.pendingReactions[0];
                let cmd;
                if (head.type === "EVENT_DALTONS_DISCARD") {
                    const target = simState.players.get(head.targetPlayerId);
                    const firstBlueId = (target ? (0, inventory_1.getAllEquippedCards)(target)[0]?.id : undefined) ??
                        target?.judgements.find((j) => j.card.border === "blue")?.card.id;
                    cmd = {
                        playerId: head.targetPlayerId,
                        type: "RESOLVE_REACTION",
                        targetCardId: firstBlueId,
                        payload: { cardId: firstBlueId },
                    };
                }
                else {
                    cmd = {
                        playerId: head.targetPlayerId,
                        type: "RESOLVE_REACTION",
                        payload: { action: "TAKE_DAMAGE" },
                    };
                }
                const res = engine.handleCommand(cmd);
                if (res.success) {
                    mutated = true;
                    if (res.events?.length)
                        collectedEvents.push(...res.events);
                }
            }
            else if (simState.pendingTurnStartChoice) {
                const choice = simState.pendingTurnStartChoice;
                if (choice.type === "VERA_CUSTER_COPY") {
                    const firstCharId = choice.availableCharacters?.[0]?.character.id;
                    if (firstCharId) {
                        const res = engine.handleCommand({
                            playerId: choice.playerId,
                            type: "RESOLVE_TURN_START",
                            characterIds: [firstCharId],
                        });
                        if (res.success) {
                            mutated = true;
                            if (res.events?.length)
                                collectedEvents.push(...res.events);
                        }
                    }
                }
                else {
                    const res = engine.handleCommand({
                        playerId: choice.playerId,
                        type: "RESOLVE_TURN_START",
                        payload: { skip: true },
                    });
                    if (res.success) {
                        mutated = true;
                        if (res.events?.length)
                            collectedEvents.push(...res.events);
                    }
                }
            }
            else if (simState.pendingPhase1Choice) {
                const p1 = simState.pendingPhase1Choice;
                let cmd = null;
                if (p1.mode === "KIT_CARLSON_PICK") {
                    const keepCount = Math.min(Number(p1.neededCount || 2), (p1.previewCards || []).length);
                    const cardIds = (p1.previewCards || [])
                        .slice(0, keepCount)
                        .map((c) => c.id);
                    cmd = {
                        playerId: p1.playerId,
                        type: "RESOLVE_PHASE_1",
                        payload: { cardIds },
                    };
                }
                else if (p1.mode === "CHOOSE_DRAW_OPTION") {
                    const preferred = p1.options.find((o) => o === "NORMAL_DECK" ||
                        o === "NORMAL_DRAW" ||
                        o === "BILL_NOFACE" ||
                        o === "PIXIE_PETE" ||
                        o === "KIT_CARLSON" ||
                        o === "SKIP_DRAW_HEAL" ||
                        o === "PEDRO_DISCARD_AND_DECK") || p1.options[0];
                    cmd = {
                        playerId: p1.playerId,
                        type: "RESOLVE_PHASE_1",
                        payload: { choice: preferred },
                    };
                }
                else if (p1.mode === "PEYOTE_GUESS") {
                    cmd = {
                        playerId: p1.playerId,
                        type: "RESOLVE_PHASE_1",
                        payload: { choice: "RED" },
                    };
                }
                else if (p1.mode === "RANCH_EXCHANGE") {
                    cmd = {
                        playerId: p1.playerId,
                        type: "RESOLVE_PHASE_1",
                        payload: { skip: true },
                    };
                }
                if (cmd) {
                    const res = engine.handleCommand(cmd);
                    if (res.success) {
                        mutated = true;
                        if (res.events?.length)
                            collectedEvents.push(...res.events);
                    }
                }
            }
            else {
                const turnPlayer = simState.players.get(simState.turnPlayerId);
                if (turnPlayer && !turnPlayer.isDead) {
                    if (turnPlayer.forcedPlayCardId) {
                        turnPlayer.forcedPlayCardId = null;
                    }
                    const handLimit = skill_hooks_1.SkillHooks.getPhase3HandLimit(turnPlayer, simState);
                    const excess = Math.max(0, turnPlayer.handCards.length - handLimit);
                    const discardIds = !turnPlayer.isGhost && excess > 0
                        ? turnPlayer.handCards.slice(0, excess).map((c) => c.id)
                        : undefined;
                    const res = engine.handleCommand({
                        playerId: turnPlayer.id,
                        type: "END_TURN",
                        discardCardIds: discardIds,
                    });
                    if (res.success) {
                        mutated = true;
                        if (res.events?.length)
                            collectedEvents.push(...res.events);
                    }
                }
            }
        }
        if (mutated) {
            this.persistEventsAndState(roomId, collectedEvents, engine);
            if (collectedEvents.length > 0) {
                this.emitDomainEvents(roomId, collectedEvents, engine, lobbyManager);
            }
            this.broadcastGameSnapshot(roomId, engine, lobbyManager);
        }
    }
    endSession(roomId) {
        this.clearInactivityTimer(roomId);
        this.clearArenaTimer(roomId);
        this.clearBotRunner(roomId);
        this.engines.delete(roomId);
        this.combatLogs.delete(roomId);
        this.matchEventSeqs.delete(roomId);
        this.matchIds.delete(roomId);
        try {
            session_repository_1.SessionRepository.getInstance().deleteMatchData(roomId);
        }
        catch (err) {
            console.error("[GameSessionManager] Failed to clean up session:", err);
        }
    }
    // Load catalog definitions for engine
    loadCatalogData() {
        if (!(0, database_1.isDatabaseUnlocked)())
            return null;
        const catalog = catalog_repository_1.CatalogRepository.getInstance();
        if (!catalog.isInitialized()) {
            catalog.initialize();
        }
        const catalogCards = catalog.getAllCards();
        if (catalogCards.length === 0)
            return null;
        const engineCards = catalogCards.map((c) => ({
            id: c.card_id,
            seq: c.seq,
            templateId: c.template_id,
            pack: c.pack,
            name: c.name_en,
            border: c.border,
            category: c.category,
            tacticalTag: c.tactical_tag || undefined,
            weaponRange: c.weapon_range || undefined,
            rank: c.rank,
            suit: c.suit,
            desc: c.desc_en,
            image: this.toAssetUrl(c.image_path),
            effectIcon: this.toAssetUrl(c.effect_icon_path),
        }));
        const allCharacters = catalog.getAllCharacters().map((c) => ({
            id: c.character_id,
            name: c.name,
            baseHp: c.base_hp,
            desc: c.desc_en,
            image: this.toAssetUrl(c.image_path),
            isActiveSkill: c.ability_trigger === "active_in_turn",
            skillName: c.ability_code,
            pack: c.pack,
        }));
        const engineEvents = catalog.getAllEvents().map((ev) => ({
            id: ev.event_id,
            pack: ev.pack,
            name: ev.name,
            isFinalCard: Boolean(ev.is_final_card),
            effectCode: ev.effect_code,
            desc: ev.desc_en,
            image: this.toAssetUrl(ev.image_path),
        }));
        return { engineCards, allCharacters, engineEvents };
    }
    // Load bounded recent match events descending
    loadRecentMatchEvents(roomId) {
        try {
            const db = (0, database_1.getRuntimeDatabase)();
            return db
                .prepare("SELECT * FROM match_events WHERE match_id = ? ORDER BY seq DESC LIMIT ?")
                .all(roomId, GameSessionManager.MAX_RESTORED_EVENTS);
        }
        catch (err) {
            console.error("[GameSessionManager] Failed bounded event restore query:", err);
            const all = session_repository_1.SessionRepository.getInstance().getMatchEvents(roomId);
            return all.slice(-GameSessionManager.MAX_RESTORED_EVENTS).reverse();
        }
    }
    // Restore saved match from runtime DB
    restoreSessionFromDb(roomId, lobbyManager) {
        if (!(0, database_1.isDatabaseUnlocked)())
            return null;
        if (this.engines.has(roomId)) {
            const existing = this.engines.get(roomId) || null;
            if (existing && lobbyManager) {
                this.syncArenaTimer(roomId, existing, lobbyManager);
                this.refreshInactivityTimer(roomId, existing, lobbyManager);
                this.syncBotRunner(roomId, existing, lobbyManager, false);
            }
            return existing;
        }
        const repo = session_repository_1.SessionRepository.getInstance();
        const saved = repo.getGameState(roomId);
        if (!saved || !saved.roomId)
            return null;
        const catalogData = this.loadCatalogData();
        if (!catalogData)
            return null;
        const engine = game_engine_1.GameEngine.restoreState(saved, catalogData.engineCards, catalogData.engineEvents, {
            defaultEnableCharacterSelect: true,
            defaultEnable3PlayerVariant: saved.is3PlayerVariant,
            expansions: saved.expansions,
            enableArenaPacing: true,
        });
        this.engines.set(roomId, engine);
        if (!this.matchIds.has(roomId)) {
            this.matchIds.set(roomId, crypto_1.default.randomUUID());
        }
        const recentEvents = this.loadRecentMatchEvents(roomId);
        const maxSeq = recentEvents.reduce((max, row) => Math.max(max, row.seq), 0);
        this.matchEventSeqs.set(roomId, maxSeq);
        const restoredLogs = [];
        const restoredEvents = [];
        for (const row of recentEvents) {
            let payload = {};
            try {
                payload = JSON.parse(row.payload_json);
            }
            catch (err) {
                console.error("[GameSessionManager] Failed to parse match event JSON:", err);
                payload = {};
            }
            const timestamp = Date.parse(row.created_at) || Date.now();
            const entry = (0, combat_log_formatter_1.formatEventToLog)({
                type: row.event_type,
                payload,
                timestamp,
            }, engine.getState().players);
            if (entry)
                restoredLogs.push(entry);
            // Scope private restored events
            let visibleTo;
            let maskedPayload;
            if ((row.event_type === "CARDS_DRAWN" ||
                (row.event_type === "PHASE_CHANGED" && Array.isArray(payload.drawnCards))) &&
                typeof payload.playerId === "string") {
                visibleTo = [payload.playerId];
                const { cards: _c, drawnCards: _d, ...rest } = payload;
                maskedPayload = rest;
            }
            else if (row.event_type === "EL_GRINGO_STOLEN" &&
                typeof payload.victimId === "string" &&
                typeof payload.attackerId === "string") {
                visibleTo = [payload.victimId, payload.attackerId];
                maskedPayload = {
                    ...payload,
                    card: { id: "SECRET", name: "Card from hand", suit: "UNKNOWN", rank: "UNKNOWN" },
                };
            }
            restoredEvents.push({
                type: row.event_type,
                payload,
                timestamp,
                visibleTo,
                maskedPayload,
            });
        }
        restoredEvents.reverse();
        this.combatLogs.set(roomId, restoredLogs.slice(0, GameSessionManager.MAX_RESTORED_EVENTS));
        if (lobbyManager) {
            this.clearBotRunner(roomId);
            const botIds = lobbyManager
                .getBotIds()
                .filter((id) => engine.getState().players.has(id));
            if (botIds.length > 0) {
                const runner = new bot_runner_1.BotRunner(botIds);
                this.botRunners.set(roomId, runner);
                runner.observeEvents(restoredEvents, engine);
            }
            this.syncArenaTimer(roomId, engine, lobbyManager);
            this.refreshInactivityTimer(roomId, engine, lobbyManager);
            this.syncBotRunner(roomId, engine, lobbyManager);
        }
        return engine;
    }
    // Check if any living player offline
    isMatchPaused(engine, lobbyManager) {
        if (!lobbyManager)
            return false;
        const simState = engine.getState();
        if (simState.gameOver || simState.matchPhase === "FINISHED") {
            return false;
        }
        for (const player of simState.players.values()) {
            if ((!player.isDead || player.isGhost) &&
                !lobbyManager.isPlayerOnline(player.id)) {
                return true;
            }
        }
        return false;
    }
    // Persist event batch and snapshot atomically
    persistEventsAndState(roomId, events, engine) {
        const startSeq = this.matchEventSeqs.get(roomId) || 0;
        let seq = startSeq;
        try {
            const repo = session_repository_1.SessionRepository.getInstance();
            const db = (0, database_1.getRuntimeDatabase)();
            const serialized = engine.serializeState();
            db.transaction(() => {
                for (const ev of events) {
                    seq += 1;
                    repo.logMatchEvent(roomId, seq, ev.type, ev.payload || {});
                }
                repo.saveGameState(roomId, serialized);
            })();
            this.matchEventSeqs.set(roomId, seq);
        }
        catch (err) {
            this.matchEventSeqs.set(roomId, startSeq);
            console.error("[GameSessionManager] Failed to persist match state:", err);
        }
    }
    // Initialize and start game session
    startGame(roomId, players, settings, lobbyManager) {
        const catalogData = this.loadCatalogData();
        if (!catalogData) {
            return {
                success: false,
                message: (0, database_1.isDatabaseUnlocked)()
                    ? "No cards loaded in catalog database."
                    : "Catalog database is locked. Please unlock it first.",
            };
        }
        const { engineCards, allCharacters, engineEvents } = catalogData;
        const expansions = (0, expansion_config_1.filterActiveExpansions)(settings.expansions);
        const is3PVariant = players.length === 3;
        const playerList = players.map((p) => ({ id: p.id, name: p.name }));
        const filteredChars = setup_dealer_1.SetupDealer.filterByExpansions(allCharacters, expansions);
        const activeChars = filteredChars.length >= players.length * (settings.dualCharacterEnabled ? 2 : 1)
            ? filteredChars
            : allCharacters;
        const activeCharIds = new Set(activeChars.map((c) => c.id));
        const currentShoe = (this.roomCharacterShoes.get(roomId) || []).filter((id) => activeCharIds.has(id));
        const remainingIds = new Set(currentShoe.length > 0 ? currentShoe : activeChars.map((c) => c.id));
        const recentByPlayer = new Map();
        for (const p of players) {
            const history = this.recentPlayerCharacters.get(p.id);
            if (history?.length) {
                recentByPlayer.set(p.id, new Set(history));
            }
        }
        try {
            const engine = new game_engine_1.GameEngine(roomId, engineCards, engineEvents, {
                defaultEnableCharacterSelect: true,
                defaultEnable3PlayerVariant: is3PVariant,
                expansions,
                enableArenaPacing: true,
            });
            const matchResult = engine.startMatch(playerList, allCharacters, settings.dualCharacterEnabled, settings.dualCharacterHpRule, {
                enableCharacterSelect: true,
                expansions,
                enable3PlayerVariant: is3PVariant,
                shuffleSeats: true,
                recentCharacterIdsByPlayer: recentByPlayer,
                remainingCharacterIds: remainingIds,
            });
            const simState = engine.getState();
            const dealtThisMatch = new Set();
            for (const p of players) {
                const dealt = simState.pendingCharacterSelect.get(p.id)?.candidates.map((c) => c.id) ||
                    simState.players.get(p.id)?.characters.map((c) => c.id) ||
                    [];
                for (const cid of dealt)
                    dealtThisMatch.add(cid);
                this.recordRecentPlayerCharacters(p.id, dealt, activeChars.length);
            }
            let nextShoe = Array.from(remainingIds).filter((id) => !dealtThisMatch.has(id));
            if (nextShoe.length === 0) {
                nextShoe = activeChars
                    .map((c) => c.id)
                    .filter((id) => !dealtThisMatch.has(id));
            }
            this.roomCharacterShoes.set(roomId, nextShoe);
            this.clearInactivityTimer(roomId);
            this.clearArenaTimer(roomId);
            this.clearBotRunner(roomId);
            const nextMatchId = crypto_1.default.randomUUID();
            const initialEvents = matchResult.events || [];
            const repo = session_repository_1.SessionRepository.getInstance();
            const db = (0, database_1.getRuntimeDatabase)();
            const serialized = engine.serializeState();
            let seq = 0;
            // Replace previous match data atomically
            db.transaction(() => {
                repo.deleteMatchData(roomId);
                for (const ev of initialEvents) {
                    seq += 1;
                    repo.logMatchEvent(roomId, seq, ev.type, ev.payload || {});
                }
                repo.saveGameState(roomId, serialized);
            })();
            this.engines.set(roomId, engine);
            const botIds = players.filter((p) => p.isBot).map((p) => p.id);
            if (botIds.length > 0) {
                this.botRunners.set(roomId, new bot_runner_1.BotRunner(botIds));
            }
            this.matchIds.set(roomId, nextMatchId);
            this.matchEventSeqs.set(roomId, seq);
            this.combatLogs.set(roomId, [
                {
                    publicText: "---------- Match initialized. Waiting for character selection. ----------",
                },
            ]);
            if (initialEvents.length > 0) {
                this.emitDomainEvents(roomId, initialEvents, engine, lobbyManager);
            }
            this.broadcastGameSnapshot(roomId, engine, lobbyManager);
            return { success: true };
        }
        catch (err) {
            return {
                success: false,
                message: err.message || "Failed to start match in GameEngine.",
            };
        }
    }
    // Handle normalized client game command
    handlePlayerCommand(playerId, command, roomId, ws, lobbyManager) {
        const engine = this.engines.get(roomId);
        if (!engine) {
            this.sendSocket(ws, "ERROR", {
                message: "No active game session found for this room.",
            });
            return;
        }
        if (this.isMatchPaused(engine, lobbyManager)) {
            this.sendSocket(ws, "ERROR", {
                message: "Match is paused while waiting for a disconnected player to reconnect.",
            });
            return;
        }
        const rawCmd = (command && typeof command === "object" ? command : {});
        const nestedPayload = rawCmd.payload && typeof rawCmd.payload === "object"
            ? rawCmd.payload
            : rawCmd;
        const normalizedCommand = {
            ...nestedPayload,
            ...rawCmd,
            playerId,
            commandId: typeof rawCmd.commandId === "string"
                ? rawCmd.commandId
                : typeof nestedPayload.commandId === "string"
                    ? nestedPayload.commandId
                    : undefined,
            expectedStateSeq: typeof rawCmd.expectedStateSeq === "number"
                ? rawCmd.expectedStateSeq
                : typeof nestedPayload.expectedStateSeq === "number"
                    ? nestedPayload.expectedStateSeq
                    : undefined,
            greenCardId: rawCmd.greenCardId ??
                nestedPayload.greenCardId ??
                (rawCmd.type === "ACTIVATE_GREEN_CARD"
                    ? rawCmd.cardId ?? nestedPayload.cardId
                    : undefined),
            payload: nestedPayload,
        };
        const result = engine.handleCommand(normalizedCommand);
        if (!result.success) {
            this.sendSocket(ws, "ERROR", { message: result.message || "Action failed." });
            if (normalizedCommand.expectedStateSeq !== undefined &&
                normalizedCommand.expectedStateSeq !== engine.getState().stateSeq) {
                this.sendPlayerSnapshot(engine, playerId, roomId, lobbyManager);
            }
            return;
        }
        this.clearInactivityTimer(roomId);
        this.sendSocket(ws, "GAME_ACTION_SUCCESS", {
            action: normalizedCommand.type,
            stateSeq: engine.getState().stateSeq,
            ...(result.deduplicated ? { deduplicated: true } : {}),
        });
        if (result.deduplicated) {
            this.sendPlayerSnapshot(engine, playerId, roomId, lobbyManager);
            return;
        }
        const events = result.events || [];
        this.persistEventsAndState(roomId, events, engine);
        if (events.length > 0) {
            this.emitDomainEvents(roomId, events, engine, lobbyManager);
        }
        this.broadcastGameSnapshot(roomId, engine, lobbyManager);
    }
    // Emit TABLE_STATE only to participant
    emitPlayerSnapshot(engine, playerId, roomId, lobbyManager) {
        const botRunner = this.botRunners.get(roomId);
        if (botRunner?.isBot(playerId))
            return;
        if (!engine.getState().players.has(playerId))
            return;
        const snapshot = engine.getFilteredSnapshot(playerId);
        const roomLogs = this.combatLogs.get(roomId) || [];
        const logs = (0, combat_log_formatter_1.getLogsForPlayer)(roomLogs, playerId, 100);
        const structuredLogs = (0, combat_log_formatter_1.getStructuredLogsForPlayer)(roomLogs, playerId, 100);
        const turnTimer = this.getTurnTimerSnapshot(roomId, engine, lobbyManager);
        const tableState = (0, table_state_presenter_1.buildTableState)(snapshot, playerId, engine, logs, this.isMatchPaused(engine, lobbyManager), (pId) => lobbyManager.isPlayerOnline(pId), this.matchIds.get(roomId), lobbyManager.getHostId(), structuredLogs, (pId) => botRunner?.isBot(pId) ?? false, turnTimer);
        lobbyManager.sendToPlayer(playerId, "TABLE_STATE", tableState);
    }
    // Send private snapshot to player
    sendPlayerSnapshot(engine, playerId, roomId, lobbyManager) {
        this.syncArenaTimer(roomId, engine, lobbyManager);
        if (!this.inactivityTimers.has(roomId)) {
            this.refreshInactivityTimer(roomId, engine, lobbyManager);
        }
        this.syncBotRunner(roomId, engine, lobbyManager, false);
        this.emitPlayerSnapshot(engine, playerId, roomId, lobbyManager);
    }
    // Broadcast snapshots strictly to participants
    broadcastGameSnapshot(roomId, engine, lobbyManager) {
        this.syncArenaTimer(roomId, engine, lobbyManager);
        this.refreshInactivityTimer(roomId, engine, lobbyManager);
        this.syncBotRunner(roomId, engine, lobbyManager);
        for (const playerId of engine.getState().players.keys()) {
            this.emitPlayerSnapshot(engine, playerId, roomId, lobbyManager);
        }
    }
    // Broadcast domain events and logs
    emitDomainEvents(roomId, events, engine, lobbyManager) {
        const botRunner = this.botRunners.get(roomId);
        if (botRunner && events.length > 0) {
            botRunner.observeEvents(events, engine);
        }
        const logs = this.combatLogs.get(roomId) || [];
        const players = engine.getState().players;
        const humanParticipantIds = Array.from(players.keys()).filter((id) => !botRunner?.isBot(id));
        for (const ev of events) {
            const logEntry = (0, combat_log_formatter_1.formatEventToLog)(ev, players);
            if (logEntry) {
                logs.unshift(logEntry);
            }
            for (const pId of humanParticipantIds) {
                const outgoing = ev.visibleTo && ev.visibleTo.length > 0
                    ? engine.filterEventForPlayer(ev, pId)
                    : ev;
                lobbyManager.sendToPlayer(pId, "GAME_EVENT", outgoing);
            }
            if (ev.type === "GAME_OVER") {
                for (const pId of humanParticipantIds) {
                    lobbyManager.sendToPlayer(pId, "GAME_OVER", ev.payload);
                }
            }
        }
        if (logs.length > GameSessionManager.MAX_RESTORED_EVENTS) {
            logs.length = GameSessionManager.MAX_RESTORED_EVENTS;
        }
        this.combatLogs.set(roomId, logs);
        if (events.length > 0) {
            for (const pId of humanParticipantIds) {
                lobbyManager.sendToPlayer(pId, "COMBAT_LOG_UPDATE", {
                    combatLog: (0, combat_log_formatter_1.getLogsForPlayer)(logs, pId, 50),
                    structuredCombatLog: (0, combat_log_formatter_1.getStructuredLogsForPlayer)(logs, pId, 50),
                });
            }
        }
    }
    // Normalize DB asset paths
    toAssetUrl(rawPath) {
        if (!rawPath)
            return undefined;
        if (rawPath.startsWith("/"))
            return rawPath;
        return rawPath.startsWith("assets/") ? `/${rawPath}` : `/assets/${rawPath}`;
    }
    sendSocket(ws, type, payload) {
        if (ws.readyState === ws_1.WebSocket.OPEN) {
            ws.send(JSON.stringify({ type, payload }));
        }
    }
}
exports.GameSessionManager = GameSessionManager;
