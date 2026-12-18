import { CARS, PAINTS, STYLES, drawCover, randomCover } from './covers.js';
import * as store from './store.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const pad = n => String(n).padStart(2, '0');
const day = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const nice = (s, o = { month: 'short', day: 'numeric', year: 'numeric' }) => toDate(s).toLocaleDateString('en-US', o);
const money = (n, dp = Math.abs(n) % 1 > .004 ? 2 : 0) => (n < 0 ? '-' : n > 0 ? '+' : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
const short = n => Math.abs(n) >= 10000 ? (n < 0 ? '-' : '+') + '$' + (Math.abs(n) / 1000).toFixed(1) + 'K' : money(n, 0);
const tone = n => n > 0 ? 'up' : n < 0 ? 'down' : '';

// Dollars per point, per contract (or per share for QQQ)
const POINT = { NQ: 20, MNQ: 2, ES: 50, MES: 5, QQQ: 1 };
const BASE = ['4H bias', '1H aligned', 'Liquidity sweep', 'Break of structure', 'Fair value gap', 'Order block', 'Breaker block', 'Equilibrium', 'ES/NQ correlation', 'Candle close'];
const THIRD = ['Fair value gap', 'Order block', 'Breaker block', 'Equilibrium'];
const NUMS = ['qty', 'entry', 'stop', 'exit', 'fees', 'manual'];
const strip = v => String(v ?? '').replace(/[$,\s]/g, '');
const num = v => { v = strip(v); return v === '' || !isFinite(+v) ? null : +v; };

let entries = {}, backtests = {}, btT, btFor, btBy, btUnit, sheet, btChart = false, settings = {}, range = 'All', month = new Date(), filter = { q: '', o: 'all', c: '', d: '' }, draft, dirty, quick;
const confl = () => settings.confluences || BASE;
const nyNow = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, h: +p.hour };
};
const blank = () => {
  const n = nyNow();
  return { id: crypto.randomUUID(), created: Date.now(), title: '', date: n.date, session: n.h >= 18 || n.h < 2 ? 'Asia' : n.h < 8 ? 'London' : 'New York', symbol: settings.symbol || 'NQ', side: 'Long', qty: '1', entry: '', stop: '', exit: '', fees: '', manual: '', grade: '', plan: '', analysis: '', confluences: [], notes: '', lesson: '', shots: [], cover: randomCover() };
};

// An entry that so far only holds the morning's analysis
const planned = t => !!(t.analysis || '').trim() && num(t.entry) == null && num(t.manual) == null;

function calc(t) {
  const e = num(t.entry), x = num(t.exit), s = num(t.stop), q = num(t.qty) || 0, pv = POINT[t.symbol] || 1, m = num(t.manual);
  const pnl = m ?? (e != null && x != null ? (x - e) * (t.side === 'Long' ? 1 : -1) * pv * q - (num(t.fees) || 0) : null);
  const risk = e != null && s != null && s !== e ? Math.abs(e - s) * pv * q : null;
  return { pnl, risk, r: pnl != null && risk ? pnl / risk : null };
}
const list = () => Object.values(entries).sort((a, b) => a.date.localeCompare(b.date) || a.created - b.created);
const closed = () => list().map(t => ({ ...t, ...calc(t) })).filter(t => t.pnl != null);

function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 3200); }
const failed = () => toast(store.failText());
async function put(t) { try { await store.save('entry', t); entries[t.id] = t; return true; } catch { failed(); return false; } }
async function saveSettings(p) { const n = { ...settings, ...p }; try { await store.save('settings', n); settings = n; return true; } catch { failed(); return false; } }

/* ---------- covers ---------- */
function coverInner(t) {
  const img = t.cover.image, all = t.trades && btTrades(t), u = all && btUnitOf(all), ts = all && btVals(all, u), { pnl } = ts ? {} : calc(t);
  const top = ts ? [`${ts.length} trade${ts.length === 1 ? '' : 's'}`, t.symbol] : [t.date ? nice(t.date, { month: 'short', day: 'numeric' }) : '', planned(t) ? t.symbol : `${t.symbol} ${t.side}`];
  const foot = ts ? [ts.length ? fmtU(u)(btSum(ts)) : 'No trades', ts.length ? Math.round(stats(ts).win) + '% wins' : ''] : [pnl != null ? money(pnl) : planned(t) ? 'Pre-market' : 'Open', t.grade];
  return `${img ? `<img src="${esc(store.src(img))}" alt="">` : `<canvas data-cover="${esc(JSON.stringify(t.cover))}"></canvas>`}
    <div class="ct"><span><em>${esc(top[0])}</em><em>${esc(top[1])}</em></span>
    <div><strong>${esc(t.title || 'Untitled')}</strong><span class="amt">${foot[0]}${foot[1] ? `<em>${esc(foot[1])}</em>` : ''}</span></div></div>`;
}
const coverBtn = t => `<button class="cover ${t.cover.image ? 'up_' : ''}" data-act="${t.trades ? 'openbt' : 'open'}" data-id="${esc(t.id)}">${coverInner(t)}</button>`;
const paint = root => $$('canvas[data-cover]', root).forEach(c => drawCover(c, JSON.parse(c.dataset.cover)));

