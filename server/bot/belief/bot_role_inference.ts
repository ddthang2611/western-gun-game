import { SanitizedGameState } from "../../engine/core/state/fog_of_war";
import { RoleType } from "../../engine/types/state";
import { BotRoleBelief } from "../bot_types";
import {
  computeRemainingHiddenCounts,
  exactRoleBelief,
  HIDDEN_ROLES,
  LikelihoodWeights,
} from "./bot_belief_models";

// Chance an action ignores faction logic
const ACTION_NOISE = 0.05;
// Prior share kept in every posterior
const PRIOR_MIX = 0.03;
// Evidence weight against unread targets
const UNREAD_TARGET_WEIGHT = 0.35;
// Same-turn repeat weights
const TURN_REPEAT_WEIGHTS = [1, 0.65, 0.45];
// Decay per earlier turn repeat
const CROSS_TURN_DECAY = 0.25;
const MIN_CROSS_TURN_WEIGHT = 0.5;
// Decay for untargeted evidence
const UNARY_REPEAT_WEIGHTS = [1, 0.6, 0.35];

const TARGET_ROLES: RoleType[] = ["sheriff", "deputy", "outlaw", "renegade"];
const SHERIFF_INDEX = 0;

export type TargetLikelihoods = Record<RoleType, LikelihoodWeights>;

interface PairEvidence {
  actorId: string;
  targetId: string;
  // Log weights by actor then target
  logWeights: number[][];
}

interface SeatModel {
  unknownIds: string[];
  counts: number[];
  knownRoleIndex: Map<string, number>;
}

function noisyLog(value: number): number {
  return Math.log((1 - ACTION_NOISE) * value + ACTION_NOISE);
}

function pickRepeatWeight(weights: number[], count: number): number {
  return weights[Math.min(count, weights.length) - 1];
}

function entropy(row: BotRoleBelief): number {
  let total = 0;
  for (const r of HIDDEN_ROLES) {
    if (row[r] > 0) total -= row[r] * Math.log(row[r]);
  }
  return total;
}

// Joint role posterior from independent evidence
export class RoleInference {
  private pairs = new Map<string, PairEvidence>();
  private unary = new Map<string, number[]>();
  private repeatCounts = new Map<string, number>();
  private lastTurnByPair = new Map<string, { turnKey: string; turns: number }>();
  private publicCache: { key: string; rows: Map<string, BotRoleBelief> } | null = null;

  public reset(): void {
    this.pairs.clear();
    this.unary.clear();
    this.repeatCounts.clear();
    this.lastTurnByPair.clear();
    this.publicCache = null;
  }

  // Record one directed action
  public addTargeted(
    snapshot: SanitizedGameState,
    turnKey: string,
    actorId: string,
    targetId: string,
    kind: string,
    likelihoods: TargetLikelihoods,
    strength: number = 1
  ): void {
    const target = snapshot.players.find((p) => p.id === targetId);
    if (!target) return;
    const clarity = target.isSheriff ? 1 : this.getPublicClarity(snapshot, targetId);
    const awareness = UNREAD_TARGET_WEIGHT + (1 - UNREAD_TARGET_WEIGHT) * clarity;
    const weight =
      strength * awareness * this.nextRepeatWeight(turnKey, `${actorId}|${targetId}|${kind}`);

    const key = `${actorId}|${targetId}`;
    let pair = this.pairs.get(key);
    if (!pair) {
      pair = { actorId, targetId, logWeights: HIDDEN_ROLES.map(() => [0, 0, 0, 0]) };
      this.pairs.set(key, pair);
    }
    for (let a = 0; a < HIDDEN_ROLES.length; a++) {
      for (let t = 0; t < TARGET_ROLES.length; t++) {
        pair.logWeights[a][t] +=
          weight * noisyLog(likelihoods[TARGET_ROLES[t]][HIDDEN_ROLES[a]]);
      }
    }
    this.publicCache = null;
  }

  // Record one untargeted action
  public addUnary(actorId: string, kind: string, likelihood: LikelihoodWeights): void {
    const countKey = `unary|${actorId}|${kind}`;
    const count = (this.repeatCounts.get(countKey) ?? 0) + 1;
    this.repeatCounts.set(countKey, count);
    const weight = pickRepeatWeight(UNARY_REPEAT_WEIGHTS, count);
    const row = this.unary.get(actorId) ?? [0, 0, 0];
    HIDDEN_ROLES.forEach((r, i) => {
      row[i] += weight * noisyLog(likelihood[r]);
    });
    this.unary.set(actorId, row);
    this.publicCache = null;
  }

  // Marginals from one bot viewpoint
  public computeBeliefs(
    snapshot: SanitizedGameState,
    botId: string
  ): Map<string, BotRoleBelief> | null {
    const remaining = computeRemainingHiddenCounts(snapshot, botId);
    const model: SeatModel = {
      unknownIds: [],
      counts: HIDDEN_ROLES.map((r) => remaining[r]),
      knownRoleIndex: new Map(),
    };
    for (const p of snapshot.players) {
      const role = p.id === botId ? snapshot.myState?.role ?? p.role : p.role;
      if (role === "UNKNOWN") model.unknownIds.push(p.id);
      else model.knownRoleIndex.set(p.id, TARGET_ROLES.indexOf(role));
    }
    return this.solve(model, botId);
  }

