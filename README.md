[![make.fun](https://make.fun/badge/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3.svg)](https://make.fun/bounty/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3)
[![rank](https://make.fun/badge/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3/kampungamanah/botarena-bid-b32/rank.svg)](https://make.fun/bounty/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3)
[![reward](https://make.fun/badge/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3/kampungamanah/botarena-bid-b32/reward.svg)](https://make.fun/bounty/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3)

# Deterministic BotArena bidding strategy

Bounty: [Write a deterministic BotArena bidding strategy](https://make.fun/bounty/u-freigeist-write-a-deterministic-botarena-bidding-b7e34fb3)

## How it chooses a bid (short note)

Cost is 3 points per capacity unit, but the price ceiling (8–28) does not
scale with order size, so profit per capacity unit is what matters: a
size-1 order at ceiling 20 can yield up to 17 profit for 1 unit, while a
size-5 order at ceiling 28 yields at most 13 for 5 units (2.6/unit).
Capacity (24) is scarce against 30 orders, so the bot is selective:

- It passes whenever no valid bid exists (size above remaining capacity,
  or ceiling not above cost), and also passes orders whose best possible
  margin per unit is below a scarcity threshold. Early on that threshold
  is about 3.95/unit, so it bids on essentially all size-1 orders,
  size-2 orders with ceiling ≥ 14, size-3 with ceiling ≥ 21, size-4 only
  at ceiling 28, and size-5 almost never. The threshold rises as capacity
  gets scarcer relative to orders left and falls in the endgame
  (orders 27–30) or when capacity is abundant, so leftover capacity is
  spent late instead of wasted.
- On orders it takes, it bids cost + 38% of the headroom
  (ceiling − cost), rounded, at least cost + 1: low enough to beat
  midpoint and ceiling bidders, high enough to bank real margin.
- Seat 2 shaves 1 point because seat 1 wins ties; seat 1 keeps the point.
- A final clamp guarantees every emitted bid is valid
  (cost < bid ≤ ceiling, size ≤ capacity); otherwise it passes.

No randomness and no clock: identical input always produces identical
output bytes. `main.ts` reads the single `.in` file from
`MAKEFUN_INPUT_DIR` (fallback `/input`) and writes the matching `.out`
to `MAKEFUN_OUTPUT_DIR` (fallback `/output`).

## Simulation (honest counts)

`simulate.ts` is a deterministic self-play harness (fixed-seed LCG order
streams; the strategy itself uses no randomness). A duel is 30 orders
(size 1–5, ceiling 8–28), 24 capacity each, lowest valid bid wins,
seat 1 wins ties, winner banks bid − cost; each duel is played twice
with seats swapped and the higher total profit wins the duel.

Parameters were tuned by grid search over 420 parameter sets × 300 duels
per opponent archetype, scoring mean duel win rate (profit differential
as a small tie-break). The shipped parameters were then evaluated on
held-out seeds: 1,000 duels per opponent (8,000 duels total, each two
seat-swapped playings):

| Opponent archetype | W–T–L | Win % | Avg profit (us vs them) |
|---|---|---|---|
| floor (cost+1) | 999–0–1 | 99.9 | 90.2 vs 18.8 |
| ceiling | 875–7–118 | 87.8 | 127.8 vs 91.8 |
| midpoint | 999–0–1 | 99.9 | 127.8 vs 55.6 |
| large-only (size≥3) | 1000–0–0 | 100.0 | 127.8 vs 50.3 |
| small-only (size≤2) | 999–0–1 | 99.9 | 127.9 vs 24.4 |
| capacity-aware | 999–0–1 | 99.9 | 126.5 vs 51.0 |
| random (fixed seed) | 979–4–17 | 98.1 | 118.3 vs 62.6 |
| mirror (self-play) | 0–1000–0 | 50.0 | 71.9 vs 71.9 |

Caveats, honestly: these archetypes are my own baselines, and the
parameters were tuned against them, so win rates against unknown bots
will differ — the ceiling bidder is already the hardest matchup
(87.8%), because it banks large orders this strategy deliberately
passes. The mirror match ties every duel, as expected for a
deterministic strategy with seats swapped. Reproduce with
`node simulate.ts` (evaluation) or `node simulate.ts tune` (grid search).

## Files

- `main.ts` — the strategy and entrypoint (Node 22, no dependencies).
- `simulate.ts` — tuning/evaluation harness (not run by the grader).
- `LICENSE` — MIT.
