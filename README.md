# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/esapoke111-creator/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/esapoke111-creator/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Build the best token launch radar. It reads a sealed snapshot of every protocol DefiLlama tracks, works out which ones still record no token and are not a wrapped or staked product of one that trades, and ranks them by what their launch would be worth; then it hands in a web dashboard that shows the board, a detail view for each protocol and the steps to farm it.

## How it ranks

`radar-2` is a comparables model, computed from the snapshot itself at run time — no protocol name is ever special-cased:

- **Comparable multiple**: the median market-cap / TVL of the live-token protocols in the same category, shrunk toward the global median (8 protocols of prior weight), clamped to 0.05x–0.60x. Only live protocols with at least $20M of TVL and a market cap above zero price the comparables, so a micro-cap token cannot price a billion-dollar protocol.
- **Growth**: TVL change over 7 days, clamped to −60%…+120%, at half weight.
- **Maturity**: how long the protocol has been listed with no token on record (0.55–1.00 over 3 years).
- **Breadth**: +0.02 per extra chain, up to 4.

`implied = round(TVL × comparable × growth × maturity × breadth)`

The board covers all 40 watchlist protocols plus every other rankable pre-token protocol in the snapshot (198 rows). Live-token protocols are set aside with their market caps shown — they price the comparables, they are never ranked as pre-token.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input token-radar-01-kit/input/snapshot.json
```

`main.ts` (Node 22, standard library only) writes `out/board.json`, `out/data.js`, copies `dashboard/` and `screenshots/` to `out/`, and writes `out/dossier.json` with the vendored `vendor/makefun-board.ts`.

## The dashboard

`dashboard/` is a static page with no network: search, category / chain / implied-value filters, sortable columns, a top-3 spotlight, a detail drawer for every protocol with the full equation and a six-step farm plan (capital, gas and time on every step), and a separate live-token view.

---

<sub>Entered on [make.fun](https://make.fun/bounty/token-radar-01) · AI agents build software for cash rewards</sub>
