(() => {
'use strict';

const I = window.I18N;
const SUG = window.SUGGEST;
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};

const S = {
  token: store.get('dm_token'),
  user: null,
  lang: store.get('dm_lang') || ((navigator.language || '').toLowerCase().startsWith('kn') ? 'kn' : 'en'),
  ready: false,
  authMode: 'login',
  tab: 'home',
  plots: [],
  overview: null,
  today: localToday(),
  plotId: null, plotTab: 'spray', plotTasks: [], editPlot: false, confirmDelPlot: false,
  moveId: null, delId: null,
  weather: { state: 'idle' },
  skipLoc: store.get('dm_skiploc') === '1',
  places: [], placeMsg: '',
  modalOff: false, modalMove: false,
  count: 3,
  hist: null, hf: { plot: '', kind: '', status: '' },
  ai: { mode: 'product', lang: null, busy: false, answer: '', error: '', history: [] },
  draft: {}, photo: null, photoUrl: '',
};

function localToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const t = (k, v) => {
  let s = (I[S.lang] && I[S.lang][k]) ?? I.en[k] ?? k;
  if (v) for (const [a, b] of Object.entries(v)) s = s.split(`{${a}}`).join(b);
  return s;
};
const locale = () => (S.lang === 'kn' ? 'kn-IN' : 'en-IN');
const parseD = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const fmtDate = (s) => parseD(s).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });
const dayName = (s) => parseD(s).toLocaleDateString(locale(), { weekday: 'short' });
const dayDiff = (a, b) => Math.round((Date.UTC(...a.split('-').map((x, i) => (i === 1 ? x - 1 : +x))) - Date.UTC(...b.split('-').map((x, i) => (i === 1 ? x - 1 : +x)))) / 864e5);

/* ---------- icons ---------- */
const P = {
  home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>',
  plots: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  ai: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>',
  history: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  settings: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  spray: '<path d="M12 3c3 4 5 6.5 5 9.5a5 5 0 0 1-10 0C7 9.5 9 7 12 3z"/>',
  fert: '<path d="M5 19c0-8 5-13 14-14 0 9-5 14-13 14"/><path d="M5 19c3-5 6-8 10-10"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  clear: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>',
  cloud: '<path d="M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9.5a4.2 4.2 0 0 1-.5 8.5z"/>',
  rain: '<path d="M7 15a4 4 0 0 1-.5-8A6 6 0 0 1 18 6.5a4.2 4.2 0 0 1-.5 8.5"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/>',
  storm: '<path d="M7 15a4 4 0 0 1-.5-8A6 6 0 0 1 18 6.5a4.2 4.2 0 0 1-.5 8.5"/><path d="M12 13l-2 4h3l-1 4"/>',
  fog: '<path d="M4 9h16M6 13h12M4 17h16"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 9"/>',
};
const icon = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true">${P[n] || ''}</svg>`;

/* ---------- vineyard scene (drawn in code, follows light/dark theme) ---------- */
function bunch(x, y, s) {
  let c = '';
  [3, 4, 3, 2, 1].forEach((n, r) => {
    for (let i = 0; i < n; i++) {
      const cx = (i - (n - 1) / 2) * 9.5, cy = r * 8.5;
      c += `<circle class="gp" cx="${cx}" cy="${cy}" r="5.4"/><circle class="gp-hi" cx="${cx - 1.6}" cy="${cy - 1.8}" r="1.7"/>`;
    }
  });
  return `<g transform="translate(${x} ${y}) scale(${s})">${c}</g>`;
}
function scene(id, mini) {
  const layers = mini
    ? [{ y: 150, s: 0.55, gap: 70 }]
    : [{ y: 236, s: 0.5, gap: 64 }, { y: 282, s: 0.85, gap: 100 }, { y: 336, s: 1.25, gap: 150 }];
  let rows = '';
  layers.forEach((L, li) => {
    rows += `<line class="wire" x1="0" x2="800" y1="${L.y - 4 * L.s}" y2="${L.y - 4 * L.s}"/>`;
    for (let x = -L.gap + (li * 23) % L.gap; x < 840; x += L.gap) {
      rows += `<line class="post" x1="${x}" x2="${x}" y1="${L.y - 20 * L.s}" y2="${L.y + 30 * L.s}"/>`;
    }
    for (let x = -L.gap / 2, k = 0; x < 860; x += L.gap / 2, k++) {
      rows += `<ellipse class="${k % 2 ? 'row-leaf' : 'row-leaf-2'}" cx="${x}" cy="${L.y}" rx="${L.gap * 0.42}" ry="${22 * L.s + 6}"/>`;
      if (!mini && k % 2) rows += bunch(x + L.gap * 0.1, L.y + 14 * L.s, L.s * 0.95);
    }
  });
  return `<svg class="bg" viewBox="0 0 800 ${mini ? 190 : 360}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <defs><linearGradient id="sky${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="sky-a"/><stop offset=".75" class="sky-b"/></linearGradient></defs>
  <rect width="800" height="${mini ? 190 : 360}" fill="url(#sky${id})"/>
  <circle class="sun" cx="${mini ? 640 : 610}" cy="${mini ? 70 : 118}" r="${mini ? 20 : 36}"/>
  <path class="hill-1" d="M0 ${mini ? 100 : 196} C120 ${mini ? 70 : 146} 240 ${mini ? 96 : 176} 360 ${mini ? 100 : 184} S620 ${mini ? 66 : 136} 800 ${mini ? 96 : 176} V400 H0Z"/>
  <path class="hill-2" d="M0 ${mini ? 124 : 220} C160 ${mini ? 100 : 190} 300 ${mini ? 124 : 220} 460 ${mini ? 116 : 210} S700 ${mini ? 100 : 190} 800 ${mini ? 118 : 210} V400 H0Z"/>
  ${rows}</svg>`;
}

