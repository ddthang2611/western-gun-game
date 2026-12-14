import type {
  Card,
  Character,
  EquipmentSlot,
  GreenCard,
  TableState,
} from "../../client/src/core/domain/types";

function makeCardSvg(label: string, accent: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="290" viewBox="0 0 200 290"><rect width="200" height="290" rx="12" fill="#efe2c6"/><rect x="10" y="10" width="180" height="270" rx="8" fill="#faf2df" stroke="${accent}" stroke-width="4"/><text x="100" y="150" text-anchor="middle" fill="#2b211a" font-family="sans-serif" font-size="16" font-weight="700">${label}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function makePortraitSvg(label: string, accent: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="320" viewBox="0 0 220 320"><rect width="220" height="320" rx="12" fill="#231c18"/><rect x="10" y="10" width="200" height="300" rx="8" fill="none" stroke="${accent}" stroke-width="2"/><circle cx="110" cy="116" r="42" fill="#3a2d24" stroke="${accent}" stroke-width="2"/><rect x="52" y="176" width="116" height="58" rx="18" fill="#3a2d24"/><text x="110" y="274" text-anchor="middle" fill="#f3e6d0" font-family="sans-serif" font-size="16" font-weight="700">${label}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

// Neutral placeholder state for /dev-test UI sandbox
export const initialMockState: TableState = {
  roomId: "123456",
  hostInfo: "SandboxHost/127.0.0.1",
  myPlayerId: "p_me",
  activePlayerId: "p_me",
  currentPhase: 2,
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
  roleCounts: {
    police: 1,
    outlaw: 2,
    renegade: 1,
  },
  myRole: "outlaw",
  combatLog: [
    "Sample Player A -> Sample Player B: BANG!",
    "Sample Player B: Missed!",
    "Turn -> Player You",
  ],
  inFlightCards: [],
  players: [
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
      name: "You",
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
  ],
};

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
