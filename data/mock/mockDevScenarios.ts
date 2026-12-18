import type {
  GameOverInfo,
  GeneralStoreInfo,
  PendingReactionInfo,
} from "../../client/src/core/domain/types";
import { MOCK_SELF_NAME } from "./mockGameTable";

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
  currentPickerName: MOCK_SELF_NAME,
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
