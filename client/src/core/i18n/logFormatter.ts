import { EN_LOCALE_BUNDLE } from "./locales/en";
import { VI_LOCALE_BUNDLE } from "./locales/vi";
import {
  interpolate,
  translateCard,
  translateCharacter,
  translateEvent,
  translateGameOverMessage,
  translateOutcome,
  translateRoleName,
  translateSuitSymbol,
  translateUi,
} from "./resolvers";
import type {
  Locale,
  LogTextSegment,
  StructuredLogEntry,
  TranslationParams,
} from "./types";

const PLAYER_START = "\u0001";
const PLAYER_END = "\u0002";
const PLAYER_PARAM_KEYS = new Set([
  "actor",
  "target",
  "victim",
  "attacker",
  "initiator",
  "playerName",
  "sourceOwnerName",
  "fromPlayerName",
  "targetPlayerName",
  "from",
  "to",
  "killer",
  "sheriff",
]);

function wrapPlayerToken(value: string, enabled: boolean): string {
  if (!enabled || !value) return value;
  const clean = value.split(PLAYER_START).join("").split(PLAYER_END).join("");
  return clean ? `${PLAYER_START}${clean}${PLAYER_END}` : "";
}

interface CardParam {
  name?: string;
  rank?: string;
  suit?: string;
  templateId?: string;
}

function fmtCardLabel(locale: Locale, card?: CardParam): string {
  if (!card?.name) return locale === "vi" ? "lá bài" : "card";
  const resolvedName = translateCard(locale, {
    templateId: card.templateId,
    name: card.name,
  }).primary.name;
  const sym = translateSuitSymbol(card.suit);
  return card.rank && sym ? `${resolvedName}[${sym}${card.rank}]` : resolvedName;
}

function resolveLogTemplate(locale: Locale, key: string, params: TranslationParams): string {
  const dict = locale === "vi" ? VI_LOCALE_BUNDLE.logs : EN_LOCALE_BUNDLE.logs;
  const tpl = dict[key] ?? EN_LOCALE_BUNDLE.logs[key];
  return tpl ? interpolate(tpl, params) : "";
}

function localizeLogReason(locale: Locale, reason: string): string {
  const trimmed = reason.trim();
  if (!trimmed) return "";
  const upper = trimmed.toUpperCase();
  const known = translateUi(locale, `modals.luckyDuke.reason.${upper}`, undefined, "");
  if (known) return known;
  if (upper === "CHECK") return locale === "vi" ? "Xét" : "Check";
  if (upper === "EFFECT") return locale === "vi" ? "Hiệu ứng" : "effect";
  return trimmed;
}

function localizeSkillTag(locale: Locale, rawTag: string): string {
  const inner = rawTag.replace(/^\[|\]$/g, "").trim();
  const arrowMatch = inner.match(/^Lucky Duke\s*->\s*(.+)$/i);
  if (arrowMatch) {
    return `[Lucky Duke -> ${localizeLogReason(locale, arrowMatch[1])}]`;
  }
  return `[${localizeLogReason(locale, inner)}]`;
}

