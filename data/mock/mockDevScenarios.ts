import type {
  ActiveEventInfo,
  ArenaCardEntry,
  Card,
  EventCapabilities,
  GameOverInfo,
  GeneralStoreInfo,
  PendingReactionInfo,
} from "../../client/src/core/domain/types";
import { DEFAULT_EVENT_CAPABILITIES } from "../../client/src/core/domain/expansions";

export type MockArenaEntryDraft = Omit<
  ArenaCardEntry,
  "id" | "stepIndex" | "batchIndex" | "addedAt"
>;

export interface MockEventPreviewEntry {
  event: ActiveEventInfo;
  eventCapabilities: EventCapabilities;
}

function makeCardArt(label: string, accent: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="290" viewBox="0 0 200 290"><rect width="200" height="290" rx="12" fill="#efe2c6"/><rect x="10" y="10" width="180" height="270" rx="8" fill="#faf2df" stroke="${accent}" stroke-width="4"/><text x="100" y="150" text-anchor="middle" fill="#2b211a" font-family="sans-serif" font-size="18" font-weight="700">${label}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const mockPendingReaction: PendingReactionInfo = {
  id: "mock_reaction_bang_01",
  type: "BANG_DEFENSE",
  sourcePlayerId: "p_opp_1",
  sourcePlayerName: "Player B",
  targetPlayerId: "p_me",
  sourceCard: {
    id: "mock_src_bang",
    name: "BANG!",
    border: "brown",
    rank: "A",
    suit: "spades",
    desc: "Placeholder attack card requiring defense.",
    image: makeCardArt("BANG!", "#9e4d32"),
  },
  requiredCard: "MISSED",
  requiredCount: 1,
  currentCount: 0,
  canUseBarrel: true,
  canUseJourdonnais: false,
  barrelChecked: false,
  jourdonnaisChecked: false,
};

export const mockGeneralStore: GeneralStoreInfo = {
  originPlayerId: "p_opp_1",
  originPlayerName: "Player B",
  currentPickerId: "p_me",
  currentPickerName: "You",
  draftOrder: ["p_me", "p_opp_1", "p_opp_2", "p_sheriff"],
  currentPickerIndex: 0,
  pool: [
    {
      id: "gs_bang",
      name: "BANG!",
      border: "brown",
      rank: "K",
      suit: "hearts",
      desc: "Placeholder attack card.",
      image: makeCardArt("BANG!", "#9e4d32"),
    },
    {
      id: "gs_beer",
      name: "BEER",
      border: "brown",
      rank: "6",
      suit: "hearts",
      desc: "Placeholder recovery card.",
      image: makeCardArt("BEER", "#b47b38"),
    },
    {
      id: "gs_panic",
      name: "PANIC!",
      border: "brown",
      rank: "Q",
      suit: "hearts",
      desc: "Placeholder range-1 card.",
      image: makeCardArt("PANIC!", "#7e5a3c"),
    },
  ],
};

export const mockGameOver: GameOverInfo = {
  winner: "SHERIFF_AND_DEPUTIES",
  message: "Sample sandbox match completed.",
};

// Preview entries for High Noon and Fistful event packs
export const mockEventPreviewCatalog: MockEventPreviewEntry[] = [
  {
    event: {
      id: "mock_ev_hn_hangover",
      pack: "high_noon",
      name: "Hangover",
      effectCode: "EVENT_HN_HANGOVER",
      desc: "All characters lose their special abilities.",
    },
    eventCapabilities: {
      ...DEFAULT_EVENT_CAPABILITIES,
      suppressesSkills: true,
    },
  },
  {
    event: {
      id: "mock_ev_hn_blessing",
      pack: "high_noon",
      name: "Blessing",
      effectCode: "EVENT_HN_BLESSING",
      desc: "The suit of all cards is Hearts.",
    },
    eventCapabilities: {
      ...DEFAULT_EVENT_CAPABILITIES,
      effectiveSuitOverride: "hearts",
    },
  },
  {
    event: {
      id: "mock_ev_hn_high_noon",
      pack: "high_noon",
      name: "High Noon",
      effectCode: "EVENT_HN_HIGH_NOON",
      isFinalCard: true,
      desc: "Each player loses 1 life point at turn start.",
    },
    eventCapabilities: {
      ...DEFAULT_EVENT_CAPABILITIES,
    },
  },
  {
    event: {
      id: "mock_ev_foc_lasso",
      pack: "fistful_of_cards",
      name: "Lasso",
      effectCode: "EVENT_FOC_LASSO",
      desc: "Cards in play in front of players have no effect.",
    },
    eventCapabilities: {
      ...DEFAULT_EVENT_CAPABILITIES,
      negatesEquipment: true,
    },
  },
  {
    event: {
      id: "mock_ev_foc_sniper",
      pack: "fistful_of_cards",
      name: "Sniper",
      effectCode: "EVENT_FOC_SNIPER",
      desc: "Play 2 BANG! cards as a single shot needing 2 Missed!.",
    },
    eventCapabilities: {
      ...DEFAULT_EVENT_CAPABILITIES,
      canSniperCombo: true,
    },
  },
  {
    event: {
      id: "mock_ev_foc_fistful",
      pack: "fistful_of_cards",
      name: "A Fistful of Cards",
      effectCode: "EVENT_FOC_FISTFUL",
      isFinalCard: true,
      desc: "At turn start, draw BANG! attacks equal to your hand size.",
    },
    eventCapabilities: {
      ...DEFAULT_EVENT_CAPABILITIES,
    },
  },
];

// Build mock Dynamite judgement arena drafts
export function buildMockDynamiteCheckDrafts(
  myPlayerId: string,
  isExploded: boolean
): MockArenaEntryDraft[] {
  const dynSrcCard: Card = {
    id: `dyn_src_${Date.now()}`,
    name: "DYNAMITE",
    suit: "hearts",
    rank: "2",
    border: "blue",
    image: "/assets/images/cards/card_dynamite.png",
    desc: "Dynamite judgement.",
  };
  const dynCheckCard: Card = {
    id: `dyn_chk_${Date.now()}`,
    name: isExploded ? "BANG!" : "MISSED!",
    suit: isExploded ? "spades" : "hearts",
    rank: isExploded ? "4" : "10",
    border: "brown",
    image: isExploded
      ? "/assets/images/cards/card_bang.png"
      : "/assets/images/cards/card_missed.png",
    desc: isExploded ? "Spades 2-9: Exploded for 3 damage!" : "Check passed.",
  };
  return [
    {
      kind: "CHECK_SOURCE",
      card: dynSrcCard,
      actorPlayerId: myPlayerId,
      actorPlayerName: "You",
      originZone: "JUDGEMENT",
      destinationZone: "DISCARD",
      actionLabel: "DYNAMITE Judgement",
    },
    {
      kind: "CHECK_RESULT",
      card: dynCheckCard,
      actorPlayerId: myPlayerId,
      actorPlayerName: "You",
      originZone: "DECK",
      destinationZone: "DISCARD",
      actionLabel: isExploded ? "Spades 4 (EXPLODED)" : "Hearts 10 (PASSED)",
      outcome: isExploded ? "EXPLODED" : "PASSED",
      vfxType: isExploded ? "dynamite" : undefined,
      vfxTargetId: isExploded ? myPlayerId : undefined,
    },
  ];
}

// Build mock Jail judgement arena drafts
export function buildMockJailCheckDrafts(
  myPlayerId: string,
  isEscaped: boolean
): MockArenaEntryDraft[] {
  const jailSrcCard: Card = {
    id: `jail_src_${Date.now()}`,
    name: "JAIL",
    suit: "spades",
    rank: "J",
    border: "blue",
    image: "/assets/images/cards/card_jail.png",
    desc: "Jail judgement.",
  };
  const jailCheckCard: Card = {
    id: `jail_chk_${Date.now()}`,
    name: isEscaped ? "BEER" : "PANIC!",
    suit: isEscaped ? "hearts" : "clubs",
    rank: isEscaped ? "J" : "7",
    border: "brown",
    image: isEscaped
      ? "/assets/images/cards/card_beer.png"
      : "/assets/images/cards/card_panic.png",
    desc: isEscaped ? "Heart: Escaped jail!" : "Check failed: Lost turn.",
  };
  return [
    {
      kind: "CHECK_SOURCE",
      card: jailSrcCard,
      actorPlayerId: myPlayerId,
      actorPlayerName: "You",
      originZone: "JUDGEMENT",
      destinationZone: "DISCARD",
      actionLabel: "JAIL Judgement",
    },
    {
      kind: "CHECK_RESULT",
      card: jailCheckCard,
      actorPlayerId: myPlayerId,
      actorPlayerName: "You",
      originZone: "DECK",
      destinationZone: "DISCARD",
      actionLabel: isEscaped ? "Hearts J (ESCAPED)" : "Clubs 7 (LOCKED)",
      outcome: isEscaped ? "ESCAPED" : "LOCKED",
    },
  ];
}

// Build mock Barrel/Jourdonnais draw check drafts
export function buildMockDrawCheckDrafts(
  myPlayerId: string,
  source: "BARREL" | "JOURDONNAIS",
  isSuccess: boolean,
  barrelCard?: Card
): { drafts: MockArenaEntryDraft[]; checkCard: Card } {
  const srcCard: Card =
    source === "BARREL" && barrelCard
      ? barrelCard
      : {
          id: `src_${source.toLowerCase()}_${Date.now()}`,
          name: source,
          suit: "spades",
          rank: "Q",
          border: "blue",
          image: "/assets/images/cards/card_barrel.png",
          desc: `Draw check for ${source}.`,
        };
  const checkCard: Card = {
    id: `chk_${source.toLowerCase()}_${Date.now()}`,
    name: isSuccess ? "BEER" : "BANG!",
    suit: isSuccess ? "hearts" : "spades",
    rank: isSuccess ? "K" : "4",
    border: "brown",
    image: isSuccess
      ? "/assets/images/cards/card_beer.png"
      : "/assets/images/cards/card_bang.png",
    desc: isSuccess ? "Heart drawn: Attack dodged." : "Not a Heart: Check failed.",
  };
  return {
    checkCard,
    drafts: [
      {
        kind: "CHECK_SOURCE",
        card: srcCard,
        actorPlayerId: myPlayerId,
        actorPlayerName: "You",
        originZone: source === "BARREL" ? "EQUIPMENT" : "CHARACTER",
        originSlotKey: source === "BARREL" ? "barrel" : undefined,
        actionLabel: `${source} Check`,
      },
      {
        kind: "CHECK_RESULT",
        card: checkCard,
        actorPlayerId: myPlayerId,
        actorPlayerName: "You",
        originZone: "DECK",
        destinationZone: "DISCARD",
        actionLabel: `${checkCard.rank} ${checkCard.suit} (${
          isSuccess ? "PASSED" : "FAILED"
        })`,
        outcome: isSuccess ? "PASSED" : "FAILED",
      },
    ],
  };
}
