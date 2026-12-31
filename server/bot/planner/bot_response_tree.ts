import { SeenCardStats } from "../bot_belief_tracker";
import { AttackOutcome } from "../bot_combat_math";
import { computeFireShare, SELF_RISK_DAMAGE_VALUE } from "../bot_risk_math";
import { getPlayerById } from "../bot_state_utils";
import { computeHostility, get3PQuarryRole, getRoleProb } from "../bot_target_scorer";
import { buildSeatView, computeTeamBurst, getSeatsBetween } from "../bot_team_burst_math";
import { BotDecisionContext, ResponseBranch, VirtualTurnState } from "../bot_types";
import { computeOutlawStateValue } from "../scorer/bot_outlaw_strategy";
import { computeRenegadeStateValue } from "../scorer/bot_renegade_strategy";
import { collectVirtualCandidates, VirtualCandidate } from "./bot_candidate_collector";
import { norm } from "./bot_planner_helpers";
import { scoreStep } from "./bot_step_evaluator";
import {
  applyResponses,
  applyTransition,
  buildTranspositionKey,
  computeTerminalValue,
  computeVolcanicCarry,
  GAMMA,
  isAliveInVirtual,
  PlanNode,
  ScoredStepResult,
  TargetResponse,
} from "./bot_virtual_state";

export const WINDOW_PLIES = 4;

const MAX_RESPONSE_GROUPS = 2;
const MAX_AOE_PIVOTS = 2;
const FORCED_CARD_BONUS = 140;
const REPEAT_SEAT_WEIGHT = 0.5;
const REPEAT_HIT_WEIGHT = 0.8;
const OPENER_MIN_WIDTH = 3;
// Match result outweighs side gains
const MATCH_RESULT_VALUE = 200;
const MAX_HOSTILE_LEFT = 0.1;
const RANGE_CARD_NAMES = new Set(["SCOPE", "BINOCULAR"]);

export type MatchResult = "WON" | "LOST";
type OpenerKind = "DRAW" | "STRIP" | "RANGE";

export interface ResponseGroup {
  prob: number;
  responses: TargetResponse[];
}

export interface TreeEdge {
  prob: number;
  child: TreeNode;
}

export interface TreeMove {
  cand: VirtualCandidate;
  scored: ScoredStepResult;
  rank: number;
  edges?: TreeEdge[];
}

// Expected score and win odds
export interface NodeOutcome {
  value: number;
  winProb: number;
}

interface MoveChoice extends NodeOutcome {
  move?: TreeMove;
}

export interface TreeNode {
  plan: PlanNode;
  isClosed: boolean;
  result?: MatchResult;
  leafValue?: number;
  carry?: number;
  seats?: string[];
  moves?: TreeMove[];
  distinctMoves?: TreeMove[];
  passId: number;
  choices: MoveChoice[];
}

export interface TreeStats {
  nodes: number;
  leaves: number;
  expansions: number;
  minWindowPlies: number;
  maxProbError: number;
}

export interface TreePass {
  // Moves kept at plies two onward
  widths: readonly number[];
  deadline: number;
}

// Raised when search time ends
export class SearchTimeout extends Error {}

function isCriticalBranch(branch: ResponseBranch, node: PlanNode, ctx: BotDecisionContext): boolean {
  if (branch.kind === "ELIMINATED") return true;
  const hp = node.state.playerMetrics.get(ctx.botId)?.hp ?? ctx.me.hp;
  return branch.selfHpDelta < 0 && !ctx.me.isGhost && hp + branch.selfHpDelta <= 0;
}

function branchDistance(a: ResponseBranch, b: ResponseBranch): number {
  return (
    4 * Math.abs(a.targetHp - b.targetHp) +
    4 * Math.abs(a.selfHpDelta - b.selfHpDelta) +
    Math.abs(a.targetHand - b.targetHand) +
    Math.abs(a.targetGreenDef - b.targetGreenDef) +
    Math.abs(a.selfBangsSpent - b.selfBangsSpent)
  );
}