/* ---------- overview ---------- */
function inRange(ts) {
  if (range === 'All') return ts;
  const d = new Date();
  if (range === 'YTD') d.setMonth(0, 1); else d.setDate(d.getDate() - { '1W': 7, '1M': 30, '3M': 91 }[range]);
  return ts.filter(t => t.date >= day(d));
}
function stats(ts) {
  const w = ts.filter(t => t.pnl > 0), l = ts.filter(t => t.pnl < 0), sum = a => a.reduce((s, t) => s + t.pnl, 0), rs = ts.filter(t => t.r != null);
  let c = 0, pk = 0, dd = 0;
  for (const t of ts) { c += t.pnl; pk = Math.max(pk, c); dd = Math.max(dd, pk - c); }
  return { n: ts.length, win: ts.length ? w.length / ts.length * 100 : null, pf: l.length ? sum(w) / -sum(l) : null, aw: w.length ? sum(w) / w.length : null, al: l.length ? sum(l) / l.length : null, r: rs.length ? rs.reduce((s, t) => s + t.r, 0) / rs.length : null, dd };
}
function perfTable(rows, head, unit, fmt) {
  const mx = Math.max(1e-9, ...rows.map(x => Math.abs(x.p)));
  return `<table><thead><tr><th>${head}</th><th>Trades</th><th>Win rate</th><th>${unit}</th><th class="b"></th></tr></thead><tbody>${rows.map(x => `<tr><td>${esc(x.c)}</td><td>${x.n}</td><td>${Math.round(x.w / x.n * 100)}%</td><td>${fmt(x.p)}</td><td class="b"><div class="dv"><i class="${x.p < 0 ? 'n' : 'p'}" style="width:${Math.abs(x.p) / mx * 100}%"></i></div></td></tr>`).join('')}</tbody></table>`;
}
function overview() {
  const all = closed(), ts = inRange(all), sum = a => a.reduce((s, t) => s + t.pnl, 0), total = sum(all);
  const td = all.filter(t => t.date === nyNow().date), s = stats(ts), bal = num(settings.balance), v = $('#v-overview');
  const names = [...new Set([...confl(), ...ts.flatMap(t => t.confluences)])];
  const perf = names.map(c => { const x = ts.filter(t => t.confluences.includes(c)); return { c, n: x.length, w: x.filter(t => t.pnl > 0).length, p: sum(x) }; }).filter(x => x.n).sort((a, b) => b.p - a.p);
  const tiles = [['Win rate', s.win == null ? '–' : s.win.toFixed(1) + '%'], ['Profit factor', s.pf == null ? '–' : s.pf.toFixed(2)], ['Average win', s.aw == null ? '–' : money(s.aw, 0)], ['Average loss', s.al == null ? '–' : money(s.al, 0)], ['Average R', s.r == null ? '–' : (s.r > 0 ? '+' : '') + s.r.toFixed(2) + 'R'], ['Max drawdown', s.dd ? money(-s.dd, 0) : '$0']];
  v.innerHTML = `${list().some(t => t.sample) ? '<div class="banner"><span>You are looking at sample trades, not real results.</span><button data-act="clearSample">Remove samples</button></div>' : ''}
  <div class="hero"><p>Overall P&amp;L</p><div class="big ${tone(total)}">${money(total)}</div>
    <p>${td.length ? `Today ${money(sum(td))} on ${td.length} trade${td.length > 1 ? 's' : ''}` : 'No closed trades today'}${bal ? `. Account at $${(bal + total).toLocaleString('en-US', { maximumFractionDigits: 2 })}` : ''}</p></div>
  ${!all.length ? `<div class="panel empty"><h2>Your first entry starts the curve</h2><p>Log a closed trade and your P&amp;L, calendar and confluence results fill in here.</p><div><button class="primary" data-act="new">New entry</button>${list().length ? '' : '<button data-act="sample">Try it with sample trades</button>'}</div></div>` : `
  <div class="bar"><h2>Performance</h2><div class="seg">${['1W', '1M', '3M', 'YTD', 'All'].map(r => `<button data-act="range" data-v="${r}" aria-pressed="${r === range}">${r}</button>`).join('')}</div></div>
  <dl class="panel stats">${tiles.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>
  <div class="grid">
    <div class="panel"><div class="bar"><h2>Cumulative P&amp;L</h2><span class="lab">${s.n} closed trade${s.n === 1 ? '' : 's'}</span></div><div id="eq"></div></div>
    <div class="panel" id="cal"></div>
    <div class="panel"><div class="bar"><h2>P&amp;L by confluence</h2></div>${perf.length ? perfTable(perf, 'Confluence', 'P&amp;L', n => money(n, 0)) : '<p class="lab">Tag trades with confluences to see which ones pay you.</p>'}</div>
    <div class="panel"><div class="bar"><h2>Latest entries</h2><a class="lab" href="#journal">See all</a></div><div class="covers" style="grid-template-columns:1fr 1fr;gap:12px">${list().slice(-2).reverse().map(coverBtn).join('')}</div></div>
  </div>`}`;
  if (all.length) { equity(ts); calendar(all); }
  paint(v);
}
function equity(ts) {
  const el = $('#eq'); if (!el) return;
  if (!ts.length) { el.innerHTML = '<p class="empty">No closed trades in this range.</p>'; return; }
  const days = {}; for (const t of ts) days[t.date] = (days[t.date] || 0) + t.pnl;
  let c = 0;
  curve(el, [{ v: 0 }, ...Object.entries(days).map(([d, p]) => ({ v: c += p, lab: nice(d, { month: 'short', day: 'numeric' }), tip: `<b>${money(c)}</b> total<br>${nice(d)}: ${money(p)}` }))], money, tick$);
}
const tick$ = (v, mx) => (v < 0 ? '-' : '') + '$' + (mx >= 10000 && v ? Math.abs(v) / 1000 + 'K' : (Math.round(Math.abs(v) * 100) / 100).toLocaleString());
// pts[0] is the zero start; the rest carry { v, lab, tip }
function curve(el, pts, fmt, tick) {
  const c = pts.at(-1).v, w = el.clientWidth || 700, h = 270, L = 62, R = 14, T = 12, B = 26, n = pts.length - 1;
  let lo = Math.min(...pts.map(p => p.v)), hi = Math.max(...pts.map(p => p.v));
  const raw = (hi - lo || 100) / 4, m = 10 ** Math.floor(Math.log10(raw)), st = [1, 2, 5, 10].map(k => k * m).find(k => k >= raw);
  lo = Math.floor(lo / st) * st; hi = Math.ceil(hi / st) * st; if (hi === lo) hi += st;
  const X = i => L + i / n * (w - L - R), Y = v => T + (hi - v) / (hi - lo) * (h - T - B);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(p.v).toFixed(1)}`).join(''), ticks = [];
  for (let v = lo; v <= hi + st / 2; v += st) ticks.push(v);
  el.innerHTML = `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Cumulative profit and loss, ending at ${fmt(c)}">
    ${ticks.map(v => `<line x1="${L}" x2="${w - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="${Math.abs(v) < 1e-9 ? '#566072' : '#2a303b'}"/><text x="${L - 9}" y="${Y(v) + 4}" text-anchor="end">${tick(v, Math.max(-lo, hi))}</text>`).join('')}
    ${[...new Set([1, Math.ceil(n / 2), n])].map(i => `<text x="${X(i)}" y="${h - 5}" text-anchor="${i === n ? 'end' : 'middle'}">${pts[i].lab}</text>`).join('')}
    <path d="${line}L${X(n)} ${Y(0)}L${X(0)} ${Y(0)}Z" fill="#8ab4ff" opacity=".1"/><path d="${line}" fill="none" stroke="#8ab4ff" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    <line class="x" y1="${T}" y2="${h - B}" stroke="#788296" visibility="hidden"/><circle class="o" r="5" cx="${X(n)}" cy="${Y(c)}" fill="#8ab4ff" stroke="#151920" stroke-width="2"/></svg>`;
  const svg = $('svg', el), tip = $('#tip'), xl = $('.x', svg), dot = $('.o', svg);
  svg.onpointermove = e => {
    const b = svg.getBoundingClientRect(), i = Math.max(1, Math.min(n, Math.round((e.clientX - b.left - L) / (w - L - R) * n))), p = pts[i];
    xl.setAttribute('visibility', 'visible'); xl.setAttribute('x1', X(i)); xl.setAttribute('x2', X(i)); dot.setAttribute('cx', X(i)); dot.setAttribute('cy', Y(p.v));
    tip.hidden = false; tip.innerHTML = p.tip;
    tip.style.left = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8) + 'px'; tip.style.top = e.clientY - 58 + 'px';
  };
  svg.onpointerleave = () => { tip.hidden = true; xl.setAttribute('visibility', 'hidden'); dot.setAttribute('cx', X(n)); dot.setAttribute('cy', Y(c)); };
}
function calendar(all) {
  const y = month.getFullYear(), m = month.getMonth(), key = `${y}-${pad(m + 1)}`, by = {}, today = nyNow().date;
  for (const t of all) if (t.date.startsWith(key)) (by[t.date] ||= []).push(t.pnl);
  const tot = Object.values(by).flat().reduce((a, b) => a + b, 0);
  const cells = Array.from({ length: new Date(y, m + 1, 0).getDate() }, (_, i) => {
    const d = `${key}-${pad(i + 1)}`, a = by[d], k = d === today ? ' today' : ''; if (!a) return `<span class="${k}">${i + 1}</span>`;
    const s = a.reduce((p, q) => p + q, 0);
    return `<button class="${s > 0 ? 'w' : s < 0 ? 'l' : ''}${k}" data-act="day" data-v="${d}" title="${money(s)}, ${a.length} trade${a.length > 1 ? 's' : ''}">${i + 1}<b>${short(s)}</b></button>`;
  });
  $('#cal').innerHTML = `<div class="bar"><h2>${month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</h2><div style="display:flex;align-items:center;gap:2px"><span>${money(tot, 0)}</span><button class="quiet" data-act="month" data-v="-1" aria-label="Previous month">&larr;</button><button class="quiet" data-act="month" data-v="1" aria-label="Next month">&rarr;</button></div></div>
    <div class="cal">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => `<i>${d}</i>`).join('')}${'<em></em>'.repeat(new Date(y, m, 1).getDay())}${cells.join('')}</div>`;
}

/* ---------- shared form pieces ---------- */
function check(t) {
  // This checklist only makes sense while its default confluences are on the list
  const on = confl(); if (!on.includes('Liquidity sweep') || !on.includes('Break of structure') || !THIRD.some(x => on.includes(x))) return '';
  const h = x => t.confluences.includes(x);
  const miss = [!h('Liquidity sweep') && 'liquidity sweep', !h('Break of structure') && 'break of structure', !THIRD.some(h) && 'an entry zone (FVG, order block, breaker or equilibrium)'].filter(Boolean);
  return `<p class="check ${miss.length ? '' : 'ok'}">${miss.length ? 'Setup still needs ' + miss.join(', ') + '.' : 'Full setup: sweep, structure break and entry zone.'}</p>`;
}
const chips = t => `<span class="lab hint">Tap as many as you need${t.confluences.length ? ` <b>${t.confluences.length} selected</b>` : ''}</span><div class="chips">${[...new Set([...confl(), ...t.confluences])].map(c => `<button type="button" class="chip" data-act="chip" data-v="${esc(c)}" aria-pressed="${t.confluences.includes(c)}">${esc(c)}</button>`).join('')}</div>
  <div class="addc"><input data-newc placeholder="Add your own, commas between" aria-label="New confluences, separated by commas" maxlength="300" autocomplete="off"><button type="button" data-act="addc">Add</button></div>${check(t)}`;
// Turns "PDH, VWAP reclaim" into names, saving any new ones to the list. null means nothing was added.
async function nameConf(text) {
  const all = [...confl()], out = [];
  for (const v of text.split(',').map(x => x.trim()).filter(Boolean)) {
    if (v.length > 40) { toast(`Keep each confluence to 40 characters. Too long: ${v.slice(0, 30)}...`); return null; }
    let c = all.find(x => x.toLowerCase() === v.toLowerCase()); if (!c) all.push(c = v);
    if (!out.includes(c)) out.push(c);
  }
  return all.length === confl().length || await saveSettings({ confluences: all }) ? out : null;
}
async function addConf(t, box) {
  const i = $('[data-newc]', box), got = await nameConf(i.value); if (!got) { i.focus(); return false; }
  if (got.length) { t.confluences = [...new Set([...t.confluences, ...got])]; touched(t); }
  box.innerHTML = chips(t); return true;
}
// Saving keeps anything still typed in the box, even if Add was never pressed
const flushConf = async (form, t) => { const i = $('[data-newc]', form); return !i?.value.trim() || await addConf(t, i.closest('[data-chips]')); };
const opt = (a, v) => a.map(x => `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join('');
const inp = (t, k, l, c = '', x = 'inputmode="decimal" autocomplete="off"') => `<label class="${c}">${l}<input name="${k}" value="${esc(t[k])}" ${x}></label>`;
const side = (t, c) => `<div class="${c}"><span class="lab">Direction</span><div class="seg">${['Long', 'Short'].map(s => `<button type="button" class="${s[0]}" data-act="side" data-v="${s}" aria-pressed="${t.side === s}">${s}</button>`).join('')}</div></div>`;
const result = t => { const c = calc(t); return `<div class="res"><span>${c.risk ? `Risk $${c.risk.toLocaleString()}` : 'Result'}</span><span><b class="${tone(c.pnl)}">${c.pnl == null ? 'Open' : money(c.pnl)}</b>${c.r != null ? ` &nbsp;${c.r > 0 ? '+' : ''}${c.r.toFixed(2)}R` : ''}</span></div>`; };
const bad = t => NUMS.find(k => strip(t[k]) !== '' && num(t[k]) == null);
const clean = t => { for (const k of NUMS) t[k] = strip(t[k]); t.analysis = (t.analysis || '').trim(); t.title = t.title.trim(); if (!planned(t) && /^\w+ pre-market, (New York|London|Asia)$/.test(t.title)) t.title = ''; t.title ||= (planned(t) ? `${t.symbol} pre-market, ${t.session}` : `${t.symbol} ${t.side.toLowerCase()}, ${t.session}`); return t; };