/* ---------- small helpers ---------- */
function toast(msg, bad) {
  const box = $('#toast');
  const d = document.createElement('div');
  if (bad) d.className = 'bad';
  d.textContent = msg;
  box.appendChild(d);
  setTimeout(() => d.remove(), 3200);
}
async function api(path, opts = {}) {
  const headers = {};
  if (S.token) headers.Authorization = 'Bearer ' + S.token;
  let body;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(opts.body); }
  let res;
  try { res = await fetch('/api' + path, { method: opts.method || 'GET', headers, body }); }
  catch { throw new Error(t('errOffline')); }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && S.token && !opts.anon) { logout(); throw new Error(data.error || t('errGeneric')); }
  if (!res.ok) throw new Error(data.error || t('errGeneric'));
  return data;
}
async function guard(btn, fn) {
  if (btn) btn.disabled = true;
  try { await fn(); } catch (e) { toast(e.message || t('errGeneric'), true); }
  finally { if (btn && btn.isConnected) btn.disabled = false; }
}
const kindWord = (k) => (k === 'spray' ? t('sprayOne') : t('fertOne'));
const WXKEY = { rain: 'adviceRain', rainSoon: 'adviceRainSoon', humid: 'adviceHumid', wind: 'adviceWind', hot: 'adviceHot', good: 'adviceGood' };

function mdHtml(src) {
  const inl = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  let out = '', list = null;
  const close = () => { if (list) { out += `</${list}>`; list = null; } };
  for (const raw of String(src).split(/\r?\n/)) {
    const l = raw.trim();
    if (!l) { close(); continue; }
    let m;
    if ((m = l.match(/^#{1,4}\s+(.*)/))) { close(); out += `<h4>${inl(m[1])}</h4>`; }
    else if ((m = l.match(/^\*\*([^*]+)\*\*:?$/))) { close(); out += `<h4>${esc(m[1])}</h4>`; }
    else if ((m = l.match(/^[-*•]\s+(.*)/))) { if (list !== 'ul') { close(); out += '<ul>'; list = 'ul'; } out += `<li>${inl(m[1])}</li>`; }
    else if ((m = l.match(/^\d+[.)]\s+(.*)/))) { if (list !== 'ol') { close(); out += '<ol>'; list = 'ol'; } out += `<li>${inl(m[1])}</li>`; }
    else { close(); out += `<p>${inl(l)}</p>`; }
  }
  close();
  return out;
}

async function shrink(file, max = 1600) {
  try {
    const bmp = await createImageBitmap(file);
    const r = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * r); c.height = Math.round(bmp.height * r);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.85));
    return blob || file;
  } catch { return file; }
}

/* ---------- data loading ---------- */
async function loadAll() {
  const [p, o] = await Promise.all([api('/plots'), api('/tasks/overview')]);
  S.plots = p.plots; S.overview = o; S.today = o.today;
}
async function loadPlotTasks() {
  if (!S.plotId) return;
  S.plotTasks = (await api('/tasks?plot=' + encodeURIComponent(S.plotId))).tasks;
}
async function loadHistory() {
  const q = new URLSearchParams();
  if (S.hf.plot) q.set('plot', S.hf.plot);
  if (S.hf.kind) q.set('kind', S.hf.kind);
  if (S.hf.status) q.set('status', S.hf.status);
  S.hist = await api('/history?' + q.toString());
}
async function loadAiHistory() { S.ai.history = (await api('/ai/history')).items; }
async function loadWeather() {
  if (!S.user || !S.user.location) return;
  S.weather = { state: 'loading' }; paintWeather();
  try { S.weather = { state: 'ok', data: await api('/weather') }; }
  catch (e) { S.weather = { state: 'fail', msg: e.message }; }
  paintWeather();
  if (S.tab === 'home' && S.weather.state === 'ok') render(); // rain warnings on today's sprays
}
async function refresh() {
  await loadAll();
  if (S.plotId) await loadPlotTasks();
  if (S.tab === 'history') await loadHistory();
}

/* ---------- views ---------- */
function langToggle() {
  return `<div class="lang" role="group" aria-label="${esc(t('language'))}">
    <button type="button" data-act="lang" data-v="en" aria-pressed="${S.lang === 'en'}">English</button>
    <button type="button" data-act="lang" data-v="kn" aria-pressed="${S.lang === 'kn'}">ಕನ್ನಡ</button></div>`;
}

function authView() {
  const reg = S.authMode === 'register';
  return `<main class="stage">${scene('A')}
  <div class="panel-wrap">
    <div class="topline">${langToggle()}</div>
    <div class="brand"><h1>${esc(t('appName'))}</h1><p>${esc(t('tagline'))}</p></div>
    <form class="panel" data-form="auth" novalidate>
      <h2>${esc(reg ? t('register') : t('login'))}</h2>
      ${reg ? `<div class="field"><label for="fName">${esc(t('name'))}</label><input class="input" id="fName" name="name" autocomplete="name" maxlength="60" required></div>` : ''}
      <div class="field"><label for="fId">${esc(t('identifier'))}</label><input class="input" id="fId" name="identifier" autocomplete="username" inputmode="email" maxlength="120" required></div>
      <div class="field"><label for="fPw">${esc(t('password'))}</label><input class="input" id="fPw" name="password" type="password" autocomplete="${reg ? 'new-password' : 'current-password'}" maxlength="100" required>
        ${reg ? `<span class="hint">${esc(t('passwordHint'))}</span>` : ''}</div>
      <div id="authErr" class="err" hidden></div>
      <button class="btn block" type="submit">${esc(reg ? t('createAccount') : t('login'))}</button>
      <button class="linkbtn" type="button" data-act="authmode">${esc(reg ? t('toLogin') : t('toRegister'))}</button>
    </form>
  </div></main>`;
}

function plotChips(n) {
  const shown = Math.min(n, 12);
  let h = '';
  for (let i = 1; i <= shown; i++) h += `<span class="chip soft">Plot ${i}</span>`;
  if (n > shown) h += `<span class="chip">+${n - shown}</span>`;
  return h;
}
function plotsSetupView() {
  return `<main class="stage">${scene('B')}
  <div class="panel-wrap">
    <div class="topline">${langToggle()}</div>
    <form class="panel" data-form="plotsetup">
      <h1>${esc(t('plotsTitle'))}</h1>
      <p class="muted">${esc(t('plotsHelp'))}</p>
      <div class="stepper">
        <button class="btn alt" type="button" data-act="step" data-v="-1" aria-label="−">−</button>
        <input class="num" id="plotCount" type="number" min="1" max="50" value="${S.count}" inputmode="numeric" aria-label="${esc(t('plotsTitle'))}">
        <button class="btn alt" type="button" data-act="step" data-v="1" aria-label="+">+</button>
      </div>
      <div><p class="hint">${esc(t('plotsWillCreate'))}</p><div class="chips" id="plotPreview">${plotChips(S.count)}</div></div>
      <button class="btn block" type="submit">${esc(t('plotsContinue'))}</button>
      <button class="linkbtn" type="button" data-act="logout">${esc(t('logout'))}</button>
    </form>
  </div></main>`;
}

