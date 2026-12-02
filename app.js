(() => {
  'use strict';

  const DATA = window.APP_DATA || { profiles: {}, diet: [] };
  const SYNC_URL = String((window.APP_CONFIG || {}).syncUrl || '').replace(/\/+$/, '');
  const PROFILE_IDS = Object.keys(DATA.profiles);

  const DAY_KEYS = ['pazar', 'pazartesi', 'sali', 'carsamba', 'persembe', 'cuma', 'cumartesi'];
  const DAY_NAMES = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
  const DAY_SHORT = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
  const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const POLL_MS = 20000;

  // ---------- Kalıcı kayıt (bu telefonda) ----------
  const store = {
    get(key, fallback) {
      try {
        const raw = localStorage.getItem(key);
        return raw == null ? fallback : JSON.parse(raw);
      } catch (e) {
        return fallback;
      }
    },
    set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* depolama kapalıysa oturum boyunca çalışır */ }
    },
  };

  // ---------- Tarih yardımcıları (yerel saat) ----------
  const pad = (n) => String(n).padStart(2, '0');
  const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const todayStr = () => fmt(new Date());
  const parseDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parseDate(s); d.setDate(d.getDate() + n); return fmt(d); };
  const mondayOf = (s) => addDays(s, -((parseDate(s).getDay() + 6) % 7));

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));

  // ---------- Durum ----------
  const state = {
    profile: store.get('fg.profile', null),
    room: store.get('fg.room', ''),
    log: store.get('fg.log', {}),
    tab: 'today',
    date: todayStr(),
    month: null,
    calDate: todayStr(),
    calKind: 'w',
    calWho: 'me',
    calHidden: store.get('fg.calHidden', false) === true,
    theme: store.get('fg.theme', 'auto'),
    weights: store.get('fg.weights', {}),
    shop: store.get('fg.shop', {}),
    shopWeek: 0,
    progWho: 'me',
    syncStatus: 'idle',
    syncAt: null,
  };
  if (!DATA.profiles[state.profile]) state.profile = null;
  if (!state.log || typeof state.log !== 'object') state.log = {};
  if (!state.weights || typeof state.weights !== 'object') state.weights = {};
  if (!state.shop || typeof state.shop !== 'object') state.shop = {};
  if (!['auto', 'light', 'dark'].includes(state.theme)) state.theme = 'auto';
  let lastToday = todayStr();

  const saveLog = () => store.set('fg.log', state.log);
  const saveWeights = () => store.set('fg.weights', state.weights);
  const partnerId = () => PROFILE_IDS.find((id) => id !== state.profile) || null;
  const nameOf = (pid) => (DATA.profiles[pid] && DATA.profiles[pid].name) || '';
  const initial = (pid) => (nameOf(pid).trim().charAt(0) || '?').toLocaleUpperCase('tr');

  // ---------- Görünüm (açık / koyu) ----------
  const THEME_COLORS = { light: '#e9edf2', dark: '#0f1216' };

  function applyTheme() {
    const forced = state.theme === 'light' || state.theme === 'dark' ? state.theme : null;
    if (forced) document.documentElement.dataset.theme = forced;
    else delete document.documentElement.dataset.theme;
    for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
      const own = (meta.getAttribute('media') || '').includes('dark') ? 'dark' : 'light';
      meta.setAttribute('content', THEME_COLORS[forced || own]);
    }
  }

  // ---------- Program okuma ----------
  // İki tarih arasındaki gün sayısı (yaz saati kaymasından etkilenmesin diye UTC ile).
  function dayIndex(from, date) {
    const a = parseDate(from);
    const b = parseDate(date);
    const utc = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
    return Math.round((utc(b) - utc(a)) / 86400000);
  }

  // O tarihte geçerli sürümü bulur; sürüm haftalıksa (week) haftanın gününü,
  // döngüyse (cycle) başlangıçtan beri geçen güne denk gelen sırayı döndürür.
  function pickDay(versions, date) {
    if (!Array.isArray(versions)) return null;
    let best = null;
    for (const v of versions) {
      if (v && v.from <= date && (!best || v.from > best.from)) best = v;
    }
    if (!best) return null;
    if (Array.isArray(best.cycle) && best.cycle.length) {
      return best.cycle[dayIndex(best.from, date) % best.cycle.length] || null;
    }
    return (best.week && best.week[DAY_KEYS[parseDate(date).getDay()]]) || null;
  }

  // Maddeleri bu kişiye göre hazırlar: yalnızca ona görünenleri bırakır, porsiyonunu seçer.
  // Tik anahtarı öğün/hareket adıdır; aynı gün aynı ad iki kez geçerse karışmasın diye numaralanır.
  function withKeys(items, pid) {
    const seen = {};
    return items
      .filter((it) => it && (!it.only || it.only === pid))
      .map((it) => {
        const n = (seen[it.name] = (seen[it.name] || 0) + 1);
        const pick = (v) => (v && typeof v === 'object' ? v[pid] : v);
        const kcal = Number(pick(it.kcal)) || 0;
        return {
          key: n > 1 ? `${it.name}#${n}` : it.name,
          name: it.dish || it.name,
          label: it.dish ? it.name : '',
          detail: [pick(it.detail) || '', kcal ? `≈ ${kcal} kcal` : ''].filter(Boolean).join(' · '),
          kcal,
          how: it.how || '',
          optional: Boolean(it.optional),
        };
      });
  }

  function planFor(pid, date) {
    const w = pickDay((DATA.profiles[pid] || {}).workout, date);
    const d = pickDay(DATA.diet, date);
    return {
      title: (w && w.title) || '',
      note: (w && w.note) || '',
      w: withKeys((w && w.items) || [], pid),
      d: withKeys(Array.isArray(d) ? d : [], pid),
    };
  }

  const dietNote = (pid) => {
    const n = DATA.dietNote;
    return (n && typeof n === 'object' ? n[pid] : n) || '';
  };

  // ---------- Günlük kayıtlar ----------
  function strList(v) {
    if (Array.isArray(v)) return v.filter((x) => typeof x === 'string');
    if (v && typeof v === 'object') return Object.values(v).filter((x) => typeof x === 'string');
    return [];
  }

  function norm(e) {
    if (!e || typeof e !== 'object') return null;
    return { w: strList(e.w), d: strList(e.d), t: Number(e.t) || 0 };
  }

  const getEntry = (pid, date) => norm((state.log[pid] || {})[date]);

  function dayStatus(pid, date) {
    const plan = planFor(pid, date);
    const e = getEntry(pid, date);
    // İsteğe bağlı maddeler (gece atıştırması gibi) ilerlemeye sayılmaz.
    const required = (items) => items.filter((it) => !it.optional);
    const count = (items, done) => required(items).reduce((n, it) => n + (done.includes(it.key) ? 1 : 0), 0);
    const s = {
      wTotal: required(plan.w).length,
      dTotal: required(plan.d).length,
      wDone: e ? count(plan.w, e.w) : 0,
      dDone: e ? count(plan.d, e.d) : 0,
    };
    // Kalori: hedef zorunlu öğünlerin toplamı; alınan, tiklenen her öğünün (isteğe bağlı dahil) toplamı.
    s.kcalTotal = required(plan.d).reduce((n, it) => n + it.kcal, 0);
    s.kcalDone = e ? plan.d.reduce((n, it) => n + (e.d.includes(it.key) ? it.kcal : 0), 0) : 0;
    s.total = s.wTotal + s.dTotal;
    s.done = s.wDone + s.dDone;
    s.full = s.total > 0 && s.done === s.total;
    return s;
  }

  // Bugün henüz bitmediyse seriyi bozmaz; dünden geriye sayılır.
  function streak(pid) {
    let date = todayStr();
    let n = 0;
    for (let i = 0; i < 400; i++, date = addDays(date, -1)) {
      const s = dayStatus(pid, date);
      if (s.total === 0) continue;
      if (s.full) n++;
      else if (i > 0) break;
    }
    return n;
  }

  function toggle(kind, key, on) {
    const pid = state.profile;
    const date = state.date;
    if (!pid || date > todayStr()) return;
    const e = getEntry(pid, date) || { w: [], d: [], t: 0 };
    const set = new Set(e[kind]);
    if (on) set.add(key); else set.delete(key);
    e[kind] = [...set];
    e.t = Date.now();
    (state.log[pid] || (state.log[pid] = {}))[date] = e;
    saveLog();
    refreshSummary();
    sync.push(pid, date);
  }

  // ---------- Eşitleme (Firebase Realtime Database, REST) ----------
  const sync = {
    timer: null,
    busy: false,
    enabled: () => Boolean(SYNC_URL && state.room),
    url: (path) => `${SYNC_URL}/rooms/${encodeURIComponent(state.room)}/${path}.json`,

    async push(pid, date) {
      if (!sync.enabled()) return;
      const entry = getEntry(pid, date);
      if (!entry) return;
      try {
        const res = await fetch(sync.url(`log/${pid}/${date}`), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(entry),
        });
        if (!res.ok) throw new Error(String(res.status));
        sync.mark('ok');
      } catch (e) {
        sync.mark('error'); // sonraki çekişte yerel kayıt daha yeni olduğu için yeniden gönderilir
      }
    },

    async pull() {
      if (!sync.enabled() || sync.busy) return;
      sync.busy = true;
      try {
        const res = await fetch(sync.url('log'), { cache: 'no-store' });
        if (!res.ok) throw new Error(String(res.status));
        const remote = (await res.json()) || {};
        let changed = false;
        const toPush = [];
        for (const pid of PROFILE_IDS) {
          const r = (remote[pid] && typeof remote[pid] === 'object') ? remote[pid] : {};
          const l = state.log[pid] || (state.log[pid] = {});
          const dates = new Set([...Object.keys(r), ...Object.keys(l)]);
          for (const date of dates) {
            if (!DATE_RE.test(date)) continue;
            const re = norm(r[date]);
            const le = norm(l[date]);
            if (re && (!le || re.t > le.t)) { l[date] = re; changed = true; }
            else if (le && (!re || le.t > re.t)) toPush.push([pid, date]);
          }
        }
        if (changed) saveLog();
        await Promise.all(toPush.map(([pid, date]) => sync.push(pid, date)));
        if (await sync.mergeWeights()) changed = true;
        if (state.syncStatus !== 'error' || toPush.length === 0) sync.mark('ok');
        // Biri yazı yazarken ekranı baştan çizme; değişiklik sonraki geçişte görünür.
        const typing = document.activeElement && document.activeElement.matches('input[type="text"], input[type="date"]');
        if (changed && !typing) render();
      } catch (e) {
        sync.mark('error');
      } finally {
        sync.busy = false;
      }
    },

    // Kilo ölçümleri: günlük tiklerle aynı kural (en son yazılan kazanır).
    async pushWeight(pid, date) {
      if (!sync.enabled()) return;
      const entry = normW((state.weights[pid] || {})[date]);
      if (!entry) return;
      try {
        const res = await fetch(sync.url(`weights/${pid}/${date}`), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(entry),
        });
        if (!res.ok) throw new Error(String(res.status));
        sync.mark('ok');
      } catch (e) {
        sync.mark('error');
      }
    },

    async mergeWeights() {
      const res = await fetch(sync.url('weights'), { cache: 'no-store' });
      if (!res.ok) throw new Error(String(res.status));
      const remote = (await res.json()) || {};
      let changed = false;
      const toPush = [];
      for (const pid of PROFILE_IDS) {
        const r = (remote[pid] && typeof remote[pid] === 'object') ? remote[pid] : {};
        const l = state.weights[pid] || (state.weights[pid] = {});
        for (const date of new Set([...Object.keys(r), ...Object.keys(l)])) {
          if (!DATE_RE.test(date)) continue;
          const re = normW(r[date]);
          const le = normW(l[date]);
          if (re && (!le || re.t > le.t)) { l[date] = re; changed = true; }
          else if (le && (!re || le.t > re.t)) toPush.push([pid, date]);
        }
      }
      if (changed) saveWeights();
      await Promise.all(toPush.map(([pid, date]) => sync.pushWeight(pid, date)));
      return changed;
    },

    mark(status) {
      const before = state.syncStatus;
      state.syncStatus = status;
      if (status === 'ok') state.syncAt = new Date();
      if (state.tab === 'settings' && before !== status) render();
    },

    start() {
      clearInterval(sync.timer);
      if (!sync.enabled()) return;
      sync.pull();
      sync.timer = setInterval(() => { if (!document.hidden) sync.pull(); }, POLL_MS);
    },
  };

  function newRoomCode() {
    const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    const chars = [...bytes].map((b) => alphabet[b % alphabet.length]).join('');
    return `${chars.slice(0, 4)}-${chars.slice(4)}`;
  }

  function setRoom(code) {
    state.room = code;
    store.set('fg.room', code);
    state.syncStatus = 'idle';
    state.syncAt = null;
    sync.start();
    render();
  }

  // ---------- Görünümler ----------
  const $view = document.getElementById('view');
  const $tabs = document.getElementById('tabs');

  const ARROW_L = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
  const ARROW_R = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
  const FLAME = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.4 2.5c.7 3.6 5.1 5.6 5.1 10.6a5.5 5.5 0 0 1-11 0c0-2.1.9-3.5 2.1-4.5.2 1.7 1 2.7 2 3-.5-3.3.3-6.5 1.8-9.1z"/></svg>';

  const CHECK = '<svg class="stroke" viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 12.5l4.2 4.2L18.5 8"/></svg>';
  const ICO_SPOR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 8v8M3.5 10v4M17.5 8v8M20.5 10v4M6.5 12h11"/></svg>';
  const ICO_DIYET = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11.5h16a8 8 0 0 1-16 0zM9.5 8c0-1.4 1-1.8 1-3.2M13.5 8c0-1.4 1-1.8 1-3.2"/></svg>';
  const ARC_LEN = Math.PI * 96;

  const frac = (done, total) => (total ? `${done}/${total}` : '');

  // Bakılan haftada (Pzt–Paz) tamamı yapılan gün sayısı.
  function weekFullDays(pid, date) {
    const monday = mondayOf(date);
    let n = 0;
    for (let i = 0; i < 7; i++) if (dayStatus(pid, addDays(monday, i)).full) n++;
    return n;
  }

  // Hafta şeridindeki nokta: dolu = hepsi tamam, halka = başlanmış.
  function dayMark(s, date) {
    if (date > todayStr() || !s.total) return 'na';
    if (s.full) return 'full';
    return s.done ? 'part' : 'none';
  }

  function weekStrip(pid, date) {
    const today = todayStr();
    const monday = mondayOf(date);
    let html = '';
    for (let i = 0; i < 7; i++) {
      const d = addDays(monday, i);
      const selected = d === date;
      html += `
        <button type="button" class="wk${selected ? ' is-selected' : ''}${d === today ? ' is-today' : ''}" data-act="pick-day" data-date="${d}" aria-pressed="${selected}" aria-label="${longDate(d)}">
          <span class="wk-l">${DAY_SHORT[i]}</span>
          <span class="wk-n">${parseDate(d).getDate()}</span>
          <i class="wk-dot lvl-${dayMark(dayStatus(pid, d), d)}" aria-hidden="true"></i>
        </button>`;
    }
    return `<div class="card week" role="group" aria-label="Hafta">${html}</div>`;
  }

  // İlerleme kartı: yarım daire gösterge günün yüzdesini, alttaki üç çubuk
  // sporu, diyeti ve haftayı gösterir.
  function heroCard(pid, date) {
    const s = dayStatus(pid, date);
    const run = streak(pid);
    const f = s.total ? s.done / s.total : 0;
    const pct = Math.round(f * 100);
    const angle = Math.PI * f;
    const arc = 'M24 124a96 96 0 0 1 192 0';
    const week = weekFullDays(pid, date);
    const bar = (cls, label, value, part) => `
      <div class="hstat ${cls}">
        <span class="hstat-l">${label}</span>
        <span class="hbar"><i style="width:${Math.round(part * 100)}%"></i></span>
        <span class="hstat-v">${value}</span>
      </div>`;
    return `
      <section class="card hero" id="hero" aria-label="Günlük ilerleme: yüzde ${pct}">
        <div class="hero-top">
          <span class="hero-label">Günlük ilerleme</span>
          ${run > 0 ? `<span class="streak">${FLAME}${run} gün seri</span>` : ''}
        </div>
        <div class="gauge">
          <svg viewBox="0 0 240 136" aria-hidden="true">
            <defs>
              <pattern id="g-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect class="g-hatch-bg" width="5" height="5"/>
                <line class="g-hatch-line" x1="0" y1="0" x2="0" y2="5"/>
              </pattern>
            </defs>
            <path d="${arc}" stroke="url(#g-hatch)"/>
            ${f > 0 ? `<path class="g-bar" d="${arc}" stroke-dasharray="${(ARC_LEN * f).toFixed(1)} ${(ARC_LEN + 30).toFixed(1)}"/>
            <circle class="g-dot" cx="${(120 - 96 * Math.cos(angle)).toFixed(1)}" cy="${(124 - 96 * Math.sin(angle)).toFixed(1)}" r="5"/>` : ''}
          </svg>
          <div class="gauge-center">
            <span class="gauge-ico">${s.full ? CHECK : FLAME}</span>
            <p class="gauge-num">${s.total ? `<small>%</small>${pct}` : '–'}</p>
          </div>
        </div>
        ${s.kcalTotal ? `<p class="kcal-line">Alınan kalori <b>${s.kcalDone}</b> / ${s.kcalTotal} kcal</p>` : ''}
        <div class="hstats">
          ${bar('spor', 'Spor', s.wTotal ? frac(s.wDone, s.wTotal) : (s.dTotal ? 'Dinlenme' : 'Yok'), s.wTotal ? s.wDone / s.wTotal : 0)}
          ${bar('diyet', 'Diyet', s.dTotal ? frac(s.dDone, s.dTotal) : 'Yok', s.dTotal ? s.dDone / s.dTotal : 0)}
          ${bar('hafta', 'Hafta', `${week}/7 gün`, week / 7)}
        </div>
      </section>`;
  }

  // Başlıktaki tarih satırı: "Bugün · 1 Aralık 2026, Salı"
  function headDate(date) {
    const today = todayStr();
    const rel = date === today ? 'Bugün' : date === addDays(today, -1) ? 'Dün' : date === addDays(today, 1) ? 'Yarın' : '';
    return `${rel ? `${rel} · ` : ''}${longDate(date)}`;
  }

  // Öğünlerde üstte küçük etiket (Kahvaltı, Akşam yemeği...), altında yemeğin adı durur.
  const slotLabel = (it) => (it.label ? `<span class="slot">${esc(it.label)}${it.optional ? ' · isteğe bağlı' : ''}</span>` : '');

  // Hareketin yanındaki (i) düğmesi ve dokununca açılan "nasıl yapılır" baloncuğu.
  const howParts = (it) => (it.how
    ? `<button type="button" class="how-btn" data-act="how" aria-expanded="false" aria-label="Nasıl yapılır: ${esc(it.name)}">i</button><p class="how" hidden>${esc(it.how)}</p>`
    : '');

  function checklist(kind, items, doneKeys, disabled) {
    return `<ul class="checklist">${items.map((it) => `
      <li><label class="row">
        <input type="checkbox" data-kind="${kind}" data-key="${esc(it.key)}"${doneKeys.includes(it.key) ? ' checked' : ''}${disabled ? ' disabled' : ''}>
        <span class="box" aria-hidden="true"></span>
        <span class="txt">${slotLabel(it)}<span class="name">${esc(it.name)}</span>${it.detail ? `<span class="detail">${esc(it.detail)}</span>` : ''}</span>
      </label>${howParts(it)}</li>`).join('')}</ul>`;
  }

  // Antrenmanın adı ve varsa genel notu (ağırlık seçimi, dinlenme süresi gibi).
  const workoutIntro = (plan) =>
    `${plan.title ? `<p class="plan-title">${esc(plan.title)}</p>` : ''}${plan.note ? `<p class="plan-note">${esc(plan.note)}</p>` : ''}`;

  function dayTitle(date) {
    const today = todayStr();
    if (date === today) return 'Bugün';
    if (date === addDays(today, -1)) return 'Dün';
    if (date === addDays(today, 1)) return 'Yarın';
    return DAY_NAMES[parseDate(date).getDay()];
  }

  function longDate(date) {
    const d = parseDate(date);
    return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${DAY_NAMES[d.getDay()]}`;
  }

  function partnerCard(date) {
    const pid = partnerId();
    if (!pid || !sync.enabled()) return '';
    const plan = planFor(pid, date);
    const e = getEntry(pid, date) || { w: [], d: [] };
    const s = dayStatus(pid, date);
    const list = (title, items, done) => (items.length ? `
      <h3>${title}</h3>
      <ul>${items.map((it) => {
        const ok = done.includes(it.key);
        return `<li class="${ok ? 'done' : ''}"><span class="mark" aria-hidden="true">${ok ? '✓' : '·'}</span><span>${esc(it.label ? `${it.label}: ${it.name}` : it.name)}${ok ? '<span class="sr"> (yapıldı)</span>' : ''}</span></li>`;
      }).join('')}</ul>` : '');
    return `
      <details class="card partner">
        <summary>
          <span class="avatar" aria-hidden="true">${esc(initial(pid))}</span>
          <span class="p-name">${esc(nameOf(pid))}</span>
          <span class="pill"><i class="dotc spor" aria-hidden="true"></i>Spor ${s.wTotal ? frac(s.wDone, s.wTotal) : '–'}</span>
          <span class="pill"><i class="dotc diyet" aria-hidden="true"></i>Diyet ${s.dTotal ? frac(s.dDone, s.dTotal) : '–'}</span>
        </summary>
        <div class="mini">
          ${list('Spor', plan.w, e.w)}
          ${list('Diyet', plan.d, e.d)}
          ${s.total ? '' : '<p class="muted">Bu gün için program yok.</p>'}
        </div>
      </details>`;
  }

  function renderToday() {
    const pid = state.profile;
    const date = state.date;
    const today = todayStr();
    const future = date > today;
    const plan = planFor(pid, date);
    const e = getEntry(pid, date) || { w: [], d: [] };
    const s = dayStatus(pid, date);

    const sporBody = plan.w.length
      ? `${workoutIntro(plan)}${checklist('w', plan.w, e.w, future)}`
      : `<p class="empty">${s.dTotal ? 'Dinlenme günü.' : 'Bu gün için program yok.'}</p>`;
    const diyetBody = plan.d.length
      ? `${dietNote(pid) ? `<p class="plan-note">${esc(dietNote(pid))}</p>` : ''}${checklist('d', plan.d, e.d, future)}`
      : '<p class="empty">Bu gün için öğün yok.</p>';

    return `
      <header class="top">
        <div>
          <p class="eyebrow">${headDate(date)}</p>
          <h1>Merhaba ${esc(nameOf(pid))}</h1>
        </div>
        <div class="nav-btns">
          <button type="button" class="icon-btn" data-act="prev" aria-label="Önceki hafta">${ARROW_L}</button>
          <button type="button" class="icon-btn dark" data-act="next" aria-label="Sonraki hafta">${ARROW_R}</button>
        </div>
      </header>
      ${weekStrip(pid, date)}
      ${date !== today ? '<div class="chips"><button type="button" class="chip" data-act="today">Bugüne dön</button></div>' : ''}
      ${heroCard(pid, date)}
      ${partnerCard(date)}
      <h2 class="section-title">${date === today ? 'Bugünün programı' : 'Günün programı'}</h2>
      ${future ? '<p class="note">Gelecek günler işaretlenemez.</p>' : ''}
      <section class="card">
        <div class="card-head"><span class="ico spor">${ICO_SPOR}</span><h2>Spor</h2><span class="count" data-card-count="w">${frac(s.wDone, s.wTotal)}</span></div>
        ${sporBody}
      </section>
      <section class="card">
        <div class="card-head"><span class="ico diyet">${ICO_DIYET}</span><h2>Diyet</h2><span class="count" data-card-count="d">${frac(s.dDone, s.dTotal)}</span></div>
        ${diyetBody}
      </section>`;
  }

  // Tik atınca listeyi baştan çizmeden özet kartını, sayıları ve hafta noktasını günceller.
  function refreshSummary() {
    if (state.tab !== 'today') return;
    const pid = state.profile;
    const date = state.date;
    const s = dayStatus(pid, date);
    const hero = document.getElementById('hero');
    if (hero) hero.outerHTML = heroCard(pid, date);
    for (const [kind, done, total] of [['w', s.wDone, s.wTotal], ['d', s.dDone, s.dTotal]]) {
      const el = $view.querySelector(`[data-card-count="${kind}"]`);
      if (el) el.textContent = frac(done, total);
    }
    const dot = $view.querySelector('.wk.is-selected .wk-dot');
    if (dot) dot.className = `wk-dot lvl-${dayMark(s, date)}`;
  }

  const level = (done, total) => (total === 0 ? 'na' : done === 0 ? 'none' : done < total ? 'part' : 'full');

  // Takvimde seçilen günün programı: Spor ve Diyet ayrı sekmelerde.
  function dayDetail(who, date) {
    const today = todayStr();
    const future = date > today;
    const plan = planFor(who, date);
    const e = getEntry(who, date) || { w: [], d: [] };
    const s = dayStatus(who, date);
    const d = parseDate(date);
    const kind = state.calKind === 'd' ? 'd' : 'w';

    const list = (items, done) => `<ul class="prog-list">${items.map((it) => {
      const ok = !future && done.includes(it.key);
      return `<li class="${ok ? 'done' : ''}">
        <span class="mark" aria-hidden="true">${ok ? '✓' : ''}</span>
        <span class="grow">${slotLabel(it)}<span class="name">${esc(it.name)}${ok ? '<span class="sr"> (yapıldı)</span>' : ''}</span>${it.detail ? `<span class="detail">${esc(it.detail)}</span>` : ''}</span>
        ${howParts(it)}
      </li>`;
    }).join('')}</ul>`;
    const tab = (k, label, done, total) =>
      `<button type="button" data-act="cal-kind" data-kind="${k}" aria-pressed="${kind === k}">${label}${total && !future ? `<span class="seg-n">${done}/${total}</span>` : ''}</button>`;

    let body = '';
    if (!s.total) {
      body = '<p class="empty">Bu gün için program yok.</p>';
    } else {
      body = `
        <div class="seg" role="group" aria-label="Program türü">
          ${tab('w', 'Spor', s.wDone, s.wTotal)}
          ${tab('d', 'Diyet', s.dDone, s.dTotal)}
        </div>`;
      if (kind === 'w') {
        body += plan.w.length
          ? `${workoutIntro(plan)}${list(plan.w, e.w)}`
          : '<p class="empty">Dinlenme günü.</p>';
      } else {
        body += plan.d.length ? list(plan.d, e.d) : '<p class="empty">Bu gün için öğün yok.</p>';
      }
      if (who === state.profile && !future) {
        body += '<button type="button" class="btn block" data-act="open-day">Bu günü işaretle</button>';
      }
    }

    return `
      <section class="card day-detail${state.calHidden ? ' no-head' : ''}">
        ${state.calHidden ? '' : `<div class="card-head">
          <h2>${d.getDate()} ${MONTHS[d.getMonth()]}, ${DAY_NAMES[d.getDay()]}</h2>
          ${date === today ? '<span class="badge">Bugün</span>' : ''}
        </div>`}
        ${body}
      </section>`;
  }

  // Takvim gizliyken günü değiştirmek ve hangi günde olunduğunu görmek için küçük şerit.
  // Tarih burada yazdığı için gün kartının kendi başlığı gizlenir.
  function dayBar(date) {
    const d = parseDate(date);
    return `
      <div class="day-bar" role="group" aria-label="Gün">
        <button type="button" class="day-bar-btn" data-act="cal-step" data-step="-1" aria-label="Önceki gün">${ARROW_L}</button>
        <span class="day-bar-date">${d.getDate()} ${MONTHS[d.getMonth()]}, ${DAY_NAMES[d.getDay()]}${date === todayStr() ? '<span class="badge">Bugün</span>' : ''}</span>
        <button type="button" class="day-bar-btn" data-act="cal-step" data-step="1" aria-label="Sonraki gün">${ARROW_R}</button>
      </div>`;
  }

  function renderCalendar() {
    const partner = partnerId();
    const showPartner = Boolean(partner && sync.enabled());
    const viewingPartner = showPartner && state.calWho === 'partner';
    const who = viewingPartner ? partner : state.profile;
    const today = todayStr();
    if (!state.month) {
      const t = parseDate(state.calDate);
      state.month = { y: t.getFullYear(), m: t.getMonth() };
    }
    const { y, m } = state.month;
    const lead = (new Date(y, m, 1).getDay() + 6) % 7;
    const dayCount = new Date(y, m + 1, 0).getDate();

    let cells = DAY_SHORT.map((d) => `<span class="wd">${d}</span>`).join('');
    cells += '<span></span>'.repeat(lead);
    let wDays = 0, wFull = 0, dDays = 0, dFull = 0;
    for (let d = 1; d <= dayCount; d++) {
      const date = fmt(new Date(y, m, d));
      const s = dayStatus(who, date);
      const future = date > today;
      if (!future) {
        if (s.wTotal) { wDays++; if (s.wDone === s.wTotal) wFull++; }
        if (s.dTotal) { dDays++; if (s.dDone === s.dTotal) dFull++; }
      }
      const selected = date === state.calDate;
      const cls = `day${date === today ? ' is-today' : ''}${s.full ? ' is-full' : ''}${future ? ' is-future' : ''}${selected ? ' is-selected' : ''}`;
      const label = `${d} ${MONTHS[m]}: spor ${s.wTotal ? `${s.wDone}/${s.wTotal}` : 'yok'}, diyet ${s.dTotal ? `${s.dDone}/${s.dTotal}` : 'yok'}`;
      cells += `<button type="button" class="${cls}" data-act="cal-day" data-date="${date}" aria-pressed="${selected}" aria-label="${label}"><span class="num">${d}</span><span class="pips" aria-hidden="true"><i class="pip spor lvl-${level(s.wDone, s.wTotal)}"></i><i class="pip diyet lvl-${level(s.dDone, s.dTotal)}"></i></span></button>`;
    }

    const whoSeg = showPartner ? `
      <div class="seg" role="group" aria-label="Kimin takvimi">
        <button type="button" data-act="cal-who" data-who="me" aria-pressed="${!viewingPartner}">Ben</button>
        <button type="button" data-act="cal-who" data-who="partner" aria-pressed="${viewingPartner}">${esc(nameOf(partner))}</button>
      </div>` : '';

    return `
      <header class="top">
        <div><h1>Takvim</h1></div>
        <button type="button" class="chip" data-act="cal-toggle" aria-expanded="${!state.calHidden}">${state.calHidden ? 'Takvimi göster' : 'Takvimi gizle'}</button>
      </header>
      ${whoSeg}
      <div class="stats">
        <div class="card stat"><b>${streak(who)}</b><span><i class="dotc hafta" aria-hidden="true"></i>gün seri</span></div>
        <div class="card stat"><b>${wFull}/${wDays}</b><span><i class="dotc spor" aria-hidden="true"></i>spor günü</span></div>
        <div class="card stat"><b>${dFull}/${dDays}</b><span><i class="dotc diyet" aria-hidden="true"></i>diyet günü</span></div>
      </div>
      ${state.calHidden ? dayBar(state.calDate) : `<section class="card">
        <div class="month-head">
          <button type="button" class="icon-btn" data-act="cal-prev" aria-label="Önceki ay">${ARROW_L}</button>
          <h2>${MONTHS[m]} ${y}</h2>
          <button type="button" class="icon-btn" data-act="cal-next" aria-label="Sonraki ay">${ARROW_R}</button>
        </div>
        <div class="grid">${cells}</div>
        <div class="legend">
          <span><i class="pip spor lvl-full"></i>Spor</span>
          <span><i class="pip diyet lvl-full"></i>Diyet</span>
          <span><i class="pip diyet lvl-part"></i>Yarım</span>
          <span><i class="pip diyet lvl-none"></i>Yapılmadı</span>
        </div>
      </section>`}
      ${dayDetail(who, state.calDate)}`;
  }

  // ---------- Alışveriş ----------
  // Liste diyet döngüsüyle aynı gün başlar; offset 0 bu hafta, 1 gelecek hafta.
  function shopWeek(offset) {
    const sh = DATA.shopping;
    if (!sh || !Array.isArray(sh.weeks) || !sh.weeks.length) return null;
    const index = Math.max(0, Math.floor(dayIndex(sh.from, todayStr()) / 7)) + offset;
    const start = addDays(sh.from, index * 7);
    return { week: sh.weeks[index % sh.weeks.length], start, end: addDays(start, 6) };
  }

  function rangeLabel(start, end) {
    const a = parseDate(start);
    const b = parseDate(end);
    return a.getMonth() === b.getMonth()
      ? `${a.getDate()}–${b.getDate()} ${MONTHS[b.getMonth()]}`
      : `${a.getDate()} ${MONTHS[a.getMonth()]} – ${b.getDate()} ${MONTHS[b.getMonth()]}`;
  }

  function renderShopping() {
    const info = shopWeek(state.shopWeek);
    const head = (sub) => `<header class="top"><div><p class="eyebrow">${sub}</p><h1>Alışveriş</h1></div></header>`;
    if (!info) return `${head('İki kişilik')}<section class="card"><p class="empty">Alışveriş listesi henüz eklenmedi.</p></section>`;

    const bought = state.shop[info.start] || [];
    let total = 0;
    let done = 0;
    const groups = info.week.groups.map((g) => {
      const rows = g.items.map((item) => {
        const key = `${g.title}|${item.name}`;
        const on = bought.includes(key);
        total++;
        if (on) done++;
        return `
          <li><label class="row">
            <input type="checkbox" data-shop="${esc(key)}"${on ? ' checked' : ''}>
            <span class="box" aria-hidden="true"></span>
            <span class="txt shop-txt"><span class="name">${esc(item.name)}</span>${item.qty ? `<span class="qty">${esc(item.qty)}</span>` : ''}</span>
          </label></li>`;
      }).join('');
      return `<section class="card"><div class="card-head"><h2>${esc(g.title)}</h2></div><ul class="checklist shop">${rows}</ul></section>`;
    }).join('');

    return `
      ${head(`İki kişilik · ${rangeLabel(info.start, info.end)}`)}
      <div class="seg" role="group" aria-label="Hafta">
        <button type="button" data-act="shop-week" data-week="0" aria-pressed="${state.shopWeek === 0}">Bu hafta</button>
        <button type="button" data-act="shop-week" data-week="1" aria-pressed="${state.shopWeek === 1}">Gelecek hafta</button>
      </div>
      <section class="card">
        <div class="card-head"><h2>Liste</h2><span class="count" id="shop-count">${done}/${total} alındı</span></div>
        <span class="hbar hafta shop-bar"><i id="shop-bar" style="width:${total ? Math.round((done / total) * 100) : 0}%"></i></span>
        ${info.week.menu ? `<p class="plan-note">Akşam yemekleri: ${esc(info.week.menu)}</p>` : ''}
        <button type="button" class="btn ghost block" data-act="shop-clear">Tikleri temizle</button>
      </section>
      ${groups}`;
  }

  function toggleShop(key, on) {
    const info = shopWeek(state.shopWeek);
    if (!info) return;
    const set = new Set(state.shop[info.start] || []);
    if (on) set.add(key); else set.delete(key);
    state.shop[info.start] = [...set];
    const cutoff = addDays(todayStr(), -21); // eski haftaların tiklerini biriktirme
    for (const k of Object.keys(state.shop)) if (k < cutoff) delete state.shop[k];
    store.set('fg.shop', state.shop);
    const total = $view.querySelectorAll('input[data-shop]').length;
    const done = $view.querySelectorAll('input[data-shop]:checked').length;
    const count = document.getElementById('shop-count');
    if (count) count.textContent = `${done}/${total} alındı`;
    const bar = document.getElementById('shop-bar');
    if (bar) bar.style.width = `${total ? Math.round((done / total) * 100) : 0}%`;
  }

  // ---------- Kilo takibi ----------
  const MONTHS_SHORT = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
  const PROGRAM_START = (Array.isArray(DATA.diet) && DATA.diet[0] && DATA.diet[0].from) || todayStr();

  // kg: null silinmiş ölçümdür; eşitlemede silmenin de karşıya geçmesi için kayıt tutulur.
  function normW(e) {
    if (!e || typeof e !== 'object') return null;
    const kg = Number(e.kg);
    return { kg: Number.isFinite(kg) && kg > 0 ? kg : null, t: Number(e.t) || 0 };
  }

  const fmtKg = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ','));
  const shortDate = (date) => { const d = parseDate(date); return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`; };

  // Başlangıç kilosu + girilen ölçümler, tarihe göre sıralı.
  function weightSeries(pid) {
    const own = state.weights[pid] || {};
    const points = Object.keys(own)
      .filter((d) => DATE_RE.test(d))
      .map((d) => ({ date: d, kg: (normW(own[d]) || {}).kg }))
      .filter((x) => x.kg != null)
      .sort((a, b) => (a.date < b.date ? -1 : 1));
    const startKg = Number((DATA.profiles[pid] || {}).startKg);
    if (startKg > 0 && !points.some((x) => x.date <= PROGRAM_START)) {
      points.unshift({ date: PROGRAM_START, kg: startKg, seed: true });
    }
    return points;
  }

  function setWeight(pid, date, kg) {
    (state.weights[pid] || (state.weights[pid] = {}))[date] = { kg, t: Date.now() };
    saveWeights();
    sync.pushWeight(pid, date);
    render();
  }

  // Tek serili çizgi grafik: 2 px çizgi, 8 px noktalar, kesikli hedef çizgisi.
  // Noktaya dokununca değer başlıktaki okuma alanına yazılır.
  function weightChart(series, target) {
    const W = 320, H = 176, L = 30, R = 16, T = 18, B = 26;
    const kgs = series.map((x) => x.kg);
    const hasTarget = target && Number(target.kg) > 0;
    let lo = Math.floor(Math.min(...kgs, hasTarget ? target.kg : Infinity) - 1);
    let hi = Math.ceil(Math.max(...kgs, hasTarget ? target.kg : -Infinity) + 1);
    if (hi - lo < 4) { lo -= 1; hi += 1; }
    const span = Math.max(1, dayIndex(series[0].date, series[series.length - 1].date));
    const x = (date) => (series.length === 1 ? L + (W - L - R) / 2 : L + ((W - L - R) * dayIndex(series[0].date, date)) / span);
    const y = (kg) => T + ((H - T - B) * (hi - kg)) / (hi - lo);

    const step = Math.max(1, Math.ceil((hi - lo) / 4));
    let grid = '';
    for (let v = lo; v <= hi; v += step) {
      grid += `<line class="c-grid" x1="${L}" y1="${y(v).toFixed(1)}" x2="${W - R}" y2="${y(v).toFixed(1)}"/><text class="c-axis" x="${L - 6}" y="${(y(v) + 3.5).toFixed(1)}" text-anchor="end">${v}</text>`;
    }
    const targetLine = hasTarget
      ? `<line class="c-target" x1="${L}" y1="${y(target.kg).toFixed(1)}" x2="${W - R}" y2="${y(target.kg).toFixed(1)}"/><text class="c-axis" x="${W - R}" y="${(y(target.kg) - 5).toFixed(1)}" text-anchor="end">Hedef ${fmtKg(target.kg)}</text>`
      : '';
    const path = series.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)} ${y(p.kg).toFixed(1)}`).join(' ');
    const dots = series.map((p) => `
      <circle class="c-dot" cx="${x(p.date).toFixed(1)}" cy="${y(p.kg).toFixed(1)}" r="4"/>
      <circle class="c-hit" cx="${x(p.date).toFixed(1)}" cy="${y(p.kg).toFixed(1)}" r="14" data-act="w-point" data-label="${shortDate(p.date)}: ${fmtKg(p.kg)} kg" tabindex="0" role="button" aria-label="${shortDate(p.date)}: ${fmtKg(p.kg)} kg"/>`).join('');
    const last = series[series.length - 1];
    const first = series[0];
    const lastLabel = `<text class="c-value" x="${Math.min(x(last.date), W - R - 2).toFixed(1)}" y="${(y(last.kg) - 10).toFixed(1)}" text-anchor="${series.length === 1 ? 'middle' : 'end'}">${fmtKg(last.kg)}</text>`;
    const xLabels = series.length === 1
      ? `<text class="c-axis" x="${x(first.date).toFixed(1)}" y="${H - 6}" text-anchor="middle">${shortDate(first.date)}</text>`
      : `<text class="c-axis" x="${L}" y="${H - 6}" text-anchor="start">${shortDate(first.date)}</text><text class="c-axis" x="${W - R}" y="${H - 6}" text-anchor="end">${shortDate(last.date)}</text>`;

    return `
      <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Kilo grafiği: ${shortDate(first.date)} ${fmtKg(first.kg)} kg, ${shortDate(last.date)} ${fmtKg(last.kg)} kg">
        ${grid}
        ${targetLine}
        ${series.length > 1 ? `<path class="c-line" d="${path}"/>` : ''}
        ${dots}
        ${lastLabel}
        ${xLabels}
      </svg>`;
  }

  function renderProgress() {
    const partner = partnerId();
    const showPartner = Boolean(partner && sync.enabled());
    const viewingPartner = showPartner && state.progWho === 'partner';
    const who = viewingPartner ? partner : state.profile;
    const profile = DATA.profiles[who] || {};
    const target = profile.target || null;
    const series = weightSeries(who);
    const real = series.filter((p) => !p.seed);
    const today = todayStr();
    const first = series[0] || null;
    const last = series[series.length - 1] || null;

    const change = first && last ? Math.round((last.kg - first.kg) * 10) / 10 : 0;
    const left = last && target ? Math.max(0, Math.round((last.kg - target.kg) * 10) / 10) : null;
    const signed = (n) => (n > 0 ? `+${fmtKg(n)}` : n < 0 ? `−${fmtKg(Math.abs(n))}` : '0');

    const lastReal = real[real.length - 1];
    const since = lastReal ? dayIndex(lastReal.date, today) : null;
    const hint = since == null ? 'Henüz ölçüm yok. İlk ölçümünü girerek başla.'
      : since >= 7 ? `Son ölçüm ${since} gün önce. Bu haftanın ölçümünü girebilirsin.`
      : since === 0 ? 'Bugünün ölçümü girildi. Sonraki ölçüm 7 gün sonra.'
      : `Son ölçüm ${since} gün önce. Sonraki ölçüm ${7 - since} gün sonra.`;

    const whoSeg = showPartner ? `
      <div class="seg" role="group" aria-label="Kimin gelişimi">
        <button type="button" data-act="prog-who" data-who="me" aria-pressed="${!viewingPartner}">Ben</button>
        <button type="button" data-act="prog-who" data-who="partner" aria-pressed="${viewingPartner}">${esc(nameOf(partner))}</button>
      </div>` : '';

    const form = viewingPartner ? '' : `
      <section class="card">
        <div class="card-head"><h2>Ölçüm ekle</h2></div>
        <p class="plan-note">${hint}</p>
        <div class="field w-field">
          <input id="w-kg" type="text" inputmode="decimal" autocomplete="off" placeholder="Kilo (kg)" aria-label="Kilo (kg)">
          <input id="w-date" type="date" value="${today}" max="${today}" aria-label="Ölçüm tarihi">
        </div>
        <button type="button" class="btn block" data-act="w-save">Kaydet</button>
        <p class="plan-note">Haftada bir, aynı tartıda ve sabah aç karnına ölçmek en tutarlı sonucu verir.</p>
      </section>`;

    const rows = series.slice().reverse().map((p, i, arr) => {
      const prev = arr[i + 1];
      const diff = prev ? Math.round((p.kg - prev.kg) * 10) / 10 : null;
      const d = parseDate(p.date);
      return `
        <li>
          <span class="grow"><span class="name">${fmtKg(p.kg)} kg</span><span class="detail">${p.seed ? 'Başlangıç · ' : ''}${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}</span></span>
          ${diff != null ? `<span class="count">${signed(diff)} kg</span>` : ''}
          ${!p.seed && !viewingPartner ? `<button type="button" class="how-btn" data-act="w-del" data-date="${p.date}" aria-label="${shortDate(p.date)} ölçümünü sil">×</button>` : ''}
        </li>`;
    }).join('');

    return `
      <header class="top"><div><p class="eyebrow">${esc(nameOf(who))} · haftalık kilo takibi</p><h1>Gelişim</h1></div></header>
      ${whoSeg}
      <div class="stats">
        <div class="card stat"><b>${last ? fmtKg(last.kg) : '–'}</b><span>şu an (kg)</span></div>
        <div class="card stat"><b>${signed(change)}</b><span>değişim (kg)</span></div>
        <div class="card stat"><b>${left != null ? fmtKg(left) : '–'}</b><span>hedefe kalan</span></div>
      </div>
      ${form}
      ${series.length ? `
      <section class="card">
        <div class="card-head"><h2>Kilo grafiği</h2><span class="count" id="w-readout">${target ? `Hedef ${esc(target.label)}` : ''}</span></div>
        ${weightChart(series, target)}
      </section>
      <section class="card">
        <div class="card-head"><h2>Ölçümler</h2><span class="count">${real.length} ölçüm</span></div>
        <ul class="prog-list w-list">${rows}</ul>
      </section>` : ''}`;
  }

  function peopleButtons(selected) {
    return `<div class="people">${PROFILE_IDS.map((pid) => `
      <button type="button" class="person" data-act="pick-profile" data-profile="${esc(pid)}" aria-pressed="${pid === selected}">
        <span class="avatar" aria-hidden="true">${esc(initial(pid))}</span>${esc(nameOf(pid))}
      </button>`).join('')}</div>`;
  }

  function syncCard() {
    if (!SYNC_URL) {
      return `
        <section class="card">
          <div class="card-head"><h2>Eşleşme</h2></div>
          <p class="muted">Eşitleme sunucusu henüz bağlanmadı. Şimdilik tikler yalnızca bu telefonda saklanıyor.</p>
        </section>`;
    }
    if (!state.room) {
      return `
        <section class="card">
          <div class="card-head"><h2>Eşleşme</h2></div>
          <p class="muted">İki telefonda aynı kodu kullanınca birbirinizin ilerlemesini görürsünüz. Biriniz kod oluştursun, diğeri o kodu girsin.</p>
          <div class="field">
            <input id="room-input" type="text" inputmode="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="24" placeholder="Kodu gir" aria-label="Eşleşme kodu">
            <button type="button" class="btn" data-act="room-join">Bağlan</button>
          </div>
          <button type="button" class="btn ghost block" data-act="room-new">Yeni kod oluştur</button>
        </section>`;
    }
    const at = state.syncAt ? `${pad(state.syncAt.getHours())}:${pad(state.syncAt.getMinutes())}` : '';
    const status = state.syncStatus === 'ok' ? `Bağlı. Son eşitleme ${at}`
      : state.syncStatus === 'error' ? 'Bağlanılamadı, tekrar denenecek.'
      : 'Bağlanıyor…';
    return `
      <section class="card">
        <div class="card-head"><h2>Eşleşme</h2></div>
        <p class="muted">Bu kodu eşinin telefonunda Ayarlar bölümüne gir.</p>
        <p class="code">${esc(state.room)}</p>
        <p class="muted" role="status">${status}</p>
        <button type="button" class="btn ghost block" data-act="room-leave">Bağlantıyı kes</button>
      </section>`;
  }

  function renderSettings() {
    return `
      <header class="top"><div><h1>Ayarlar</h1></div></header>
      <section class="card">
        <div class="card-head"><h2>Bu telefonu kim kullanıyor?</h2></div>
        ${peopleButtons(state.profile)}
      </section>
      ${syncCard()}
      <section class="card">
        <div class="card-head"><h2>Görünüm</h2></div>
        <div class="seg" role="group" aria-label="Görünüm">
          <button type="button" data-act="theme" data-theme="auto" aria-pressed="${state.theme === 'auto'}">Otomatik</button>
          <button type="button" data-act="theme" data-theme="light" aria-pressed="${state.theme === 'light'}">Açık</button>
          <button type="button" data-act="theme" data-theme="dark" aria-pressed="${state.theme === 'dark'}">Koyu</button>
        </div>
      </section>
      <section class="card">
        <div class="card-head"><h2>Hakkında</h2></div>
        <p class="muted">Diyet ortaktır; spor programı kişiye özeldir. Herkes kendi tikini atar.</p>
      </section>`;
  }

  function renderWelcome() {
    return `
      <div class="welcome">
        <h1>Fit Günlük</h1>
        <p class="sub">Bu telefonu kim kullanacak?</p>
        ${peopleButtons(null)}
      </div>`;
  }

  function render() {
    if (!state.profile) {
      $tabs.hidden = true;
      $view.innerHTML = renderWelcome();
      return;
    }
    $tabs.hidden = false;
    for (const btn of $tabs.querySelectorAll('button')) {
      if (btn.dataset.tab === state.tab) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    }
    const views = { today: renderToday, calendar: renderCalendar, shopping: renderShopping, progress: renderProgress, settings: renderSettings };
    $view.innerHTML = (views[state.tab] || renderToday)();
  }

  // ---------- Olaylar ----------
  document.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-act]');
    if (!el) return;
    switch (el.dataset.act) {
      case 'tab':
        state.tab = el.dataset.tab;
        if (state.tab === 'calendar') {
          state.calDate = state.date; // Gün ekranında bakılan gün seçili açılır
          state.month = null;
        }
        render();
        window.scrollTo(0, 0);
        break;
      case 'prev': state.date = addDays(state.date, -7); render(); break;
      case 'next': state.date = addDays(state.date, 7); render(); break;
      case 'pick-day': state.date = el.dataset.date; render(); break;
      case 'today': state.date = todayStr(); render(); break;
      case 'pick-profile':
        if (!DATA.profiles[el.dataset.profile]) break;
        state.profile = el.dataset.profile;
        store.set('fg.profile', state.profile);
        state.calWho = 'me';
        state.progWho = 'me';
        if (state.tab !== 'settings') state.tab = 'today';
        render();
        break;
      case 'cal-prev':
      case 'cal-next': {
        const step = el.dataset.act === 'cal-prev' ? -1 : 1;
        const d = new Date(state.month.y, state.month.m + step, 1);
        state.month = { y: d.getFullYear(), m: d.getMonth() };
        render();
        break;
      }
      case 'cal-day': state.calDate = el.dataset.date; render(); break;
      case 'cal-kind': state.calKind = el.dataset.kind; render(); break;
      case 'cal-step':
        state.calDate = addDays(state.calDate, Number(el.dataset.step) < 0 ? -1 : 1);
        state.month = null; // takvim yeniden açılınca seçili günün ayı görünsün
        render();
        break;
      case 'cal-toggle':
        state.calHidden = !state.calHidden;
        store.set('fg.calHidden', state.calHidden); // tercih bu telefonda hatırlanır
        render();
        break;
      case 'open-day':
        state.date = state.calDate;
        state.tab = 'today';
        render();
        window.scrollTo(0, 0);
        break;
      case 'cal-who': state.calWho = el.dataset.who; render(); break;
      case 'theme':
        state.theme = el.dataset.theme;
        store.set('fg.theme', state.theme);
        applyTheme();
        render();
        break;
      case 'how': {
        // (i): baloncuğu aç/kapat; aynı anda yalnızca biri açık kalır.
        const bubble = el.parentElement.querySelector('.how');
        if (!bubble) break;
        const open = bubble.hidden;
        for (const other of $view.querySelectorAll('.how:not([hidden])')) {
          other.hidden = true;
          const btn = other.parentElement.querySelector('.how-btn');
          if (btn) btn.setAttribute('aria-expanded', 'false');
        }
        bubble.hidden = !open;
        el.setAttribute('aria-expanded', String(open));
        break;
      }
      case 'shop-week': state.shopWeek = Number(el.dataset.week) === 1 ? 1 : 0; render(); break;
      case 'shop-clear': {
        const info = shopWeek(state.shopWeek);
        if (info && window.confirm('Bu haftanın alışveriş tikleri silinsin mi?')) {
          delete state.shop[info.start];
          store.set('fg.shop', state.shop);
          render();
        }
        break;
      }
      case 'prog-who': state.progWho = el.dataset.who; render(); break;
      case 'w-save': {
        const kgInput = document.getElementById('w-kg');
        const dateInput = document.getElementById('w-date');
        const kg = parseFloat(String(kgInput ? kgInput.value : '').trim().replace(',', '.'));
        const date = (dateInput && dateInput.value) || todayStr();
        if (!Number.isFinite(kg) || kg < 30 || kg > 250) {
          window.alert('Kiloyu sayı olarak gir, örneğin 65,4.');
          break;
        }
        if (!DATE_RE.test(date) || date > todayStr()) {
          window.alert('Tarih bugün ya da daha önce olmalı.');
          break;
        }
        setWeight(state.profile, date, Math.round(kg * 10) / 10);
        break;
      }
      case 'w-del':
        if (DATE_RE.test(el.dataset.date || '') && window.confirm('Bu ölçüm silinsin mi?')) {
          setWeight(state.profile, el.dataset.date, null);
        }
        break;
      case 'w-point': {
        const readout = document.getElementById('w-readout');
        if (readout) readout.textContent = el.dataset.label;
        break;
      }
      case 'room-new': setRoom(newRoomCode()); break;
      case 'room-join': {
        const input = document.getElementById('room-input');
        const code = (input ? input.value : '').toUpperCase().replace(/[^A-Z0-9-]/g, '');
        if (code.replace(/-/g, '').length < 6) {
          window.alert('Kod en az 6 karakter olmalı.');
          break;
        }
        setRoom(code);
        break;
      }
      case 'room-leave':
        if (window.confirm('Bağlantı kesilsin mi? Tikler bu telefonda kalır.')) setRoom('');
        break;
      default:
    }
  });

  document.addEventListener('change', (ev) => {
    const cb = ev.target.closest('input[type="checkbox"][data-kind]');
    if (cb) { toggle(cb.dataset.kind, cb.dataset.key, cb.checked); return; }
    const shop = ev.target.closest('input[type="checkbox"][data-shop]');
    if (shop) toggleShop(shop.dataset.shop, shop.checked);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    const now = todayStr();
    if (now !== lastToday) {
      if (state.date === lastToday) state.date = now;
      lastToday = now;
      render();
    }
    sync.pull();
  });
  window.addEventListener('online', () => sync.pull());

  applyTheme();
  render();
  sync.start();

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