/* ---------- nasdaq ---------- */
const TV = { sym: 'OANDA:NAS100USD', int: '5' };
function nasdaq() {
  const v = $('#v-nasdaq'); quick ||= blank();
  if (!v.firstChild) {
    const seg = (act, a) => `<div class="seg">${a.map(([k, n]) => `<button data-act="${act}" data-v="${k}">${n}</button>`).join('')}</div>`;
    v.innerHTML = `<div class="head"><h1>Nasdaq</h1><div class="tools">${seg('tvs', [['OANDA:NAS100USD', 'Nasdaq 100'], ['NASDAQ:QQQ', 'QQQ'], ['OANDA:SPX500USD', 'S&amp;P 500']])}${seg('tvi', [['240', '4H'], ['60', '1H'], ['15', '15m'], ['5', '5m'], ['1', '1m']])}</div></div>
      <div class="desk"><div class="panel tv" id="tv"></div><form class="panel" id="quick"></form></div>`;
    chart();
  }
  quickForm();
}
function chart() {
  for (const [a, k] of [['tvs', 'sym'], ['tvi', 'int']]) $$(`[data-act=${a}]`).forEach(b => b.setAttribute('aria-pressed', b.dataset.v === TV[k]));
  mountChart($('#tv'), TV.sym, TV.int);
}
function mountChart(el, sym, int) {
  const box = document.createElement('div'), s = document.createElement('script');
  box.className = 'tradingview-widget-container'; box.innerHTML = '<div class="tradingview-widget-container__widget" style="height:100%"></div>';
  s.src = 'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js'; s.async = true;
  s.onerror = () => box.innerHTML = '<p class="empty">The chart could not load. Check your internet connection, then pick a timeframe to retry.</p>';
  s.textContent = JSON.stringify({ autosize: true, symbol: sym, interval: int, timezone: 'America/New_York', theme: 'dark', style: '1', locale: 'en', backgroundColor: '#151920', gridColor: '#20262f', hide_side_toolbar: false, allow_symbol_change: true, save_image: true });
  el.replaceChildren(box); box.append(s);
}
function quickForm() {
  const t = quick;
  $('#quick').innerHTML = `<div class="bar"><h2>Quick log</h2><button type="button" class="quiet" data-act="expand">Add details</button></div>
    <div class="f">${side(t, 'w12')}<label class="w6">Instrument<select name="symbol">${opt(Object.keys(POINT), t.symbol)}</select></label>${inp(t, 'qty', 'Size', 'w6')}${inp(t, 'entry', 'Entry')}${inp(t, 'stop', 'Stop')}${inp(t, 'exit', 'Exit')}
    <div class="w12"><span class="lab">Confluences</span><div data-chips>${chips(t)}</div></div></div><div data-res style="margin-top:14px">${result(t)}</div><button class="primary" style="width:100%">Save trade</button>`;
}

/* ---------- journal ---------- */
function journal() {
  const v = $('#v-journal');
  if (!v.firstChild) v.innerHTML = `<div class="head"><h1>Journal</h1><div class="tools"><input id="q" type="search" placeholder="Search entries" aria-label="Search entries"><select id="fc" aria-label="Filter by confluence"></select><div class="seg">${[['all', 'All'], ['win', 'Wins'], ['loss', 'Losses'], ['open', 'Open']].map(([a, b]) => `<button data-act="out" data-v="${a}">${b}</button>`).join('')}</div></div></div><div id="jl"></div>`;
  $('#fc').innerHTML = `<option value="">Any confluence</option>${opt(confl(), filter.c)}`;
  shelf();
}
function shelf() {
  $$('[data-act=out]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === filter.o));
  const q = filter.q.toLowerCase(), any = list().length, a = list().reverse().filter(t => {
    const p = calc(t).pnl, o = filter.o;
    return (!q || [t.title, t.analysis, t.notes, t.lesson, t.symbol, t.session, ...t.confluences].join(' ').toLowerCase().includes(q)) && (!filter.c || t.confluences.includes(filter.c)) && (!filter.d || t.date === filter.d)
      && (o === 'all' || (o === 'open' ? p == null : o === 'win' ? p > 0 : p != null && p < 0));
  });
  $('#jl').innerHTML = `${filter.d ? `<div class="row" style="margin:0 0 16px"><button data-act="day" data-v="">Showing ${nice(filter.d)}. Show all days</button></div>` : ''}
    ${a.length ? `<div class="covers">${a.map(coverBtn).join('')}</div>` : `<div class="panel empty"><h2>${any ? 'Nothing matches' : 'An empty shelf'}</h2><p>${any ? 'Try a different search or filter.' : 'Every entry gets its own cover. Make the first one.'}</p>${any ? '' : '<div><button class="primary" data-act="new">New entry</button></div>'}</div>`}`;
  paint($('#jl'));
}

/* ---------- editor ---------- */
const coverAside = () => `<aside><div class="cover" id="cv"></div>
    <span class="lab">Cover art</span><div class="sty">${Object.entries(STYLES).map(([k, n]) => `<button type="button" data-act="sty" data-v="${k}" title="${n}" aria-label="${n}"><canvas></canvas></button>`).join('')}</div>
    <span class="lab">Paint</span><div class="pnt">${Object.entries(PAINTS).map(([k, p]) => `<button type="button" data-act="pnt" data-v="${k}" title="${k}" aria-label="${k}" style="background:linear-gradient(135deg,${p[2]},${p[1]} 60%,${p[0]})"></button>`).join('')}</div>
    <div class="row"><button type="button" data-act="shuffle">Shuffle</button><button type="button" data-act="upcover">Use my own image</button></div></aside>`;
function edit(t, isDirty = false) {
  draft = structuredClone(t); dirty = isDirty; const d = $('#editor'), t2 = draft;
  d.innerHTML = `<div class="ed">${coverAside()}
  <form id="ef"><div class="body"><div class="f">
    ${inp(t2, 'title', 'Title', 'w12', 'maxlength="70" placeholder="London sweep into the 5m gap"')}
    <label>Date<input type="date" name="date" value="${esc(t2.date)}" required></label><label>Session<select name="session">${opt(['New York', 'London', 'Asia'], t2.session)}</select></label>${side(t2, '')}
    <label class="w12">Pre-Market analysis<textarea name="analysis" rows="4" placeholder="What the daily, 4hr and 1hr are showing, your bias and your draw on liquidity">${esc(t2.analysis)}</textarea></label>
    <label>Instrument<select name="symbol">${opt(Object.keys(POINT), t2.symbol)}</select></label>${inp(t2, 'qty', 'Size')}<label>Grade<select name="grade"><option value="">Not graded</option>${opt(['A+', 'A', 'B', 'C'], t2.grade)}</select></label>
    ${inp(t2, 'entry', 'Entry', 'w3')}${inp(t2, 'stop', 'Stop', 'w3')}${inp(t2, 'exit', 'Exit', 'w3')}${inp(t2, 'fees', 'Fees ($)', 'w3')}
    ${inp(t2, 'manual', 'P&amp;L override ($)', 'w6', 'inputmode="decimal" placeholder="Optional, replaces the math"')}<label class="w6">Followed the plan?<select name="plan"><option value="">Not answered</option>${opt(['Yes', 'No'], t2.plan)}</select></label>
    <div class="w12" data-res>${result(t2)}</div>
    <div class="w12"><span class="lab">Confluences</span><div data-chips>${chips(t2)}</div></div>
    <label class="w12">What happened<textarea name="notes" rows="4" placeholder="The level you waited for, how you got in, how you managed it">${esc(t2.notes)}</textarea></label>
    <label class="w12">Lesson for next time<textarea name="lesson" rows="2">${esc(t2.lesson)}</textarea></label>
    <div class="w12"><span class="lab">Chart screenshots</span><div data-shots></div><div class="row" style="align-items:center;margin-top:9px"><button type="button" data-act="upshot">Add screenshot</button><span class="lab">or paste with Ctrl+V</span></div></div>
  </div></div><footer>${entries[t.id] ? '<button type="button" class="quiet danger" data-act="del">Delete</button>' : ''}<span class="sp"></span><button type="button" class="quiet" data-act="close">Cancel</button><button class="primary">Save entry</button></footer></form></div>`;
  drawEd(); shots(); if (!d.open) d.showModal(); $('[name=title]', d).focus();
}
function drawEd() {
  const c = $('#cv'), own = !!draft.cover.image;
  c.classList.toggle('up_', own); c.innerHTML = coverInner(draft); paint(c);
  $$('#editor [data-act=sty]').forEach(b => { b.setAttribute('aria-pressed', !own && b.dataset.v === draft.cover.style); drawCover($('canvas', b), { ...draft.cover, style: b.dataset.v }); });
  $$('#editor [data-act=pnt]').forEach(b => b.setAttribute('aria-pressed', !own && b.dataset.v === draft.cover.paint));
}
// Refresh the words on the cover without redrawing the art
function coverText() { const x = document.createElement('div'); x.innerHTML = coverInner(draft); $('#cv .ct').replaceWith($('.ct', x)); }
function shots() { $('[data-shots]').innerHTML = draft.shots.length ? `<div class="shots">${draft.shots.map((s, i) => `<figure><a href="${esc(store.src(s))}" target="_blank"><img src="${esc(store.src(s))}" alt="Chart screenshot ${i + 1}"></a><button type="button" data-act="rmshot" data-v="${i}">Remove</button></figure>`).join('')}</div>` : ''; }
async function upload(file, max = 2200) {
  const bm = await createImageBitmap(file), s = Math.min(1, max / Math.max(bm.width, bm.height)), c = document.createElement('canvas');
  c.width = bm.width * s; c.height = bm.height * s; c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height);
  return store.image(await new Promise(r => c.toBlob(r, 'image/jpeg', .9)));
}
const imgFail = () => toast('That image could not be added. Try a JPG or PNG.');
const choose = cb => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = async () => { try { await cb(await upload(i.files[0])); } catch { imgFail(); } }; i.click(); };
function addShot(t, u) { t.shots.push(u); if (t === draft) { dirty = true; shots(); } }
function shut() { dirty = false; $('#editor').close(); go(); }
function close() { if (dirty && !confirm('Discard your unsaved changes?')) return; shut(); }

