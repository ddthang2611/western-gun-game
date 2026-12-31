import type { EngineCharacter } from "../../engine/types/state";
import { SetupDealer } from "../../engine/core/deck/setup_dealer";
import type { LobbyPlayer } from "../../transport/protocol";

export interface PreparedCharacterDeal {
  activeChars: EngineCharacter[];
  remainingIds: Set<string>;
  recentByPlayer: Map<string, Set<string>>;
}

// Manage non-repeating character shoe per room
export class CharacterShoeService {
  private recentPlayerCharacters: Map<string, string[]> = new Map();
  private roomCharacterShoes: Map<string, string[]> = new Map();

  // Clear cached room shoe on expansion change
  public clearRoomShoe(roomId: string): void {
    this.roomCharacterShoes.delete(roomId);
  }

  // Prepare filtered character pool and player history
  public prepareDeal(
    roomId: string,
    players: LobbyPlayer[],
    allCharacters: EngineCharacter[],
    expansions: string[],
    dualCharacterEnabled: boolean
  ): PreparedCharacterDeal {
    const filteredChars = SetupDealer.filterByExpansions(allCharacters, expansions);
    const requiredPerPlayer = dualCharacterEnabled ? 2 : 1;
    const activeChars =
      filteredChars.length >= players.length * requiredPerPlayer
        ? filteredChars
        : allCharacters;
    const activeCharIds = new Set(activeChars.map((c) => c.id));
    const currentShoe = (this.roomCharacterShoes.get(roomId) || []).filter((id) =>
      activeCharIds.has(id)
    );
    const remainingIds = new Set(
      currentShoe.length > 0 ? currentShoe : activeChars.map((c) => c.id)
    );
    const recentByPlayer = new Map<string, Set<string>>();
    for (const p of players) {
      const history = this.recentPlayerCharacters.get(p.id);
      if (history?.length) {
        recentByPlayer.set(p.id, new Set(history));
      }
    }
    return { activeChars, remainingIds, recentByPlayer };
  }

  // Record dealt candidates and advance room shoe
  public commitDeal(
    roomId: string,
    players: LobbyPlayer[],
    activeChars: EngineCharacter[],
    remainingIds: Set<string>,
    dealtByPlayer: Map<string, string[]>
  ): void {
    const dealtThisMatch = new Set<string>();
    for (const p of players) {
      const dealt = dealtByPlayer.get(p.id) || [];
      for (const cid of dealt) dealtThisMatch.add(cid);
      this.recordRecentPlayerCharacters(p.id, dealt, activeChars.length);
    }

    let nextShoe = Array.from(remainingIds).filter(
      (id) => !dealtThisMatch.has(id)
    );
    if (nextShoe.length === 0) {
      nextShoe = activeChars
        .map((c) => c.id)
        .filter((id) => !dealtThisMatch.has(id));
    }
    this.roomCharacterShoes.set(roomId, nextShoe);
  }

  private recordRecentPlayerCharacters(
    playerId: string,
    dealtIds: string[],
    poolSize: number
  ): void {
    if (dealtIds.length === 0) return;
    const prev = this.recentPlayerCharacters.get(playerId) || [];
    const seen = new Set(prev);
    const merged = [...prev];
    for (const id of dealtIds) {
      if (!seen.has(id)) {
        seen.add(id);
        merged.push(id);
      }
    }

    const maxHistory = Math.max(
      dealtIds.length,
      Math.min(poolSize - dealtIds.length, dealtIds.length * 2)
    );
    this.recentPlayerCharacters.set(playerId, merged.slice(-maxHistory));
  }
}
