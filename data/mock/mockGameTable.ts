import type {
  Card,
  Character,
  EquipmentSlot,
  GreenCard,
  Player,
  StructuredLogEntry,
  TableState,
} from "../../client/src/core/domain/types";

function makeCardSvg(label: string, accent: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="290" viewBox="0 0 200 290"><rect width="200" height="290" rx="12" fill="#efe2c6"/><rect x="10" y="10" width="180" height="270" rx="8" fill="#faf2df" stroke="${accent}" stroke-width="4"/><text x="100" y="150" text-anchor="middle" fill="#2b211a" font-family="sans-serif" font-size="16" font-weight="700">${label}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function makePortraitSvg(label: string, accent: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="250" height="389" viewBox="0 0 250 389"><rect width="250" height="389" rx="12" fill="#231c18"/><rect x="10" y="10" width="230" height="369" rx="8" fill="none" stroke="${accent}" stroke-width="2"/><circle cx="125" cy="136" r="48" fill="#3a2d24" stroke="${accent}" stroke-width="2"/><rect x="59" y="204" width="132" height="66" rx="20" fill="#3a2d24"/><text x="125" y="332" text-anchor="middle" fill="#f3e6d0" font-family="sans-serif" font-size="16" font-weight="700">${label}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export type MockPlayerCount = 4 | 6 | 8;

// Account-style display name, as the live table prints it for the local player
export const MOCK_SELF_NAME = "Gunslinger";

const MOCK_EQUIP_BARREL: Card = {
  id: "eq_barrel_mock",
  name: "BARREL",
  border: "blue",
  rank: "Q",
  suit: "spades",
  desc: "Check hearts on attack.",
  image: makeCardSvg("BARREL", "#3b6594"),
};

const MOCK_EQUIP_MUSTANG: Card = {
  id: "eq_mustang_mock",
  name: "MUSTANG",
  border: "blue",
  rank: "8",
  suit: "hearts",
  desc: "Others view you at +1 distance.",
  image: makeCardSvg("MUSTANG", "#3b6594"),
};

const MOCK_EQUIP_SCOPE: Card = {
  id: "eq_scope_mock",
  name: "SCOPE",
  border: "blue",
  rank: "A",
  suit: "spades",
  desc: "You view others at -1 distance.",
  image: makeCardSvg("SCOPE", "#3b6594"),
};

const MOCK_EQUIP_WINCHESTER: Card = {
  id: "eq_winchester_mock",
  name: "WINCHESTER",
  border: "blue",
  rank: "8",
  suit: "spades",
  desc: "Range 5 weapon.",
  range: 5,
  image: makeCardSvg("WINCHESTER", "#3b6594"),
};

const MOCK_EQUIP_REMINGTON: Card = {
  id: "eq_remington_mock",
  name: "REMINGTON",
  border: "blue",
  rank: "K",
  suit: "clubs",
  desc: "Range 3 weapon.",
  range: 3,
  image: makeCardSvg("REMINGTON", "#3b6594"),
};

const MOCK_SAMPLE_STRUCTURED_LOGS: StructuredLogEntry[] = [
  {
    id: "mock_log_1",
    eventType: "MATCH_STARTED",
    params: { is3PlayerVariant: false },
    fallbackText: "---------- Match Started ----------",
  },
  {
    id: "mock_log_2",
    eventType: "TURN_STARTED",
    params: { roundNumber: 1, playerName: "Player A" },
    fallbackText: "--- Round 1: Player A's turn ---",
  },
  {
    id: "mock_log_3",
    eventType: "BANG_ATTACK_LAUNCHED",
    params: {
      attacker: "Player A",
      target: "Player B",
      requiredMissedCount: 1,
      card: { name: "BANG!", rank: "A", suit: "spades" },
    },
    fallbackText: "Player A shot BANG! at Player B.",
  },
  {
    id: "mock_log_4",
    eventType: "ATTACK_EVADED",
    params: {
      target: "Player B",
      card: { name: "MISSED!", rank: "10", suit: "clubs" },
    },
    fallbackText: "Player B canceled BANG!.",
  },
  {
    id: "mock_log_5",
    eventType: "EQUIPMENT_EQUIPPED",
    params: {
      actor: MOCK_SELF_NAME,
      card: { name: "VOLCANIC", rank: "10", suit: "spades" },
    },
    fallbackText: `${MOCK_SELF_NAME} equipped VOLCANIC.`,
  },
  {
    id: "mock_log_6",
    eventType: "TURN_STARTED",
    params: { roundNumber: 1, playerName: MOCK_SELF_NAME },
    fallbackText: `--- Round 1: ${MOCK_SELF_NAME}'s turn ---`,
  },
];

const EXTRA_MOCK_OPPONENTS: Player[] = [
  {
    id: "p_opp_3",
    name: "Player D",
    seatIndex: 5,
    isHost: false,
    isReady: true,
    isOnline: true,
    hp: 4,
    maxHp: 4,
    isSheriff: false,
    handCount: 4,
    characters: [
      {
        id: "mock_p5",
        name: "Warden Epsilon",
        baseHp: 4,
        desc: "Placeholder opponent.",
        image: makePortraitSvg("EPSILON", "#a16207"),
      },
    ],
    equipments: {
      weapon: MOCK_EQUIP_REMINGTON,
      barrel: MOCK_EQUIP_BARREL,
      horseDef: MOCK_EQUIP_MUSTANG,
      horseOff: MOCK_EQUIP_SCOPE,
    },
    greenCards: [],
    judgements: [],
    hasJail: false,
    hasDynamite: false,
    distanceFromMe: 2,
    isInRange: false,
  },
  {
    id: "p_opp_4",
    name: "Player E",
    seatIndex: 6,
    isHost: false,
    isReady: true,
    isOnline: true,
    hp: 3,
    maxHp: 4,
    isSheriff: false,
    handCount: 3,
    characters: [
      {
        id: "mock_p6",
        name: "Ranger Zeta",
        baseHp: 4,
        desc: "Placeholder opponent.",
        image: makePortraitSvg("ZETA", "#7c2d12"),
      },
    ],
    equipments: {
      weapon: MOCK_EQUIP_WINCHESTER,
      barrel: MOCK_EQUIP_BARREL,
      horseDef: MOCK_EQUIP_MUSTANG,
      horseOff: MOCK_EQUIP_SCOPE,
    },
    greenCards: [],
    judgements: [],
    hasJail: false,
    hasDynamite: false,
    distanceFromMe: 2,
    isInRange: false,
  },
  {
    id: "p_opp_5",
    name: "Player F",
    seatIndex: 7,
    isHost: false,
    isReady: true,
    isOnline: true,
    hp: 4,
    maxHp: 4,
    isSheriff: false,
    handCount: 5,
    characters: [
      {
        id: "mock_p7",
        name: "Bounty Eta",
        baseHp: 4,
        desc: "Placeholder opponent.",
        image: makePortraitSvg("ETA", "#4338ca"),
      },
    ],
    equipments: {
      weapon: MOCK_EQUIP_REMINGTON,
      horseDef: MOCK_EQUIP_MUSTANG,
    },
    greenCards: [],
    judgements: [],
    hasJail: false,
    hasDynamite: false,
    distanceFromMe: 1,
    isInRange: true,
  },
  {
    id: "p_opp_6",
    name: "Player G",
    seatIndex: 8,
    isHost: false,
    isReady: true,
    isOnline: true,
    hp: 3,
    maxHp: 4,
    isSheriff: false,
    handCount: 2,
    characters: [
      {
        id: "mock_p8",
        name: "Drifter Theta",
        baseHp: 4,
        desc: "Placeholder opponent.",
        image: makePortraitSvg("THETA", "#0f766e"),
      },
    ],
    equipments: {
      barrel: MOCK_EQUIP_BARREL,
      horseOff: MOCK_EQUIP_SCOPE,
    },
    greenCards: [],
    judgements: [],
    hasJail: false,
    hasDynamite: false,
    distanceFromMe: 1,
    isInRange: true,
  },
];

// Build neutral mock table state for 4P, 6P, or 8P /dev-test presets
export function createMockTableState(
  playerCount: MockPlayerCount = 4
): TableState {
  const basePlayers: Player[] = [
    {
      id: "p_sheriff",
      name: "Player A",
      seatIndex: 1,
      isHost: true,
      isReady: true,
      isOnline: true,
      hp: 5,
      maxHp: 5,
      role: "sheriff",
      isSheriff: true,
      handCount: 4,
      characters: [
        {
          id: "mock_p1",
          name: "Marshal Alpha",
          baseHp: 4,
          desc: "Placeholder character.",
          image: makePortraitSvg("ALPHA", "#c89b3c"),
        },
      ],
      equipments: {
        weapon: {
          id: "w_schofield",
          name: "SCHOFIELD",
          border: "blue",
          rank: "J",
          suit: "spades",
          desc: "Range 2 placeholder weapon.",
          range: 2,
          image: makeCardSvg("SCHOFIELD", "#3b6594"),
        },
      },
      greenCards: [],
      judgements: [],
      hasJail: false,
      hasDynamite: false,
      distanceFromMe: 1,
      isInRange: true,
    },
    {
      id: "p_me",
      name: MOCK_SELF_NAME,
      seatIndex: 2,
      isHost: false,
      isReady: true,
      isOnline: true,
      hp: 4,
      maxHp: 4,
      role: "outlaw",
      isSheriff: false,
      handCount: 5,
      characters: [
        {
          id: "mock_p2",
          name: "Tracker Beta",
          baseHp: 4,
          desc: "Placeholder active skill character.",
          isActiveSkill: true,
          skillName: "Sample Active Skill",
          image: makePortraitSvg("BETA", "#b46a3a"),
        },
      ],
      equipments: {
        weapon: {
          id: "eq_volcanic",
          name: "VOLCANIC",
          border: "blue",
          rank: "10",
          suit: "spades",
          desc: "Range 1 placeholder weapon.",
          range: 1,
          image: makeCardSvg("VOLCANIC", "#3b6594"),
        },
      },
      greenCards: [],
      judgements: [],
      hasJail: false,
      hasDynamite: false,
      distanceFromMe: 0,
      isInRange: false,
    },
    {
      id: "p_opp_1",
      name: "Player B",
      seatIndex: 3,
      isHost: false,
      isReady: true,
      isOnline: true,
      hp: 3,
      maxHp: 3,
      isSheriff: false,
      handCount: 3,
      characters: [
        {
          id: "mock_p3",
          name: "Scout Gamma",
          baseHp: 3,
          desc: "Placeholder opponent.",
          image: makePortraitSvg("GAMMA", "#5f8f6b"),
        },
      ],
      equipments: {},
      greenCards: [],
      judgements: [],
      hasJail: false,
      hasDynamite: false,
      distanceFromMe: 1,
      isInRange: true,
    },
    {
      id: "p_opp_2",
      name: "Player C",
      seatIndex: 4,
      isHost: false,
      isReady: true,
      isOnline: true,
      hp: 4,
      maxHp: 4,
      isSheriff: false,
      handCount: 2,
      characters: [
        {
          id: "mock_p4",
          name: "Medic Delta",
          baseHp: 4,
          desc: "Placeholder opponent.",
          image: makePortraitSvg("DELTA", "#5582a3"),
        },
      ],
      equipments: {},
      greenCards: [],
      judgements: [],
      hasJail: false,
      hasDynamite: false,
      distanceFromMe: 2,
      isInRange: false,
    },
  ];

  const extraCount = playerCount === 8 ? 4 : playerCount === 6 ? 2 : 0;
  const roleCounts =
    playerCount === 8
      ? { police: 3, outlaw: 3, renegade: 2 }
      : playerCount === 6
      ? { police: 2, outlaw: 3, renegade: 1 }
      : { police: 1, outlaw: 2, renegade: 1 };

  return {
    roomId: "123456",
    hostInfo: "SandboxHost/127.0.0.1",
    hostName: "Player A",
    myPlayerId: "p_me",
    activePlayerId: "p_me",
    currentPhase: 2,
    roundNumber: 1,
    deckCount: 80,
    discardCount: 8,
    topDiscard: {
      id: "c_discard_1",
      name: "CAT BALOU",
      border: "brown",
      rank: "4",
      suit: "hearts",
      desc: "Placeholder discard card.",
      image: makeCardSvg("CAT BALOU", "#8f5434"),
    },
    turnTimer: {
      remainingMs: 178000,
      durationMs: 180000,
      isPaused: false,
    },
    roleCounts,
    myRole: "outlaw",
    combatLog: [
      "Sample Player A -> Sample Player B: BANG!",
      "Sample Player B: Missed!",
      `Turn -> ${MOCK_SELF_NAME}`,
    ],
    structuredCombatLog: MOCK_SAMPLE_STRUCTURED_LOGS,
    inFlightCards: [],
    players: [...basePlayers, ...EXTRA_MOCK_OPPONENTS.slice(0, extraCount)],
  };
}

// Neutral placeholder state for /dev-test UI sandbox
export const initialMockState: TableState = createMockTableState(4);

export const initialMyHand: Card[] = [
  {
    id: "my_c1",
    name: "BANG!",
    border: "brown",
    rank: "A",
    suit: "diamonds",
    desc: "Placeholder attack card.",
    image: makeCardSvg("BANG!", "#9e4d32"),
  },
  {
    id: "my_c2",
    name: "MISSED!",
    border: "brown",
    rank: "10",
    suit: "clubs",
    desc: "Placeholder defense card.",
    image: makeCardSvg("MISSED!", "#6c7a89"),
  },
  {
    id: "my_c3",
    name: "CAT BALOU",
    border: "brown",
    rank: "9",
    suit: "diamonds",
    desc: "Placeholder discard card.",
    image: makeCardSvg("CAT BALOU", "#8f5434"),
  },
  {
    id: "my_c4",
    name: "PANIC!",
    border: "brown",
    rank: "J",
    suit: "hearts",
    desc: "Placeholder range-1 card.",
    image: makeCardSvg("PANIC!", "#7e5a3c"),
  },
  {
    id: "my_c5",
    name: "BEER",
    border: "brown",
    rank: "7",
    suit: "hearts",
    desc: "Placeholder heal card.",
    image: makeCardSvg("BEER", "#b47b38"),
  },
  {
    id: "my_c6",
    name: "SCHOFIELD",
    border: "blue",
    rank: "J",
    suit: "clubs",
    desc: "Range 2 placeholder weapon.",
    range: 2,
    image: makeCardSvg("SCHOFIELD", "#3b6594"),
  },
  {
    id: "my_c7",
    name: "SOMBRERO",
    border: "green",
    rank: "7",
    suit: "clubs",
    desc: "Placeholder green defense card.",
    image: makeCardSvg("SOMBRERO", "#497d58"),
  },
];

export const initialMyCharacters: Character[] = [
  {
    id: "mock_p2",
    name: "Tracker Beta",
    baseHp: 4,
    desc: "Placeholder active skill character.",
    isActiveSkill: true,
    skillName: "Sample Active Skill",
    image: makePortraitSvg("BETA", "#b46a3a"),
  },
];

export const initialMyEquipments: EquipmentSlot = {
  weapon: {
    id: "eq_volcanic",
    name: "VOLCANIC",
    border: "blue",
    rank: "10",
    suit: "spades",
    desc: "Range 1 placeholder weapon.",
    range: 1,
    image: makeCardSvg("VOLCANIC", "#3b6594"),
  },
  horseDef: undefined,
  horseOff: undefined,
  barrel: undefined,
  extra: undefined,
};

export const initialMyGreenCards: GreenCard[] = [
  {
    id: "my_g1",
    card: {
      id: "gc_bible",
      name: "BIBLE",
      border: "green",
      rank: "10",
      suit: "hearts",
      desc: "Placeholder green card.",
      image: makeCardSvg("BIBLE", "#497d58"),
    },
    isDelay: false,
  },
];

export const mockCandidateCharacters: Character[] = [
  {
    id: "mock_cand_1",
    name: "Marshal Alpha",
    baseHp: 4,
    desc: "Placeholder candidate 1.",
    image: makePortraitSvg("ALPHA", "#c89b3c"),
  },
  {
    id: "mock_cand_2",
    name: "Tracker Beta",
    baseHp: 4,
    desc: "Placeholder candidate 2.",
    isActiveSkill: true,
    image: makePortraitSvg("BETA", "#b46a3a"),
  },
  {
    id: "mock_cand_3",
    name: "Scout Gamma",
    baseHp: 3,
    desc: "Placeholder candidate 3.",
    image: makePortraitSvg("GAMMA", "#5f8f6b"),
  },
  {
    id: "mock_cand_4",
    name: "Medic Delta",
    baseHp: 4,
    desc: "Placeholder candidate 4.",
    isActiveSkill: true,
    image: makePortraitSvg("DELTA", "#5582a3"),
  },
];
