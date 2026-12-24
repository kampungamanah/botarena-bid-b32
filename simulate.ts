// Deterministic self-play harness (not run by the grader).
// Plays full duels: 30 orders, size 1..5, ceiling 8..28, capacity 24
// each, cost 3/unit, lowest valid bid wins, seat 1 wins ties, winner
// spends capacity and banks profit = bid - cost. Each duel is played
// twice with seats swapped; duel winner = higher total profit.
// Order streams come from a fixed-seed LCG, so every run of this
// harness prints identical numbers. Usage:
//   node simulate.ts          -> evaluate shipped PARAMS
//   node simulate.ts tune     -> grid-search parameters first

import { chooseBid, PARAMS } from "./main.ts";
import type { Params } from "./main.ts";

// Fixed-seed LCG (harness only; the strategy itself uses no randomness).
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

interface Order { size: number; ceiling: number }
type Bot = (order: number, o: Order, capacity: number, seat: number) => number | null;

function valid(o: Order, capacity: number): boolean {
  return o.size <= capacity && o.ceiling >= 3 * o.size + 1;
}

// --- Opponent archetypes (original baselines written for this harness) ---
const floorBot: Bot = (_n, o, cap) => (valid(o, cap) ? 3 * o.size + 1 : null);
const ceilingBot: Bot = (_n, o, cap) => (valid(o, cap) ? o.ceiling : null);
const midpointBot: Bot = (_n, o, cap) =>
  valid(o, cap) ? 3 * o.size + 1 + Math.floor((o.ceiling - 3 * o.size) / 2) : null;
const largeOnlyBot: Bot = (_n, o, cap) =>
  o.size >= 3 && valid(o, cap)
    ? 3 * o.size + 1 + Math.floor((o.ceiling - 3 * o.size) / 2)
    : null;
const smallOnlyBot: Bot = (n, o, cap) =>
  (o.size <= 2 || n >= 26) && valid(o, cap)
    ? 3 * o.size + Math.max(1, Math.round((o.ceiling - 3 * o.size) * 0.4))
    : null;
const capacityBot: Bot = (n, o, cap) => {
  if (!valid(o, cap)) return null;
  const left = 31 - n;
  const scarce = cap / left < 1;
  const frac = scarce ? 0.55 : 0.25;
  return 3 * o.size + Math.max(1, Math.round((o.ceiling - 3 * o.size) * frac));
};
function randomBot(seed: number): Bot {
  const rnd = lcg(seed);
  return (_n, o, cap) => {
    if (!valid(o, cap)) return null;
    if (rnd() < 0.2) return null;
    const lo = 3 * o.size + 1;
    return lo + Math.floor(rnd() * (o.ceiling - lo + 1));
  };
}

function makeOrders(seed: number): Order[] {
  const rnd = lcg(seed);
  const orders: Order[] = [];
  for (let i = 0; i < 30; i++) {
    orders.push({ size: 1 + Math.floor(rnd() * 5), ceiling: 8 + Math.floor(rnd() * 21) });
  }
  return orders;
}

// One playing: `a` in seat 1, `b` in seat 2. Returns [profitA, profitB].
function play(orders: Order[], a: Bot, b: Bot): [number, number] {
  let capA = 24, capB = 24, profA = 0, profB = 0;
  orders.forEach((o, i) => {
    const bidA = a(i + 1, o, capA, 1);
    const bidB = b(i + 1, o, capB, 2);
    const okA = bidA !== null && valid(o, capA) && bidA > 3 * o.size && bidA <= o.ceiling;
    const okB = bidB !== null && valid(o, capB) && bidB > 3 * o.size && bidB <= o.ceiling;
    if (okA && (!okB || (bidA as number) <= (bidB as number))) {
      capA -= o.size; profA += (bidA as number) - 3 * o.size;
    } else if (okB) {
      capB -= o.size; profB += (bidB as number) - 3 * o.size;
    }
  });
  return [profA, profB];
}

interface Result { wins: number; ties: number; losses: number; profFor: number; profAgainst: number }

