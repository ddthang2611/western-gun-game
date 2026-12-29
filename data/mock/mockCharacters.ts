import type { Character } from "../../client/src/core/domain/types";

export interface CatalogCharacter extends Character {
  pack: "base" | "dodge_city";
}

function makePortraitPlaceholder(label: string, accent: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="320" viewBox="0 0 220 320"><rect width="220" height="320" rx="12" fill="#231c18"/><rect x="10" y="10" width="200" height="300" rx="8" fill="none" stroke="${accent}" stroke-width="2"/><circle cx="110" cy="116" r="42" fill="#3a2d24" stroke="${accent}" stroke-width="2"/><rect x="52" y="176" width="116" height="58" rx="18" fill="#3a2d24"/><text x="110" y="274" text-anchor="middle" fill="#f3e6d0" font-family="sans-serif" font-size="16" font-weight="700">${label}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

// Neutral placeholder roster for offline UI sandbox compilation
export const allMockCharacters: CatalogCharacter[] = [
  {
    id: "mock_char_alpha",
    pack: "base",
    name: "Marshal Alpha",
    baseHp: 4,
    desc: "Neutral placeholder character (Base pack sample).",
    image: makePortraitPlaceholder("ALPHA", "#c89b3c"),
  },
  {
    id: "mock_char_beta",
    pack: "base",
    name: "Tracker Beta",
    baseHp: 4,
    desc: "Neutral placeholder character with active ability.",
    isActiveSkill: true,
    skillName: "Sample Ability",
    image: makePortraitPlaceholder("BETA", "#b46a3a"),
  },
  {
    id: "mock_char_gamma",
    pack: "dodge_city",
    name: "Scout Gamma",
    baseHp: 3,
    desc: "Neutral placeholder character (Expansion pack sample).",
    image: makePortraitPlaceholder("GAMMA", "#5f8f6b"),
  },
  {
    id: "mock_char_delta",
    pack: "dodge_city",
    name: "Medic Delta",
    baseHp: 4,
    desc: "Neutral placeholder character (4 HP sample).",
    isActiveSkill: true,
    skillName: "Recovery Sample",
    image: makePortraitPlaceholder("DELTA", "#5582a3"),
  },
];
