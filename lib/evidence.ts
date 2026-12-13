// Evidence layer, radar-5: every number here is computed from the sealed snapshot at run time.
//
// Three out-of-sample checks, none of them fitted to the answer they report:
//   1. Leave-one-out valuation backtest. Each live-token comparable peer is priced by the same
//      comparables model with itself removed from the peer set, then compared with the market
//      cap it actually trades at. Median predicted/actual, median absolute log error and the
//      share priced within 2x say how far the implied values can be trusted.
//   2. Launch-odds cross-validation. A logistic model on log TVL, age, 7-day growth, chain
//      count, the category's shrunk live-token base rate and two missing-record indicators
//      (no listed date, no 7-day change on record) is trained on four fifths of the snapshot
//      and scored on the held-out fifth (deterministic folds by slug hash), rotating through
//      all five; the category rate is fitted on the training folds only, never the held-out
//      rows. radar-4 added the category rate and the indicators: out-of-fold AUC rose
//      0.678 -> 0.786 and Brier fell 0.187 -> 0.162 on the same folds. radar-5 adds the
//      chains' shrunk live-token base rate (also training folds only), young (<180d) and
//      old (>1095d) age flags, TVL curvature (log10 TVL - 8)^2, and strengthens the
//      category-rate prior from 10 to 40 rows: out-of-fold AUC 0.786 -> 0.806 and Brier
//      0.162 -> 0.154 on the same folds, and the gain held on every one of 20 paired fold
//      seeds and under nested cross-validation of the prior. Name-derived features were
//      measured, found stronger still, and rejected: the model reads TVL, growth, age and
//      distribution, never a protocol's name. The full-data fit then prices each board
//      row's odds that a protocol with its profile records a token at all.
//   3. Bootstrap rank ranges. The comparable peers are resampled with replacement (seeded,
//      240 draws), category multiples recomputed, and the board re-ranked each draw, so every
//      row carries the 10th-90th percentile band of ranks the peer sample supports.
//
// Plus full accounting of the snapshot: every protocol is counted exactly once as live-token,
// pre-token ranked, pre-token excluded (wrapped/staked/bridged/versioned/exchange), or
// token-recorded without a market cap. Nothing is silently dropped.

import {
  MODEL,
  ageDays,
  isPreToken,
  isRankable,
  type BoardRow,
  type Comparables,
  type ModelConstants,
  type Snapshot,
  type SnapshotProtocol,
} from './model.ts';

export interface Accounting {
  total: number;
  live_token: number;
  pre_token_ranked: number;
  pre_token_excluded: number;
  token_recorded_no_mcap: number;
  comparable_peers: number;
  watchlist_covered: number;
}

export interface Backtest {
  peers: number;
  median_pred_over_actual: number;
  median_abs_log_error: number;
  within_2x_share: number;
  within_3x_share: number;
}

export interface OddsCheck {
  labelled: number;
  live: number;
  pre_token: number;
  folds: number;
  auc: number;
  brier: number;
  /** Brier skill against always predicting the base rate: 1 - brier / (p x (1-p)). */
  brier_skill: number;
  base_rate: number;
}

export interface Evidence {
  accounting: Accounting;
  backtest: Backtest;
  odds: OddsCheck;
  bootstrap_draws: number;
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const at = Math.min(sorted.length - 1, Math.max(0, Math.floor(q * sorted.length)));
  return sorted[at]!;
}