function evaluate(params: Params, duelsPerOpponent: number, seedBase: number): Map<string, Result> {
  const ours: Bot = (n, o, cap, seat) => chooseBid(n, o.size, o.ceiling, cap, seat, params);
  const opponents: Array<[string, () => Bot]> = [
    ["floor (cost+1)", () => floorBot],
    ["ceiling", () => ceilingBot],
    ["midpoint", () => midpointBot],
    ["large-only (size>=3)", () => largeOnlyBot],
    ["small-only (size<=2)", () => smallOnlyBot],
    ["capacity-aware", () => capacityBot],
    ["random (fixed seed)", () => randomBot(12345)],
    ["mirror (self-play)", () => ours],
  ];
  const results = new Map<string, Result>();
  for (const [name, make] of opponents) {
    const r: Result = { wins: 0, ties: 0, losses: 0, profFor: 0, profAgainst: 0 };
    for (let d = 0; d < duelsPerOpponent; d++) {
      const orders = makeOrders(seedBase + d * 7919);
      const opp = make();
      const [p1, q1] = play(orders, ours, opp); // we are seat 1
      const opp2 = make();
      const [q2, p2] = play(orders, opp2, ours); // seats swapped
      const mine = p1 + p2, theirs = q1 + q2;
      r.profFor += mine; r.profAgainst += theirs;
      if (mine > theirs) r.wins++; else if (mine === theirs) r.ties++; else r.losses++;
    }
    results.set(name, r);
  }
  return results;
}

function score(results: Map<string, Result>): number {
  // Primary: mean duel win rate across archetypes (mirror excluded).
  // A strategy that banks huge margins against weak bots but loses
  // nearly every duel to a plausible selective bot is not robust, so
  // profit differential is only a small tie-break term.
  let winTotal = 0, diffTotal = 0, count = 0;
  for (const [name, r] of results) {
    if (name.startsWith("mirror")) continue;
    const duels = r.wins + r.ties + r.losses;
    winTotal += (r.wins + 0.5 * r.ties) / duels;
    diffTotal += (r.profFor - r.profAgainst) / duels;
    count++;
  }
  return (winTotal / count) * 100 + (diffTotal / count) * 0.01;
}

function report(params: Params, duels: number, seedBase: number): void {
  const results = evaluate(params, duels, seedBase);
  console.log(`params ${JSON.stringify(params)}`);
  console.log(`duels per opponent: ${duels} (each = 2 seat-swapped playings of 30 orders)`);
  for (const [name, r] of results) {
    const d = r.wins + r.ties + r.losses;
    const winRate = ((r.wins + 0.5 * r.ties) / d * 100).toFixed(1);
    console.log(
      `${name.padEnd(24)} W ${r.wins} T ${r.ties} L ${r.losses}  win% ${winRate}  ` +
      `avg profit ${(r.profFor / d).toFixed(1)} vs ${(r.profAgainst / d).toFixed(1)}`,
    );
  }
  console.log(`tuning score (mean win% + 0.01 x mean profit diff, excl. mirror): ${score(results).toFixed(2)}`);
}

if (process.argv.includes("tune")) {
  let best: Params = PARAMS;
  let bestScore = -Infinity;
  let tried = 0;
  for (const frac of [0.18, 0.24, 0.30, 0.34, 0.38, 0.44, 0.52]) {
    for (const fracQuality of [0, 0.08, 0.16]) {
      for (const threshBase of [1.2, 1.8, 2.3, 2.8, 3.4]) {
        for (const threshScarcity of [0.5, 1.15, 1.8, 2.6]) {
          const p: Params = { frac, fracQuality, threshBase, threshScarcity, threshMin: 0.15 };
          const s = score(evaluate(p, 300, 100000));
          tried++;
          if (s > bestScore) { bestScore = s; best = p; }
        }
      }
    }
  }
  console.log(`grid: ${tried} parameter sets x 300 duels/opponent`);
  console.log(`best score ${bestScore.toFixed(2)} with ${JSON.stringify(best)}`);
  console.log("--- best params on held-out seeds ---");
  report(best, 1000, 900000);
} else {
  report(PARAMS, 1000, 900000);
}