/* ---------- backtest ---------- */
// Backtest trades follow the trading sheet's columns and never touch the live P&L.
const BTCOLS = [['date', 'Date'], ['analysis', 'Pre-Market analysis'], ['bias', 'Bias'], ['dol', 'DOL'], ['entry', 'Trade Price'], ['side', 'Buy or Sell?'], ['conftext', 'Confluences'], ['stop', 'SL Price'], ['tp', 'TP Price'], ['amount', 'Win or Lose amount']];
const BTNUMS = { entry: 'Trade Price', stop: 'SL Price', tp: 'TP Price', amount: 'Win or Lose amount', manual: 'Result in R' };
const fmtR = n => (n > 0 ? '+' : '') + n.toFixed(2) + 'R';
const fmtU = u => u === '$' ? n => money(n) : fmtR;
const price = v => num(v) == null ? '–' : num(v).toLocaleString('en-US', { minimumFractionDigits: 2 });
const buySell = s => ({ Long: 'Buy', Short: 'Sell' })[s] || '–';
// Dollars and R for one trade. Each is worked out from the other when SL and size allow it.
function btCalc(t, b) {
  const e = num(t.entry), s = num(t.stop), x = num(t.exit), amt = num(t.amount), pv = (POINT[b.symbol] || 1) * (num(b.qty) || 1);
  const risk = e != null && s != null && e !== s ? Math.abs(e - s) * pv : null;
  const R = num(t.manual) ?? (risk && x != null ? (x - e) * (t.side === 'Short' ? -1 : 1) * pv / risk : risk && amt != null ? amt / risk : null);
  return { R, usd: amt ?? (R != null && risk ? R * risk : null), risk };
}
const btTrades = b => b.trades.map(t => ({ ...t, ...btCalc(t, b) })).sort((a, c) => a.date.localeCompare(c.date) || a.created - c.created);
const isDone = t => t.R != null || t.usd != null;
const btUnitOf = ts => { const n = k => ts.filter(t => t[k] != null).length; return n('usd') && n('usd') >= n('R') ? '$' : 'R'; };
const btVals = (ts, u) => ts.map(t => { const v = u === '$' ? t.usd : t.R; return { ...t, r: v, pnl: v }; }).filter(t => t.r != null);
const btSum = ts => ts.reduce((s, t) => s + t.r, 0);
const btList = () => Object.values(backtests).sort((a, b) => b.created - a.created);
const btOpen = () => { const id = location.hash.split('/')[1]; return id && Object.hasOwn(backtests, id) ? backtests[id] : null; };
const btBlank = last => ({ id: crypto.randomUUID(), created: Date.now(), date: last?.date || '', session: last ? last.session : 'New York', side: last ? last.side : 'Long', analysis: '', bias: '', dol: '', conftext: '', entry: '', stop: '', tp: '', amount: '', manual: '', confluences: [...(last?.confluences || [])] });
const btNew = () => ({ id: crypto.randomUUID(), created: Date.now(), title: '', symbol: settings.symbol || 'NQ', qty: '1', rules: '', cover: randomCover(), trades: [] });
const btTiles = (s, f) => [['Win rate', s.win == null ? '–' : s.win.toFixed(1) + '%'], ['Profit factor', s.pf == null ? '–' : s.pf.toFixed(2)], ['Average trade', s.r == null ? '–' : f(s.r)], ['Average win', s.aw == null ? '–' : f(s.aw)], ['Average loss', s.al == null ? '–' : f(s.al)], ['Max drawdown', s.dd ? f(-s.dd) : '–']];
async function putBt(b) { try { await store.save('backtest', b); backtests[b.id] = b; return true; } catch { failed(); return false; } }

