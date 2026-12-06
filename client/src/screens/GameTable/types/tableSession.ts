import type {
  Card,
  Character,
  EquipmentSlot,
  GameOverInfo,
  GeneralStoreInfo,
  GreenCard,
  PendingReactionInfo,
  Player,
  TableState,
} from "../../../types/game";
import type { SelectedTargetCard } from "../../../components/game";
import type { GameEventMessage } from "../utils/gameEventChoreography";
import type {
  CardPickerConfig,
  DevForcedModalType,
  SkillModeType,
} from "../utils/tableSelectors";

export interface MockModalHandlers {
  resetMockWithCharacters: (characters: Character[]) => void;
  resolveMockDrawCheck: (source: "BARREL" | "JOURDONNAIS") => void;
  resolveMockDefensePlayCard: (cardId: string) => void;
  resolveMockDefenseGreen: (greenId: string) => void;
  resolveMockDefenseTakeDamage: () => void;
  pickMockGeneralStoreCard: (cardId: string, store: GeneralStoreInfo) => void;
  confirmMockManipulationPicker: (
    targetId: string,
    chosen: SelectedTargetCard,
    isSteal: boolean,
    cardName: string,
    selectedCardId?: string,
    discardCostIds?: string[],
    sourceGreenCardId?: string
  ) => void;
}

export interface MockActionHandlers extends MockModalHandlers {
  confirmMockSkill: (
    skillMode: SkillModeType,
    skillDiscardIds: string[],
    selectedTargetId: string | null
  ) => boolean;
  playMockGreenCard: (
    selectedGreenCard: GreenCard,
    selectedTargetId: string | null
  ) => void;
  playMockHandCard: (
    selectedCard: Card,
    discardCostIds: string[],
    selectedTargetId: string | null
  ) => boolean;
  endMockTurn: () => void;
}

export interface TableUiController {
  errorNotice: string | null;
  showError: (message: string) => void;
  showCharSelectModal: boolean;
  setShowCharSelectModal: (open: boolean) => void;
  isCombatLogModalOpen: boolean;
  setIsCombatLogModalOpen: (open: boolean) => void;
  isDeleteMatchConfirmOpen: boolean;
  setIsDeleteMatchConfirmOpen: (open: boolean) => void;
  cardPickerConfig: CardPickerConfig;
  setCardPickerConfig: (cfg: CardPickerConfig) => void;
  resetUi: () => void;
}

export interface TableSessionController {
  isMock: boolean;
  isWsConnected: boolean;
  state: TableState;
  myHand: Card[];
  myCharacters: Character[];
  myHp: number;
  myMaxHp: number;
  myEquipments: EquipmentSlot;
  myGreenCards: GreenCard[];
  myJudgements: { hasJail: boolean; hasDynamite: boolean };
  candidateCharactersFallback?: Character[];
  topDiscardFallback?: Card;
  sendLiveCommand?: (type: string, payload?: Record<string, unknown>) => boolean;
  sendLobbyReset?: () => void;
  sendDeleteMatch?: () => void;
  getMyPlayerId?: () => string;
  getPlayers?: () => Player[];
  mockActions?: MockActionHandlers;
}

export interface GameTableViewProps {
  session: TableSessionController;
  ui: TableUiController;
  onBackToLobby?: () => void;
  forcedModal?: DevForcedModalType;
  onCloseForcedModal?: () => void;
  mockScenarioReaction?: PendingReactionInfo | null;
  mockScenarioGeneralStore?: GeneralStoreInfo | null;
  mockScenarioGameOver?: GameOverInfo | null;
  bindHandReconcile?: (fn: (hand: Card[]) => void) => void;
  bindNewHandCards?: (fn: (cardIds: string[]) => void) => void;
  bindGameEvent?: (fn: (event: GameEventMessage) => void) => void;
  bindMatchReset?: (fn: () => void) => void;
}
