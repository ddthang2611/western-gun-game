import type { BotDifficultyMode } from "../../shared/contracts/ws_protocol";

export interface RoomTransport {
  sendToPlayer(playerId: string, type: string, payload: unknown): void;
  sendToPlayers(playerIds: Iterable<string>, type: string, payload: unknown): void;
  isPlayerOnline(playerId: string): boolean;
  getHostId(): string;
  getBotIds(): string[];
  getBotDifficulty?(): BotDifficultyMode;
}