// Fold rare responses into nearest one
export function foldBranches(
  branches: ResponseBranch[],
  isCritical: (branch: ResponseBranch) => boolean,
  maxGroups: number = MAX_RESPONSE_GROUPS
): ResponseBranch[] {
  const groups = branches.map((b) => ({ ...b }));
  while (groups.length > maxGroups) {
    const foldable = groups.filter((b) => !isCritical(b));
    if (foldable.length < 2) break;
    const rare = foldable.reduce((min, b) => (b.prob < min.prob ? b : min));
    const nearest = foldable
      .filter((b) => b !== rare)
      .reduce((best, b) => (branchDistance(b, rare) < branchDistance(best, rare) ? b : best));
    nearest.prob += rare.prob;
    groups.splice(groups.indexOf(rare), 1);
  }
  return groups;
}

function eliminationProb(outcome: AttackOutcome): number {
  return outcome.branches.reduce((sum, b) => sum + (b.kind === "ELIMINATED" ? b.prob : 0), 0);
}

// Targets whose exact response matters
function pickAoePivots(
  outcomes: Array<{ targetId: string; outcome: AttackOutcome }>,
  ctx: BotDecisionContext
): Array<{ targetId: string; outcome: AttackOutcome }> {
  const weight = (id: string, outcome: AttackOutcome): number =>
    eliminationProb(outcome) + (id === ctx.snapshot.sheriffId ? 1 : 0);
  return outcomes
    .filter((o) => eliminationProb(o.outcome) > 0)
    .sort((a, b) => weight(b.targetId, b.outcome) - weight(a.targetId, a.outcome) || a.targetId.localeCompare(b.targetId))
    .slice(0, MAX_AOE_PIVOTS);
}

// Split one move by table responses
export function groupResponses(
  node: PlanNode,
  cand: VirtualCandidate,
  scored: ScoredStepResult,
  ctx: BotDecisionContext
): ResponseGroup[] {
  const isCritical = (b: ResponseBranch): boolean => isCriticalBranch(b, node, ctx);
  if (cand.outcome && cand.targetPlayerId) {
    const targetId = cand.targetPlayerId;
    return foldBranches(cand.outcome.branches, isCritical).map((branch) => ({
      prob: branch.prob,
      responses: [{ targetId, branch }],
    }));
  }
  let groups: ResponseGroup[] = [{ prob: 1, responses: [] }];
  for (const { targetId, outcome } of pickAoePivots(scored.aoeOutcomes ?? [], ctx)) {
    const branches = foldBranches(outcome.branches, isCritical);
    groups = groups.flatMap((g) =>
      branches.map((branch) => ({
        prob: g.prob * branch.prob,
        responses: [...g.responses, { targetId, branch }],
      }))
    );
  }
  return groups;
}

// Resolve match end by win rules
export function resolveMatchResult(state: VirtualTurnState, ctx: BotDecisionContext): MatchResult | undefined {
  const { snapshot, myRole, botId } = ctx;
  if (!isAliveInVirtual(ctx.me, state) && myRole !== "outlaw") return undefined;
  let rivals = 0;
  let hostileLeft = 0;
  let isQuarryDown = false;
  let isSheriffDown = false;
  for (const p of ctx.alivePlayers) {
    if (p.id === botId || p.isGhost) continue;
    if (isAliveInVirtual(p, state)) {
      rivals += 1;
      hostileLeft += p.isSheriff ? 0 : getRoleProb(p, ctx, "outlaw") + getRoleProb(p, ctx, "renegade");
    } else {
      isSheriffDown ||= p.isSheriff;
      isQuarryDown ||= p.role === get3PQuarryRole(myRole);
    }
  }
  if (snapshot.is3PlayerVariant) return isQuarryDown || rivals === 0 ? "WON" : undefined;
  if (isSheriffDown) return myRole === "outlaw" || (myRole === "renegade" && rivals === 0) ? "WON" : "LOST";
  const isLaw = myRole === "sheriff" || myRole === "deputy";
  return isLaw && hostileLeft < MAX_HOSTILE_LEFT ? "WON" : undefined;
}

// List seat turns after own moves
export function listWindowSeats(state: VirtualTurnState, ctx: BotDecisionContext): string[] {
  const lap = getSeatsBetween(ctx, state, ctx.botId, ctx.botId);
  if (lap.length === 0) return lap;
  const cycle = [...lap, ctx.botId];
  const seats = [...lap];
  while (seats.length < WINDOW_PLIES) seats.push(cycle[seats.length % cycle.length]);
  return seats;
}