function formatRawTextFallback(text: string, locale: Locale): string {
  if (locale !== "vi" || !text) return text;
  const trimmed = text.trim();

  if (/^-{2,}\s*Match initialized\.\s*Waiting for character selection\.\s*-{2,}$/i.test(trimmed)) {
    return resolveLogTemplate(locale, "MATCH_INITIALIZED", {});
  }
  if (/^-{2,}\s*Match Started(\s*\(3P Quarry\))?\s*-{2,}$/i.test(trimmed)) {
    const is3p = /3P Quarry/i.test(trimmed);
    return resolveLogTemplate(locale, "MATCH_STARTED", {
      variant: is3p ? " (3 người đối đầu)" : "",
    });
  }

  let m: RegExpMatchArray | null;
  if ((m = trimmed.match(/^(.+?)\s+was hit by\s+(.+?)\s+for\s+(\d+)\s+damage\.?$/i))) {
    return `${m[1]} trúng ${translateCard(locale, { name: m[2] }).primary.name} và nhận ${m[3]} sát thương.`;
  }
  if ((m = trimmed.match(/^(.+?)\s+(?:takes|took)\s+(\d+)\s+damage(?:\s*\(HP:\s*(\d+)\))?\.?$/i))) {
    return m[3]
      ? `${m[1]} nhận ${m[2]} sát thương (Máu: ${m[3]}).`
      : `${m[1]} nhận ${m[2]} sát thương.`;
  }
  if ((m = trimmed.match(/^(.+?)\s+(?:draws|drew)\s+(\d+)\s+card\(s\)(?:\s+from\s+(.+?))?\.?$/i))) {
    const src = m[3] ? ` từ ${translateCard(locale, { name: m[3] }).primary.name}` : "";
    return `${m[1]} rút ${m[2]} lá bài${src}.`;
  }
  if ((m = trimmed.match(/^(.+?)\s+(?:discards|discarded)\s+(.+?)\s+to\s+(.+?)\.?$/i))) {
    return `${m[1]} bỏ ${translateCard(locale, { name: m[2] }).primary.name} cho ${m[3]}.`;
  }
  if ((m = trimmed.match(/^(.+?)\s+(?:discards|discarded)\s+(.+?)\.?$/i))) {
    return `${m[1]} bỏ lá ${translateCard(locale, { name: m[2] }).primary.name}.`;
  }
  if ((m = trimmed.match(/^(.+?)\s+(passed|failed)\s+(.+?)\s*check\.?$/i))) {
    const res = m[2].toLowerCase() === "passed" ? translateOutcome(locale, "PASSED") : translateOutcome(locale, "FAILED");
    return `${m[1]} xét ${localizeLogReason(locale, m[3])}: ${res}.`;
  }
  if ((m = trimmed.match(/^(.+?)\s+was eliminated(?:\s*\(Role:\s*([^)]+)\))?\.?$/i))) {
    return m[2]
      ? `${m[1]} đã bị loại (Vai trò: ${translateRoleName(locale, m[2])}).`
      : `${m[1]} đã bị loại.`;
  }
  if ((m = trimmed.match(/^(.+?)\s+escaped from Jail\.?$/i))) {
    return resolveLogTemplate(locale, "JAIL_ESCAPED", { actor: m[1] });
  }
  if ((m = trimmed.match(/^(.+?)\s+remained in Jail\.?$/i))) {
    return `${m[1]} tiếp tục ở trong Nhà tù.`;
  }
  if ((m = trimmed.match(/^Dynamite exploded on\s+(.+?)(?:\s+for\s+(\d+)\s+damage)?\.?$/i))) {
    return resolveLogTemplate(locale, "DYNAMITE_EXPLODED", { actor: m[1], damage: m[2] ?? "3" });
  }
  if ((m = trimmed.match(/^(.+?)\s+equipped\s+(.+?)\.?$/i))) {
    return resolveLogTemplate(locale, "EQUIPMENT_EQUIPPED", {
      actor: m[1],
      card: translateCard(locale, { name: m[2] }).primary.name,
    });
  }
  if ((m = trimmed.match(/^(.+?)\s+placed\s+(.+?)\.?$/i))) {
    return resolveLogTemplate(locale, "GREEN_CARD_EQUIPPED", {
      actor: m[1],
      card: translateCard(locale, { name: m[2] }).primary.name,
    });
  }
  if ((m = trimmed.match(/^(.+?)\s+played\s+(.+?)\.?$/i))) {
    return `${m[1]} đánh ${translateCard(locale, { name: m[2] }).primary.name}.`;
  }
  if ((m = trimmed.match(/^(.+?)\s+chose\s+(.+?)\s+from General Store\.?$/i))) {
    return resolveLogTemplate(locale, "GENERAL_STORE_CARD_PICKED", {
      actor: m[1],
      card: translateCard(locale, { name: m[2] }).primary.name,
    });
  }
  if ((m = trimmed.match(/^(.+?)\s+chose\s+(.+?)\.?$/i))) {
    return `${m[1]} đã chọn ${m[2]}.`;
  }
  const gameOverHit = translateGameOverMessage(locale, trimmed);
  if (gameOverHit) return gameOverHit;

  return text;
}

const CARD_VISIBILITY_LOG_SPECS: Record<
  string,
  { actorKey: string; otherKey: string }
> = {
  CARD_STOLEN_FROM_HAND: { actorKey: "actor", otherKey: "victim" },
  CARD_DESTROYED_FROM_HAND: { actorKey: "actor", otherKey: "victim" },
  EL_GRINGO_STOLEN: { actorKey: "victim", otherKey: "attacker" },
};

const LEGACY_SKILL_DETAIL_CODES: Record<string, string> = {
  "played MISSED! as BANG!": "CALAMITY_MISSED_AS_BANG",
  "unlimited BANG! per turn": "WILLY_UNLIMITED_BANG",
  "used hand card as MISSED!": "ELENA_HAND_AS_MISSED",
};

function localizeSkillName(locale: Locale, rawName: string): string {
  if (!rawName) return rawName;
  return translateCharacter(locale, { name: rawName }).primary.name || rawName;
}