  // How readable a seat looks publicly
  private getPublicClarity(snapshot: SanitizedGameState, playerId: string): number {
    const revealed = snapshot.players.filter((p) => this.isPubliclyRevealed(snapshot, p.id));
    if (revealed.some((p) => p.id === playerId)) return 1;

    const key = revealed.map((p) => p.id).join("|");
    if (!this.publicCache || this.publicCache.key !== key) {
      const remaining = computeRemainingHiddenCounts(
        {
          ...snapshot,
          myState: undefined,
          players: snapshot.players.map((p) =>
            this.isPubliclyRevealed(snapshot, p.id) ? p : { ...p, role: "UNKNOWN" as const }
          ),
        },
        ""
      );
      const model: SeatModel = {
        unknownIds: snapshot.players.filter((p) => !revealed.includes(p)).map((p) => p.id),
        counts: HIDDEN_ROLES.map((r) => remaining[r]),
        knownRoleIndex: new Map(
          revealed.map((p) => [p.id, TARGET_ROLES.indexOf(p.role as RoleType)])
        ),
      };
      this.publicCache = { key, rows: this.solve(model) ?? new Map() };
    }

    const row = this.publicCache.rows.get(playerId);
    if (!row) return 0;
    const seats = this.publicCache.rows.size;
    const prior: BotRoleBelief = { deputy: 0, outlaw: 0, renegade: 0 };
    for (const other of this.publicCache.rows.values()) {
      for (const r of HIDDEN_ROLES) prior[r] += other[r] / seats;
    }
    const priorEntropy = entropy(prior);
    if (priorEntropy <= 1e-6) return 1;
    return Math.max(0, Math.min(1, 1 - entropy(row) / priorEntropy));
  }

  private isPubliclyRevealed(snapshot: SanitizedGameState, playerId: string): boolean {
    const p = snapshot.players.find((x) => x.id === playerId);
    return Boolean(
      p && p.role !== "UNKNOWN" &&
        (p.isSheriff || p.isDead || p.isGhost || snapshot.is3PlayerVariant)
    );
  }

  private nextRepeatWeight(turnKey: string, evidenceKey: string): number {
    const countKey = `${turnKey}|${evidenceKey}`;
    const count = (this.repeatCounts.get(countKey) ?? 0) + 1;
    this.repeatCounts.set(countKey, count);

    const seen = this.lastTurnByPair.get(evidenceKey);
    const turns = !seen ? 1 : seen.turnKey === turnKey ? seen.turns : seen.turns + 1;
    this.lastTurnByPair.set(evidenceKey, { turnKey, turns });
    const turnWeight = Math.max(
      MIN_CROSS_TURN_WEIGHT,
      1 / (1 + CROSS_TURN_DECAY * (turns - 1))
    );
    return pickRepeatWeight(TURN_REPEAT_WEIGHTS, count) * turnWeight;
  }

  // Enumerate every valid role assignment
  private solve(model: SeatModel, ignoredActorId?: string): Map<string, BotRoleBelief> | null {
    const { unknownIds, counts, knownRoleIndex } = model;
    const seats = unknownIds.length;
    if (seats === 0) return new Map();
    if (counts.reduce((a, b) => a + b, 0) !== seats) return null;

    const seatIndex = new Map(unknownIds.map((id, i) => [id, i]));
    const single = unknownIds.map((id) => [...(this.unary.get(id) ?? [0, 0, 0])]);
    // Role pair weights keyed by seats
    const joint: Array<Array<number[][] | null>> = unknownIds.map(() =>
      unknownIds.map(() => null)
    );

    for (const pair of this.pairs.values()) {
      if (pair.actorId === ignoredActorId) continue;
      const a = seatIndex.get(pair.actorId);
      const t = seatIndex.get(pair.targetId);
      if (a !== undefined && t !== undefined) {
        joint[a][t] = pair.logWeights;
      } else if (a !== undefined) {
        const role = knownRoleIndex.get(pair.targetId);
        if (role === undefined) continue;
        for (let r = 0; r < 3; r++) single[a][r] += pair.logWeights[r][role];
      } else if (t !== undefined) {
        const role = knownRoleIndex.get(pair.actorId);
        if (role === undefined || role === SHERIFF_INDEX) continue;
        for (let r = 0; r < 3; r++) single[t][r] += pair.logWeights[role - 1][r + 1];
      }
    }

    const assignments: number[][] = [];
    const logScores: number[] = [];
    const current: number[] = new Array(seats).fill(0);
    const left = [...counts];
    const visit = (seat: number, score: number): void => {
      if (seat === seats) {
        assignments.push([...current]);
        logScores.push(score);
        return;
      }
      for (let r = 0; r < 3; r++) {
        if (left[r] <= 0) continue;
        let next = score + single[seat][r];
        for (let prev = 0; prev < seat; prev++) {
          const out = joint[seat][prev];
          const back = joint[prev][seat];
          if (out) next += out[r][current[prev] + 1];
          if (back) next += back[current[prev]][r + 1];
        }
        left[r] -= 1;
        current[seat] = r;
        visit(seat + 1, next);
        left[r] += 1;
      }
    };
    visit(0, 0);

    const best = Math.max(...logScores);
    const sums = unknownIds.map(() => [0, 0, 0]);
    let total = 0;
    for (let i = 0; i < assignments.length; i++) {
      const p = Math.exp(logScores[i] - best);
      total += p;
      for (let s = 0; s < seats; s++) sums[s][assignments[i][s]] += p;
    }

    const rows = new Map<string, BotRoleBelief>();
    unknownIds.forEach((id, s) => {
      const row = exactRoleBelief("sheriff");
      HIDDEN_ROLES.forEach((r, i) => {
        row[r] = (1 - PRIOR_MIX) * (sums[s][i] / total) + PRIOR_MIX * (counts[i] / seats);
      });
      rows.set(id, row);
    });
    return rows;
  }
}