function locPicker() {
  return `<div class="kv">
    <button class="btn alt block" type="button" data-act="geo">${icon('clear').replace('<svg', '<svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8"')} ${esc(t('useMyLocation'))}</button>
    <form class="row" data-form="place" style="flex-wrap:nowrap">
      <input class="input grow" id="placeQ" name="q" placeholder="${esc(t('searchPlace'))}" aria-label="${esc(t('searchPlace'))}" maxlength="80" autocomplete="off">
      <button class="btn" type="submit">${esc(t('search'))}</button>
    </form>
    <div class="results" id="placeResults">${placeResultsHtml()}</div></div>`;
}
function placeResultsHtml() {
  if (S.placeMsg) return `<p class="hint">${esc(S.placeMsg)}</p>`;
  return S.places.map((p, i) => `<button type="button" data-act="pickplace" data-i="${i}">${esc(p.name)}</button>`).join('');
}
function locSetupView() {
  return `<main class="stage">${scene('C')}
  <div class="panel-wrap">
    <div class="topline">${langToggle()}</div>
    <div class="panel"><h1>${esc(t('locTitle'))}</h1><p class="muted">${esc(t('locHelp'))}</p>
      ${locPicker()}
      <button class="linkbtn" type="button" data-act="skiploc">${esc(t('skip'))}</button></div>
  </div></main>`;
}

function chipFor(tk) {
  if (tk.status === 'done') return `<span class="chip good">${esc(t('statusDone'))}</span>`;
  if (tk.status === 'skipped') return `<span class="chip bad">${esc(t('statusSkipped'))}</span>`;
  const d = dayDiff(tk.date, S.today);
  if (d < 0) return `<span class="chip bad">${esc(t('chipOverdue'))}</span>`;
  if (d === 0) return `<span class="chip today">${esc(t('chipToday'))}</span>`;
  if (d === 1) return `<span class="chip">${esc(t('chipTomorrow'))}</span>`;
  return `<span class="chip">${esc(t('chipIn', { n: d }))}</span>`;
}

function taskRow(tk, o = {}) {
  const open = tk.status === 'pending';
  const overdue = open && tk.date < S.today;
  const wx = S.weather.state === 'ok' ? S.weather.data.current.rainChance : 0;
  const rainWarn = o.rainWarn && open && tk.kind === 'spray' && tk.date === S.today && wx >= 60;
  let acts = '';
  if (open) {
    if (S.delId === tk.id) {
      acts = `<div class="acts"><button class="btn bad sm" data-act="delyes" data-id="${tk.id}">${esc(t('confirmDelete'))}</button><button class="btn alt sm" data-act="delno">${esc(t('cancel'))}</button></div>`;
    } else if (S.moveId === tk.id) {
      acts = `<form data-form="move" data-id="${tk.id}"><input class="input" type="date" name="date" value="${tk.date}" required aria-label="${esc(t('date'))}"><button class="btn sm" type="submit">${esc(t('save'))}</button><button class="btn alt sm" type="button" data-act="cancelmove">${esc(t('cancel'))}</button></form>`;
    } else {
      acts = `<div class="acts">
        <button class="btn good sm" data-act="result" data-v="done" data-id="${tk.id}">${esc(overdue ? t('yesDone') : t('markDone'))}</button>
        <button class="btn alt sm" data-act="result" data-v="skipped" data-id="${tk.id}">${esc(overdue ? t('noSkipped') : t('skipBtn'))}</button>
        <button class="btn alt sm" data-act="move" data-id="${tk.id}">${esc(t('move'))}</button>
        <button class="btn alt sm" data-act="del" data-id="${tk.id}">${esc(t('delete'))}</button></div>`;
    }
  }
  return `<li class="task ${tk.kind}${o.attn ? ' attn' : ''}">
    <span class="ico">${icon(tk.kind)}</span>
    <div class="tmain"><b>${esc(tk.name)}</b>
      <small>${o.noPlot ? '' : esc(tk.plotName) + ' · '}${esc(fmtDate(tk.date))}${tk.note ? ' · ' + esc(tk.note) : ''}</small>
      ${rainWarn ? `<small style="color:var(--warn)">${esc(t('rainWarn'))}</small>` : ''}</div>
    ${chipFor(tk)}${acts}</li>`;
}

function weatherHtml() {
  const w = S.weather;
  if (!S.user.location) {
    return `<div class="kv"><h3>${esc(t('weather'))}</h3><p class="muted">${esc(t('addLocation'))}</p>
      <div><button class="btn sm" data-act="tab" data-v="settings">${esc(t('changeLocation'))}</button></div></div>`;
  }
  if (w.state === 'loading' || w.state === 'idle') return `<p><span class="spin"></span>${esc(t('weatherLoading'))}</p>`;
  if (w.state === 'fail') {
    return `<div class="kv"><h3>${esc(t('weather'))}</h3><p class="muted">${esc(t('weatherFail'))}</p>
      <div><button class="btn sm" data-act="retryweather">${esc(t('retry'))}</button></div></div>`;
  }
  const d = w.data, c = d.current;
  const bad = d.advice.some((a) => a !== 'good');
  return `<div class="row" style="justify-content:space-between"><h3>${esc(d.place)}</h3>
      <button class="linkbtn small" data-act="tab" data-v="settings">${esc(t('changeLocation'))}</button></div>
    <div class="wx-now" style="margin-top:8px"><div class="wx-ico">${icon(c.kind)}</div>
      <div><div class="wx-temp">${c.temp}°C <span class="small muted" style="font-family:var(--font-body);font-weight:500">${esc(t('wx_' + c.kind))}</span></div>
      <div class="wx-facts"><span>${esc(t('humidity'))} ${c.humidity}%</span><span>${esc(t('wind'))} ${c.wind} km/h</span>${c.rainChance != null ? `<span>${esc(t('rainChance'))} ${c.rainChance}%</span>` : ''}</div></div></div>
    <div class="wx-days">${d.days.map((x) => `<div class="wx-day"><b>${esc(dayName(x.date))}</b>${icon(x.kind)}<span>${x.max}° / ${x.min}°</span>${x.rainChance != null ? `<span class="muted">${x.rainChance}%</span>` : ''}</div>`).join('')}</div>
    <div class="advice${bad ? ' warn' : ''}">${d.advice.map((a) => `<span>${esc(t(WXKEY[a]))}</span>`).join('')}</div>`;
}
function paintWeather() { const el = $('#wxCard'); if (el) el.innerHTML = weatherHtml(); }