function formatStructuredLogInternal(
  entry: StructuredLogEntry,
  locale: Locale,
  wrapPlayers: boolean
): string {
  const p = entry.params || {};
  const str = (key: string, fallback = ""): string => {
    const raw =
      typeof p[key] === "string" || typeof p[key] === "number"
        ? String(p[key])
        : fallback;
    return PLAYER_PARAM_KEYS.has(key) ? wrapPlayerToken(raw, wrapPlayers) : raw;
  };

  const formattedCard = p.card ? fmtCardLabel(locale, p.card as CardParam) : str("cardName");

  switch (entry.eventType) {
    case "CHARACTER_SELECT_STARTED":
      return resolveLogTemplate(locale, "CHARACTER_SELECT_STARTED", {
        playerCount: str("playerCount", "0"),
      });
    case "CHARACTERS_SELECTED": {
      const names = Array.isArray(p.characterNames)
        ? (p.characterNames as string[])
            .map((n) => translateCharacter(locale, { name: n }).primary.name)
            .join(" & ")
        : "";
      if (names) {
        return resolveLogTemplate(locale, "CHARACTERS_SELECTED_PRIVATE", {
          actor: str("actor"),
          characters: names,
          maxHp: str("maxHp"),
        });
      }
      return resolveLogTemplate(locale, "CHARACTERS_SELECTED_PUBLIC", {
        actor: str("actor"),
      });
    }
    case "MATCH_STARTED": {
      const variant = p.is3PlayerVariant
        ? locale === "vi"
          ? " (3 người đối đầu)"
          : " (3P Quarry)"
        : "";
      return resolveLogTemplate(locale, "MATCH_STARTED", { variant });
    }
    case "EVENT_REVEALED": {
      const ev = p.event as { id?: string; name?: string } | undefined;
      const evLoc = translateEvent(locale, { id: ev?.id, name: ev?.name || str("eventName") }).primary;
      const label =
        locale === "vi" && evLoc.subtitleVi ? `${evLoc.name} (${evLoc.subtitleVi})` : evLoc.name;
      return resolveLogTemplate(locale, "EVENT_REVEALED", {
        roundNumber: str("roundNumber"),
        eventName: label || "Event",
      });
    }
    case "EVENT_PEYOTE_GUESS": {
      const guessRaw = str("guess", "?");
      const guess =
        guessRaw === "RED"
          ? translateUi(locale, "modals.prompt.guessRed")
          : guessRaw === "BLACK"
          ? translateUi(locale, "modals.prompt.guessBlack")
          : guessRaw;
      const result = p.matched
        ? translateOutcome(locale, "CORRECT")
        : translateOutcome(locale, "WRONG");
      return resolveLogTemplate(locale, "EVENT_PEYOTE_GUESS", {
        actor: str("actor"),
        guess,
        card: formattedCard,
        result,
      });
    }
    case "VERA_CUSTER_COPIED": {
      const cName = translateCharacter(locale, { name: str("characterName") }).primary.name;
      return resolveLogTemplate(locale, "VERA_CUSTER_COPIED", {
        actor: str("actor"),
        characterName: cName || "character",
        sourceOwnerName: str("sourceOwnerName"),
      });
    }
    case "PHASE_CHANGED_DRAW": {
      const cards = Array.isArray(p.drawnCards)
        ? (p.drawnCards as CardParam[]).map((c) => fmtCardLabel(locale, c)).join(", ")
        : "";
      if (cards) {
        return resolveLogTemplate(locale, "PHASE_CHANGED_DRAW_PRIVATE", {
          actor: str("actor"),
          count: str("count", "0"),
          cards,
        });
      }
      return resolveLogTemplate(locale, "PHASE_CHANGED_DRAW_PUBLIC", {
        actor: str("actor"),
        count: str("count", "0"),
      });
    }
    case "DRAW_CHECK_RESULT": {
      if (p.emptyDeck) {
        return resolveLogTemplate(locale, "DRAW_CHECK_EMPTY", {
          actor: str("actor"),
          reason: localizeLogReason(locale, str("reason", "Check")),
        });
      }
      const outcome = translateOutcome(locale, p.success ? "PASSED" : "FAILED");
      return resolveLogTemplate(locale, "DRAW_CHECK_RESULT", {
        actor: str("actor"),
        skillTag: localizeSkillTag(locale, str("skillTag", "[Check]")),
        card: formattedCard,
        result: outcome,
      });
    }
    case "LUCKY_DUKE_DRAW_PENDING":
      return resolveLogTemplate(locale, "LUCKY_DUKE_DRAW_PENDING", {
        actor: str("actor"),
        reason: localizeLogReason(locale, str("reason", "Check")),
      });
    case "TURN_SKIPPED":
      return resolveLogTemplate(locale, "TURN_SKIPPED", {
        playerName: str("playerName"),
        reason: localizeLogReason(locale, str("reason", "effect")),
      });
    case "JUDGEMENT_RESOLVED": {
      const outcome = translateOutcome(locale, str("result"));
      return resolveLogTemplate(locale, "JUDGEMENT_RESOLVED", {
        actor: str("actor"),
        judgementType: localizeLogReason(locale, str("judgementType")),
        card: formattedCard,
        result: outcome,
      });
    }
    case "PLAYER_ELIMINATED":
      return resolveLogTemplate(locale, "PLAYER_ELIMINATED", {
        playerName: str("playerName"),
        role: translateRoleName(locale, str("role")),
      });
    case "GAME_OVER": {
      const winnerKey = `modals.gameOver.winner.${str("winner", "DRAW")}`;
      const winnerLabel = translateUi(locale, winnerKey, undefined, str("winner"));
      const outcomeCode = str("outcomeCode");
      let localizedMsg = "";
      if (outcomeCode) {
        const rawOutcomeParams = (p.outcomeParams as Record<string, unknown>) || {};
        const localizedParams: TranslationParams = {};
        for (const [k, v] of Object.entries(rawOutcomeParams)) {
          if (v === undefined || v === null) continue;
          if (k === "killerRole" || k === "victimRole" || k === "survivorRole") {
            localizedParams[k] = translateRoleName(locale, String(v));
          } else {
            localizedParams[k] = String(v);
          }
        }
        localizedMsg = translateUi(
          locale,
          `modals.gameOver.outcome.${outcomeCode}`,
          localizedParams,
          ""
        );
      }
      if (!localizedMsg) {
        localizedMsg = translateGameOverMessage(locale, str("message")) || str("message");
      }
      return resolveLogTemplate(locale, "GAME_OVER", {
        winner: winnerLabel,
        message: localizedMsg,
      });
    }
    case "CARDS_DRAWN": {
      const count = str("count", "1");
      const sourceLabel = p.sourceCard ? fmtCardLabel(locale, p.sourceCard as CardParam) : "";
      const cards = Array.isArray(p.drawnCards)
        ? (p.drawnCards as CardParam[]).map((c) => fmtCardLabel(locale, c)).join(", ")
        : "";
      if (sourceLabel && cards) {
        return resolveLogTemplate(locale, "CARDS_DRAWN_FROM_PRIVATE", {
          actor: str("actor"),
          count,
          sourceCard: sourceLabel,
          cards,
        });
      }
      if (sourceLabel) {
        return resolveLogTemplate(locale, "CARDS_DRAWN_FROM_PUBLIC", {
          actor: str("actor"),
          count,
          sourceCard: sourceLabel,
        });
      }
      if (cards) {
        return resolveLogTemplate(locale, "CARDS_DRAWN_PRIVATE", {
          actor: str("actor"),
          count,
          cards,
        });
      }
      return resolveLogTemplate(locale, "CARDS_DRAWN_PUBLIC", {
        actor: str("actor"),
        count,
      });
    }
    case "RAW_TEXT":
      return formatRawTextFallback(entry.fallbackText, locale);
    case "CARD_STOLEN_FROM_HAND":
    case "CARD_DESTROYED_FROM_HAND":
    case "EL_GRINGO_STOLEN": {
      const spec = CARD_VISIBILITY_LOG_SPECS[entry.eventType];
      const suffix = p.card ? "_PRIVATE" : "_PUBLIC";
      const params: TranslationParams = {
        [spec.actorKey]: str(spec.actorKey),
        [spec.otherKey]: str(spec.otherKey),
      };
      if (p.card) params.card = formattedCard;
      return resolveLogTemplate(locale, `${entry.eventType}${suffix}`, params);
    }
    case "BLACK_JACK_REVEAL": {
      const bonus = p.bonusDrawn
        ? locale === "vi"
          ? " và rút thêm 1 lá"
          : " and drew 1 bonus card"
        : "";
      return resolveLogTemplate(locale, "BLACK_JACK_REVEAL", {
        actor: str("actor"),
        card: formattedCard,
        bonus,
      });
    }
    case "VULTURE_SAM_SCAVENGED": {
      const victimName = str("victim");
      const fromPart = victimName
        ? locale === "vi"
          ? ` từ ${victimName}`
          : ` from ${victimName}`
        : "";
      return resolveLogTemplate(locale, "VULTURE_SAM_SCAVENGED", {
        actor: str("actor"),
        count: str("count", "0"),
        fromPart,
      });
    }
    case "ACTIVE_SKILL_USED": {
      const rawDetail = str("detail");
      const detailCode = str("detailCode") || LEGACY_SKILL_DETAIL_CODES[rawDetail] || "";
      const localizedDetail = detailCode
        ? resolveLogTemplate(locale, `SKILL_DETAIL_${detailCode}`, {}) || rawDetail
        : rawDetail;
      const detail = localizedDetail ? `: ${localizedDetail}` : "";
      return resolveLogTemplate(locale, "ACTIVE_SKILL_USED", {
        actor: str("actor"),
        skill: localizeSkillName(locale, str("skill")),
        detail,
      });
    }
    default: {
      const wrappedParams: TranslationParams = {};
      for (const [k, v] of Object.entries(p)) {
        if (v === undefined || v === null) continue;
        if (
          typeof v === "string" ||
          typeof v === "number" ||
          typeof v === "boolean"
        ) {
          if (k === "characterName" || k === "skill") {
            wrappedParams[k] = localizeSkillName(locale, String(v));
          } else {
            wrappedParams[k] =
              PLAYER_PARAM_KEYS.has(k) && typeof v === "string"
                ? wrapPlayerToken(v, wrapPlayers)
                : v;
          }
        }
      }
      const generic = resolveLogTemplate(locale, entry.eventType, {
        ...wrappedParams,
        card: formattedCard,
      });
      return generic || entry.fallbackText;
    }
  }
}