function backtest() {
  const b = btOpen(); if (b) return btTest(b);
  const a = btList(), v = $('#v-backtest'), btns = '<button data-act="import">Import CSV</button><button class="primary" data-act="newbt">New backtest</button>';
  const row = b => {
    const ts = btTrades(b), d = btVals(ts, '$'), r = btVals(ts, 'R'), s = stats(btUnitOf(ts) === '$' ? d : r);
    return `<tr><td><a href="#backtest/${esc(b.id)}">${esc(b.title)}</a></td><td>${s.n}</td><td>${s.win == null ? '–' : s.win.toFixed(1) + '%'}</td><td>${s.pf == null ? '–' : s.pf.toFixed(2)}</td><td>${r.length ? fmtR(btSum(r) / r.length) : '–'}</td><td>${r.length ? fmtR(btSum(r)) : '–'}</td><td>${d.length ? money(btSum(d)) : '–'}</td></tr>`;
  };
  v.innerHTML = `<div class="head"><h1>Backtest</h1>${a.length ? `<div class="tools">${btns}</div>` : ''}</div>
    ${!a.length ? `<div class="panel empty"><h2>Prove a setup before you trade it</h2><p>Log historical trades by hand, or import your trading sheet. Nothing here counts toward your real P&amp;L.</p><div>${btns}</div></div>`
      : `<div class="covers">${a.map(coverBtn).join('')}</div>${a.length > 1 ? `<div class="panel" style="margin-top:24px"><div class="bar"><h2>Compare</h2></div><div class="scroll"><table><thead><tr>${['Backtest', 'Trades', 'Win rate', 'Profit factor', 'Average R', 'Total R', 'Total $'].map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${a.map(row).join('')}</tbody></table></div></div>` : ''}`}`;
  paint(v);
}
function btTest(b) {
  if (btFor !== b.id) { btFor = b.id; btUnit = btBy = null; btT = btBlank(btTrades(b).at(-1)); }
  $('#v-backtest').innerHTML = `<div class="head"><div><a class="lab" href="#backtest">&larr; All backtests</a><h1>${esc(b.title)}</h1></div><div class="tools"><button data-act="btchart" aria-pressed="${btChart}">${btChart ? 'Hide chart' : 'Show chart'}</button><button data-act="import">Import CSV</button><button data-act="btcsv">Export CSV</button><button data-act="editbt">Edit backtest</button></div></div>
    <div class="desk"><div class="stack">${btChart ? '<div class="panel btv" id="btv"></div>' : ''}<div class="stack" id="btres"></div></div><form class="panel" id="btlog"></form></div><div id="btall"></div>`;
  if (btChart) mountChart($('#btv'), { ES: 'OANDA:SPX500USD', MES: 'OANDA:SPX500USD', QQQ: 'NASDAQ:QQQ' }[b.symbol] || 'OANDA:NAS100USD', '5');
  btResults(b); btForm();
}
function btResults(b) {
  const all = btTrades(b), done = all.filter(isDone), u = btUnit || btUnitOf(all), f = fmtU(u), ts = btVals(all, u), s = stats(ts), total = btSum(ts), left = done.length - ts.length;
  const by = btBy || (ts.some(t => t.confluences.length) || !ts.some(t => t.bias) ? 'confluences' : 'bias'), none = 'Not set';
  const group = { confluences: t => t.confluences, bias: t => [t.bias || none], session: t => [t.session || none], side: t => [t.side ? buySell(t.side) : none] }[by];
  const rows = [...new Set(ts.flatMap(group))].map(c => { const x = ts.filter(t => group(t).includes(c)); return { c, n: x.length, w: x.filter(t => t.r > 0).length, p: btSum(x) }; }).sort((x, y) => y.p - x.p);
  $('#btres').innerHTML = `${b.rules ? `<div class="panel"><h2 style="margin-bottom:6px">Rules</h2><p class="rules">${esc(b.rules)}</p></div>` : ''}
    ${!done.length ? '<div class="panel empty"><h2>No results yet</h2><p>Log a trade, or import your trading sheet as a CSV.</p><div><button data-act="import">Import CSV</button></div></div>' : `
    <div class="panel"><div class="bar"><h2>Total result</h2><div class="tools"><span class="lab">${s.n} trade${s.n === 1 ? '' : 's'}</span><div class="seg">${['$', 'R'].map(k => `<button data-act="btunit" data-v="${k}" aria-pressed="${k === u}">${k}</button>`).join('')}</div></div></div>
      <div class="big ${tone(total)}" style="font-size:56px;margin-bottom:16px">${ts.length ? f(total) : '–'}</div><div id="bteq"></div>
      ${left ? `<p class="note">${left} trade${left > 1 ? 's are' : ' is'} left out because ${left > 1 ? 'they have' : 'it has'} no ${u === '$' ? 'dollar amount' : 'Trade Price and SL Price to work out R'}.</p>` : ''}${s.n < 30 ? `<p class="note">Early read. Aim for at least 30 trades before trusting these numbers.</p>` : ''}</div>
    <dl class="panel stats">${btTiles(s, f).map(([k, x]) => `<div><dt>${k}</dt><dd>${x}</dd></div>`).join('')}</dl>
    <div class="panel"><div class="bar"><h2>What is working</h2><div class="seg">${[['confluences', 'Confluence'], ['bias', 'Bias'], ['side', 'Buy or sell'], ['session', 'Session']].map(([k, n]) => `<button data-act="btby" data-v="${k}" aria-pressed="${k === by}">${n}</button>`).join('')}</div></div>${rows.length ? perfTable(rows, { confluences: 'Confluence', bias: 'Bias', session: 'Session', side: 'Buy or sell' }[by], 'Result', f) : '<p class="lab">Edit a trade and tap its quick tags to compare confluences.</p>'}</div>`}`;
  $('#btall').innerHTML = all.length ? `<div class="panel" style="margin-top:16px"><div class="bar"><h2>All trades</h2><span class="lab">Tap any text to read all of it</span></div><div class="scroll">${btTable(all, true)}</div></div>` : '';
  let c = 0;
  if (ts.length) curve($('#bteq'), [{ v: 0 }, ...ts.map((t, i) => ({ v: c += t.r, lab: nice(t.date, { month: 'short', day: 'numeric' }), tip: `<b>${f(c)}</b> total<br>Trade ${i + 1}, ${nice(t.date)}: ${f(t.r)}` }))], f, u === '$' ? tick$ : v => +v.toFixed(2) + 'R');
}
// One table for the saved trades and the import preview, in the sheet's own column order
function btTable(ts, edit) {
  const long = v => v ? `<button type="button" class="more" data-act="btmore" aria-expanded="false">${esc(v)}</button>` : '–';
  const cell = { date: t => nice(t.date), analysis: t => long(t.analysis), bias: t => esc(t.bias) || '–', dol: t => long(t.dol), entry: t => price(t.entry), side: t => buySell(t.side), stop: t => price(t.stop), tp: t => price(t.tp),
    conftext: t => long(t.conftext || t.note) + (t.confluences.length ? `<small>${esc(t.confluences.join(', '))}</small>` : ''), amount: t => t.usd != null ? `<b>${money(t.usd)}</b>` : t.R != null ? '–' : 'No trade' };
  return `<table class="sheet"><thead><tr>${BTCOLS.map(([k, h]) => `<th class="c-${k}">${h}</th>`).join('')}<th>R</th>${edit ? '<th class="act"></th>' : ''}</tr></thead><tbody>${(edit ? [...ts].reverse() : ts).map(t => `<tr>${BTCOLS.map(([k]) => `<td class="c-${k}">${cell[k](t)}</td>`).join('')}<td>${t.R == null ? '–' : fmtR(t.R)}</td>${edit ? `<td class="act"><button class="quiet" data-act="btedit" data-id="${esc(t.id)}">Edit</button><button class="quiet" data-act="btdel" data-id="${esc(t.id)}">Delete</button></td>` : ''}</tr>`).join('')}</tbody></table>`;
}
const btResult = t => { const c = btCalc(t, btOpen()), v = c.usd ?? c.R; return `<div class="res"><span>${c.risk ? `Risk $${c.risk.toLocaleString()}` : 'Result'}</span><span><b class="${tone(v)}">${v == null ? '–' : c.usd != null ? money(c.usd) : fmtR(c.R)}</b>${c.usd != null && c.R != null ? ` &nbsp;${fmtR(c.R)}` : ''}</span></div>`; };
function btForm() {
  const t = btT, ed = btOpen().trades.some(x => x.id === t.id), area = (k, l, rows, ph) => `<label class="w12">${l}<textarea name="${k}" rows="${rows}" placeholder="${ph}">${esc(t[k])}</textarea></label>`;
  $('#btlog').innerHTML = `<div class="bar"><h2>${ed ? 'Edit trade' : 'Log a trade'}</h2>${ed ? '<button type="button" class="quiet" data-act="btcancel">Cancel</button>' : ''}</div><div class="f">
    <label class="w6">Date<input type="date" name="date" value="${esc(t.date)}" required></label><label class="w6">Session<select name="session"><option value="">Not set</option>${opt(['New York', 'London', 'Asia'], t.session)}</select></label>
    ${area('analysis', 'Pre-Market analysis', 3, 'What the daily, 4hr and 1hr are showing')}
    ${inp(t, 'bias', 'Bias', 'w6', 'list="biases" autocomplete="off"')}<datalist id="biases"><option>Bullish<option>Bearish<option>Mixed</datalist>${inp(t, 'dol', 'DOL', 'w6', 'autocomplete="off" placeholder="London lows"')}
    <div class="w12"><span class="lab">Buy or Sell?</span><div class="seg">${[['Long', 'Buy', 'L'], ['Short', 'Sell', 'S'], ['', 'No trade', '']].map(([v, n, c]) => `<button type="button" class="${c}" data-act="side" data-v="${v}" aria-pressed="${(t.side || '') === v}">${n}</button>`).join('')}</div></div>
    ${inp(t, 'entry', 'Trade Price')}${inp(t, 'stop', 'SL Price')}${inp(t, 'tp', 'TP Price')}
    ${area('conftext', 'Confluences', 3, 'Swept Asia highs, 1m IFVG, tapped into a 1m FVG')}
    <div class="w12"><span class="lab">Quick tags</span><div data-chips>${chips(t)}</div></div>
    ${inp(t, 'amount', 'Win or Lose amount', 'w6', 'inputmode="decimal" autocomplete="off" placeholder="-500"')}${inp(t, 'manual', 'Or result in R', 'w6', 'inputmode="decimal" autocomplete="off" placeholder="2 or -1"')}
    <div class="w12 hit"><button type="button" data-act="bthit" data-v="tp">Hit TP</button><button type="button" data-act="bthit" data-v="stop">Hit SL</button><span class="lab">fills in the amount</span></div></div>
    <div data-res style="margin-top:14px">${btResult(t)}</div><button class="primary" style="width:100%">${ed ? 'Update trade' : 'Log trade'}</button>`;
}
function btHit(k) {
  const b = btOpen(), e = num(btT.entry), x = num(btT[k]);
  if (e == null || x == null || !btT.side) return toast(`Pick Buy or Sell and fill in Trade Price and ${k === 'tp' ? 'TP' : 'SL'} Price first.`);
  btT.amount = String(+((x - e) * (btT.side === 'Long' ? 1 : -1) * (POINT[b.symbol] || 1) * (num(b.qty) || 1)).toFixed(2)); btT.manual = '';
  $('#btlog [name=amount]').value = btT.amount; $('#btlog [name=manual]').value = ''; $('#btlog [data-res]').innerHTML = btResult(btT);
}
async function btSave(form) {
  if (!await flushConf(form, btT)) return;
  const b = btOpen(), t = structuredClone(btT), miss = (m, k) => { toast(m); $(`[name=${k}]`, form).focus(); };
  const x = Object.keys(BTNUMS).find(k => strip(t[k]) !== '' && num(t[k]) == null); if (x) return miss(`Use numbers only for ${BTNUMS[x]}.`, x);
  for (const k in BTNUMS) t[k] = strip(t[k]); for (const k of ['analysis', 'bias', 'dol', 'conftext']) t[k] = (t[k] || '').trim();
  const e = num(t.entry), s = num(t.stop), p = num(t.tp);
  if (t.side && e != null && s != null && (t.side === 'Long' ? s >= e : s <= e)) return miss(`On a ${t.side === 'Long' ? 'buy' : 'sell'}, the SL goes ${t.side === 'Long' ? 'below' : 'above'} your Trade Price.`, 'stop');
  if (t.side && e != null && p != null && (t.side === 'Long' ? p <= e : p >= e)) return miss(`On a ${t.side === 'Long' ? 'buy' : 'sell'}, the TP goes ${t.side === 'Long' ? 'above' : 'below'} your Trade Price.`, 'tp');
  if (!isDone(btCalc(t, b)) && (t.side || !t.analysis)) return miss(t.side ? 'Add the Win or Lose amount, or the result in R.' : 'For a no-trade day, write the Pre-Market analysis.', t.side ? 'amount' : 'analysis');
  const ed = b.trades.some(y => y.id === t.id), btn = $('button.primary', form); btn.disabled = true;
  const ok = await putBt({ ...b, trades: ed ? b.trades.map(y => y.id === t.id ? t : y) : [...b.trades, t] }); btn.disabled = false; if (!ok) return;
  toast(ed ? 'Trade updated' : 'Trade logged'); btT = btBlank(t); btResults(btOpen()); btForm(); $('#btlog [name=entry]').focus({ preventScroll: true });
}
function editBt(b) {
  draft = { qty: '1', ...structuredClone(b) }; dirty = false; const d = $('#editor');
  d.innerHTML = `<div class="ed">${coverAside()}<form id="bf"><div class="body"><div class="f">
    ${inp(draft, 'title', 'Strategy name', 'w12', 'maxlength="70" required placeholder="London sweep into 5m FVG"')}<label class="w6">Instrument<select name="symbol">${opt(Object.keys(POINT), draft.symbol)}</select></label>${inp(draft, 'qty', 'Contracts per trade', 'w6')}
    <label class="w12">Rules<textarea name="rules" rows="9" placeholder="Bias, what has to happen before entry, where the stop goes, where you take profit">${esc(draft.rules)}</textarea></label></div></div>
    <footer>${backtests[b.id] ? '<button type="button" class="quiet danger" data-act="delbt">Delete</button>' : ''}<span class="sp"></span><button type="button" class="quiet" data-act="close">Cancel</button><button class="primary">${backtests[b.id] ? 'Save backtest' : 'Create backtest'}</button></footer></form></div>`;
  drawEd(); if (!d.open) d.showModal(); $('[name=title]', d).focus();
}

