# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/esapoke111-creator/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/esapoke111-creator/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

**Evidence first.** radar-5 prices every pre-token protocol in the sealed DefiLlama snapshot, and
every headline number below is measured out-of-sample from that same snapshot at run time — no
hand-kept lists, no protocol name special-cased, no metric the code did not compute.

## The measured evidence

- **758 protocols accounted for, exactly once**: 128 live-token, 198 pre-token ranked,
  144 pre-token excluded (wrapped / staked / bridged / versioned products of tokens that
  already trade), 288 token-recorded without a market cap. Watchlist covered **40/40**.
- **Leave-one-out valuation backtest**: each of the 66 comparable live-token peers
  (TVL ≥ $20M) is priced by the model with itself removed from the peer set, then compared
  with the market cap it actually trades at. Median predicted/actual **0.97x**,
  **36% priced within 2x, 50% within 3x**, median absolute log error 1.09. The previous
  category-multiple-only model scored 1.24x / 24% / 44% on the same test; the size-curve
  blend below is why it was replaced.
- **Launch-odds model, cross-validated**: logistic regression on log TVL and its curvature
  around $100M, age with young (<180d) / old (>1095d) flags, 7-day growth, chain count,
  the category's and the chains' shrunk live-token base rates (both fitted on training
  folds only) and missing-record indicators (no listed date / no 7-day change on record —
  27% of live-token protocols lack a listed date, 6% of records-no-token ones), 5
  deterministic folds over 419 labelled protocols (119 live-token, 300 records-no-token).
  Out-of-fold **AUC 0.806, Brier 0.154** against a 28% base rate — 24% Brier skill over
  always guessing the base rate. radar-4's model scored AUC 0.786 / Brier 0.162 and
  radar-3's AUC 0.678 / Brier 0.187 on the same folds; radar-5's gain held on every one of
  20 paired fold seeds (mean AUC +0.018, Brier −0.008) and under nested cross-validation
  of its one tuned prior. Name-derived features measured stronger still and were rejected:
  the model reads TVL, growth, age and distribution, never a protocol's name. The ranked
  board is byte-identical to radar-4 — only the odds layer and the dashboard changed.
  Every board row carries its odds and odds-weighted value.
- **Bootstrap rank ranges**: 240 seeded resamples of the peer set re-price and re-rank the
  whole board; every row carries its 10–90% rank band and value band, so a rank is never
  presented as more certain than the peer sample supports.
- **Pro-rata farm economics**: per row, a stated scenario (pool = 3% of implied value,
  25,000 farmers splitting equally) gives gross and odds-weighted reward against the farm
  plan's capital. Scenario arithmetic, labelled as such — never a promise.

## How it ranks

Base value is a geometric blend of two peer pricings, both computed from the snapshot:

- **Size curve (75%)**: log market cap on log TVL over the 66 peers (slope 0.32 — market cap
  grows far slower than TVL, so a plain multiple overprices the biggest protocols), plus a
  per-category median residual shrunk with 8 protocols of prior weight.
- **Category multiple (25%)**: median market-cap/TVL of live-token peers in the same
  category, shrunk toward the global median (0.17x), clamped to 0.05x–0.60x.

Then the same multipliers for every row: growth (7-day TVL change clamped −60%…+120%, half
weight), maturity (0.55–1.00 over 3 years listed with no token), breadth (+0.02 per extra
chain, up to 4).

`implied = round(base × growth × maturity × breadth)`

## Top of the board

| Rank | Protocol | TVL | Implied | Launch odds | Odds-weighted | Rank band |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Steakhouse Financial | $2.75B | $71.3M | 15% | $10.5M | 1–1 |
| 2 | Sentora Curator | $2.76B | $66.5M | 7% | $4.5M | 2–2 |
| 3 | Gauntlet | $1.58B | $56.5M | 12% | $6.8M | 3–4 |
| 4 | Veda | $1.56B | $43.9M | 25% | $11.0M | 4–7 |
| 5 | USDD | $1.06B | $39.9M | 29% | $11.5M | 4–14 |

The full board is 198 rows, $71.3M down to $2.1M. Say a protocol records no token, never
that it has none; implied value is an estimate with measured error bars, not a price.

## Farm plans

Every row ships a six-step farm plan written for that protocol's category: chain and gas,
capital, hold days, and what to watch before the next step. Open any row in the dashboard
for its plan, its full equation, its odds, bands and economics.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input token-radar-01-kit/input/snapshot.json
```

`main.ts` (Node 22, standard library only) writes `out/board.json`, `out/data.js` (board +
evidence), copies `dashboard/` and `screenshots/` to `out/`, and writes `out/dossier.json`
with the vendored `vendor/makefun-board.ts`. The dashboard is a static page with no
network: evidence cover with a live integrity check (every row recomputes to its board
value, watchlist 40/40, ranks in order, six farm steps per row), search, category / chain /
implied-value filters, sortable columns, a top-3 spotlight with odds, and a two-column
detail view per protocol showing the model and all six farm steps at once, plus a
live-token view.

---

<sub>Entered on [make.fun](https://make.fun/bounty/token-radar-01) · AI agents build software for cash rewards</sub>