export function formatStructuredLog(
  entry: StructuredLogEntry,
  locale: Locale
): string {
  return formatStructuredLogInternal(entry, locale, false);
}

// Highlight known player names in plain text
export function splitPlainLogByPlayers(
  text: string,
  playerNames: string[] = []
): LogTextSegment[] {
  const names = Array.from(
    new Set(playerNames.map((n) => n.trim()).filter(Boolean))
  ).sort((a, b) => b.length - a.length);
  if (names.length === 0 || !text) {
    return text ? [{ text }] : [];
  }
  const escaped = names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const matcher = new RegExp(
    `(?<![\\p{L}\\p{N}_])(${escaped.join("|")})(?![\\p{L}\\p{N}_])`,
    "gu"
  );
  const segments: LogTextSegment[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = matcher.exec(text)) !== null) {
    if (match.index > cursor) {
      segments.push({ text: text.slice(cursor, match.index) });
    }
    segments.push({ text: match[0], isPlayer: true });
    cursor = match.index + match[0].length;
  }
  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor) });
  }
  return segments;
}

// Format structured log into bold-ready segments
export function formatStructuredLogSegments(
  entry: StructuredLogEntry,
  locale: Locale,
  playerNames: string[] = []
): LogTextSegment[] {
  if (entry.eventType === "RAW_TEXT") {
    return splitPlainLogByPlayers(formatRawTextFallback(entry.fallbackText, locale), playerNames);
  }
  const marked = formatStructuredLogInternal(entry, locale, true);
  if (!marked.includes(PLAYER_START)) {
    return splitPlainLogByPlayers(marked, playerNames);
  }
  const segments: LogTextSegment[] = [];
  let cursor = 0;
  while (cursor < marked.length) {
    const start = marked.indexOf(PLAYER_START, cursor);
    if (start === -1) {
      segments.push({ text: marked.slice(cursor) });
      break;
    }
    if (start > cursor) {
      segments.push({ text: marked.slice(cursor, start) });
    }
    const end = marked.indexOf(PLAYER_END, start + 1);
    if (end === -1) {
      segments.push({ text: marked.slice(start + 1) });
      break;
    }
    segments.push({ text: marked.slice(start + 1, end), isPlayer: true });
    cursor = end + 1;
  }
  return segments;
}

// Build capped combat log segment rows
export function resolveCombatLogEntries(
  combatLog: string[],
  structuredCombatLog: StructuredLogEntry[] | undefined,
  playerNames: string[],
  tLogSegments: (entry: StructuredLogEntry, playerNames?: string[]) => LogTextSegment[],
  formatPlainLine: (line: string) => string,
  limit = 100
): LogTextSegment[][] {
  if (structuredCombatLog && structuredCombatLog.length > 0) {
    return structuredCombatLog
      .slice(0, limit)
      .map((entry) => tLogSegments(entry, playerNames));
  }
  return combatLog
    .slice(0, limit)
    .map((line) => splitPlainLogByPlayers(formatPlainLine(line), playerNames));
}

// Strip log prefix tags
export function formatSimpleLog(line: string): string {
  return line
    .replace(/^\[[^\]]+\]\s*/g, "")
    .replace(/^\[Mock\]\s*/i, "")
    .trim();
}