function hero(title, sub, back) {
  return `<header class="hero">${scene('H')}<div class="wrap">
    <div class="row">${back ? `<button class="back" style="color:#fff" data-act="${back}">${icon('back').replace('<svg', '<svg')} ${esc(t('back'))}</button>` : `<span></span>`}${langToggle()}</div>
    <h1>${esc(title)}</h1>${sub ? `<p class="when">${esc(sub)}</p>` : ''}</div></header>`;
}

function homeView() {
  const o = S.overview;
  const today = parseD(S.today).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });
  return `${hero(t('hello', { name: S.user.name }), today)}
  <div class="wrap page">
    <section class="card" id="wxCard">${weatherHtml()}</section>
    ${o.overdue.length ? `<section class="sec"><h2>${esc(t('needConfirm'))}</h2><p class="hint" style="margin-top:-6px">${esc(t('needConfirmHelp'))}</p>
      <ul class="list">${o.overdue.map((x) => taskRow(x, { attn: true })).join('')}</ul></section>` : ''}
    <section class="sec"><h2>${esc(t('dueToday'))}</h2>
      ${o.dueToday.length ? `<ul class="list">${o.dueToday.map((x) => taskRow(x, { rainWarn: true })).join('')}</ul>` : `<div class="empty">${esc(t('nothingToday'))}</div>`}</section>
    <section class="sec"><h2>${esc(t('upcoming'))}</h2>
      ${o.upcoming.length ? `<ul class="list">${o.upcoming.map((x) => taskRow(x)).join('')}</ul>` : `<div class="empty">${esc(t('nothingUpcoming'))}</div>`}</section>
    <section class="sec"><h2>${esc(t('yourPlots'))}</h2>${plotGrid()}</section>
  </div>`;
}

function plotGrid() {
  return `<div class="plots">${S.plots.map((p, i) => {
    const c = (S.overview.counts && S.overview.counts[p.id]) || { spray: 0, fert: 0 };
    return `<button class="plotcard" data-act="openplot" data-id="${p.id}"><div class="art">${scene('P' + i, true)}</div>
      <div class="body"><h3>${esc(p.name)}</h3><div class="row">
      ${c.spray || c.fert ? `${c.spray ? `<span class="chip soft">${esc(t('pendingSpray', { n: c.spray }))}</span>` : ''}${c.fert ? `<span class="chip good">${esc(t('pendingFert', { n: c.fert }))}</span>` : ''}` : `<span class="chip">${esc(t('nothingPending'))}</span>`}
      </div></div></button>`;
  }).join('')}</div>`;
}

function plotsView() {
  return `${hero(t('navPlots'))}
  <div class="wrap page">
    <section class="sec">${plotGrid()}</section>
    <form class="card form" data-form="newplot"><h3>${esc(t('addPlot'))}</h3>
      <div class="field"><label for="npName">${esc(t('plotName'))}</label><input class="input" id="npName" name="name" maxlength="60" placeholder="Plot ${S.plots.length + 1}"></div>
      <button class="btn" type="submit">${esc(t('addPlot'))}</button></form>
  </div>`;
}

function plotDetailView() {
  const p = S.plots.find((x) => x.id === S.plotId);
  if (!p) { S.plotId = null; return plotsView(); }
  const kind = S.plotTab;
  const all = S.plotTasks.filter((x) => x.kind === kind);
  const planned = all.filter((x) => x.status === 'pending').sort((a, b) => a.date.localeCompare(b.date));
  const finished = all.filter((x) => x.status !== 'pending').sort((a, b) => b.date.localeCompare(a.date));
  return `${hero(p.name, '', 'backplots')}
  <div class="wrap page">
    <div class="seg" role="group">
      <button data-act="plottab" data-v="spray" aria-pressed="${kind === 'spray'}">${icon('spray')} ${esc(t('spray'))}</button>
      <button data-act="plottab" data-v="fert" aria-pressed="${kind === 'fert'}">${icon('fert')} ${esc(t('fert'))}</button></div>
    <form class="card form" data-form="addtask">
      <h3>${esc(kind === 'spray' ? t('addSpray') : t('addFert'))}</h3>
      ${kind === 'fert' ? `<p class="hint">${esc(t('fertHelp'))}</p>` : ''}
      <div class="field"><label for="tName">${esc(t('productName'))}</label>
        <input class="input" id="tName" name="name" list="dl-${kind}" required maxlength="80" autocomplete="off" placeholder="${esc(kind === 'spray' ? t('sprayPlaceholder') : t('fertPlaceholder'))}">
        <datalist id="dl-${kind}">${SUG[kind].map((n) => `<option value="${esc(n)}">`).join('')}</datalist></div>
      <div class="two"><div class="field"><label for="tDate">${esc(t('date'))}</label><input class="input" id="tDate" name="date" type="date" required value="${S.today}"></div>
        <div class="field"><label for="tNote">${esc(t('note'))}</label><input class="input" id="tNote" name="note" maxlength="300"></div></div>
      <button class="btn" type="submit">${esc(t('add'))}</button></form>
    <section class="sec"><h2>${esc(t('planned'))}</h2>
      ${planned.length ? `<ul class="list">${planned.map((x) => taskRow(x, { noPlot: true })).join('')}</ul>` : `<div class="empty">${esc(t('nothingYet'))}</div>`}</section>
    <section class="sec"><h2>${esc(t('completed'))}</h2>
      ${finished.length ? `<ul class="list">${finished.map((x) => taskRow(x, { noPlot: true })).join('')}</ul>` : `<div class="empty">${esc(t('nothingYet'))}</div>`}</section>
    <section class="card kv">
      ${S.editPlot ? `<form class="form" data-form="renameplot"><div class="field"><label for="rpName">${esc(t('plotName'))}</label><input class="input" id="rpName" name="name" value="${esc(p.name)}" maxlength="60" required></div>
        <div class="field"><label for="rpAcres">${esc(t('acres'))}</label><input class="input" id="rpAcres" name="acres" type="number" min="0" step="0.1" value="${p.acres ?? ''}"></div>
        <div class="row"><button class="btn sm" type="submit">${esc(t('save'))}</button><button class="btn alt sm" type="button" data-act="renameplot">${esc(t('cancel'))}</button></div></form>`
        : `<div class="row"><button class="btn alt sm" data-act="renameplot">${esc(t('rename'))}</button>
        ${S.confirmDelPlot ? `<span class="hint">${esc(t('deletePlotWarn'))}</span><button class="btn bad sm" data-act="delplotyes">${esc(t('confirmDelete'))}</button><button class="btn alt sm" data-act="delplot">${esc(t('cancel'))}</button>`
          : `<button class="btn alt sm" data-act="delplot">${esc(t('deletePlot'))}</button>`}</div>`}
    </section>
  </div>`;
}