/* ---------- csv import ---------- */
// Header names we accept for each column, with spaces and punctuation removed
const HEADS = {
  date: ['date', 'tradedate', 'day'], analysis: ['premarketanalysis', 'premarket', 'premarketnotes', 'analysis'], bias: ['bias'], dol: ['dol', 'drawonliquidity'],
  entry: ['tradeprice', 'entry', 'entryprice', 'price'], side: ['buyorsell', 'buysell', 'side', 'direction', 'longorshort', 'longshort'], conftext: ['confluences', 'confluence', 'notes', 'note'],
  stop: ['slprice', 'sl', 'stop', 'stoploss', 'stopprice'], tp: ['tpprice', 'tp', 'takeprofit', 'target'], amount: ['winorloseamount', 'winorlossamount', 'winlossamount', 'amount', 'pnl', 'pl', 'netpnl', 'profit', 'profitloss'],
  manual: ['r', 'resultinr', 'rmultiple'], session: ['session'], tags: ['tags', 'quicktags'],
};
function parseCsv(text) {
  text = text.replace(/^﻿/, ''); const first = text.split(/\r?\n/, 1)[0], sep = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
    else if (c === '"' && !cell.trim()) { q = true; cell = ''; }
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map(r => r.map(c => c.trim()));
}
function csvDate(s) {
  let m, y, mo, d;
  if (m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)) [, y, mo, d] = m.map(Number);
  else if (m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/)) { [, mo, d, y] = m.map(Number); if (y < 100) y += 2000; if (mo > 12) [mo, d] = [d, mo]; }
  else if (/[a-z]{3}/i.test(s) && /\d{4}/.test(s) && !isNaN(new Date(s))) return day(new Date(s));
  else return null;
  const t = new Date(y, mo - 1, d); return t.getMonth() === mo - 1 && t.getDate() === d ? day(t) : null;
}
function csvNum(s) { s = s.replace(/[−–]/g, '-'); const neg = /^\(.*\)$/.test(s); s = strip(neg ? s.slice(1, -1) : s); if (s === '' || s === '-') return ''; return num(s) == null ? null : String(neg ? -Math.abs(+s) : +s); }
function readSheet(text) {
  const rows = parseCsv(text), norm = h => h.toLowerCase().replace(/[^a-z0-9]/g, ''), map = {};
  const at = rows.findIndex(r => r.some(c => HEADS.date.includes(norm(c))) && r.filter(Boolean).length > 1);
  if (at < 0) throw Error('No Date column found. The first row should hold your headings, like Date, Bias and Trade Price.');
  rows[at].forEach((h, i) => { const k = Object.keys(HEADS).find(k => HEADS[k].includes(norm(h))); if (k && !(k in map)) map[k] = i; });
  if (!('amount' in map) && !('manual' in map)) throw Error('No Win or Lose amount column found, so there are no results to import.');
  const trades = [], notes = []; let skipped = 0;
  rows.slice(at + 1).forEach((r, i) => {
    const g = k => r[map[k]] || '', line = at + i + 2; if (!r.some(Boolean)) return;
    const others = Object.keys(map).filter(k => k !== 'date' && k !== 'analysis').some(g);
    if (!others && (!g('analysis') || /^(weekend|market closed|.{0,20}holiday.{0,20})$/i.test(g('analysis')))) { skipped++; return; }
    const date = csvDate(g('date')); if (!date) { notes.push(`Row ${line} was skipped because its date could not be read: ${g('date') || 'blank'}.`); return; }
    const t = { ...btBlank(), created: Date.now() + i, date, session: ['New York', 'London', 'Asia'].find(s => s.toLowerCase() === g('session').toLowerCase()) || '', confluences: g('tags').split(';').map(s => s.trim()).filter(Boolean) };
    for (const k of ['analysis', 'bias', 'dol', 'conftext']) t[k] = g(k);
    t.side = /^(b|long)/i.test(g('side')) ? 'Long' : /^(s)/i.test(g('side')) ? 'Short' : '';
    const on = nice(date, { month: 'short', day: 'numeric' });
    for (const k in BTNUMS) { const v = csvNum(g(k)); t[k] = v ?? ''; if (v == null) notes.push(`${on}: ${BTNUMS[k]} says "${g(k)}", so it was left blank.`); }
    const e = num(t.entry), s = num(t.stop), p = num(t.tp);
    if (e != null && p === e) notes.push(`${on}: Trade Price and TP Price are the same (${price(e)}). One of them is probably a typo, which also throws off R.`);
    else if (e != null && s === e) notes.push(`${on}: Trade Price and SL Price are the same (${price(e)}).`);
    else if (t.side && e != null && s != null && (t.side === 'Long' ? s > e : s < e)) notes.push(`${on}: marked ${buySell(t.side)}, but the SL${p != null && (t.side === 'Long' ? p < e : p > e) ? ' and TP are' : ' is'} on the side you would use for a ${t.side === 'Long' ? 'Sell' : 'Buy'}.`);
    if (num(t.amount) == null && num(t.manual) == null && (t.side || e != null)) notes.push(`${on}: no Win or Lose amount, so it will not count in the results.`);
    trades.push(t);
  });
  if (!trades.length) throw Error('No trades found in that file.');
  return { trades, notes, skipped };
}
const twin = t => JSON.stringify([t.date, t.side, num(t.entry), num(t.stop), num(t.tp), num(t.amount), num(t.manual), t.analysis]);
function pickSheet() {
  const into = btOpen(), i = document.createElement('input'); i.type = 'file'; i.accept = '.csv,text/csv';
  i.onchange = async () => {
    const f = i.files[0]; if (!f) return;
    try {
      const buf = await f.arrayBuffer(); let text; try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { text = new TextDecoder('windows-1252').decode(buf); }
      if (text.startsWith('PK')) throw Error('That is an Excel file. In Excel or Google Sheets, save it as CSV first.');
      previewSheet(readSheet(text), into, f.name.replace(/\.csv$/i, ''));
    } catch (e) { toast(e.message); }
  };
  i.click();
}
function previewSheet({ trades, notes, skipped }, into, name) {
  const have = new Set((into?.trades || []).map(twin)), fresh = trades.filter(t => !have.has(twin(t))), dupes = trades.length - fresh.length;
  const b = into || { ...btNew(), title: name.slice(0, 70) }; sheet = { b, trades: fresh, isNew: !into }; draft = {}; dirty = false;
  const n = fresh.filter(t => num(t.amount) != null || num(t.manual) != null), days = fresh.length - n.length, sum = fresh.reduce((s, t) => s + (num(t.amount) || 0), 0), pl = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
  const info = [days && `${pl(days, 'day')} with no result`, skipped && `${pl(skipped, 'weekend or holiday row')} skipped`, dupes && `${pl(dupes, 'trade')} already here, skipped`].filter(Boolean);
  const d = $('#editor');
  d.innerHTML = `<form id="imf" class="im"><div class="body"><div class="bar"><h2>${into ? `Import into ${esc(b.title)}` : 'Import as a new backtest'}</h2></div>
    <div class="big ${tone(sum)}" style="font-size:44px">${pl(n.length, 'trade')}, ${money(sum)}</div>${info.length ? `<p class="lab">${info.join('. ')}.</p>` : ''}
    <div class="f" style="margin:18px 0">${into ? '' : inp(b, 'title', 'Backtest name', 'w6', 'maxlength="70" required')}<label class="w3">Instrument<select name="symbol">${opt(Object.keys(POINT), b.symbol)}</select></label>${inp({ qty: b.qty || '1' }, 'qty', 'Contracts per trade', 'w3')}</div>
    ${notes.length ? `<div class="flags"><h3>Worth checking</h3><ul>${notes.map(x => `<li>${esc(x)}</li>`).join('')}</ul><p>These still import as they are. You can fix them afterwards with Edit.</p></div>` : ''}
    ${fresh.length ? `<div class="scroll tall">${btTable(fresh.map(t => ({ ...t, ...btCalc(t, b) })))}</div>` : '<p class="empty">Everything in this file is already in this backtest.</p>'}</div>
    <footer><span class="sp"></span><button type="button" class="quiet" data-act="close">Cancel</button><button class="primary" ${fresh.length ? '' : 'disabled'}>Import ${pl(fresh.length, 'row')}</button></footer></form>`;
  if (!d.open) d.showModal();
}
async function saveSheet(form) {
  const v = Object.fromEntries(new FormData(form)), qty = strip(v.qty); if (!(num(qty) > 0)) { toast('Contracts per trade needs to be a number above zero.'); return form.elements.qty.focus(); }
  const base = sheet.isNew ? { ...sheet.b, title: v.title.trim() } : backtests[sheet.b.id]; if (!base.title) { toast('Give the backtest a name.'); return form.elements.title.focus(); }
  const btn = $('button.primary', form); btn.disabled = true;
  const ok = await putBt({ ...base, symbol: v.symbol, qty, trades: [...base.trades, ...sheet.trades] }); btn.disabled = false; if (!ok) return;
  btFor = null; history.replaceState(null, '', '#backtest/' + base.id); shut(); toast(`Imported ${sheet.trades.length} row${sheet.trades.length === 1 ? '' : 's'}`); sheet = null;
}

/* ---------- sync ---------- */
const authFields = () => `<div class="f"><label class="w6">Email<input name="email" type="email" autocomplete="username" required></label><label class="w6">Password<input name="password" type="password" autocomplete="current-password" minlength="6" required></label></div>
  <div class="row"><button class="primary">Sign in</button><button type="button" data-act="signup">Create account</button></div><p class="note autherr" data-autherr role="alert"></p>`;