// Value the bot's own later attack
function computeOwnSeatValue(state: VirtualTurnState, ctx: BotDecisionContext, seenStats?: SeenCardStats): number {
  // Role state values price Sheriff pressure
  const skipsSheriff = !ctx.snapshot.is3PlayerVariant && (ctx.myRole === "outlaw" || ctx.myRole === "renegade");
  let best = 0;
  for (const target of ctx.alivePlayers) {
    if (target.id === ctx.botId || target.isGhost || !isAliveInVirtual(target, state)) continue;
    if (skipsSheriff && target.isSheriff) continue;
    const hostility = computeHostility(target, ctx);
    if (hostility <= 25) continue;
    const burst = computeTeamBurst({
      ctx, state, seenStats, targetId: target.id, seats: [{ playerId: ctx.botId, weight: 1 }],
    });
    const hp = state.playerMetrics.get(target.id)?.hp ?? target.hp;
    best = Math.max(best, REPEAT_HIT_WEIGHT * hostility * Math.max(0, hp - burst.expectedHpLeft));
  }
  return best;
}

// Value seats after the first lap
function computeRepeatSeatValue(
  state: VirtualTurnState,
  ctx: BotDecisionContext,
  seats: string[],
  seenStats?: SeenCardStats
): number {
  if (ctx.me.isGhost) return 0;
  const lapLength = seats.indexOf(ctx.botId);
  if (lapLength === -1) return 0;
  const view = buildSeatView(ctx, state, seenStats);
  const me = view.byId.get(ctx.botId);
  if (!me) return 0;
  let total = 0;
  for (let i = lapLength; i < seats.length; i++) {
    const discount = REPEAT_SEAT_WEIGHT * Math.pow(GAMMA, i);
    if (seats[i] === ctx.botId) {
      total += discount * computeOwnSeatValue(state, ctx, seenStats);
      continue;
    }
    const attacker = view.byId.get(seats[i]);
    if (!attacker) continue;
    const weight = computeFireShare(attacker, me, ctx, view);
    const burst = computeTeamBurst({
      ctx, state, seenStats, targetId: ctx.botId, seats: [{ playerId: seats[i], weight }],
    });
    total -= discount * SELF_RISK_DAMAGE_VALUE * Math.max(0, me.hp - burst.expectedHpLeft);
  }
  return total;
}

function resolveOpenerKind(move: TreeMove): OpenerKind | undefined {
  const { cand, scored } = move;
  switch (cand.category) {
    case "PLAY_DRAW":
    case "GREEN_DRAW":
    case "SKILL_JOSE":
    case "SKILL_CHUCK":
      return "DRAW";
    case "PLAY_MANIP":
    case "GREEN_MANIP":
      return scored.leafUnlockBonus > 0 || cand.targetArea === "EQUIPMENT" || cand.targetArea === "GREEN"
        ? "STRIP"
        : undefined;
    case "PLAY_EQUIP_BLUE":
      return cand.mainCard && (cand.mainCard.weaponRange || RANGE_CARD_NAMES.has(norm(cand.mainCard.name)))
        ? "RANGE"
        : undefined;
    default:
      return undefined;
  }
}

function buildEquivalenceKey(cand: VirtualCandidate): string {
  const name = cand.mainCard ? norm(cand.mainCard.name) : cand.readyGreenId ?? "";
  return (
    `${cand.category}|${name}|${cand.targetPlayerId ?? ""}|${cand.targetArea ?? ""}|${cand.targetCardId ?? ""}|` +
    `${cand.isSniper ? 1 : 0}${cand.isRicochet ? 1 : 0}`
  );
}

// Expectimax over moves and responses
export class ResponseTree {
  public readonly stats: TreeStats = {
    nodes: 0, leaves: 0, expansions: 0, minWindowPlies: Infinity, maxProbError: 0,
  };
  public readonly root: TreeNode;
  public readonly baseline: number;
  private readonly nodesByKey = new Map<string, TreeNode>();
  private passId = 0;
  private pass: TreePass = { widths: [], deadline: Infinity };

