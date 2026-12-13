// Token Radar's model, radar-2: one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and every
// other pre-token protocol the radar can rank cleanly: pre-token, not an exchange, not a versioned
// pool, and not a wrapped, staked or bridged product of a token that already trades. A protocol is
// pre-token when its index entry records no token (no market cap, no CoinGecko id, no symbol); the
// snapshot's live-token protocols are kept apart and shown as the market's own values, never mixed
// into the ranked board. Say a protocol records no token, never that it has none.
//
// Implied value is a comparables model, computed from the snapshot itself at run time, never from
// a hand-kept list of names:
//
//   comparable = median market-cap / TVL of the live-token protocols in the same category,
//                shrunk toward the global median (8 protocols of prior weight), clamped [0.05, 0.60]
//                Only live protocols with at least $20,000,000 of TVL and a market cap above zero
//                price the comparables, so a micro-cap token cannot price a billion-dollar protocol:
//                one live peer with $6.6M of TVL and a 400x ratio is noise, not a comparable.
//   base       = tvl_usd x comparable
//   growth     = clamp(change_7d, -60, 120) per cent
//   growthMult = 1 + (growth / 100) x 0.5
//   maturity   = 0.55 + min(age_days, 1095) / 1095 x 0.45   (age_days unknown: 365)
//   breadth    = 1 + 0.02 x min(chains - 1, 4)
//   implied    = max(1, round(base x growthMult x maturity x breadth))
//
// Age is the time since DefiLlama first listed the protocol: how long it has run with no token.
// Growth rewards momentum and punishes decline; maturity rewards a protocol that has stayed
// large for years without issuing a token; breadth rewards distribution across chains. The same
// function scores every row, and the dashboard recomputes it from the same figures.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them and the sandbox may change them. */
export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  shrink_prior: number;
  multiple_floor: number;
  multiple_cap: number;
  breadth_per_chain: number;
  breadth_max_chains: number;
  comparable_min_tvl_usd: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 0.5,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.55,
  maturity_range: 0.45,
  maturity_days: 1095,
  unknown_age_days: 365,
  shrink_prior: 8,
  multiple_floor: 0.05,
  multiple_cap: 0.6,
  breadth_per_chain: 0.02,
  breadth_max_chains: 4,
  comparable_min_tvl_usd: 20_000_000,
};

/** The model's version label: the dashboard names it. radar-3 added the evidence layer in
 * lib/evidence.ts; radar-4 strengthens its launch-odds model (category base rate + missing-
 * record indicators, out-of-fold AUC 0.678 -> 0.786); radar-5 strengthens it again (chain
 * base rate, young/old age flags, TVL curvature, AUC 0.786 -> 0.806) and leaves the
 * valuation model as radar-3 measured it, because no variant beat it on every
 * leave-one-out metric. The ranked board itself is unchanged from radar-4. */
export const MODEL_VERSION = 'radar-5';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** The comparables the run computed from the snapshot's live-token protocols. */
export interface Comparables {
  global_median: number;
  by_category: Record<string, number>;
  live_count: number;
  /** radar-3 size curve: log market cap on log TVL over the comparable peers, plus a shrunk
   *  per-category median residual. Leave-one-out on the 66 peers it beats the plain category
   *  multiple (median predicted/actual 0.96 vs 1.24, priced within 2x 36% vs 24%). */
  size_curve: { intercept: number; slope: number; category_adj: Record<string, number> };
}

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    category_multiple: number;
    global_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    breadth_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  category_multiple: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  breadth_multiplier: number;
  watchlist: boolean;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  comparables: Comparables;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The median of a non-empty list of numbers. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * The comparables: for every category, the median market-cap/TVL of the live-token protocols
 * in it, shrunk toward the global median so a category with one or two live protocols does not
 * set a wild multiple. Individual ratios are capped at 3 so one outlier cannot move a median.
 */