const syncPanel = () => !store.canSync ? '' : store.signedIn()
  ? `<div class="panel"><h2>Phone sync</h2><p class="note">Signed in as <b>${esc(store.email())}</b>. What you save here shows up on your phone within a second or two, and the other way round.</p><div class="row"><button data-act="signout">Sign out</button></div></div>`
  : `<form class="panel" id="auth"><h2>Phone sync</h2><p class="note">Sign in to keep this journal in sync with your phone.${store.onPC ? ' The first time, everything already on this PC is copied to your account.' : ''}</p>${authFields()}</form>`;
// The phone has no journal of its own, so it starts at sign-in
function gate() {
  document.body.dataset.gate = '';
  $('main').innerHTML = `<form class="panel gate" id="auth"><h1>Trading Journal</h1><p class="note">Sign in with the account you made in the journal on your computer.</p>${authFields()}</form>`;
}
async function auth(form, make) {
  const f = form.elements, say = $('[data-autherr]', form), m = f.email.value.trim(), pw = f.password.value;
  if (!form.reportValidity()) return;
  $$('button', form).forEach(b => b.disabled = true); say.textContent = make ? 'Making your account...' : 'Signing in...';
  try { await (make ? store.signUp(m, pw) : store.signIn(m, pw)); say.textContent = 'Loading your journal...'; location.reload(); }
  catch (e) { say.textContent = e.message; $$('button', form).forEach(b => b.disabled = false); }
}
// Changes from your other device. Waits while you are typing so nothing jumps under your cursor.
let pend = false;
const busy = () => $('#editor').open || !!document.activeElement?.closest?.('form')?.matches('#quick,#btlog,#sf,#cf');
function refresh() { if (busy()) return void (pend = true); pend = false; backdrop(); go(); }
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
function remote(ch) {
  if (ch.all) { if (same([entries, backtests, settings], [ch.all.entries, ch.all.backtests, ch.all.settings])) return; ({ entries, backtests, settings } = ch.all); return refresh(); }
  const { kind, id, data } = ch;
  if (kind === 'settings') { if (same(settings, data)) return; settings = data || {}; }
  else { const m = kind === 'entry' ? entries : backtests; if (same(m[id], data)) return; if (data) m[id] = data; else delete m[id]; }
  refresh();
}
document.addEventListener('focusout', () => setTimeout(() => { if (pend && !busy()) refresh(); }, 60));

