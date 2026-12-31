import type { SimulationState } from "../../types/state";
import type { SanitizedGameState } from "./fog_of_war";

// Expected actors from simulation state
export function getExpectedActorIdsFromSimState(simState: SimulationState): string[] {
  if (simState.gameOver || simState.matchPhase === "FINISHED") return [];

  if (simState.matchPhase === "CHARACTER_SELECT") {
    return Array.from(simState.pendingCharacterSelect.values())
      .filter((entry) => !entry.selectedCharacterIds?.length)
      .map((entry) => entry.playerId);
  }

  const head = simState.activeChain[0];
  if (head) {
    if (head.type === "LUCKY_DUKE_PICK") return [head.playerId];
    if (head.type === "EL_GRINGO_PICK") return [head.victimId];
    if (head.type === "VULTURE_SAM_DUAL_SCAVENGE") {
      const pickerId = head.pickerOrder[head.currentPickerIndex];
      return pickerId ? [pickerId] : [];
    }
    if (head.type === "BRAWL_CARD_PICK") return [head.actorPlayerId];
    if (
      head.type === "GENERAL_STORE_DRAFT" ||
      ("storePool" in head && Array.isArray(head.storePool))
    ) {
      const pickerId = head.draftOrder?.[head.currentPickerIndex];
      return pickerId ? [pickerId] : [];
    }
  }

  const liveReaction = simState.pendingReactions.find((reaction) => {
    const target = simState.players.get(reaction.targetPlayerId);
    return Boolean(target && !target.isDead);
  });
  if (liveReaction) return [liveReaction.targetPlayerId];

  if (simState.pendingAoeQueue) {
    const nextTargetId = simState.pendingAoeQueue.remainingTargetIds.find((id) => {
      const target = simState.players.get(id);
      return Boolean(target && !target.isDead);
    });
    if (nextTargetId) return [nextTargetId];
  }

  if (simState.pendingTurnStartChoice) {
    return [simState.pendingTurnStartChoice.playerId];
  }
  if (simState.pendingPhase1Choice) {
    return [simState.pendingPhase1Choice.playerId];
  }
  if (simState.turnPlayerId) return [simState.turnPlayerId];
  return [];
}

// Expected actors from filtered snapshot
export function getExpectedActorIdsFromSnapshot(snapshot: SanitizedGameState): string[] {
  if (snapshot.gameOver || snapshot.matchPhase === "FINISHED") return [];

  if (snapshot.matchPhase === "CHARACTER_SELECT") {
    const submitted = new Set(snapshot.pendingCharacterSelect?.submittedPlayerIds || []);
    return snapshot.players
      .filter((p) => !submitted.has(p.id))
      .map((p) => p.id);
  }

  if (snapshot.pendingLuckyDukePick) return [snapshot.pendingLuckyDukePick.playerId];
  if (snapshot.pendingElGringoPick) return [snapshot.pendingElGringoPick.victimId];
  if (snapshot.pendingVultureSamSplit?.currentPickerId) {
    return [snapshot.pendingVultureSamSplit.currentPickerId];
  }
  if (snapshot.pendingBrawlPick) return [snapshot.pendingBrawlPick.actorPlayerId];
  if (snapshot.generalStore?.currentPickerId) return [snapshot.generalStore.currentPickerId];

  if (snapshot.pendingReactionTargets.length > 0) {
    return [snapshot.pendingReactionTargets[0].targetPlayerId];
  }

  if (snapshot.pendingTurnStartChoice) return [snapshot.pendingTurnStartChoice.playerId];
  if (snapshot.pendingPhase1Choice) return [snapshot.pendingPhase1Choice.playerId];

  if (snapshot.turnPlayerId) return [snapshot.turnPlayerId];
  return [];
}