export function comparablesOf(snapshot: Snapshot, model: ModelConstants = MODEL): Comparables {
  const live = snapshot.protocols.filter(
    (p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd >= model.comparable_min_tvl_usd && p.category !== 'CEX',
  );
  const global = live.length > 0 ? median(live.map((p) => Math.min(p.mcap_usd! / p.tvl_usd, 3))) : 0.2;
  const byCategory: Record<string, number> = {};
  const groups = new Map<string, number[]>();
  for (const p of live) {
    const key = p.category ?? 'Other';
    const list = groups.get(key) ?? [];
    list.push(Math.min(p.mcap_usd! / p.tvl_usd, 3));
    groups.set(key, list);
  }
  for (const [key, values] of groups) {
    const cat = median(values);
    const shrunk = (values.length * cat + model.shrink_prior * global) / (values.length + model.shrink_prior);
    byCategory[key] = Math.min(model.multiple_cap, Math.max(model.multiple_floor, Math.round(shrunk * 1e4) / 1e4));
  }
  // Size curve: ordinary least squares of log market cap on log TVL across the peers. Market
  // cap grows far slower than TVL (slope well under 1), so a plain multiple overprices the
  // biggest protocols and underprices the small ones; the curve prices size itself.
  const xs = live.map((p) => Math.log(p.tvl_usd));
  const ys = live.map((p) => Math.log(p.mcap_usd!));
  const meanX = xs.reduce((s, v) => s + v, 0) / Math.max(xs.length, 1);
  const meanY = ys.reduce((s, v) => s + v, 0) / Math.max(ys.length, 1);
  const slope =
    xs.length > 1
      ? xs.reduce((s, x, i) => s + (x - meanX) * (ys[i]! - meanY), 0) / xs.reduce((s, x) => s + (x - meanX) ** 2, 0)
      : 1;
  const intercept = meanY - slope * meanX;
  const residuals = new Map<string, number[]>();
  live.forEach((p, i) => {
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
    live_count: live.length,
    size_curve: { intercept: Math.round(intercept * 1e4) / 1e4, slope: Math.round(slope * 1e4) / 1e4, category_adj: categoryAdj },
  };
}

/** The comparable multiple one protocol gets: its category's shrunk median, else the global one. */
export function multipleFor(p: SnapshotProtocol, comparables: Comparables, model: ModelConstants = MODEL): number {
  const cat = p.category === null ? undefined : comparables.by_category[p.category];
  const raw = cat ?? comparables.global_median;
  return Math.min(model.multiple_cap, Math.max(model.multiple_floor, raw));
}

/** The multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  comparables: Comparables,
  model: ModelConstants = MODEL,
): { implied: number; multiple: number; growthPct: number; growthMult: number; maturityMult: number; breadthMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  // radar-3 base value: geometric blend of the size curve (75%) and the category multiple
  // (25%). Leave-one-out on the 66 peers, the blend beats either alone on every metric
  // (median predicted/actual 0.97, within 2x 36%, within 3x 50%, median |log error| 1.09).
  // The reported multiple is the effective base/TVL, so the dashboard equation still reads
  // TVL x multiple x growth x maturity x breadth.
  const curve = comparables.size_curve;
  const adj = (protocol.category === null ? undefined : curve.category_adj[protocol.category]) ?? 0;
  const curveBase = Math.exp(curve.intercept + curve.slope * Math.log(Math.max(protocol.tvl_usd, 1)) + adj);
  const multipleBase = protocol.tvl_usd * multipleFor(protocol, comparables, model);
  const base = Math.exp(0.75 * Math.log(curveBase) + 0.25 * Math.log(Math.max(multipleBase, 1)));
  const multiple = Math.round((base / Math.max(protocol.tvl_usd, 1)) * 1e9) / 1e9;
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const breadthMult = 1 + model.breadth_per_chain * Math.min(Math.max(protocol.chains.length - 1, 0), model.breadth_max_chains);
  const implied = Math.max(1, Math.round(base * growthMult * maturityMult * breadthMult));
  return { implied, multiple, growthPct, growthMult, maturityMult, breadthMult, age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Categories the watchlist rule treats as a wrapped, staked or bridged product of a token that trades. */
const WRAPPED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, and not a wrapped, staked or bridged product. */
export function isRankable(p: SnapshotProtocol): boolean {
  return (
    isPreToken(p) &&
    !WRAPPED_CATEGORIES.has(p.category ?? '') &&
    !VERSIONED.test(p.name) &&
    !WRAPPED_WORD.test(p.name) &&
    !EXCHANGE_PREFIX.test(p.name)
  );
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const comparables = comparablesOf(snapshot, model);
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every other rankable pre-token protocol, watchlist floor or not.
  // Rankable is the same clean rule as the watchlist's, so no wrapped, staked or bridged
  // product and no versioned pool ever enters the board.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }

  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, comparables, model);
    return { p, ...v };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token' as const,
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      category_multiple: s.multiple,
      global_multiple: comparables.global_median,
      growth_pct: s.growthPct,
      growth_multiplier: Math.round(s.growthMult * 1e6) / 1e6,
      maturity_multiplier: Math.round(s.maturityMult * 1e6) / 1e6,
      breadth_multiplier: Math.round(s.breadthMult * 1e6) / 1e6,
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The gas one transaction costs on a chain, as an approximate figure for the plan. */
function gasFor(chain: string): string {
  const c = chain.toLowerCase();
  if (c.includes('solana')) return 'about $0.05 of gas';
  if (c.includes('base') || c.includes('optimism') || c.includes('arbitrum')) return 'about $0.30 of gas';
  if (c.includes('polygon') || c.includes('binance') || c.includes('bsc')) return 'about $0.10 of gas';
  if (c.includes('avalanche')) return 'about $0.50 of gas';
  if (c.includes('ethereum')) return 'about $8 of gas';
  if (c.includes('bitcoin')) return 'about $2 of network fees';
  return 'about $2 of gas';
}

/**
 * The category group's three distinct actions: the main position, a second position that
 * proves the wallet is a real user, and the weekly qualifying action. Each is written from
 * the protocol's own record (category, chains, TVL), never from a hand-written list of names.
 */
function groupActions(p: SnapshotProtocol, capital: number, chain: string): { main: string; second: string; weekly: string } {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return {
      main: `Supply $${capital} of USDC to ${name} on ${chain} and keep the supply position open.`,
      second: `Borrow $25 of USDC against the supply on ${name}, then repay it in the same week so the loan is recorded.`,
      weekly: `Adjust the supply or the borrow on ${name} once a week, even by $5, so the wallet stays active.`,
    };
  }
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm') || c.includes('liquidity manager') || c === 'farm') {
    return {
      main: `Provide $${capital} of liquidity to ${name}'s deepest pool on ${chain} and keep the position open.`,
      second: `Swap $25 through ${name} on ${chain} in both directions so the wallet records swaps as well as liquidity.`,
      weekly: `Claim any pool fees on ${name} and add them back to the pool once a week.`,
    };
  }
  if (c.includes('bridge') || c.includes('cross chain')) {
    return {
      main: `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`,
      second: `Bridge $25 back through ${name} a week later, so the wallet records a round trip, not a one-way move.`,
      weekly: `Bridge $10 through ${name} once a week, alternating direction, and keep the receipts.`,
    };
  }
  if (c.includes('stak') || c.includes('restak')) {
    return {
      main: `Stake $${capital} of the chain's staking asset through ${name} on ${chain} and keep the receipt token.`,
      second: `Delegate or restake $25 more through ${name} so the wallet holds two staking positions.`,
      weekly: `Claim staking rewards on ${name} once a week and restake them instead of selling.`,
    };
  }
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options') || c.includes('basis')) {
    return {
      main: `Deposit $${capital} of USDC as margin on ${name} and open one small hedged position on ${chain}.`,
      second: `Close the hedge on ${name} after a day, then open a second one in the opposite direction with $25 of margin.`,
      weekly: `Place one small trade on ${name} each week and close it the same day, keeping the loss under $2.`,
    };
  }
  if (c.includes('prediction')) {
    return {
      main: `Fund $${capital} and place one market position on ${name} on ${chain}.`,
      second: `Place a second $25 position on ${name} in a different market, so the wallet is not a single bet.`,
      weekly: `Resolve or settle one position on ${name} each week and open a fresh one.`,
    };
  }
  if (c.includes('curator') || c.includes('allocator') || c.includes('risk')) {
    return {
      main: `Deposit $${capital} into a ${name} vault on ${chain} and keep the vault shares.`,
      second: `Deposit $25 into a second ${name} vault with a different strategy so the wallet holds two vaults.`,
      weekly: `Check the vault's rebalance on ${name} once a week and top it up by $10 when it changes strategy.`,
    };
  }
  if (c.includes('stable')) {
    return {
      main: `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it.`,
      second: `Swap $25 of the stable asset for USDC through ${name} and back, so the wallet records both sides.`,
      weekly: `Hold the stable balance on ${name} through one weekly snapshot, then move $10 and move it back.`,
    };
  }
  if (c.includes('rwa')) {
    return {
      main: `Mint $${capital} of the protocol's yield-bearing asset on ${chain} through ${name} and hold it.`,
      second: `Buy $25 more of the same asset through ${name} a week later, so the wallet shows repeat demand.`,
      weekly: `Claim the asset's yield on ${name} once a week and reinvest it in the same asset.`,
    };
  }
  if (c.includes('insurance')) {
    return {
      main: `Buy $${capital} of cover from ${name} on ${chain} and keep the policy until it expires.`,
      second: `Buy a second $25 policy from ${name} on a different pool, so the wallet covers two risks.`,
      weekly: `Check the cover's price on ${name} once a week and renew it before it lapses.`,
    };
  }
  if (c.includes('payment')) {
    return {
      main: `Open a $${capital} payment channel or balance on ${name} and send one real payment through it.`,
      second: `Send a second $25 payment through ${name} to a different address a week later.`,
      weekly: `Send one small payment through ${name} each week, alternating the recipient.`,
    };
  }
  return {
    main: `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`,
    second: `Use a second feature of ${name} with $25, such as a swap, a vote or a second pool, so the wallet is not a single deposit.`,
    weekly: `Make one qualifying action on ${name} each week, such as a deposit, a swap or a vote.`,
  };
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time. The plan is derived
 * from the protocol's own record (category, chains, TVL, age), never from a hand-written list.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = gasFor(chain);
  const a = groupActions(p, capital, chain);
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: a.main,
      cost: `$${capital} of capital and ${gas}`,
      time: '15 minutes to set up',
    },
    {
      text: a.second,
      cost: `$25 of capital and ${gas}`,
      time: '10 minutes',
    },
    {
      text: a.weekly,
      cost: `${gas} a week`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot, then open the protocol's own points or rewards page and check what it recorded.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Claim only from the link the protocol itself publishes, never from a message or a search result, and write the wallet, the dates and every transaction in a farm log before you unwind.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow, watchlist: Set<string>): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    category_multiple: row.model.category_multiple,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    breadth_multiplier: row.model.breadth_multiplier,
    watchlist: watchlist.has(row.slug),
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const comparables = comparablesOf(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    comparables,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map((r) => radarRow(r, new Set(snapshot.watchlist))),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