/* ---------- settings ---------- */
function settingsView() {
  const k = settings.car || 'blue', own = settings.ownCar;
  $('#v-settings').innerHTML = `<div class="head"><h1>Settings</h1></div><div class="set">
  <div class="panel"><h2>Backdrop</h2><div class="cars">${Object.entries(CARS).map(([i, c]) => `<button data-act="car" data-v="${i}" aria-pressed="${k === i}" style="background-image:url('${c.url}')">${c.name}</button>`).join('')}${own ? `<button data-act="car" data-v="own" aria-pressed="${k === 'own'}" style="background-image:url('${esc(store.src(own))}')">Your photo</button>` : ''}</div>
    <div class="row"><button data-act="upcar">Use my own photo</button></div><p class="note">BMW M4 Competition photos by OWS Photography on <a href="https://commons.wikimedia.org/w/index.php?search=BMW+M4+Competition+OWS+Photography&amp;ns6=1" target="_blank" rel="noopener">Wikimedia Commons</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>, cropped and recolored.</p></div>
  <form class="panel" id="sf"><h2 style="margin-bottom:14px">Account</h2><div class="f"><label class="w6">Starting balance ($)<input name="balance" inputmode="decimal" value="${esc(settings.balance)}"></label><label class="w6">Default instrument<select name="symbol">${opt(Object.keys(POINT), settings.symbol || 'NQ')}</select></label></div><div class="row"><button class="primary">Save account</button></div></form>
  <div class="panel"><h2>Quick-add confluences</h2><div class="chips">${confl().map(c => `<button class="chip" data-act="rmc" data-v="${esc(c)}" aria-label="Remove ${esc(c)}">${esc(c)} &times;</button>`).join('')}</div><form class="addc" id="cf" style="margin-top:14px"><input name="c" placeholder="e.g. VWAP reclaim, Asia high" aria-label="New confluences, separated by commas" maxlength="300" autocomplete="off"><button class="primary">Add confluence</button></form><p class="note">Put commas between them to add several at once. New ones show up in Quick log and every entry. Click one above to remove it; trades already tagged keep it.</p><div class="row"><button data-act="resetc">Restore defaults</button></div></div>
  ${syncPanel()}
  <div class="panel"><h2>Your data</h2><p class="note">${store.signedIn() ? `Saved to your account and synced to your other devices.${store.onPC ? ' This PC also keeps a copy in Documents\\Trading Journal.' : ''}` : 'Entries and images are saved on this PC in Documents\\Trading Journal. That folder is your backup.'}</p><div class="row"><button data-act="csv">Export trades to CSV</button></div></div></div>`;
}
function backdrop() {
  const own = settings.car === 'own' && settings.ownCar, c = CARS[settings.car] || CARS.blue, s = $('#car').style;
  s.backgroundImage = `url("${own ? store.src(own) : c.url}")`; s.backgroundPosition = own ? 'center' : c.pos;
}
function download(name, rows) {
  const q = v => { v = String(v ?? ''); if (/^[=+@\t]|^-(?!\d)/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; };
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(q).join(',')).join('\r\n')], { type: 'text/csv' }));
  a.download = `${name}-${day()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function csv() {
  download('trades', [['Date', 'Session', 'Title', 'Instrument', 'Direction', 'Size', 'Entry', 'Stop', 'Exit', 'Fees', 'P&L', 'R', 'Grade', 'Followed plan', 'Pre-Market analysis', 'Confluences', 'Notes', 'Lesson'],
    ...list().map(t => { const c = calc(t); return [t.date, t.session, t.title, t.symbol, t.side, t.qty, t.entry, t.stop, t.exit, t.fees, c.pnl?.toFixed(2), c.r?.toFixed(2), t.grade, t.plan, t.analysis, t.confluences.join('; '), t.notes, t.lesson]; })]);
}
async function sample() {
  const T = [['London low swept, rode it back', 'Long', 38, 2.1, 'A+', [0, 2, 3, 4]], ['Chased the open', 'Short', 31, -1, 'C', [3]], ['Order block held twice', 'Long', 42, 1.6, 'A', [0, 1, 2, 3, 5]], ['Equilibrium fade', 'Short', 29, -1, 'B', [2, 7]], ['Asia high raid', 'Short', 35, 2.7, 'A+', [0, 2, 3, 5, 8]], ['Lunch chop tax', 'Long', 26, -.8, 'C', [7]], ['Gap fill at ten', 'Long', 33, 1.4, 'A', [1, 2, 3, 4]], ['Breaker, no hesitation', 'Short', 40, 1.9, 'A', [0, 2, 3, 6]], ['Stopped before the move', 'Long', 24, -1, 'B', [0, 3, 4]]];
  const st = Object.keys(STYLES), pk = Object.keys(PAINTS);
  for (const [i, [title, sd, risk, r, grade, c]] of T.entries()) {
    const d = new Date(); d.setDate(d.getDate() - (T.length - i) * 3); while (d.getDay() % 6 === 0) d.setDate(d.getDate() - 1);
    const s = sd === 'Long' ? 1 : -1, e = 25000 + i * 37.25;
    if (!await put({ ...blank(), id: 'sample-' + i, created: i, sample: true, title, side: sd, grade, date: day(d), session: 'New York', symbol: 'MNQ', qty: '2', entry: String(e), stop: String(e - s * risk), exit: String(e + s * Math.round(risk * r * 4) / 4), confluences: c.map(x => BASE[x]), cover: { style: st[i % 7], paint: pk[(i * 5 + 1) % 6], seed: 77 + i * 913 } })) return;
  }
}

/* ---------- routing and events ---------- */
const views = { overview, nasdaq, journal, backtest, settings: settingsView };
function go() {
  const h = location.hash.slice(1).split('/')[0], v = Object.hasOwn(views, h) ? h : 'overview', changed = go.at !== location.hash; go.at = location.hash;
  document.body.dataset.view = v; for (const k in views) $('#v-' + k).hidden = k !== v;
  $$('nav a').forEach(a => a.hash === '#' + v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  $('#tip').hidden = true; views[v](); if (changed) scrollTo(0, 0);
}
const ctx = el => el.closest('#quick') ? quick : el.closest('#btlog') ? btT : draft;
const showRes = (el, t) => { const r = $('[data-res]', el.closest('form')); if (r) r.innerHTML = t === btT ? btResult(t) : result(t); };
const touched = t => { if (t === draft) dirty = true; };
const setCover = p => { draft.cover = p; dirty = true; drawEd(); };

const act = {
  new: () => edit(blank()), reload: () => location.reload(), open: b => edit(entries[b.dataset.id]), close, csv,
  sample: async () => { await sample(); go(); },
  clearSample: async () => { for (const t of list().filter(t => t.sample)) { try { await store.remove('entry', t.id); delete entries[t.id]; } catch { failed(); break; } } go(); },
  range: b => { range = b.dataset.v; overview(); },
  month: b => { month = new Date(month.getFullYear(), month.getMonth() + +b.dataset.v, 1); calendar(closed()); },
  day: b => { filter = { q: '', o: 'all', c: '', d: b.dataset.v }; if ($('#q')) $('#q').value = ''; if (location.hash === '#journal') journal(); else location.hash = 'journal'; },
  out: b => { filter.o = b.dataset.v; shelf(); },
  tvs: b => { TV.sym = b.dataset.v; chart(); }, tvi: b => { TV.int = b.dataset.v; chart(); },
  side: b => { const t = ctx(b); t.side = b.dataset.v; touched(t); $$('button', b.parentNode).forEach(x => x.setAttribute('aria-pressed', x === b)); showRes(b, t); if (t === draft) coverText(); },
  chip: b => { const t = ctx(b), v = b.dataset.v, box = b.closest('[data-chips]'); t.confluences = t.confluences.includes(v) ? t.confluences.filter(x => x !== v) : [...t.confluences, v]; touched(t); const typed = $('[data-newc]', box).value; box.innerHTML = chips(t); $('[data-newc]', box).value = typed; $$('.chip', box).find(x => x.dataset.v === v)?.focus(); },
  addc: async b => {
    const box = b.closest('[data-chips]'); if (await addConf(ctx(b), box)) $('[data-newc]', box).focus();
  },
  expand: () => { const t = quick; quick = null; edit(t, true); },
  sty: b => setCover({ ...draft.cover, style: b.dataset.v, image: undefined }), pnt: b => setCover({ ...draft.cover, paint: b.dataset.v, image: undefined }), shuffle: () => setCover(randomCover()),
  upcover: () => { const t = draft; choose(u => { if (t === draft) setCover({ ...t.cover, image: u }); }); },
  upshot: () => { const t = draft; choose(u => addShot(t, u)); }, rmshot: b => { draft.shots.splice(+b.dataset.v, 1); dirty = true; shots(); },
  del: async b => {
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Delete for good?'; return; }
    try { await store.remove('entry', draft.id); } catch { return failed(); }
    delete entries[draft.id]; shut(); toast('Entry deleted');
  },
  newbt: () => editBt(btNew()), import: pickSheet,
  openbt: b => { location.hash = 'backtest/' + b.dataset.id; }, editbt: () => editBt(btOpen()),
  btchart: () => { btChart = !btChart; btTest(btOpen()); }, btby: b => { btBy = b.dataset.v; btResults(btOpen()); }, btunit: b => { btUnit = b.dataset.v; btResults(btOpen()); },
  bthit: b => btHit(b.dataset.v), btmore: b => b.setAttribute('aria-expanded', b.classList.toggle('open')),
  btedit: b => { btT = structuredClone(btOpen().trades.find(t => t.id === b.dataset.id)); btT.conftext ||= btT.note; delete btT.note; btForm(); $('#btlog').scrollIntoView({ block: 'start' }); $('#btlog [name=entry]').focus({ preventScroll: true }); },
  btcancel: () => { btT = btBlank(btTrades(btOpen()).at(-1)); btForm(); },
  btdel: async b => {
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Sure?'; b.classList.add('danger'); return; }
    const t = btOpen(); if (!await putBt({ ...t, trades: t.trades.filter(x => x.id !== b.dataset.id) })) return;
    if (btT.id === b.dataset.id) btT = btBlank(btTrades(btOpen()).at(-1)); btResults(btOpen()); btForm(); toast('Trade deleted');
  },
  delbt: async b => {
    if (!b.dataset.sure) { b.dataset.sure = 1; const n = draft.trades.length; b.textContent = n ? `Delete with ${n} trade${n > 1 ? 's' : ''}?` : 'Delete for good?'; return; }
    try { await store.remove('backtest', draft.id); } catch { return failed(); }
    delete backtests[draft.id]; history.replaceState(null, '', '#backtest'); shut(); toast('Backtest deleted');
  },
  btcsv: () => {
    const b = btOpen(), ts = btTrades(b);
    download(`backtest-${b.title.replace(/[^\w]+/g, '-').toLowerCase()}`, [[...BTCOLS.map(c => c[1]), 'Session', 'R', 'Tags'],
      ...ts.map(t => [...BTCOLS.map(([k]) => k === 'side' ? (t.side ? buySell(t.side) : '') : k === 'amount' ? t.usd?.toFixed(2) : k === 'conftext' ? t.conftext || t.note : t[k]), t.session, t.R?.toFixed(2), t.confluences.join('; ')])]);
  },
  signup: b => auth(b.closest('form'), true),
  signout: async () => {
    if (!confirm(store.onPC ? 'Sign out? This PC keeps its own copy of the journal but stops syncing with your phone.' : 'Sign out of the journal on this device?')) return;
    await store.signOut(); location.reload();
  },
  car: async b => { if (await saveSettings({ car: b.dataset.v })) { backdrop(); settingsView(); } },
  upcar: () => choose(async u => { if (await saveSettings({ ownCar: u, car: 'own' })) { backdrop(); settingsView(); } }),
  rmc: async b => { if (await saveSettings({ confluences: confl().filter(c => c !== b.dataset.v) })) settingsView(); },
  resetc: async () => { if (await saveSettings({ confluences: [...new Set([...BASE, ...confl()])] })) settingsView(); },
};
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) act[b.dataset.act](b); });
document.addEventListener('input', e => {
  const el = e.target, f = el.closest('#quick,#ef,#bf,#btlog');
  if (el.id === 'q') { filter.q = el.value; return shelf(); }
  if (el.id === 'fc') { filter.c = el.value; return shelf(); }
  if (!f || !el.name) return;
  const t = ctx(el); t[el.name] = el.value; touched(t); showRes(el, t); if (t === draft) coverText();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.matches('[data-newc]')) { e.preventDefault(); act.addc(e.target.nextElementSibling); }
  if (e.key === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey && !$('#editor').open && !e.target.matches('input,textarea,select')) { e.preventDefault(); act.new(); }
});
document.addEventListener('submit', async e => {
  e.preventDefault();
  if (e.target.id === 'sf') {
    const d = Object.fromEntries(new FormData(e.target)); d.balance = strip(d.balance);
    if (d.balance && num(d.balance) == null) return toast('Starting balance needs to be a number.');
    if (await saveSettings(d)) toast('Account saved'); return;
  }
  if (e.target.id === 'cf') {
    const i = e.target.elements.c, v = i.value.trim(); if (!v) return i.focus();
    const had = confl().length, got = await nameConf(v); if (!got) return i.focus();
    const n = confl().length - had; if (!n) return toast(got.length > 1 ? 'Those are already on your list.' : 'That one is already on your list.');
    settingsView(); $('#cf input').focus(); toast(n > 1 ? `${n} confluences added` : 'Confluence added'); return;
  }
  if (e.target.id === 'auth') return auth(e.target, false);
  if (e.target.id === 'btlog') return btSave(e.target);
  if (e.target.id === 'imf') return saveSheet(e.target);
  if (e.target.id === 'bf') {
    const b = { ...structuredClone(draft), title: draft.title.trim() }; if (!b.title) { toast('Give the strategy a name.'); return $('[name=title]', e.target).focus(); }
    b.qty = strip(b.qty) || '1'; if (!(num(b.qty) > 0)) { toast('Contracts per trade needs to be a number above zero.'); return $('[name=qty]', e.target).focus(); }
    if (!await putBt(b)) return; history.replaceState(null, '', '#backtest/' + b.id); shut(); toast('Backtest saved'); return;
  }
  const isQ = e.target.id === 'quick', t = isQ ? quick : draft, b = bad(t);
  if (b) { toast('Use numbers only for ' + ({ qty: 'size', manual: 'the P&L override' }[b] || b) + '.'); return $(`[name=${b}]`, e.target).focus(); }
  if (isQ && num(t.entry) == null) { toast('Add an entry price first.'); return $('[name=entry]', e.target).focus(); }
  if (!await flushConf(e.target, t)) return;
  const btn = $('button.primary', e.target); btn.disabled = true; const ok = await put(clean(structuredClone(t))); btn.disabled = false; if (!ok) return;
  toast('Saved to your journal');
  if (isQ) { quick = blank(); quickForm(); } else { shut(); }
});
document.addEventListener('paste', async e => {
  const f = [...e.clipboardData.files].find(f => f.type.startsWith('image/')); if (!f || !$('#editor').open || !draft.shots) return;
  e.preventDefault(); const t = draft; try { addShot(t, await upload(f)); } catch { imgFail(); }
});
$('#editor').addEventListener('cancel', e => { if (e.target.id === 'editor') { e.preventDefault(); close(); } });
$('#editor').addEventListener('close', () => { if (dirty || pend) { dirty = false; pend = false; backdrop(); go(); } }); // closed by the browser itself, or changes came in while it was open
addEventListener('hashchange', go);
addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });
// In the desktop app, let the window know whether closing it would lose an edit
let told = false; setInterval(() => { const d = !!dirty; if (d !== told && window.pywebview?.api?.unsaved) { told = d; window.pywebview.api.unsaved(d); } }, 300);
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (document.body.dataset.view === 'overview') equity(inRange(closed())); else if ($('#bteq') && btOpen()) btResults(btOpen()); }, 150); });

try {
  const s = await store.load();
  if (!s) gate();
  else {
    ({ entries, settings, backtests = {} } = s); backdrop(); go(); store.watch(remote);
    if (s.offline) toast("You're offline, so this is the copy on this PC. Saving works again once you reconnect.");
    else if (s.moved) toast(`Copied ${s.moved} item${s.moved > 1 ? 's' : ''} from this PC to your account`);
  }
} catch (e) {
  console.error(e);
  $('main').innerHTML = store.signedIn() || !store.onPC ? '<div class="panel empty" style="margin-top:40px"><h2>Could not load your journal</h2><p>Check your internet connection, then reload.</p><div><button data-act="reload">Try again</button></div></div>'
    : '<div class="panel empty" style="margin-top:40px"><h2>The journal is not running</h2><p>Open the Trading Journal app, then reload this page.</p></div>';
}