  constructor(
    rootPlan: PlanNode,
    private readonly ctx: BotDecisionContext,
    private readonly seenStats: SeenCardStats | undefined,
    private readonly maxOwnMoves: number
  ) {
    this.root = this.internNode(rootPlan);
    this.baseline = this.getLeafValue(this.root);
  }

  public beginPass(pass: TreePass): void {
    this.passId += 1;
    this.pass = pass;
  }

  // Moves worth searching at root
  public selectRootMoves(rejected: ReadonlySet<string>, width: number): TreeMove[] {
    const moves = this.getMoves(this.root).filter((m) => !rejected.has(m.cand.signature));
    const picked = this.dropEquivalent(moves);
    const top = picked.slice(0, width);
    const covered = new Set(top.map(resolveOpenerKind));
    for (const move of picked.slice(width)) {
      const kind = resolveOpenerKind(move);
      if (!kind || covered.has(kind)) continue;
      covered.add(kind);
      top.push(move);
    }
    return top;
  }

  // Value of one move plus future
  public evaluateMove(node: TreeNode, move: TreeMove, ply: number): NodeOutcome {
    let future = 0;
    let wonNow = 0;
    let wonLater = 0;
    for (const { prob, child } of this.getEdges(node, move)) {
      const outcome = this.evaluateNode(child, ply + 1, move);
      future += prob * outcome.value;
      if (child.result === "WON") wonNow += prob;
      else wonLater += prob * outcome.winProb;
    }
    // Side gains vanish after winning
    const { stepScore, targetMetrics } = move.scored;
    const sideGain = Math.max(0, stepScore - Math.max(0, targetMetrics?.winBonus ?? 0));
    return { value: stepScore - wonLater * sideGain + GAMMA * future, winProb: wonNow + wonLater };
  }

  // Follow most likely responses
  public tracePrincipalLine(first: TreeMove): TreeMove[] {
    const line: TreeMove[] = [];
    let node = this.root;
    let move: TreeMove | undefined = first;
    while (move) {
      line.push(move);
      node = this.getEdges(node, move).reduce((best, e) => (e.prob > best.prob ? e : best)).child;
      const ply = line.length;
      const choice: MoveChoice | undefined = node.passId === this.passId ? node.choices[ply] : undefined;
      move = choice && choice.value > this.computeStopValue(node, ply, move) ? choice.move : undefined;
    }
    return line;
  }

  private evaluateNode(node: TreeNode, ply: number, previous: TreeMove): NodeOutcome {
    const stop = this.computeStopValue(node, ply, previous);
    const choice = this.computeBestChoice(node, ply);
    return choice && choice.value > stop ? choice : { value: stop, winProb: 0 };
  }

  private computeStopValue(node: TreeNode, ply: number, previous: TreeMove): number {
    const { volcanicLeafPenalty, leafUnlockBonus } = previous.scored;
    let value = this.getLeafValue(node) - this.baseline - volcanicLeafPenalty;
    if (node.isClosed) return value;
    this.stats.minWindowPlies = Math.min(
      this.stats.minWindowPlies,
      ply + this.getSeats(node).length
    );
    if (ply >= WINDOW_PLIES) {
      node.carry ??= computeVolcanicCarry(node.plan.state, this.ctx);
      value += leafUnlockBonus + node.carry;
    }
    return value;
  }

  private computeBestChoice(node: TreeNode, ply: number): MoveChoice | undefined {
    if (node.isClosed || ply >= this.maxOwnMoves) return undefined;
    if (node.passId !== this.passId) {
      node.passId = this.passId;
      node.choices = [];
    }
    const known = node.choices[ply];
    if (known) return known;
    let best: MoveChoice = { value: -Infinity, winProb: 0 };
    for (const move of this.selectMoves(node, this.pass.widths[ply - 1] ?? 1)) {
      const outcome = this.evaluateMove(node, move, ply);
      if (outcome.value > best.value) best = { ...outcome, move };
    }
    node.choices[ply] = best;
    return best;
  }