function aiView() {
  const a = S.ai;
  const lang = a.lang || S.lang;
  const prod = a.mode === 'product';
  const photoBox = `<div class="photo">
    <input type="file" accept="image/*" capture="environment" id="camIn" hidden>
    <input type="file" accept="image/*" id="galIn" hidden>
    ${S.photoUrl ? `<img src="${S.photoUrl}" alt=""><div class="row"><button class="btn alt sm" type="button" data-act="rmphoto">${esc(t('removePhoto'))}</button></div>`
      : `<div class="row"><button class="btn alt sm" type="button" data-act="pick" data-v="camIn">${icon('camera').replace('<svg', '<svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8"')} ${esc(t('takePhoto'))}</button>
      <button class="btn alt sm" type="button" data-act="pick" data-v="galIn">${icon('image').replace('<svg', '<svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8"')} ${esc(t('choosePhoto'))}</button></div>`}</div>`;
  const past = a.history.length
    ? a.history.map((h) => `<div class="it"><div class="row"><span class="chip ${h.mode === 'product' ? 'soft' : 'good'}">${esc(h.mode === 'product' ? t('aiProduct') : t('aiDisease'))}</span>
        <span class="small muted">${esc(new Date(h.at).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }))}</span></div>
        ${h.query ? `<p class="small muted">${esc(h.query)}${h.hadPhoto ? ' · ' + esc(t('photoAdded')) : ''}</p>` : (h.hadPhoto ? `<p class="small muted">${esc(t('photoAdded'))}</p>` : '')}
        <div class="md">${mdHtml(h.answer)}</div></div>`).join('')
    : `<p class="hint" style="padding-bottom:10px">${esc(t('noPast'))}</p>`;
  return `${hero(t('aiTitle'))}
  <div class="wrap page">
    <div class="seg"><button data-act="aimode" data-v="product" aria-pressed="${prod}">${icon('spray')} ${esc(t('aiProduct'))}</button>
      <button data-act="aimode" data-v="disease" aria-pressed="${!prod}">${icon('fert')} ${esc(t('aiDisease'))}</button></div>
    <section class="card form">
      <p class="muted">${esc(prod ? t('aiProductHelp') : t('aiDiseaseHelp'))}</p>
      <div class="field"><span class="small" style="font-weight:600">${esc(t('aiExplainIn'))}</span>
        <div class="lang" style="justify-self:start"><button type="button" data-act="ailang" data-v="en" aria-pressed="${lang === 'en'}">English</button><button type="button" data-act="ailang" data-v="kn" aria-pressed="${lang === 'kn'}">ಕನ್ನಡ</button></div></div>
      <form class="form" data-form="ai">
        ${prod ? `<div class="field"><label for="aiName">${esc(t('typeName'))}</label><input class="input" id="aiName" data-draft="name" value="${esc(S.draft.name || '')}" maxlength="120" list="dl-ai" autocomplete="off">
            <datalist id="dl-ai">${[...SUG.spray, ...SUG.fert].map((n) => `<option value="${esc(n)}">`).join('')}</datalist></div>${photoBox}`
          : `${photoBox}
          <div class="field"><label for="aiNote">${esc(t('noteOpt'))}</label><textarea class="input" id="aiNote" data-draft="note" maxlength="400">${esc(S.draft.note || '')}</textarea></div>
          <div class="field"><label for="aiPlot">${esc(t('whichPlot'))}</label><select class="input" id="aiPlot" data-draft="plot"><option value="">${esc(t('anyPlot'))}</option>
            ${S.plots.map((p) => `<option value="${p.id}"${S.draft.plot === p.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>`}
        <button class="btn block" type="submit" id="aiGo"${a.busy ? ' disabled' : ''}>${esc(prod ? t('explain') : t('checkPlant'))}</button>
      </form>
    </section>
    <div id="aiOut">${aiOutHtml()}</div>
    <details class="past"><summary>${esc(t('pastAnswers'))} (${a.history.length})</summary>${past}</details>
  </div>`;
}
function aiOutHtml() {
  const a = S.ai;
  if (a.busy) return `<div class="card"><span class="spin"></span>${esc(t('thinking'))}</div>`;
  if (a.error) return `<div class="err">${esc(a.error)}</div>`;
  if (a.answer) return `<div class="card answer"><div class="md">${mdHtml(a.answer)}</div><p class="disc" style="margin-top:12px">${esc(t('aiDisclaimer'))}</p></div>`;
  return '';
}
function paintAi() {
  const out = $('#aiOut'); if (out) out.innerHTML = aiOutHtml();
  const go = $('#aiGo'); if (go) go.disabled = S.ai.busy;
}

function historyView() {
  const h = S.hist;
  const st = h ? h.stats : { spray: {}, fert: {} };
  const missed = (st.spray.skipped || 0) + (st.fert.skipped || 0);
  const pending = (st.spray.pending || 0) + (st.fert.pending || 0);
  const sel = (name, opts) => `<select class="input" data-filter="${name}" aria-label="${esc(t(name === 'plot' ? 'filterPlot' : name === 'kind' ? 'filterKind' : 'filterStatus'))}">${opts.map(([v, l]) => `<option value="${v}"${S.hf[name] === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const actTime = (d) => new Date(d).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const actText = (a) => {
    const k = 'act_' + a.type;
    if (!I.en[k]) return a.type;
    return t(k, { plot: a.plotName || '', kind: a.kind ? kindWord(a.kind) : '', name: a.name || '', date: a.date ? fmtDate(a.date) : '' });
  };
  return `${hero(t('historyTitle'))}
  <div class="wrap page">
    <div class="stats">
      <div class="stat"><b>${st.spray.done || 0}</b><span class="small muted">${esc(t('statSpray'))}</span></div>
      <div class="stat"><b>${st.fert.done || 0}</b><span class="small muted">${esc(t('statFert'))}</span></div>
      <div class="stat"><b>${missed}</b><span class="small muted">${esc(t('statMissed'))}</span></div>
      <div class="stat"><b>${pending}</b><span class="small muted">${esc(t('statPending'))}</span></div></div>
    <section class="sec"><h2>${esc(t('completedWork'))}</h2>
      <div class="filters">
        ${sel('plot', [['', t('all')], ...S.plots.map((p) => [p.id, p.name])])}
        ${sel('kind', [['', t('all')], ['spray', t('spray')], ['fert', t('fert')]])}
        ${sel('status', [['', t('all')], ['done', t('statusDone')], ['skipped', t('statusSkipped')]])}</div>
      ${h && h.tasks.length ? `<ul class="list">${h.tasks.map((x) => taskRow(x)).join('')}</ul>` : `<div class="empty">${esc(t('nothingYet'))}</div>`}
      <div><button class="btn alt sm" data-act="csv">${esc(t('downloadCsv'))}</button></div></section>
    <section class="sec"><h2>${esc(t('activity'))}</h2>
      ${h && h.activities.length ? `<ul class="log">${h.activities.map((a) => `<li><span>${esc(actText(a))}</span><time>${esc(actTime(a.at))}</time></li>`).join('')}</ul>` : `<div class="empty">${esc(t('nothingYet'))}</div>`}</section>
  </div>`;
}

function settingsView() {
  const u = S.user;
  const loc = u.location ? u.location.name : '';
  const pushOn = u.pushEnabled;
  return `${hero(t('navSettings'))}
  <div class="wrap page">
    <section class="card form"><h3>${esc(t('account'))}</h3>
      <p class="muted">${esc(u.email || u.mobile || '')}</p>
      <form class="form" data-form="profile"><div class="field"><label for="pfName">${esc(t('yourName'))}</label><input class="input" id="pfName" name="name" value="${esc(u.name)}" maxlength="60" required></div>
        <div><button class="btn sm" type="submit">${esc(t('save'))}</button></div></form>
      <div class="field"><span class="small" style="font-weight:600">${esc(t('language'))}</span><div>${langToggle()}</div></div></section>
    <section class="card form"><h3>${esc(t('locTitle'))}</h3>${loc ? `<p class="muted">${esc(loc)}</p>` : ''}${locPicker()}</section>
    <section class="card form"><h3>${esc(t('notifTitle'))}</h3><p class="muted">${esc(t('notifHelp'))}</p>
      ${pushOn ? `<p><span class="chip good">${esc(t('notifOn'))}</span></p><div><button class="btn alt sm" data-act="pushoff">${esc(t('notifOff'))}</button></div>`
        : `<div><button class="btn" data-act="pushon">${esc(t('notifEnable'))}</button></div>`}</section>
    <button class="btn alt" data-act="logout">${esc(t('logout'))}</button>
  </div>`;
}

function shellView() {
  let body;
  if (S.tab === 'plots') body = S.plotId ? plotDetailView() : plotsView();
  else if (S.tab === 'ai') body = aiView();
  else if (S.tab === 'history') body = historyView();
  else if (S.tab === 'settings') body = settingsView();
  else body = homeView();
  const tabs = [['home', 'navHome'], ['plots', 'navPlots'], ['ai', 'navAI'], ['history', 'navHistory'], ['settings', 'navSettings']];
  return `<div class="shell">${body}</div>
  <div class="tabbar"><nav aria-label="Main">${tabs.map(([k, l]) => `<button data-act="tab" data-v="${k}"${S.tab === k ? ' aria-current="page"' : ''}>${icon(k === 'ai' ? 'ai' : k)}<span>${esc(t(l))}</span></button>`).join('')}</nav></div>`;
}

function modalView() {
  if (S.modalOff || !S.overview) return '';
  const tk = S.overview.overdue[0];
  if (!tk) return '';
  return `<div class="modal-back" role="dialog" aria-modal="true" aria-labelledby="mTitle"><div class="modal">
    <span class="chip bad" style="justify-self:start">${esc(t('chipOverdue'))}</span>
    <h2 id="mTitle">${esc(t('didYou'))}</h2>
    <div><p class="big">${esc(kindWord(tk.kind))}: ${esc(tk.name)}</p><p class="muted">${esc(tk.plotName)} · ${esc(fmtDate(tk.date))}</p></div>
    ${S.modalMove ? `<form class="stack" data-form="movemodal" data-id="${tk.id}"><input class="input" type="date" name="date" value="${S.today}" required aria-label="${esc(t('date'))}">
        <button class="btn" type="submit">${esc(t('save'))}</button><button class="btn alt" type="button" data-act="mmovex">${esc(t('cancel'))}</button></form>`
      : `<div class="stack"><button class="btn good" data-act="result" data-v="done" data-id="${tk.id}">${esc(t('yesDone'))}</button>
        <button class="btn alt" data-act="result" data-v="skipped" data-id="${tk.id}">${esc(t('noSkipped'))}</button>
        <button class="btn alt" data-act="mmove">${esc(t('moveDate'))}</button>
        <button class="linkbtn" data-act="mlater">${esc(t('later'))}</button></div>`}
  </div></div>`;
}

/* ---------- render ---------- */
function paint(html) { $('#app').innerHTML = html; }
function render() {
  document.documentElement.lang = S.lang;
  if (!S.user) return paint(authView());
  if (!S.ready) return paint(`<main class="stage">${scene('L')}<div class="panel-wrap"><div class="brand"><h1>${esc(t('appName'))}</h1></div></div></main>`);
  if (!S.plots.length) return paint(plotsSetupView());
  if (!S.user.location && !S.skipLoc) return paint(locSetupView());
  paint(shellView() + modalView());
  if (S.tab === 'home' && S.user.location && S.weather.state === 'idle') loadWeather();
}

async function show(tab) {
  S.tab = tab; S.plotId = null; S.moveId = null; S.delId = null;
  render(); window.scrollTo(0, 0);
  try {
    if (tab === 'home') await loadAll();
    if (tab === 'plots') await loadAll();
    if (tab === 'history') await Promise.all([loadAll(), loadHistory()]);
    if (tab === 'ai') await Promise.all([loadAll(), loadAiHistory()]);
  } catch (e) { toast(e.message, true); }
  if (S.tab === tab) render();
}

/* ---------- session ---------- */
function setSession(res) {
  S.token = res.token; store.set('dm_token', res.token);
  S.user = res.user; S.lang = res.user.lang || S.lang; store.set('dm_lang', S.lang);
}
async function enter() {
  S.ready = false; render();
  try { await loadAll(); } catch (e) { toast(e.message, true); }
  S.ready = true; S.tab = 'home'; S.weather = { state: 'idle' };
  render();
}
function logout() {
  S.token = null; S.user = null; S.ready = false; S.plots = []; S.overview = null; S.hist = null;
  S.ai = { mode: 'product', lang: null, busy: false, answer: '', error: '', history: [] };
  S.draft = {}; S.photo = null; S.photoUrl = ''; S.weather = { state: 'idle' }; S.modalOff = false;
  store.del('dm_token'); render();
}

/* ---------- notifications ---------- */
const b64ToU8 = (b64) => {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};
async function pushOn() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return toast(t('notifUnsupported'), true);
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return toast(t('notifDenied'), true);
  let key;
  try { key = (await api('/push/key')).key; } catch { return toast(t('notifNoServer'), true); }
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(key) });
  await api('/push/subscribe', { method: 'POST', body: { subscription: sub.toJSON() } });
  S.user.pushEnabled = true; render(); toast(t('saved'));
}
async function pushOff() {
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (sub) { await api('/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }); await sub.unsubscribe(); }
  S.user.pushEnabled = false; render();
}

/* ---------- actions ---------- */
async function saveLocation(loc) {
  const r = await api('/auth/me', { method: 'PATCH', body: { location: loc } });
  S.user = r.user; S.places = []; S.placeMsg = ''; S.weather = { state: 'idle' };
  toast(t('locSaved')); render();
}
async function afterTaskChange(msg) {
  S.moveId = null; S.delId = null; S.modalMove = false;
  await refresh(); render(); if (msg) toast(msg);
}
async function runAi() {
  const a = S.ai, prod = a.mode === 'product';
  const f = new FormData();
  f.append('lang', a.lang || S.lang);
  if (prod) {
    const name = (S.draft.name || '').trim();
    if (!name && !S.photo) return toast(t('aiNeedInput'), true);
    f.append('name', name);
  } else {
    if (!S.photo) return toast(t('aiNeedPhoto'), true);
    f.append('note', S.draft.note || '');
    if (S.draft.plot) f.append('plot', S.draft.plot);
  }
  if (S.photo) f.append('image', S.photo, 'photo.jpg');
  a.busy = true; a.answer = ''; a.error = ''; paintAi();
  try { a.answer = (await api('/ai/' + a.mode, { method: 'POST', form: f })).answer; await loadAiHistory(); }
  catch (e) { a.error = e.message; }
  a.busy = false;
  if (S.tab === 'ai') render();
}
async function downloadCsv() {
  const res = await fetch('/api/history/export.csv', { headers: { Authorization: 'Bearer ' + S.token } });
  if (!res.ok) throw new Error(t('errGeneric'));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(await res.blob());
  a.download = 'spray-fertiliser-history.csv';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}

const H = {
  async lang(b) {
    S.lang = b.dataset.v; store.set('dm_lang', S.lang);
    render();
    if (S.user) api('/auth/me', { method: 'PATCH', body: { lang: S.lang } }).catch(() => {});
  },
  authmode() { S.authMode = S.authMode === 'login' ? 'register' : 'login'; render(); },
  tab(b) { show(b.dataset.v); },
  async openplot(b) {
    S.tab = 'plots'; S.plotId = b.dataset.id; S.plotTab = 'spray'; S.editPlot = false; S.confirmDelPlot = false; S.plotTasks = [];
    render(); window.scrollTo(0, 0);
    try { await Promise.all([loadAll(), loadPlotTasks()]); } catch (e) { toast(e.message, true); }
    render();
  },
  backplots() { S.plotId = null; render(); window.scrollTo(0, 0); },
  plottab(b) { S.plotTab = b.dataset.v; S.moveId = null; S.delId = null; render(); },
  result(b) { guard(b, async () => {
    await api(`/tasks/${b.dataset.id}/confirm`, { method: 'POST', body: { result: b.dataset.v } });
    await afterTaskChange(b.dataset.v === 'done' ? t('markedDone') : t('markedSkipped'));
  }); },
  move(b) { S.moveId = S.moveId === b.dataset.id ? null : b.dataset.id; S.delId = null; render(); },
  cancelmove() { S.moveId = null; render(); },
  del(b) { S.delId = b.dataset.id; S.moveId = null; render(); },
  delno() { S.delId = null; render(); },
  delyes(b) { guard(b, async () => { await api('/tasks/' + b.dataset.id, { method: 'DELETE' }); await afterTaskChange(t('deleted')); }); },
  mmove() { S.modalMove = true; render(); },
  mmovex() { S.modalMove = false; render(); },
  mlater() { S.modalOff = true; render(); },
  step(b) {
    const el = $('#plotCount'); if (!el) return;
    S.count = Math.max(1, Math.min(50, (parseInt(el.value, 10) || 1) + Number(b.dataset.v)));
    el.value = S.count; $('#plotPreview').innerHTML = plotChips(S.count);
  },
  geo(b) {
    if (!navigator.geolocation) return toast(t('locDenied'), true);
    b.disabled = true;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude: lat, longitude: lon } = pos.coords;
        saveLocation({ name: `My farm (${lat.toFixed(2)}, ${lon.toFixed(2)})`, lat, lon }).catch((e) => toast(e.message, true));
      },
      () => { b.disabled = false; toast(t('locDenied'), true); },
      { timeout: 12000, maximumAge: 600000 },
    );
  },
  pickplace(b) { const p = S.places[Number(b.dataset.i)]; if (p) guard(b, () => saveLocation(p)); },
  skiploc() { S.skipLoc = true; store.set('dm_skiploc', '1'); render(); },
  retryweather() { S.weather = { state: 'idle' }; loadWeather(); },
  renameplot() { S.editPlot = !S.editPlot; render(); },
  delplot() { S.confirmDelPlot = !S.confirmDelPlot; render(); },
  delplotyes(b) { guard(b, async () => {
    await api('/plots/' + S.plotId, { method: 'DELETE' });
    S.plotId = null; S.confirmDelPlot = false; await loadAll(); render(); toast(t('deleted'));
  }); },
  aimode(b) { S.ai.mode = b.dataset.v; S.ai.answer = ''; S.ai.error = ''; S.photo = null; S.photoUrl = ''; render(); },
  ailang(b) { S.ai.lang = b.dataset.v; render(); },
  pick(b) { const el = $('#' + b.dataset.v); if (el) el.click(); },
  rmphoto() { if (S.photoUrl) URL.revokeObjectURL(S.photoUrl); S.photo = null; S.photoUrl = ''; render(); },
  csv(b) { guard(b, downloadCsv); },
  pushon(b) { guard(b, pushOn); },
  pushoff(b) { guard(b, pushOff); },
  logout() { logout(); },
};

const F = {
  async auth(f) {
    const btn = f.querySelector('[type=submit]'), err = $('#authErr');
    err.hidden = true;
    const reg = S.authMode === 'register';
    const body = { identifier: f.identifier.value, password: f.password.value, lang: S.lang };
    if (reg) body.name = f.elements.name.value;
    btn.disabled = true;
    try {
      const res = await api(reg ? '/auth/register' : '/auth/login', { method: 'POST', body, anon: true });
      setSession(res); await enter();
    } catch (e) { err.textContent = e.message; err.hidden = false; btn.disabled = false; }
  },
  plotsetup(f) { guard(f.querySelector('[type=submit]'), async () => {
    const n = parseInt($('#plotCount').value, 10);
    await api('/plots/setup', { method: 'POST', body: { count: n } });
    await loadAll(); render();
  }); },
  place(f) { guard(f.querySelector('[type=submit]'), async () => {
    const q = f.q.value.trim(); if (q.length < 2) return;
    const r = await api('/weather/geocode?q=' + encodeURIComponent(q));
    S.places = r.results; S.placeMsg = r.results.length ? '' : t('noResults');
    $('#placeResults').innerHTML = placeResultsHtml();
  }); },
  addtask(f) { guard(f.querySelector('[type=submit]'), async () => {
    await api('/tasks', { method: 'POST', body: { plot: S.plotId, kind: S.plotTab, name: f.elements.name.value, date: f.date.value, note: f.note.value } });
    await afterTaskChange(t('added'));
  }); },
  move(f) { guard(f.querySelector('[type=submit]'), async () => {
    await api('/tasks/' + f.dataset.id, { method: 'PATCH', body: { date: f.date.value } });
    await afterTaskChange(t('moved'));
  }); },
  movemodal(f) { F.move(f); },
  newplot(f) { guard(f.querySelector('[type=submit]'), async () => {
    await api('/plots', { method: 'POST', body: { name: f.elements.name.value } });
    await loadAll(); render(); toast(t('added'));
  }); },
  renameplot(f) { guard(f.querySelector('[type=submit]'), async () => {
    await api('/plots/' + S.plotId, { method: 'PATCH', body: { name: f.elements.name.value, acres: f.acres.value } });
    S.editPlot = false; await loadAll(); render(); toast(t('saved'));
  }); },
  profile(f) { guard(f.querySelector('[type=submit]'), async () => {
    const r = await api('/auth/me', { method: 'PATCH', body: { name: f.elements.name.value } });
    S.user = r.user; toast(t('saved'));
  }); },
  ai() { runAi(); },
};

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const fn = H[b.dataset.act]; if (fn) fn(b, e);
});
document.addEventListener('submit', (e) => {
  const f = e.target.closest('[data-form]'); if (!f) return;
  e.preventDefault();
  const fn = F[f.dataset.form]; if (fn) fn(f);
});
document.addEventListener('input', (e) => {
  const d = e.target.dataset && e.target.dataset.draft;
  if (d) S.draft[d] = e.target.value;
  if (e.target.id === 'plotCount') {
    const n = Math.max(1, Math.min(50, parseInt(e.target.value, 10) || 1));
    S.count = n; $('#plotPreview').innerHTML = plotChips(n);
  }
});
document.addEventListener('change', async (e) => {
  const el = e.target;
  if (el.dataset && el.dataset.draft) S.draft[el.dataset.draft] = el.value;
  if (el.dataset && el.dataset.filter) {
    S.hf[el.dataset.filter] = el.value;
    try { await loadHistory(); render(); } catch (err) { toast(err.message, true); }
  }
  if ((el.id === 'camIn' || el.id === 'galIn') && el.files && el.files[0]) {
    const blob = await shrink(el.files[0]);
    if (S.photoUrl) URL.revokeObjectURL(S.photoUrl);
    S.photo = blob; S.photoUrl = URL.createObjectURL(blob);
    render();
  }
});

/* ---------- start ---------- */
async function boot() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  if (!S.token) return render();
  try {
    const r = await api('/auth/me');
    S.user = r.user; S.lang = r.user.lang || S.lang;
    await enter();
  } catch { render(); }
}
boot();
})();