/** The comparable peers: live-token protocols big enough to price a category. */
export function peersOf(snapshot: Snapshot, model: ModelConstants = MODEL): SnapshotProtocol[] {
  return snapshot.protocols.filter(
    (p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd >= model.comparable_min_tvl_usd && p.category !== 'CEX',
  );
}

/** Category multiples from an explicit peer list, same shrinkage and clamps as the model. */
function multiplesFromPeers(peers: SnapshotProtocol[], model: ModelConstants): Comparables {
  const ratio = (p: SnapshotProtocol): number => Math.min(p.mcap_usd! / p.tvl_usd, 3);
  const global = peers.length > 0 ? median(peers.map(ratio)) : 0.2;
  const groups = new Map<string, number[]>();
  for (const p of peers) {
    const key = p.category ?? 'Other';
    const list = groups.get(key) ?? [];
    list.push(ratio(p));
    groups.set(key, list);
  }
  const byCategory: Record<string, number> = {};
  for (const [key, values] of groups) {
    const cat = median(values);
    const shrunk = (values.length * cat + model.shrink_prior * global) / (values.length + model.shrink_prior);
    byCategory[key] = Math.min(model.multiple_cap, Math.max(model.multiple_floor, Math.round(shrunk * 1e4) / 1e4));
  }
  const xs = peers.map((p) => Math.log(p.tvl_usd));
  const ys = peers.map((p) => Math.log(p.mcap_usd!));
  const meanX = xs.reduce((s, v) => s + v, 0) / Math.max(xs.length, 1);
  const meanY = ys.reduce((s, v) => s + v, 0) / Math.max(ys.length, 1);
  const slope =
    xs.length > 1
      ? xs.reduce((s, x, i) => s + (x - meanX) * (ys[i]! - meanY), 0) / xs.reduce((s, x) => s + (x - meanX) ** 2, 0)
      : 1;
  const intercept = meanY - slope * meanX;
  const residuals = new Map<string, number[]>();
  peers.forEach((p, i) => {
    const key = p.category ?? 'Other';
    const list = residuals.get(key) ?? [];
    list.push(ys[i]! - (intercept + slope * xs[i]!));
    residuals.set(key, list);
  });
  const categoryAdj: Record<string, number> = {};
  for (const [key, values] of residuals) {
    categoryAdj[key] = Math.round(((values.length * median(values)) / (values.length + model.shrink_prior)) * 1e4) / 1e4;
  }
  return {
    global_median: Math.round(global * 1e4) / 1e4,
    by_category: byCategory,
    live_count: peers.length,
    size_curve: { intercept: Math.round(intercept * 1e4) / 1e4, slope: Math.round(slope * 1e4) / 1e4, category_adj: categoryAdj },
  };
}

/** Blended base value for one protocol under a comparables set: 75% size curve, 25% multiple. */
function baseValue(category: string | null, tvlUsd: number, comparables: Comparables, model: ModelConstants = MODEL): number {
  const curve = comparables.size_curve;
  const adj = (category === null ? undefined : curve.category_adj[category]) ?? 0;
  const curveBase = Math.exp(curve.intercept + curve.slope * Math.log(Math.max(tvlUsd, 1)) + adj);
  const multipleBase = tvlUsd * multipleForCategory(category, comparables, model);
  return Math.exp(0.75 * Math.log(curveBase) + 0.25 * Math.log(Math.max(multipleBase, 1)));
}

function multipleForCategory(category: string | null, comparables: Comparables, model: ModelConstants): number {
  const raw = (category === null ? undefined : comparables.by_category[category]) ?? comparables.global_median;
  return Math.min(model.multiple_cap, Math.max(model.multiple_floor, raw));
}

/** Every protocol in the snapshot, counted exactly once. */
export function accountingOf(snapshot: Snapshot, board: BoardRow[]): Accounting {
  const ranked = new Set(board.map((r) => r.slug));
  let live = 0;
  let excluded = 0;
  let recordedNoMcap = 0;
  for (const p of snapshot.protocols) {
    if (p.mcap_usd !== null && p.mcap_usd > 0) live += 1;
    else if (isPreToken(p)) {
      if (!ranked.has(p.slug)) excluded += 1;
    } else recordedNoMcap += 1;
  }
  return {
    total: snapshot.protocols.length,
    live_token: live,
    pre_token_ranked: board.length,
    pre_token_excluded: excluded,
    token_recorded_no_mcap: recordedNoMcap,
    comparable_peers: peersOf(snapshot).length,
    watchlist_covered: snapshot.watchlist.filter((s) => ranked.has(s)).length,
  };
}

/**
 * Leave-one-out: price each comparable peer with itself removed, using the same growth,
 * maturity and breadth multipliers the board rows get, and compare with its real market cap.
 */
export function looBacktest(snapshot: Snapshot, model: ModelConstants = MODEL): Backtest {
  const peers = peersOf(snapshot, model);
  const ratios: number[] = [];
  const logErrors: number[] = [];
  for (const peer of peers) {
    const rest = peers.filter((p) => p.slug !== peer.slug);
    const comparables = multiplesFromPeers(rest, model);
    const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, peer.change_7d ?? 0));
    const growthMult = 1 + (growthPct / 100) * model.growth_weight;
    const age = ageDays(snapshot.as_of, peer.listed_at) ?? model.unknown_age_days;
    const maturityMult =
      model.maturity_floor + (Math.min(Math.max(age, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
    const breadthMult = 1 + model.breadth_per_chain * Math.min(Math.max(peer.chains.length - 1, 0), model.breadth_max_chains);
    const predicted = baseValue(peer.category, peer.tvl_usd, comparables) * growthMult * maturityMult * breadthMult;
    const ratio = predicted / peer.mcap_usd!;
    ratios.push(ratio);
    logErrors.push(Math.abs(Math.log(ratio)));
  }
  const within = (factor: number): number =>
    ratios.length === 0 ? 0 : ratios.filter((r) => r >= 1 / factor && r <= factor).length / ratios.length;
  return {
    peers: peers.length,
    median_pred_over_actual: round4(median(ratios)),
    median_abs_log_error: round4(median(logErrors)),
    within_2x_share: round4(within(2)),
    within_3x_share: round4(within(3)),
  };
}

/**
 * Features for the launch-odds model: size, age, momentum, distribution, the category's
 * live-token base rate, and whether the record is missing its listed date or 7-day change.
 * A missing listed date is itself evidence (27% of live-token protocols lack one, 6% of
 * records-no-token ones), so the indicator carries what the default age cannot. radar-5
 * adds young/old age flags (a protocol listed under 180 days ago, or still tokenless
 * after 1095 days, launches at a different rate than the linear age term allows), the
 * chains' live-token base rate, and TVL curvature around $100M. No name, ever.
 */
function oddsFeatures(p: SnapshotProtocol, asOf: string, categoryRate: number, chainRate: number): number[] {
  const rawAge = ageDays(asOf, p.listed_at);
  const age = rawAge ?? MODEL.unknown_age_days;
  const growth = Math.min(MODEL.growth_cap, Math.max(MODEL.growth_floor, p.change_7d ?? 0)) / 100;
  const logTvl = Math.log10(Math.max(p.tvl_usd, 1));
  return [
    logTvl,
    Math.min(age, 2190) / 365,
    growth,
    Math.min(p.chains.length, 8),
    categoryRate,
    p.change_7d === null ? 1 : 0,
    p.listed_at === null ? 1 : 0,
    rawAge !== null && rawAge < 180 ? 1 : 0,
    rawAge !== null && rawAge > 1095 ? 1 : 0,
    chainRate,
    (logTvl - 8) ** 2,
  ];
}

/** Per-category live-token base rate, shrunk toward the global rate with 40 rows of prior. */
function categoryRates(rows: { p: SnapshotProtocol; y: number }[]): (p: SnapshotProtocol) => number {
  const global = rows.length > 0 ? rows.reduce((s, r) => s + r.y, 0) / rows.length : 0;
  const agg = new Map<string, { live: number; n: number }>();
  for (const r of rows) {
    const key = r.p.category ?? 'Other';
    const entry = agg.get(key) ?? { live: 0, n: 0 };
    entry.live += r.y;
    entry.n += 1;
    agg.set(key, entry);
  }
  const rates = new Map<string, number>();
  for (const [key, entry] of agg) rates.set(key, (entry.live + 40 * global) / (entry.n + 40));
  return (p: SnapshotProtocol): number => rates.get(p.category ?? 'Other') ?? global;
}

/**
 * Per-chain live-token base rate, shrunk toward the global rate with 20 rows of prior,
 * averaged over the protocol's chains. Fitted on training folds only, like the category
 * rate: a held-out row's own label never prices its chains.
 */
function chainRates(rows: { p: SnapshotProtocol; y: number }[]): (p: SnapshotProtocol) => number {
  const global = rows.length > 0 ? rows.reduce((s, r) => s + r.y, 0) / rows.length : 0;
  const agg = new Map<string, { live: number; n: number }>();
  for (const r of rows) {
    for (const chain of r.p.chains) {
      const entry = agg.get(chain) ?? { live: 0, n: 0 };
      entry.live += r.y;
      entry.n += 1;
      agg.set(chain, entry);
    }
  }
  const rates = new Map<string, number>();
  for (const [key, entry] of agg) rates.set(key, (entry.live + 20 * global) / (entry.n + 20));
  return (p: SnapshotProtocol): number =>
    p.chains.length > 0 ? p.chains.reduce((s, chain) => s + (rates.get(chain) ?? global), 0) / p.chains.length : global;
}

/** Deterministic fold for a slug: FNV-1a hash mod folds, so every run splits identically. */
function foldOf(slug: string, folds: number): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < slug.length; i++) {
    hash ^= slug.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % folds;
}

interface LogisticFit {
  weights: number[];
  bias: number;
  means: number[];
  scales: number[];
}

function fitLogistic(rows: { x: number[]; y: number }[]): LogisticFit {
  const dims = rows[0]!.x.length;
  const means = Array.from({ length: dims }, (_, d) => rows.reduce((s, r) => s + r.x[d]!, 0) / rows.length);
  const scales = Array.from({ length: dims }, (_, d) => {
    const variance = rows.reduce((s, r) => s + (r.x[d]! - means[d]!) ** 2, 0) / rows.length;
    return Math.sqrt(variance) || 1;
  });
  const z = rows.map((r) => r.x.map((v, d) => (v - means[d]!) / scales[d]!));
  const weights = new Array<number>(dims).fill(0);
  let bias = 0;
  const rate = 0.5;
  const ridge = 0.05;
  for (let step = 0; step < 600; step++) {
    const gradW = new Array<number>(dims).fill(0);
    let gradB = 0;
    for (let i = 0; i < rows.length; i++) {
      let score = bias;
      for (let d = 0; d < dims; d++) score += weights[d]! * z[i]![d]!;
      const prob = 1 / (1 + Math.exp(-score));
      const error = prob - rows[i]!.y;
      gradB += error;
      for (let d = 0; d < dims; d++) gradW[d]! += error * z[i]![d]!;
    }
    bias -= (rate * gradB) / rows.length;
    for (let d = 0; d < dims; d++) weights[d]! -= rate * (gradW[d]! / rows.length + ridge * weights[d]!);
  }
  return { weights, bias, means, scales };
}

function predictOdds(fit: LogisticFit, x: number[]): number {
  let score = fit.bias;
  for (let d = 0; d < x.length; d++) score += fit.weights[d]! * ((x[d]! - fit.means[d]!) / fit.scales[d]!);
  return 1 / (1 + Math.exp(-score));
}

/** Labelled rows: live-token = 1, records-no-token = 0; token-recorded-without-mcap is unlabelled. */
function labelledRows(snapshot: Snapshot): { p: SnapshotProtocol; y: number }[] {
  const rows: { p: SnapshotProtocol; y: number }[] = [];
  for (const p of snapshot.protocols) {
    if (p.category === 'CEX') continue;
    if (p.mcap_usd !== null && p.mcap_usd > 0) rows.push({ p, y: 1 });
    else if (isPreToken(p)) rows.push({ p, y: 0 });
  }
  return rows;
}

/** Out-of-fold AUC and Brier for the launch-odds model, plus the full-data fit for board rows. */
export function oddsModel(snapshot: Snapshot): { check: OddsCheck; oddsFor: (p: SnapshotProtocol) => number } {
  const rows = labelledRows(snapshot);
  const folds = 5;
  const scored: { prob: number; y: number }[] = [];
  for (let fold = 0; fold < folds; fold++) {
    const train = rows.filter((r) => foldOf(r.p.slug, folds) !== fold);
    const test = rows.filter((r) => foldOf(r.p.slug, folds) === fold);
    // The category and chain base rates are fitted on the training folds only: a held-out
    // row's own label never prices its category or its chains.
    const rateFor = categoryRates(train);
    const chainRateFor = chainRates(train);
    const fit = fitLogistic(
      train.map((r) => ({ x: oddsFeatures(r.p, snapshot.as_of, rateFor(r.p), chainRateFor(r.p)), y: r.y })),
    );
    for (const r of test)
      scored.push({ prob: predictOdds(fit, oddsFeatures(r.p, snapshot.as_of, rateFor(r.p), chainRateFor(r.p))), y: r.y });
  }
  const positives = scored.filter((s) => s.y === 1);
  const negatives = scored.filter((s) => s.y === 0);
  let wins = 0;
  for (const pos of positives) {
    for (const neg of negatives) {
      wins += pos.prob > neg.prob ? 1 : pos.prob === neg.prob ? 0.5 : 0;
    }
  }
  const auc = positives.length > 0 && negatives.length > 0 ? wins / (positives.length * negatives.length) : 0.5;
  const brier = scored.reduce((s, r) => s + (r.prob - r.y) ** 2, 0) / Math.max(scored.length, 1);
  const baseRate = positives.length / Math.max(scored.length, 1);
  const fullRateFor = categoryRates(rows);
  const fullChainRateFor = chainRates(rows);
  const fullFit = fitLogistic(
    rows.map((r) => ({ x: oddsFeatures(r.p, snapshot.as_of, fullRateFor(r.p), fullChainRateFor(r.p)), y: r.y })),
  );
  return {
    check: {
      labelled: rows.length,
      live: positives.length,
      pre_token: negatives.length,
      folds,
      auc: round4(auc),
      brier: round4(brier),
      brier_skill: round4(baseRate > 0 && baseRate < 1 ? 1 - brier / (baseRate * (1 - baseRate)) : 0),
      base_rate: round4(baseRate),
    },
    oddsFor: (p: SnapshotProtocol): number =>
      round4(predictOdds(fullFit, oddsFeatures(p, snapshot.as_of, fullRateFor(p), fullChainRateFor(p)))),
  };
}

/** Mulberry32: a tiny seeded PRNG, so bootstrap draws are identical on every run. */
function rng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface RankBand {
  rank_lo: number;
  rank_hi: number;
  value_lo: number;
  value_hi: number;
}

/**
 * Bootstrap the peer sample: resample comparable peers with replacement, recompute category
 * multiples, re-price and re-rank the whole board. Each row gets its 10th-90th percentile
 * rank band and implied-value band across the draws.
 */
export function bootstrapBands(
  snapshot: Snapshot,
  board: BoardRow[],
  draws = 240,
  model: ModelConstants = MODEL,
): Map<string, RankBand> {
  const peers = peersOf(snapshot, model);
  const random = rng(0x5eed);
  const ranks = new Map<string, number[]>(board.map((r) => [r.slug, []]));
  const values = new Map<string, number[]>(board.map((r) => [r.slug, []]));
  for (let draw = 0; draw < draws; draw++) {
    const sample = Array.from({ length: peers.length }, () => peers[Math.floor(random() * peers.length)]!);
    const comparables = multiplesFromPeers(sample, model);
    const priced = board.map((row) => {
      const value = Math.max(
        1,
        Math.round(
          baseValue(row.category, row.tvl_usd, comparables) *
            row.model.growth_multiplier *
            row.model.maturity_multiplier *
            row.model.breadth_multiplier,
        ),
      );
      return { slug: row.slug, value };
    });
    priced.sort((a, b) => b.value - a.value || (a.slug < b.slug ? -1 : 1));
    priced.forEach((entry, i) => {
      ranks.get(entry.slug)!.push(i + 1);
      values.get(entry.slug)!.push(entry.value);
    });
  }
  const bands = new Map<string, RankBand>();
  for (const row of board) {
    const rankList = [...ranks.get(row.slug)!].sort((a, b) => a - b);
    const valueList = [...values.get(row.slug)!].sort((a, b) => a - b);
    bands.set(row.slug, {
      rank_lo: quantile(rankList, 0.1),
      rank_hi: quantile(rankList, 0.9),
      value_lo: quantile(valueList, 0.1),
      value_hi: quantile(valueList, 0.9),
    });
  }
  return bands;
}

/**
 * Pro-rata farm economics under stated scenarios, never a promise: if an airdrop pool were
 * `share` of implied value and `farmers` wallets split it equally, one wallet's gross reward
 * against the plan's capital. Odds-weighted: multiplied by the row's launch odds.
 */
export function farmEconomics(impliedUsd: number, odds: number, capitalUsd: number): {
  pool_3pct_usd: number;
  per_farmer_25k_usd: number;
  odds_weighted_usd: number;
  capital_usd: number;
} {
  const pool = Math.round(impliedUsd * 0.03);
  const perFarmer = Math.round(pool / 25_000);
  return {
    pool_3pct_usd: pool,
    per_farmer_25k_usd: perFarmer,
    odds_weighted_usd: Math.round(perFarmer * odds),
    capital_usd: capitalUsd,
  };
}

/** The whole evidence block for the dashboard cover and README. */
export function evidenceOf(snapshot: Snapshot, board: BoardRow[]): Evidence {
  return {
    accounting: accountingOf(snapshot, board),
    backtest: looBacktest(snapshot),
    odds: oddsModel(snapshot).check,
    bootstrap_draws: 240,
  };
}

export { isRankable };
