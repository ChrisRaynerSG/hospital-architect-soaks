// The public soak site: reads data/soaks.json (written by Tools/Workbench/soak_site.py in the game's repository) and shows
// every standard soak on one page: what moved in the newest, a day by day graph, and all the versions side by side.
(async () => {
const $ = id => document.getElementById(id);

/* ---------------- light and dark ---------------- */
const root = document.documentElement;
const isDark = () => root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
const showTheme = () => { $('theme').textContent = isDark() ? 'Light' : 'Dark'; $('theme').title = 'Switch to ' + (isDark() ? 'light' : 'dark'); };
try { const t = localStorage.getItem('soaks-theme'); if (t === 'light' || t === 'dark') root.dataset.theme = t; } catch (e) {}
$('theme').addEventListener('click', () => { const t = isDark() ? 'light' : 'dark'; root.dataset.theme = t; try { localStorage.setItem('soaks-theme', t); } catch (e) {} showTheme(); });
showTheme();

/* ---------------- the data ---------------- */
let D;
try {
  const r = await fetch('data/soaks.json', {cache: 'no-cache'});
  if (!r.ok) throw new Error(r.status);
  D = await r.json();
} catch (e) { $('wait').textContent = 'The soak results could not be loaded (' + e.message + '). Try again in a minute.'; return; }
const N = D.versions.length;
if (!N) { $('wait').textContent = 'No finished standard soaks yet.'; return; }

const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

// The table: [figure, name, kind, 1 more is better / -1 less is better / 0 neither]; a lone name starts a group.
const ROWS = [
  ['Patients'], ['arrived', 'Arrivals a day', 'count/day', 0], ['treated', 'Treated a day', 'count/day', 1], ['returned', 'Came back a day', 'count/day', -1],
  ['referred_on', 'Referred on a day', 'count/day', 0], ['service_missing', 'Turned away a day', 'count/day', -1], ['walked_out', 'Walked out a day', 'count/day', -1], ['misdiagnoses_found', 'Misdiagnoses a day', 'count/day', -1],
  ['Deaths'], ['deaths', 'Deaths in hospital', 'count', -1], ['deaths_untreated', 'Deaths untreated', 'count', -1],
  ['Waits'], ['wait_total_avg', 'Total wait', 'minutes', -1], ['wait_reception_avg', 'Wait at reception', 'minutes', -1], ['wait_gp_avg', 'Wait for the GP', 'minutes', -1], ['wait_review_avg', 'Wait for a ward review', 'minutes', -1],
  ['wait_test_avg', 'Wait for tests', 'minutes', -1], ['wait_treatment_avg', 'Wait for treatment', 'minutes', -1], ['time_in_hospital_avg', 'Time in hospital', 'minutes', 0],
  ['Opinion'], ['satisfaction_avg', 'Satisfaction, of 100', 'score', 1], ['reputation', 'Reputation, stars', 'stars', 1], ['complaints', 'Complaints a day', 'count/day', -1],
  ['Money'], ['money_in', 'Money in a day', 'money/day', 1], ['money_out', 'Money out a day', 'money/day', 0], ['funds', 'Funds at the end', 'money', 1],
  ['Staff'], ['staff_on_duty', 'Staff on duty', 'people', 0], ['beds_in_use', 'Beds in use', 'people', 0], ['shifts: wage bill a day', 'Wage bill a day', 'money/day', 0],
  ['shifts: missed breaks a day', 'Missed breaks a day', 'count/day', -1], ['shifts: sickness nobody covered a day', 'Sickness not covered a day', 'count/day', -1],
  ['shifts: jobs forgotten at handover a day', 'Jobs forgotten a day', 'count/day', -1]].filter(r => !r[1] || D.values[r[0]]);
// The smallest change that counts, by kind (soak_compare.py's FLOORS).
const FLOOR = {'count/day': 1, count: 2, minutes: 3, 'money/day': 250, money: 500, stars: .2, score: 3, people: 2};

// The graph's measures: plain names where the figure's own id reads badly.
const NAMES = {
  arrived: 'Arrivals', service_missing: 'Turned away (no service)', left_waiting_list: 'Left the waiting list', joined_list: 'Joined the waiting list', returned: 'Came back',
  deaths_within_30_days: 'Deaths within 30 days', time_in_hospital_avg: 'Time in hospital', wait_total_avg: 'Total wait', wait_reception_avg: 'Wait at reception',
  wait_gp_avg: 'Wait for the GP', wait_review_avg: 'Wait for a ward review', wait_test_avg: 'Wait for tests', wait_treatment_avg: 'Wait for treatment', wait_longest: 'Longest wait', checkin_avg: 'Check-in time',
  patients_in: 'Patients in the hospital', satisfaction_avg: 'Satisfaction (0 to 100)', reputation: 'Reputation (stars)',
  unneeded_antibiotics_flu_like_illness: 'Unneeded antibiotics, flu-like illness', unneeded_antibiotics_viral_sore_throat: 'Unneeded antibiotics, viral sore throat',
  ward_discharged_by_midday: 'Ward patients home by midday (%)', ward_decision_to_door: 'Going home: decision to door', ward_summary_in_time: 'Discharge summaries on time (%)',
  ward_post_take_in_time: 'First ward reviews on time (%)', chppd: 'Care hours per patient day', chppd_registered: 'Nurse hours per patient day', red_flag_ward_shifts: 'Ward shifts with a red flag',
  sent_home_unsafe: 'Sent home unsafely'};
const nameOf = id => NAMES[id] || id.replace(/^money_(in|out)_/, 'Money $1: ').replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
const GROUPS = ['Patients', 'Deaths', 'Waits and times', 'Opinion', 'Money', 'Staff and wards'];
function groupOf(id) {
  if (/^(deaths|bodies)/.test(id)) return 'Deaths';
  if (D.units[id] === 'Money' || /debt|below_zero/.test(id)) return 'Money';
  if (D.units[id] === 'Minutes') return 'Waits and times';
  if (/^(satisf|reput|compl)/.test(id)) return 'Opinion';
  return /^(staff|unstaffed|ward|red_flag|chppd)/.test(id) ? 'Staff and wards' : 'Patients';
}

/* ---------------- what is picked ---------------- */
const RECENT = 8, TABLE = 6, LINES = 6;
const S = {base: 'prev', seed: 'mean', open: new Set(), g: D.daily.wait_gp_avg ? 'wait_gp_avg' : Object.keys(D.daily)[0],
  on: new Set(D.versions.map((_, i) => i).slice(-TABLE)), lines: new Map()};
// A version keeps its colour while it is on the graph: the first one free when it is added.
const addLine = i => { const used = new Set(S.lines.values()); for (let c = 1; c <= LINES; c++) if (!used.has(c)) { S.lines.set(i, c); return; } };
for (let i = Math.max(0, N - 2); i < N; i++) addLine(i);

const mean = pair => pair.some(v => v == null) ? null : pair.reduce((a, b) => a + b, 0) / pair.length;
const pickSeed = pair => S.seed === 'mean' ? mean(pair) : pair[S.seed];
const val = (r, i) => { const v = pickSeed(D.values[r[0]][i]); return v == null ? null : r[2] === 'count' ? v * D.days : v; };
const hours = v => { const m = Math.round(v); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + m % 60 + ' m'; };
const money = v => (v < 0 ? '−' : '') + '£' + Math.round(Math.abs(v)).toLocaleString('en-GB');
const fmt = (v, k) => v == null ? '–' : k === 'minutes' ? hours(v) : k.startsWith('money') ? money(v) : k === 'count' ? String(+v.toFixed(1)) : v.toFixed(k === 'stars' ? 2 : 1);
const shown = () => [...S.on].sort((a, b) => a - b);
const baseOf = i => { if (S.base !== 'prev') return +S.base === i ? null : +S.base; const s = shown(), p = s.indexOf(i); return p > 0 ? s[p - 1] : null; };
// The arrow says better or worse; the sign says which way the number went.
function change(r, i) {
  const b = baseOf(i);
  if (b === null) return null;
  const o = val(r, b), n = val(r, i);
  if (o == null || n == null) return null;
  const d = n - o, moved = Math.abs(d) > Math.max(FLOOR[r[2]], .15 * Math.max(Math.abs(o), Math.abs(n)));
  const verdict = moved && r[3] ? (d * r[3] > 0 ? 'better' : 'worse') : '', p = o ? Math.round(d / Math.abs(o) * 100) : null;
  const size = p === null ? 'up from 0' : (d > 0 ? '+' : '−') + Math.abs(p) + '%';
  return {verdict, size: o ? Math.abs(d / o) : 1, text: d === 0 || p === 0 ? 'same' : (verdict ? (verdict === 'better' ? '▲ ' : '▼ ') + verdict + ' ' : '') + size};
}
const date = s => new Date(s + 'T12:00').toLocaleDateString('en-GB', {day: 'numeric', month: 'short'});

/* ---------------- the graph ---------------- */
const seriesOf = i => { const pair = D.daily[S.g][i].map(l => l || []); return S.seed !== 'mean' ? pair[S.seed] : pair[0].map((_, k) => mean(pair.map(l => l[k]))); };
const gfmt = (v, u) => u === 'Minutes' ? hours(v) : u === 'Money' ? money(v) : String(+v.toFixed(u === 'Stars' ? 2 : 1));
function graph(hover = null) {
  const f = $('fig'), W = f.clientWidth, H = f.clientHeight, u = D.units[S.g];
  const L = [...S.lines].sort((a, b) => a[0] - b[0]).map(([i, c]) => ({i, c, v: seriesOf(i)})), n = Math.max(2, ...L.map(l => l.v.length));
  const all = L.flatMap(l => l.v).filter(v => v != null), lo = Math.min(0, ...all), hi = Math.max(...all, lo + 1);
  let step = 10 ** Math.floor(Math.log10((hi - lo) / 4)); step *= [1, 2, 5, 10].find(k => (hi - lo) / (step * k) <= 5);
  if (u === 'Minutes' && hi > 120) step = [60, 120, 240, 480, 720, 1440, 2880, 4320, 7200, 14400].find(k => hi / k <= 5) || 28800;
  const bot = Math.floor(lo / step) * step, top = Math.ceil(hi / step) * step, x0 = 66, x1 = W - 70;
  const x = k => x0 + k * (x1 - x0) / (n - 1), y = v => 12 + (top - v) / (top - bot) * (H - 58);
  let g = '';
  for (let v = bot; v <= top + step / 2; v += step) g += `<line x1="${x0}" x2="${x1}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${x0 - 8}" y="${y(v) + 4}" text-anchor="end">${u === 'Minutes' && step >= 60 ? v / 60 + ' h' : gfmt(v, u)}</text>`;
  for (let k = 0; k < n; k++) g += `<text x="${x(k)}" y="${H - 26}" text-anchor="middle">${k}</text>`;
  g += `<text x="${(x0 + x1) / 2}" y="${H - 5}" text-anchor="middle">Day</text>`;
  if (hover != null) g += `<line x1="${x(hover)}" x2="${x(hover)}" y1="12" y2="${y(bot)}" stroke="var(--ink2)" stroke-dasharray="3 3"/>`;
  for (const l of L) {
    let d = '', pen = false;
    l.v.forEach((v, k) => { if (v == null) pen = false; else { d += (pen ? 'L' : 'M') + x(k).toFixed(1) + ' ' + y(v).toFixed(1); pen = true; } });
    g += `<path d="${d}" fill="none" stroke="var(--s${l.c})" stroke-width="2.5" stroke-linejoin="round"/>`;
    if (hover != null && l.v[hover] != null) g += `<circle cx="${x(hover)}" cy="${y(l.v[hover])}" r="5" fill="var(--s${l.c})" stroke="var(--panel)" stroke-width="2"/>`;
  }
  // Each line's version at its end, moved apart where they would overlap.
  const ends = L.map(l => { let k = l.v.length - 1; while (k >= 0 && l.v[k] == null) k--; return k < 0 ? null : {i: l.i, y: y(l.v[k]) + 4}; }).filter(Boolean).sort((a, b) => a.y - b.y);
  ends.forEach((e, k) => { if (k) e.y = Math.max(e.y, ends[k - 1].y + 16); });
  for (let k = ends.length - 1, max = y(bot) + 4; k >= 0; k--, max -= 16) ends[k].y = Math.min(ends[k].y, max);
  for (const e of ends) g += `<text class="end" x="${x1 + 8}" y="${e.y}">${esc(D.versions[e.i].v)}</text>`;
  const side = hover != null && (x(hover) > W / 2 ? 'right:' + (W - x(hover) + 12) : 'left:' + (x(hover) + 12));
  const tip = hover == null ? '' : `<div class="tip" style="${side}px"><strong>Day ${hover}</strong>${L.map(l => `<div><span class="sw" style="background:var(--s${l.c})"></span>${esc(D.versions[l.i].v)}<b>${l.v[hover] == null ? 'none' : gfmt(l.v[hover], u)}</b></div>`).join('')}</div>`;
  f.innerHTML = `<svg role="img" aria-label="${esc(nameOf(S.g))} day by day for ${L.map(l => esc(D.versions[l.i].v)).join(', ')}">${g}</svg>${tip}`;
  f.dataset.n = n;
}

/* ---------------- the controls and the table ---------------- */
// Recent versions and any picked one as buttons; the rest in an "Older versions" list, so the row stays short.
function versionButtons(key, picked, swatch) {
  const list = D.versions.map((_, i) => i).filter(i => i >= N - RECENT || picked.has(i)), rest = D.versions.map((_, i) => i).filter(i => !list.includes(i)), full = swatch && S.lines.size >= LINES;
  return list.map(i => `<button type="button" data-${key}="${i}" aria-pressed="${picked.has(i)}"${full && !picked.has(i) ? ' disabled' : ''}>${swatch ? `<span class="sw" style="background:var(--s${S.lines.get(i) || 1})"></span>` : ''}${esc(D.versions[i].v)}</button>`).join('')
    + (rest.length ? `<select data-older="${key}" aria-label="Add an older version"${full ? ' disabled' : ''}><option value="">Older versions</option>${rest.reverse().map(i => `<option value="${i}">${esc(D.versions[i].v)}</option>`).join('')}</select>` : '');
}
function spark(r, i) {
  const all = shown().flatMap(j => D.daily[r[0]][j].flat()).filter(v => v != null), hi = Math.max(...all, 1), lo = Math.min(0, ...all), W = 130, H = 76, y = v => H - 6 - (v - lo) / (hi - lo) * (H - 14);
  const line = (a, c) => { let d = '', pen = false; (a || []).forEach((v, k) => { if (v == null) pen = false; else { d += (pen ? 'L' : 'M') + (4 + k * (W - 8) / (a.length - 1)).toFixed(1) + ' ' + y(v).toFixed(1); pen = true; } });
    return `<path d="${d}" fill="none" stroke="var(--s${c})" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`; };
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(r[1])} day by day, ${esc(D.versions[i].v)}"><line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" stroke="var(--line)"/>${D.daily[r[0]][i].map((a, k) => line(a, k + 1)).join('')}</svg>`;
}
function controls() {
  $('measure').value = S.g;
  $('gv').innerHTML = versionButtons('line', S.lines, true);
  $('vers').innerHTML = versionButtons('col', S.on, false);
  $('seed').innerHTML = [['mean', 'Both seeds'], ...D.seeds.map((s, k) => [k, 'Seed ' + s])].map(([k, name]) => `<button type="button" data-seed="${k}" aria-pressed="${S.seed === k}">${name}</button>`).join('');
  $('base').innerHTML = '<option value="prev">The version before</option>' + shown().reverse().map(i => `<option value="${i}">${esc(D.versions[i].v)}</option>`).join('');
  $('base').value = S.base;
}
function table() {
  const s = shown(), last = s[s.length - 1], b = baseOf(last), latest = i => i === last ? ' class="latest"' : '';
  const moved = ROWS.filter(r => r[1]).map(r => ({r, c: change(r, last)})).filter(m => m.c && m.c.verdict).sort((a, z) => z.c.size - a.c.size);
  $('moved').innerHTML = b === null ? '' : ['better', 'worse'].map(w => {
    const l = moved.filter(m => m.c.verdict === w);
    return `<section><h2>${esc(D.versions[last].v)} is ${w} than ${esc(D.versions[b].v)} on ${l.length} figure${l.length === 1 ? '' : 's'}${l.length > 4 ? ', biggest four' : ''}</h2><ul>${l.slice(0, 4).map(m => `<li><span>${m.r[1]}</span><b>${fmt(val(m.r, b), m.r[2])} → ${fmt(val(m.r, last), m.r[2])}</b></li>`).join('')}</ul></section>`;
  }).join('');
  let h = `<colgroup><col class="n">${s.map(() => '<col class="v">').join('')}</colgroup><thead><tr><th scope="col">Version</th>${s.map((i, p) => {
    const v = D.versions[i], q = p ? D.versions[s[p - 1]] : v, part = (k, name) => `<small><span class="${v[k] !== q[k] ? 'new' : ''}">${+v[k]} ${name}</span></small>`;
    return `<th scope="col"${latest(i)}>${esc(v.v)}<small>${date(v.date)}</small>${part('staff', 'staff')}${part('beds', 'beds')}</th>`;
  }).join('')}</tr></thead><tbody>`;
  for (const r of ROWS) {
    if (!r[1]) { h += `<tr class="grp"><th scope="rowgroup">${r[0]}</th><th colspan="${s.length}"></th></tr>`; continue; }
    const daily = D.daily[r[0]], open = daily && S.open.has(r[0]);
    h += `<tr><th scope="row">${daily ? `<button type="button" data-row="${r[0]}" aria-expanded="${open}">${r[1]}</button>` : r[1]}</th>${s.map(i => {
      const c = change(r, i);
      return `<td${latest(i)}><b>${fmt(val(r, i), r[2])}</b>${c ? `<small class="${c.verdict === 'better' ? 'g' : c.verdict ? 'b' : ''}">${c.text}</small>` : ''}</td>`;
    }).join('')}</tr>`;
    if (open) h += `<tr class="day"><th>Day by day, same scale${D.seeds.map(x => `<span class="k"><i></i>Seed ${x}</span>`).join('')}<button type="button" class="show" data-graph="${r[0]}">Show on the graph</button></th>${s.map(i => `<td>${spark(r, i)}</td>`).join('')}</tr>`;
  }
  const at = $('box').scrollLeft;
  $('t').innerHTML = h + '</tbody>';
  $('t').style.minWidth = (innerWidth <= 600 ? 128 + 122 * s.length : 215 + 146 * s.length) + 'px';
  $('box').scrollLeft = at;
}
const draw = () => { controls(); graph(); table(); };
function toggleColumn(i) { if (S.on.has(i)) { if (S.on.size < 2) return; S.on.delete(i); if (S.base === String(i)) S.base = 'prev'; } else S.on.add(i); }
function toggleLine(i) { if (S.lines.has(i)) { if (S.lines.size > 1) S.lines.delete(i); } else if (S.lines.size < LINES) addLine(i); }

document.addEventListener('click', e => {
  const b = e.target.closest('button'), d = b && b.dataset;
  if (!d) return;
  let back;  // the button to give the focus back to once it has been drawn again
  if (d.line) { toggleLine(+d.line); back = `[data-line="${d.line}"]`; }
  else if (d.col) { toggleColumn(+d.col); back = `[data-col="${d.col}"]`; }
  else if (d.seed) { S.seed = d.seed === 'mean' ? 'mean' : +d.seed; back = `[data-seed="${d.seed}"]`; }
  else if (d.row) { if (!S.open.delete(d.row)) S.open.add(d.row); back = `[data-row="${d.row}"]`; }
  else if (d.graph) { S.g = d.graph; $('graph').scrollIntoView({block: 'start'}); back = '#measure'; }
  else return;
  draw();
  const again = document.querySelector(back);
  if (again) again.focus({preventScroll: true});
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'measure') S.g = t.value;
  else if (t.id === 'base') S.base = t.value;
  else if (t.dataset.older && t.value) (t.dataset.older === 'line' ? toggleLine : toggleColumn)(+t.value);
  else return;
  draw();
});
let at = null;
$('fig').addEventListener('pointermove', e => {
  const f = $('fig'), b = f.getBoundingClientRect(), n = +f.dataset.n, k = Math.max(0, Math.min(n - 1, Math.round((e.clientX - b.left - 66) / ((b.width - 136) / (n - 1)))));
  if (k !== at) { at = k; graph(k); }
});
$('fig').addEventListener('pointerleave', () => { at = null; graph(); });

$('measure').innerHTML = GROUPS.map(g => `<optgroup label="${g}">${Object.keys(D.daily).filter(id => groupOf(id) === g).map(id => `<option value="${esc(id)}">${esc(nameOf(id))}</option>`).join('')}</optgroup>`).join('');
$('intro').textContent = D.intro;
$('foot').textContent = `Updated ${D.exported}. Each soak is ${D.days} days on seeds ${D.seeds.join(' and ')}.`;
$('wait').remove();
$('main').hidden = false;
draw();
$('box').scrollLeft = 1e5;
new ResizeObserver(() => graph()).observe($('fig'));
})();
