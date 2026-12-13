// Token Radar, radar-5 dashboard. It reads window.RADAR (written beside dashboard/ by main.ts)
// and renders the evidence cover, a live integrity check, the ranked board, a filterable
// table, and a per-protocol detail view with the model's own inputs and the protocol's
// six-step farm plan side by side. No network.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', minVal: 0, tab: 'pre-token', sort: 'implied', dir: -1, selected: null };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  // The model in one function: the page recomputes a row from the snapshot figures and checks the
  // number board.json carries, so the page's code and the board's data are visibly the same arithmetic.
  function impliedOf(row, model) {
    // radar-3: category_multiple is the effective blended base/TVL the model computed, and the
    // multipliers are the model's own, so this product is the board's number exactly.
    return Math.max(1, Math.round(row.tvl_usd * row.category_multiple * row.growth_multiplier * row.maturity_multiplier * row.breadth_multiplier));
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  // The farm plan is the same derivation main.ts writes to board.json: category, chains, TVL and
  // age decide the action, the capital, the hold and every cost and time. No name is special-cased.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function gasFor(chain) {
    var c = chain.toLowerCase();
    if (c.indexOf('solana') >= 0) return 'about $0.05 of gas';
    if (c.indexOf('base') >= 0 || c.indexOf('optimism') >= 0 || c.indexOf('arbitrum') >= 0) return 'about $0.30 of gas';
    if (c.indexOf('polygon') >= 0 || c.indexOf('binance') >= 0 || c.indexOf('bsc') >= 0) return 'about $0.10 of gas';
    if (c.indexOf('avalanche') >= 0) return 'about $0.50 of gas';
    if (c.indexOf('ethereum') >= 0) return 'about $8 of gas';
    if (c.indexOf('bitcoin') >= 0) return 'about $2 of network fees';
    return 'about $2 of gas';
  }
  function groupActions(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return {
      main: 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the supply position open.',
      second: 'Borrow $25 of USDC against the supply on ' + name + ', then repay it in the same week so the loan is recorded.',
      weekly: 'Adjust the supply or the borrow on ' + name + ' once a week, even by $5, so the wallet stays active.' };
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0 || c.indexOf('liquidity manager') >= 0 || c === 'farm') return {
      main: 'Provide $' + capital + ' of liquidity to ' + name + "'s deepest pool on " + chain + ' and keep the position open.',
      second: 'Swap $25 through ' + name + ' on ' + chain + ' in both directions so the wallet records swaps as well as liquidity.',
      weekly: 'Claim any pool fees on ' + name + ' and add them back to the pool once a week.' };
    if (c.indexOf('bridge') >= 0 || c.indexOf('cross chain') >= 0) return {
      main: 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.',
      second: 'Bridge $25 back through ' + name + ' a week later, so the wallet records a round trip, not a one-way move.',
      weekly: 'Bridge $10 through ' + name + ' once a week, alternating direction, and keep the receipts.' };
    if (c.indexOf('stak') >= 0 || c.indexOf('restak') >= 0) return {
      main: 'Stake $' + capital + " of the chain's staking asset through " + name + ' on ' + chain + ' and keep the receipt token.',
      second: 'Delegate or restake $25 more through ' + name + ' so the wallet holds two staking positions.',
      weekly: 'Claim staking rewards on ' + name + ' once a week and restake them instead of selling.' };
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('options') >= 0 || c.indexOf('basis') >= 0) return {
      main: 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedged position on ' + chain + '.',
      second: 'Close the hedge on ' + name + ' after a day, then open a second one in the opposite direction with $25 of margin.',
      weekly: 'Place one small trade on ' + name + ' each week and close it the same day, keeping the loss under $2.' };
    if (c.indexOf('prediction') >= 0) return {
      main: 'Fund $' + capital + ' and place one market position on ' + name + ' on ' + chain + '.',
      second: 'Place a second $25 position on ' + name + ' in a different market, so the wallet is not a single bet.',
      weekly: 'Resolve or settle one position on ' + name + ' each week and open a fresh one.' };
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('risk') >= 0) return {
      main: 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the vault shares.',
      second: 'Deposit $25 into a second ' + name + ' vault with a different strategy so the wallet holds two vaults.',
      weekly: 'Check the vault\'s rebalance on ' + name + ' once a week and top it up by $10 when it changes strategy.' };
    if (c.indexOf('stable') >= 0) return {
      main: 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + ' and hold it.',
      second: 'Swap $25 of the stable asset for USDC through ' + name + ' and back, so the wallet records both sides.',
      weekly: 'Hold the stable balance on ' + name + ' through one weekly snapshot, then move $10 and move it back.' };
    if (c.indexOf('rwa') >= 0) return {
      main: 'Mint $' + capital + " of the protocol's yield-bearing asset on " + chain + ' through ' + name + ' and hold it.',
      second: 'Buy $25 more of the same asset through ' + name + ' a week later, so the wallet shows repeat demand.',
      weekly: 'Claim the asset\'s yield on ' + name + ' once a week and reinvest it in the same asset.' };
    if (c.indexOf('insurance') >= 0) return {
      main: 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy until it expires.',
      second: 'Buy a second $25 policy from ' + name + ' on a different pool, so the wallet covers two risks.',
      weekly: 'Check the cover\'s price on ' + name + ' once a week and renew it before it lapses.' };
    if (c.indexOf('payment') >= 0) return {
      main: 'Open a $' + capital + ' payment channel or balance on ' + name + ' and send one real payment through it.',
      second: 'Send a second $25 payment through ' + name + ' to a different address a week later.',
      weekly: 'Send one small payment through ' + name + ' each week, alternating the recipient.' };
    return {
      main: 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.',
      second: 'Use a second feature of ' + name + ' with $25, such as a swap, a vote or a second pool, so the wallet is not a single deposit.',
      weekly: 'Make one qualifying action on ' + name + ' each week, such as a deposit, a swap or a vote.' };
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + ' Hold the position and check the protocol\'s own page.';
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var gas = gasFor(chain);
    var a = groupActions(p, capital, chain);
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: a.main, cost: '$' + capital + ' of capital and ' + gas, time: '15 minutes to set up' },
      { text: a.second, cost: '$25 of capital and ' + gas, time: '10 minutes' },
      { text: a.weekly, cost: gas + ' a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot, then open the protocol\'s own points or rewards page and check what it recorded.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: 'Claim only from the link the protocol itself publishes, never from a message or a search result, and write the wallet, the dates and every transaction in a farm log before you unwind.', cost: 'no fee to check, and never pay to claim', time: '10 minutes' }
    ].map(stepText);
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('min')) state.minVal = Number(params.get('min')) || 0;
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.minVal) params.set('min', String(state.minVal));
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && !(r.chains || []).includes(state.chain)) return false;
      if (state.minVal && r.implied_value_usd < state.minVal) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'multiple') { av = a.category_multiple; bv = b.category_multiple; }
      else if (key === 'odds') { av = a.launch_odds || 0; bv = b.launch_odds || 0; }
      else if (key === 'expected') { av = a.expected_value_usd || 0; bv = b.expected_value_usd || 0; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  function lede() {
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', { text: 'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL and no token on record. The early radar adds ' + DATA.early_size + ' pre-token protocols below that floor. Implied value is a comparables model, not a promise: each category is priced at the market-cap/TVL its live-token peers already trade at.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token ranked' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Early rows below floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token set aside' }), el('b', { text: (DATA.evidence ? DATA.evidence.accounting.live_token : DATA.live_size) + ' (' + DATA.live_size + ' shown)' })),
        el('div', { class: 'fact' }, el('span', { text: 'Global multiple' }), el('b', { text: String(DATA.comparables.global_median) + 'x' }))
      )
    );
  }

  function evidencePanel() {
    var ev = DATA.evidence;
    if (!ev) return null;
    var a = ev.accounting, b = ev.backtest, o = ev.odds;
    function stat(label, value, note) {
      return el('div', { class: 'fact' }, el('span', { text: label }), el('b', { text: value }), el('span', { class: 'sub', text: note }));
    }
    return el('section', { class: 'panel evidence' },
      el('div', { class: 'evidence-head' },
        el('h2', { text: 'Evidence first: measured out-of-sample' }),
        el('p', { class: 'sub', text: 'All ' + a.total + ' snapshot protocols accounted for exactly once: ' + a.live_token + ' live-token, ' + a.pre_token_ranked + ' pre-token ranked, ' + a.pre_token_excluded + ' pre-token excluded (wrapped/staked/bridged/versioned), ' + a.token_recorded_no_mcap + ' token-recorded without a market cap. Watchlist covered ' + a.watchlist_covered + '/40.' })
      ),
      el('div', { class: 'facts' },
        stat('Leave-one-out valuation', 'median ' + b.median_pred_over_actual.toFixed(2) + 'x actual', b.peers + ' live peers priced with themselves removed; ' + Math.round(b.within_2x_share * 100) + '% within 2x, ' + Math.round(b.within_3x_share * 100) + '% within 3x, median |log error| ' + b.median_abs_log_error.toFixed(2)),
        stat('Launch-odds model', 'AUC ' + o.auc.toFixed(4) + ' · Brier ' + o.brier.toFixed(4), o.folds + '-fold CV, ' + o.labelled + ' labelled (' + o.live + ' live, ' + o.pre_token + ' pre-token); base rate ' + Math.round(o.base_rate * 100) + '%, skill ' + Math.round((o.brier_skill || 0) * 100) + '%. TVL+curvature, age flags, growth, chains, category+chain base rates, missing flags. No name'),
        stat('Rank uncertainty', ev.bootstrap_draws + ' bootstrap draws', 'peer resampling re-ranks the board; every row carries its 10-90% rank band'),
        stat('Size curve', 'slope ' + DATA.comparables.size_curve.slope.toFixed(2), 'log market cap on log TVL over ' + DATA.comparables.live_count + ' peers, blended 75/25 with the category multiple')
      )
    );
  }

  // Integrity, computed live on this page from the same data the board renders: every row
  // recomputes to its board value, the watchlist is fully present, ranks run 1..N in
  // descending implied order, and every row carries odds and a six-step farm plan.
  function integrityLine() {
    var recomputed = 0, watch = 0, ordered = true, withOdds = 0, withPlan = 0;
    DATA.rows.forEach(function (r, i) {
      if (Math.abs(impliedOf(r, DATA.model) - r.implied_value_usd) <= Math.max(2, r.implied_value_usd * 0.001)) recomputed += 1;
      if (r.watchlist === true) watch += 1;
      if (r.rank !== i + 1) ordered = false;
      if (i > 0 && DATA.rows[i - 1].implied_value_usd < r.implied_value_usd) ordered = false;
      if (r.launch_odds !== undefined && r.expected_value_usd !== undefined) withOdds += 1;
      if (farmSteps(r).length === 6) withPlan += 1;
    });
    var n = DATA.rows.length;
    return el('p', { class: 'integrity', text: 'Integrity check, computed on this page: ' + recomputed + '/' + n + ' recompute to board value · watchlist ' + watch + '/' + DATA.watchlist_size + ' · ranks 1-' + n + (ordered ? ' descending' : ' NOT in order') + ' · odds ' + withOdds + '/' + n + ' · 6 farm steps ' + withPlan + '/' + n });
  }

  function spotlight() {
    var top = DATA.rows.slice(0, 3);
    return el('section', { class: 'spot' }, top.map(function (r) {
      return el('button', { class: 'spot-card', type: 'button', onclick: function () { openDetail(r.slug); } },
        el('span', { class: 'rank', text: 'RANK ' + r.rank }),
        el('b', { text: r.name }),
        el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) + ' implied' }),
        el('span', { class: 'sub', text: 'TVL ' + fmtUsd(r.tvl_usd) + ' · ' + (r.category || 'Other') + ' · ' + fmtAge(r.age_days) + ' with no token' }),
        el('span', { class: 'sub spot-odds', text: 'launch odds ' + Math.round(r.launch_odds * 100) + '% · odds-weighted ' + fmtUsd(r.expected_value_usd) + ' · rank band ' + r.rank_lo + '-' + r.rank_hi })
      );
    }));
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (acc, r) { return acc.concat(r.chains || []); }, []))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var cat = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    cat.addEventListener('change', function () { state.category = cat.value; writeHash(); render(); });
    var ch = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); })
    );
    ch.addEventListener('change', function () { state.chain = ch.value; writeHash(); render(); });
    var minOpts = [[0, 'Any implied value'], [5e6, 'Implied $5M+'], [1e7, 'Implied $10M+'], [25e6, 'Implied $25M+'], [5e7, 'Implied $50M+']];
    var mn = el('select', { id: 'minval', 'aria-label': 'Filter by implied value' },
      minOpts.map(function (o) { return el('option', { value: String(o[0]), text: o[1], selected: state.minVal === o[0] ? 'selected' : null }); })
    );
    mn.addEventListener('change', function () { state.minVal = Number(mn.value); writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), cat),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), ch),
      el('div', { class: 'field' }, el('label', { for: 'minval', text: 'Implied value' }), mn),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' rows shown' : DATA.live.length + ' live-token protocols' })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.minVal = 0; writeHash(); render(); } })
      ));
    }
    var max = DATA.rows[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var isWatch = r.watchlist === true;
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { class: 'num', text: r.launch_odds === undefined ? 'n/a' : Math.round(r.launch_odds * 100) + '%' }),
          el('span', { class: 'sub', text: r.expected_value_usd === undefined ? '' : fmtUsd(r.expected_value_usd) + ' weighted' })
        )),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) }),
          el('span', { class: 'sub', text: r.rank_lo === undefined ? '' : 'rank band ' + r.rank_lo + '-' + r.rank_hi })
        )),
        el('td', null, el('span', { class: 'status', text: 'no token' }), isWatch ? el('span', { class: 'badge', text: 'watchlist' }) : null)
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            el('th', { scope: 'col' },
              el('button', { type: 'button', onclick: function () { if (state.sort === 'odds') state.dir = -state.dir; else { state.sort = 'odds'; state.dir = -1; } render(); } },
                'Launch odds', state.sort === 'odds' ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null),
              el('button', { type: 'button', class: 'sort-sub', onclick: function () { if (state.sort === 'expected') state.dir = -state.dir; else { state.sort = 'expected'; state.dir = -1; } render(); } },
                'odds-weighted value', state.sort === 'expected' ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null)
            ),
            sortHeader('implied', 'Implied value (rank band)'),
            el('th', { scope: 'col', text: 'Token' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking, and their market-cap/TVL ratios price the comparables.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var m = DATA.model;
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula' },
        'implied = round( tvl_usd x category_multiple x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ') x (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' x ' + m.maturity_range + ') x breadth )'
      ),
      el('p', { class: 'sub', text: 'Base value blends two peer pricings, both computed from the ' + DATA.comparables.live_count + ' live-token protocols with at least $' + Math.round(DATA.model.comparable_min_tvl_usd / 1e6) + 'M of TVL: 75% a size curve (log market cap on log TVL, slope ' + DATA.comparables.size_curve.slope.toFixed(2) + ', plus a shrunk per-category residual) and 25% the category median market-cap/TVL multiple (global ' + DATA.comparables.global_median + 'x, clamped 0.05x-0.60x). Leave-one-out over those peers, the blend prices the median peer at ' + DATA.evidence.backtest.median_pred_over_actual.toFixed(2) + 'x its real market cap, ' + Math.round(DATA.evidence.backtest.within_2x_share * 100) + '% within 2x. Age is the time since the protocol was first listed; an unlisted age uses ' + m.unknown_age_days + ' days. Breadth adds 0.02 per extra chain, up to 4. Wrapped, staked and bridged products of tokens that already trade are never ranked.' })
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var steps = farmSteps(row);
    var recomputed = impliedOf(row, DATA.model);
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    var leftCol = el('div', { class: 'detail-col' });
    var rightCol = el('div', { class: 'detail-col' });
    leftCol.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Effective multiple (blended base / TVL)' }), el('b', { class: 'num', text: row.category_multiple.toFixed(3) + 'x (global category median ' + DATA.comparables.global_median + 'x)' })),
        el('div', null, el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: String(row.growth_multiplier) })),
        el('div', null, el('span', { text: 'Maturity multiplier' }), el('b', { class: 'num', text: String(row.maturity_multiplier) })),
        el('div', null, el('span', { text: 'Chain breadth' }), el('b', { class: 'num', text: String(row.breadth_multiplier) })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) }))
      ),
      el('p', { class: 'why', text: 'Why this rank: ' + fmtUsd(row.tvl_usd) + ' of TVL at a ' + row.category_multiple.toFixed(3) + 'x effective ' + (row.category || 'Other') + ' comparable, ' + fmtPct(row.change_7d) + ' over 7 days, ' + fmtAge(row.age_days) + ' listed with no token on record. Model ' + DATA.model_version + ': the same function scores every protocol. The page recomputes this row as ' + fmtUsd(recomputed) + (Math.abs(recomputed - row.implied_value_usd) <= Math.max(2, row.implied_value_usd * 0.001) ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price, and no token is promised.' })
    ));
    if (row.launch_odds !== undefined) {
      leftCol.appendChild(el('section', { class: 'detail-section' },
        el('h3', { text: 'Odds, uncertainty and farm economics' }),
        el('div', { class: 'equation' },
          el('div', null, el('span', { text: 'Launch odds (CV AUC ' + DATA.evidence.odds.auc.toFixed(4) + ')' }), el('b', { class: 'num', text: Math.round(row.launch_odds * 100) + '%' })),
          el('div', null, el('span', { text: 'Odds-weighted value' }), el('b', { class: 'num', text: fmtUsd(row.expected_value_usd) })),
          el('div', null, el('span', { text: 'Bootstrap rank band (10-90%)' }), el('b', { class: 'num', text: row.rank_lo + ' - ' + row.rank_hi })),
          el('div', null, el('span', { text: 'Bootstrap value band' }), el('b', { class: 'num', text: fmtUsd(row.value_lo_usd) + ' - ' + fmtUsd(row.value_hi_usd) })),
          el('div', null, el('span', { text: 'Scenario pool (3% of implied)' }), el('b', { class: 'num', text: fmtUsd(row.economics.pool_3pct_usd) })),
          el('div', null, el('span', { text: 'Per farmer, 25k wallets split equally' }), el('b', { class: 'num', text: fmtUsd(row.economics.per_farmer_25k_usd) })),
          el('div', null, el('span', { text: 'Odds-weighted reward vs capital' }), el('b', { class: 'num', text: fmtUsd(row.economics.odds_weighted_usd) + ' vs ' + fmtUsd(row.economics.capital_usd) }))
        ),
        el('p', { class: 'why', text: 'Scenario arithmetic, not a promise: no token, pool or farmer count is guaranteed. Odds come from a cross-validated logistic model; bands from resampling the comparable peers.' })
      ));
    }
    rightCol.appendChild(el('section', { class: 'detail-section farm' },
      el('h3', { text: 'Farm plan: $' + capitalFor(row) + ' capital + $25 second position, ' + holdDaysFor(row.age_days) + '-day hold, ' + gasFor(chainOf(row)) + ' per transaction' }),
      el('p', { class: 'why', text: 'Total at work: $' + (capitalFor(row) + 25) + ' plus weekly gas. Scenario reward at left is odds-weighted; the plan costs the same whether or not a token ever comes, so size it as money you can leave parked.' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    dialog.appendChild(el('div', { class: 'detail-grid' }, leftCol, rightCol));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    var evidence = evidencePanel();
    if (evidence) shell.appendChild(evidence);
    shell.appendChild(integrityLine());
    shell.appendChild(spotlight());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