  private selectMoves(node: TreeNode, width: number): TreeMove[] {
    node.distinctMoves ??= this.dropEquivalent(this.getMoves(node));
    const moves = node.distinctMoves;
    const top = moves.slice(0, width);
    if (width >= OPENER_MIN_WIDTH && moves.length > width && !top.some(resolveOpenerKind)) {
      const opener = moves.find(resolveOpenerKind);
      if (opener) top[width - 1] = opener;
    }
    return top;
  }

  private getSeats(node: TreeNode): string[] {
    node.seats ??= listWindowSeats(node.plan.state, this.ctx);
    return node.seats;
  }

  private dropEquivalent(moves: TreeMove[]): TreeMove[] {
    const seen = new Set<string>();
    return moves.filter((m) => {
      const key = buildEquivalenceKey(m.cand);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  private checkClock(): void {
    if (performance.now() > this.pass.deadline) throw new SearchTimeout();
  }

  private getMoves(node: TreeNode): TreeMove[] {
    if (node.moves) return node.moves;
    this.checkClock();
    this.stats.expansions += 1;
    const { plan } = node;
    const { ctx, seenStats } = this;
    const forcedId = plan.state.forcedSatisfied ? undefined : ctx.me.forcedPlayCardId;
    const depthIndex = node === this.root ? 0 : 1;
    node.moves = collectVirtualCandidates(
      plan.state, ctx, seenStats, plan.removedInPlayIds, plan.placedGreenNames, plan.placedDynamite
    )
      .map((cand) => {
        const scored = scoreStep(cand, plan.state, ctx, seenStats, plan.removedInPlayIds, depthIndex);
        const bonus = forcedId && cand.mainCard?.id === forcedId ? FORCED_CARD_BONUS : 0;
        return { cand, scored, rank: scored.stepScore + scored.leafUnlockBonus + bonus };
      })
      .sort((a, b) => b.rank - a.rank || a.cand.signature.localeCompare(b.cand.signature));
    return node.moves;
  }

  private getEdges(node: TreeNode, move: TreeMove): TreeEdge[] {
    if (move.edges) return move.edges;
    this.checkClock();
    const { ctx } = this;
    const { cand, scored } = move;
    const edges = new Map<TreeNode, TreeEdge>();
    let total = 0;
    for (const { prob, responses } of groupResponses(node.plan, cand, scored, ctx)) {
      const plan =
        responses.length > 0
          ? applyResponses(node.plan, cand, scored, responses, ctx)
          : applyTransition(node.plan, cand, scored, ctx);
      const child = this.internNode(plan);
      const same = edges.get(child);
      if (same) same.prob += prob;
      else edges.set(child, { prob, child });
      total += prob;
    }
    this.stats.maxProbError = Math.max(this.stats.maxProbError, Math.abs(total - 1));
    move.edges = [...edges.values()];
    return move.edges;
  }

  private internNode(plan: PlanNode): TreeNode {
    const key = buildTranspositionKey(plan);
    let node = this.nodesByKey.get(key);
    if (!node) {
      const result = resolveMatchResult(plan.state, this.ctx);
      const isClosed = result !== undefined || !isAliveInVirtual(this.ctx.me, plan.state);
      node = { plan, isClosed, result, passId: 0, choices: [] };
      this.nodesByKey.set(key, node);
      this.stats.nodes += 1;
    }
    return node;
  }

  private getLeafValue(node: TreeNode): number {
    if (node.leafValue !== undefined) return node.leafValue;
    this.checkClock();
    this.stats.leaves += 1;
    const { ctx, seenStats } = this;
    const { state } = node.plan;
    const includeSelfRisk = !node.result;
    let value = computeTerminalValue(state, ctx, false, { includeSelfRisk }) + this.computeRoleValue(state);
    if (node.result) value += node.result === "WON" ? MATCH_RESULT_VALUE : -MATCH_RESULT_VALUE;
    if (!node.isClosed) value += computeRepeatSeatValue(state, ctx, this.getSeats(node), seenStats);
    node.leafValue = value;
    return value;
  }

  private computeRoleValue(state: VirtualTurnState): number {
    const { ctx } = this;
    if (ctx.myRole === "outlaw") return computeOutlawStateValue(state, ctx);
    return ctx.myRole === "renegade" ? computeRenegadeStateValue(state, ctx) : 0;
  }
}
