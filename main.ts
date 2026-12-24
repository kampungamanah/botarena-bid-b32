// Deterministic BotArena bidding strategy — short note
// ---------------------------------------------------
// Cost is 3 points per capacity unit, but the price ceiling (8..28) does
// NOT scale with order size. So profit per capacity unit is what matters:
// a size-1 order at ceiling 20 can yield up to 17 profit for 1 unit,
// while a size-5 order at ceiling 28 yields at most 13 for 5 units
// (2.6/unit). Capacity (24) is scarce against 30 orders, so this bot
// is selective: it passes orders whose best possible margin per unit
// is below a scarcity threshold, and bids a tuned fraction of the
// headroom (ceiling - cost) on the rest — low enough to beat midpoint
// and ceiling bidders, high enough to bank real margin. The threshold
// falls as orders run out or capacity becomes abundant relative to the
// orders left, so leftover capacity is spent late instead of wasted.
// Seat 2 shaves 1 point (seat 1 wins ties, so seat 2 must bid strictly
// lower to beat an equal bid); seat 1 keeps the point.
// No randomness, no clock: identical input always yields identical
// output bytes. Parameters were tuned by deterministic self-play
// against baseline archetypes (see simulate.ts and README.md).

import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

export interface Params {
  // Fraction of headroom (ceiling - cost) targeted as profit.
  frac: number;
  // Extra fraction added for very high margin-per-unit orders
  // (bank more when the order is exceptional), scaled by quality.
  fracQuality: number;
  // Base pass threshold: minimum best-possible margin per unit.
  threshBase: number;
  // How strongly scarcity (low capacity vs orders left) raises it.
  threshScarcity: number;
  // Threshold floor late / when capacity is abundant.
  threshMin: number;
}

// Tuned by simulate.ts grid search (see README for honest results).
export const PARAMS: Params = {
  frac: 0.38,
  fracQuality: 0,
  threshBase: 2.3,
  threshScarcity: 2.6,
  threshMin: 0.15,
};

export function chooseBid(
  order: number,
  size: number,
  ceiling: number,
  capacity: number,
  seat: number,
  p: Params = PARAMS,
): number | null {
  // Edge-input guard: malformed / out-of-range moments must pass, never
  // divide by size 0 or emit a NaN / fractional bid. Valid moments
  // (order 1..30, size 1..5, ceiling 8..28, capacity 0..24, seat 1|2)
  // are unaffected.
  if (
    ![order, size, ceiling, capacity, seat].every(Number.isInteger) ||
    size <= 0 ||
    capacity <= 0 ||
    ceiling <= 3 * size
  ) {
    return null;
  }
  const cost = 3 * size;
  const floor = cost + 1; // lowest valid bid: strictly above cost
  // No valid bid exists: must pass.
  if (size > capacity || ceiling < floor) return null;

  const headroom = ceiling - cost; // max profit if we bid the ceiling
  const marginPerUnit = headroom / size;
  const ordersLeft = Math.max(1, 31 - order); // including this order

  // Scarcity: capacity per remaining order. Early (24/30 = 0.8) capacity
  // is scarce; late with capacity to spare it is abundant. Expected
  // order size is 3, so capacity >= 3*ordersLeft could take everything.
  const capPerOrder = capacity / ordersLeft;
  const scarcity = Math.max(0, Math.min(1, (2.2 - capPerOrder) / 2.2));
  // Also relax near the very end regardless: unspent capacity is worth 0.
  const endgame = order >= 27 ? (order - 26) / 4 : 0; // 0.25 .. 1
  const threshold = Math.max(
    p.threshMin,
    (p.threshBase + p.threshScarcity * scarcity) * (1 - 0.85 * endgame),
  );

  // Pass low margin-per-unit orders while better ones may still come.
  // Exception: if this order alone could fill a large share of the
  // remaining capacity in the endgame, take any positive margin.
  if (marginPerUnit < threshold) {
    const fillsCapacity = size >= capacity - 1 && order >= 25;
    if (!fillsCapacity) return null;
  }

  // Bid: target profit = frac of headroom, a bit more on exceptional
  // orders (marginPerUnit well above threshold), at least 1.
  const quality = Math.max(0, Math.min(1, (marginPerUnit - threshold) / 6));
  const frac = p.frac + p.fracQuality * quality;
  let profit = Math.max(1, Math.round(headroom * frac));
  let bid = cost + profit;

  // Seat 2 loses ties: shave one point to turn likely ties into wins,
  // but never below the floor. Seat 1 keeps the point (wins ties).
  if (seat === 2 && bid > floor) bid -= 1;

  // Final validity clamp (defensive; arithmetic above already ensures
  // floor <= bid <= ceiling, but never emit an invalid bid).
  if (bid < floor) bid = floor;
  if (bid > ceiling) bid = ceiling;
  if (bid < floor || bid > ceiling || size > capacity) return null;
  return bid;
}

function main(): void {
  const inputDir = process.env.MAKEFUN_INPUT_DIR || "/input";
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
  const files = readdirSync(inputDir).filter((f) => f.endsWith(".in")).sort();
  if (files.length === 0) return;
  const name = files[0];
  const text = readFileSync(join(inputDir, name), "utf8");
  const lines = text.split("\n").filter((l) => l.trim().length > 0);
  const n = parseInt(lines[0], 10);
  const out: string[] = [];
  for (let i = 1; i <= n; i++) {
    const parts = lines[i].trim().split(/\s+/).map((x) => parseInt(x, 10));
    const [order, size, ceiling, capacity, seat] = parts;
    const bid = chooseBid(order, size, ceiling, capacity, seat);
    out.push(bid === null ? "pass" : String(bid));
  }
  mkdirSync(outputDir, { recursive: true });
  writeFileSync(join(outputDir, name.replace(/\.in$/, ".out")), out.join("\n") + "\n");
}

// Run only when executed directly (node main.ts), not when imported
// by simulate.ts for tuning.
if (process.argv[1] && process.argv[1].endsWith("main.ts")) {
  main();
}
