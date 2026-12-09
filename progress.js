// Khatm al-Baqarah PWA v5 (file from P4; P5 adds two hooks: the AI cheer and the helper button). Step P4: reading sessions, «وقفت هنا», the asks, paper / past sessions, goal, the «تقدمي»
// tab (goal card with the 0.15 motion, today, pace, prediction, week, heatmap, streaks, day list with delete,
// khatmas), the index sheet and the share image. Port of Android 0.15 MainActivity.kt (M3 / 0.10 / 0.11 / 0.15 parts),
// ReadingStore.kt, GoalBarView.kt and HeatmapView.kt. Every number comes from core.js (= Kotlin core/ 1:1); this
// file only wires views to it, as MainActivity does. Line numbers in comments = MainActivity.kt 0.15.
'use strict';

const { LetterIndex, Session, Goal, Days, Progress, SessionJson, GoalJson, DayLog, Insights, IndexData } = KhatmCore;
for (const l of ['ar', 'en']) for (const k in STR_P4[l]) if (!(k in STR[l])) STR[l][k] = STR_P4[l][k];
// PWA-only lines (no Android string exists for them)
Object.assign(STR.ar, { share_saved: 'اتحفظت الصورة في التنزيلات' });
Object.assign(STR.en, { share_saved: 'The image was saved to Downloads' });

// =====================================================================================================================
// Storage layer. Same keys and JSON shapes as Android: files sessions.json (last 1,000) and days.json, prefs "khatm".
// Everything goes through DB, so P5 can move it to IndexedDB in one place.
// =====================================================================================================================
const DB = {
  read(name) { try { return localStorage.getItem('khatm.file.' + name); } catch { return null; } },
  write(name, text) {
    try { localStorage.setItem('khatm.file.' + name, text); return true; }
    catch (e) { PLog.log('DB write failed ' + name + ' ' + e.name); toast(e.name); return false; }
  },
  raw(k) { try { return localStorage.getItem('khatm.' + k); } catch { return null; } },
  setRaw(k, v) { try { if (v == null) localStorage.removeItem('khatm.' + k); else localStorage.setItem('khatm.' + k, v); } catch {} },
  int(k) { const v = Number(DB.raw(k)); return Number.isFinite(v) ? Math.trunc(v) : 0; },
};

// ReadingStore.kt
const rs = {
  _s: null, _d: null,
  get sessions() {
    if (!this._s) { const t = DB.read('sessions.json'); this._s = t == null ? [] : SessionJson.decode(t); }
    return this._s;
  },
  set sessions(v) { this._s = v; DB.write('sessions.json', SessionJson.encode(v)); this.setDays(DayLog.merge(this.days, v)); },
  /** 0.11: one row per day, never truncated; the first start fills it from sessions.json. */
  get days() {
    if (!this._d) {
      const t = DB.read('days.json');
      this._d = DayLog.merge(t == null ? {} : DayLog.decode(t), this.sessions);
      if (t == null) this.setDays(this._d);
    }
    return this._d;
  },
  setDays(v) { this._d = v; DB.write('days.json', DayLog.encode(v)); },
  /** 0.15: deletes one session (a wrong entry) and fixes its day row. The stop does not move. */
  deleteSession(s) {
    const left = Progress.delete(this.sessions, s);
    if (left.length === this.sessions.length) return false;
    this.setDays(DayLog.removeSession(this.days, s, left));
    this.sessions = left;
    return true;
  },
  get active() {
    const t = DB.raw('active'); if (!t) return null;
    try { const o = JSON.parse(t); return { kind: o.kind, start: o.start, sec: o.sec, from: o.from }; } catch { return null; }
  },
  set active(v) { DB.setRaw('active', v ? JSON.stringify({ kind: v.kind, start: v.start, sec: v.sec, from: v.from }) : null); },
  get stop() { const v = DB.int('stop'); return v >= 1 && v <= 286 ? v : null; },
  set stop(v) { DB.setRaw('stop', String(v ?? 0)); },
  get goal() { const t = DB.raw('goal'); try { return GoalJson.decode(t, today()); } catch { return GoalJson.decode(null, today()); } },
  set goal(v) { DB.setRaw('goal', GoalJson.encode(v)); },
  get pendingAsk() { const v = DB.int('pendingAsk'); return v >= 1 && v <= 286 ? v : null; },
  set pendingAsk(v) { DB.setRaw('pendingAsk', String(v ?? 0)); },
  listenedSec(day) { const m = store.get('listen', {}); return Number.isInteger(m[day]) ? m[day] : 0; },
};
const today = () => Days.key(Date.now());

// ---------- formatting (MainActivity 812-830, 1411-1419) ----------
const isAr = () => lang === 'ar';
const num = n => uiNum(n);
const digits = t => (isAr() ? t.replace(/[0-9]/g, c => String.fromCharCode(0x0660 + +c)) : t);
/** One decimal: 1.5 -> «١٫٥», 2.0 -> «٢» (Kotlin roundToInt = Math.round). */
function pg(x) {
  const t = Math.round(x * 10);
  const v = t % 10 === 0 ? String(Math.trunc(t / 10)) : `${Math.trunc(t / 10)}.${Math.abs(t % 10)}`;
  return isAr() ? v.replace(/\./g, '٫').replace(/[0-9]/g, c => String.fromCharCode(0x0660 + +c)) : v;
}
const dayWord = d => s(d === 1 || (isAr() && d > 10) ? 'day_one' : 'day_few');
const loc = () => (isAr() ? 'ar-EG' : 'en');
function dateText(day) {
  const [y, m, d] = day.split('-').map(Number);
  const t = new Date(y, m - 1, d);
  const wd = new Intl.DateTimeFormat(loc(), { weekday: 'long' }).format(t);
  const mon = new Intl.DateTimeFormat(loc(), { month: 'long' }).format(t);
  const year = day.slice(0, 4) !== today().slice(0, 4) ? ' ' + num(y) : '';
  return `${wd} ${num(d)} ${mon}${year}`;
}
/** SimpleDateFormat("h:mm a"): "7:05 PM" / «٧:٠٥ م». */
function timeText(ms) {
  const t = new Date(ms), h = t.getHours();
  const a = isAr() ? (h < 12 ? 'ص' : 'م') : (h < 12 ? 'AM' : 'PM');
  return digits(`${h % 12 || 12}:${String(t.getMinutes()).padStart(2, '0')} ${a}`);
}
const scopes = ['surah', 'half1', 'half2', 'juz1', 'juz2', 'juz3', 'pages'];
const scopeName = sc => s({ half1: 'scope_half1', half2: 'scope_half2', juz1: 'scope_juz1', juz2: 'scope_juz2',
  juz3: 'scope_juz3', pages: 'scope_pages' }[sc] || 'scope_surah');

// ---------- motion: one ease family, expo.out = cubic-bezier(.16,1,.3,1) (GoalBarView.EXPO_OUT) ----------
function bezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = t => ((ax * t + bx) * t + cx) * t, Y = t => ((ay * t + by) * t + cy) * t, dX = t => (3 * ax * t + 2 * bx) * t + cx;
  return x => {
    if (x <= 0) return 0; if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) { const e = X(t) - x, d = dX(t); if (Math.abs(e) < 1e-6 || Math.abs(d) < 1e-6) break; t -= e / d; }
    let lo = 0, hi = 1;
    if (Math.abs(X(t) - x) > 1e-5) { t = x; for (let i = 0; i < 40; i++) { if (X(t) < x) lo = t; else hi = t; t = (lo + hi) / 2; } }
    return Y(t);
  };
}
const EXPO_OUT = bezier(0.16, 1, 0.3, 1);
const motionOn = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;
/** A ValueAnimator: 0..1 over ms after delay (eased); ms = 0 when motion is off ("remove animations" = instant). */
function tween(ms, delay, ease, onT, onEnd) {
  if (!motionOn()) { ms = 0; delay = 0; }
  let raf = 0, t0 = 0, dead = false;
  const step = now => {
    if (dead) return;
    if (!t0) t0 = now;
    const x = ms <= 0 ? 1 : Math.min(1, Math.max(0, (now - t0 - delay) / ms));
    if (now - t0 >= delay || ms <= 0) onT(ease ? ease(x) : x, x);
    if (x < 1 || now - t0 < delay) raf = requestAnimationFrame(step); else onEnd?.();
  };
  if (ms <= 0) { onT(1, 1); onEnd?.(); return { cancel() {}, running: false }; }
  raf = requestAnimationFrame(step);
  return { cancel() { dead = true; cancelAnimationFrame(raf); }, get running() { return !dead; } };
}
function cssVar(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
function rgb(hex) { const h = hex.replace('#', ''); return [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16)); }
function blend(a, b, t) { const x = rgb(a), y = rgb(b); return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(',')})`; }
function alpha(hex, a255) { const x = rgb(hex); return `rgba(${x.join(',')},${(a255 / 255).toFixed(3)})`; }

// =====================================================================================================================
// GoalBarView.kt: sweep (expo.out) → glow band → knob lock-in pop → idle breathing ring. Fills the start side (right).
// =====================================================================================================================
class GoalBar {
  constructor(canvas, colorVar = '--primary', thick = 12) {
    this.c = canvas; this.colorVar = colorVar; this.thick = thick;
    this.target = 0; this.shown = 0; this.glow = -1; this.knob = 1; this.ring = 0; this.onValue = null;
    this.anims = []; this.idle = null; this.running = false;
  }
  set(f) { this.target = Math.min(1, Math.max(0, f)); if (this.running) return; this.shown = this.target; this.onValue?.(this.shown); this.draw(); }
  stopAll() { this.anims.forEach(a => a.cancel()); this.anims = []; this.idle?.cancel(); this.idle = null; this.ring = 0; this.running = false; }
  play(f, delay, dur = 1100) {
    this.stopAll();
    this.target = Math.min(1, Math.max(0, f));
    this.shown = 0; this.glow = -1; this.knob = 1; this.onValue?.(0); this.draw();
    this.running = true;
    const tgt = this.target;
    const done = () => { this.running = false; this.shown = this.target; this.knob = 1; this.glow = -1; this.onValue?.(this.shown); this.draw(); this.startIdle(); };
    this.anims.push(tween(dur, delay, EXPO_OUT, e => { this.shown = tgt * e; this.onValue?.(this.shown); this.draw(); }, () => {
      let left = tgt > 0.02 ? 2 : 1;
      const one = () => { if (--left === 0) done(); };
      this.anims.push(tween(380, 0, null, (_, t) => { this.knob = 1 + 0.35 * Math.sin(Math.PI * t); this.draw(); }, one));
      if (tgt > 0.02) this.anims.push(tween(900, 0, EXPO_OUT, e => { this.glow = e; this.draw(); }, () => { this.glow = -1; this.draw(); one(); }));
    }));
  }
  startIdle() {
    if (!motionOn() || this.target <= 0 || !this.c.offsetParent) return;
    this.idle?.cancel();
    const loop = () => { this.idle = tween(2800, 0, null, (_, t) => { this.ring = t; this.draw(); }, loop); };
    loop();
  }
  hide() { this.idle?.cancel(); this.idle = null; this.ring = 0; }
  draw() {
    const c = this.c, dpr = devicePixelRatio || 1, W = c.clientWidth, th = this.thick, H = th * 2.4;
    if (!W) return;
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); c.style.height = H + 'px'; }
    const x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
    const color = cssVar(this.colorVar), cy = H / 2, pad = th * 1.15, left = pad, right = W - pad;
    const rr = (a, b) => { x.beginPath(); x.roundRect(a, cy - th / 2, b - a, th, th / 2); };
    x.fillStyle = cssVar('--line'); rr(left, right); x.fill();
    if (this.shown <= 0 && this.target <= 0) return;
    const len = (right - left) * this.shown, l = Math.max(len, this.shown > 0 ? th : 0);
    const a = right - l, b = right, start = b, end = a;          // the app is always right to left
    const g = x.createLinearGradient(start, 0, end, 0);
    g.addColorStop(0, blend(color, '#FFFFFF', 0.25)); g.addColorStop(1, color);
    x.fillStyle = g; rr(a, b); x.fill();
    if (this.glow >= 0 && l > th) {
      const band = th * 3, gx = start + (end - start) * this.glow, al = this.glow < 0.8 ? 1 : (1 - this.glow) / 0.2;
      const sh = x.createLinearGradient(gx - band, 0, gx + band, 0);
      sh.addColorStop(0, 'rgba(255,255,255,0)'); sh.addColorStop(0.5, `rgba(255,255,255,${(150 * al / 255).toFixed(3)})`); sh.addColorStop(1, 'rgba(255,255,255,0)');
      x.save(); x.beginPath(); x.rect(a, cy - th / 2, b - a, th); x.clip(); x.fillStyle = sh; rr(a, b); x.fill(); x.restore();
    }
    if (this.ring > 0) { x.fillStyle = alpha(color, 70 * (1 - this.ring)); x.beginPath(); x.arc(end, cy, th * (0.62 + 0.5 * this.ring), 0, 7); x.fill(); }
    x.fillStyle = color; x.beginPath(); x.arc(end, cy, th * 0.62 * this.knob, 0, 7); x.fill();
    x.fillStyle = '#FFFFFF'; x.beginPath(); x.arc(end, cy, th * 0.26 * this.knob, 0, 7); x.fill();
  }
}

// =====================================================================================================================
// HeatmapView.kt: 12 weeks × 7 days, rows Saturday → Friday; the newest week is the LEFTMOST column. Tap → a day.
// =====================================================================================================================
const Heat = {
  weeks: 12,
  row: day => (Days.weekday(day) + 1) % 7,
  dayAt(today_, col, rw) { const ws = Days.minus(today_, Heat.row(today_)); return Days.minus(ws, (Heat.weeks - 1 - col) * 7 - rw); },
  colors() {
    const surface = cssVar('--surface'), base = cssVar('--primary');
    return [0, 1, 2, 3, 4].map(i => (i === 0 ? cssVar('--line') : blend(surface, base, [0, 0.3, 0.55, 0.8, 1][i])));
  },
  /** Draws on context x at (ox, oy), width W; gap = 3 dp. Returns the height. */
  draw(x, ox, oy, W, gap, today_, shades, selected, textC) {
    const cs = (W - gap * (Heat.weeks - 1)) / Heat.weeks, cols = Heat.colors(), rad = cs * 0.2;
    for (let col = 0; col < Heat.weeks; col++) for (let rw = 0; rw < 7; rw++) {
      const day = Heat.dayAt(today_, col, rw);
      if (day > today_) continue;
      const px = ox + (Heat.weeks - 1 - col) * (cs + gap), py = oy + rw * (cs + gap);
      x.fillStyle = cols[Math.min(4, Math.max(0, shades[day] ?? 0))];
      x.beginPath(); x.roundRect(px, py, cs, cs, rad); x.fill();
      if (day === selected || day === today_) {
        const d = gap / 3;
        x.strokeStyle = day === selected ? textC : alpha(textC, 110); x.lineWidth = 2 * d;
        x.beginPath(); x.roundRect(px + d, py + d, cs - 2 * d, cs - 2 * d, rad); x.stroke();
      }
    }
    return cs * 7 + gap * 6;
  },
};

// =====================================================================================================================
// M3: reading sessions (MainActivity 565-733)
// =====================================================================================================================
let idx, lastAct = 0, sessionRead = 0, askedThisSession = false, onRead = true, resumed = false, stopped = false;
let shownDay = null, heroGoalF = 0, heroTodayF = 0, heroGoalRest = '', gBar, tBar, heroCheerT = 0;

/** Ayah that owns word w on mushaf page pi (the ayah mark belongs to its ayah). */
function ayahOfWord(pi, w) {
  const info = pageInfo[pi];
  for (const v of pages[pi].verses) if (w >= info.starts[v.n] && w < info.ends[v.n]) return v.n;
  return pages[pi].verses[pages[pi].verses.length - 1].n;
}
const pageOfAyah = n => verses.find(v => v.n === n).page;
function firstVisibleAyah() { const sc = screens[cur]; if (!sc) return store.get('ayah', 1); return sc.w0 === sc.w1 ? 1 : firstAyahOf(sc); }
/** The ayah on the last line of the screen page (he reads down the screen). */
function lastSeen() {
  const sc = screens[cur]; if (!sc) return firstVisibleAyah();
  if (sc.w0 === sc.w1) return 1;
  return ayahOfWord(sc.idx, Math.max(sc.w0, sc.w1 - 1));
}
const audioPlaying = () => !!Rec.plan && !Rec.a.paused;

/** One second of the app session: only on the Read tab, app in front, touched in the last 3 min, no audio, no paper. */
function readTick() {
  if (!resumed || !onRead) return;
  if (typeof guideOn !== 'undefined' && guideOn) return;   // v9: the guide is not reading
  if (audioPlaying()) return;
  const a = rs.active;
  if (a && a.kind === 'paper') return;
  if (performance.now() - lastAct > 180000) return;
  const next = a ?? { kind: 'app', start: Date.now(), sec: 0, from: Progress.nextFrom(rs.stop) };
  rs.active = { ...next, sec: next.sec + 1 };
  sessionRead++;
  if (sessionRead % 5 === 0) paintProgress();
}

function addRecord(kind, start, sec, from, to) {
  const it = Progress.record(idx, kind, start, sec, from, to, today());
  if (!it) return;
  rs.sessions = Progress.append(rs.sessions, it);
  PLog.log(`Khatma record ${kind} ${from}-${to} sec=${sec} read=${it.read} khatma=${it.khatma}`);
  if (it.khatma) setTimeout(checkKhatma, 0);
}
/** 0.10: close an app session at [to]; no ground while still on the finished 286. */
function closeApp(a, to) {
  if (Progress.creditable(rs.stop, to)) { addRecord('app', a.start, a.sec, a.from, to); return; }
  const t = Progress.timeOnly('app', a.start, a.sec, a.from, to, today());
  if (t) rs.sessions = Progress.append(rs.sessions, t);
}
/** He says he stopped at n: closes the open app session (or stores paper = [kind, start, sec]). */
function setStop(n, paper) {
  const from = Progress.nextFrom(rs.stop);
  if (paper) addRecord(paper[0], paper[1], paper[2], from, n);
  else {
    const a = rs.active;
    if (a && a.kind === 'app') { closeApp(a, n); rs.active = null; }
    else if (Progress.markFinishes(rs.stop, n)) addRecord('mark', Date.now(), 0, from, n);
  }
  if (rs.stop === 286 && n < 286) rs.goal = rs.goal.copy({ from: today(), startMs: Date.now() });
  rs.stop = n;
  rs.pendingAsk = null;
  askedThisSession = false;
  sessionRead = 0;
  paintProgress();
  toast(s('saved', num(n)));
}
/** 0.8: ask only after >= 30 s of reading on the Read tab that went past the bookmark (or with no bookmark yet). */
const shouldAsk = () => sessionRead >= 30 && !askedThisSession && onRead && lastSeen() > (rs.stop ?? 0);
function pickMyself() { showTab(true); toast(s('pick_hint'), 5000); }

/** On open: he read last time without marking. */
function showAsk(n) {
  rs.pendingAsk = null;
  askedThisSession = true;
  const st = rs.stop;
  const yes = { label: s('yes'), primary: true, on: () => setStop(n) };
  const pick = { label: s('pick_myself'), on: pickMyself };
  if (st != null && st < n) dialog({ id: 'ask', title: s('ask_past_title', num(st), num(n)), buttons: [{ label: s('still_at', num(st)) }, pick, yes] });
  else dialog({ id: 'ask', title: s('ask_title', num(n)), message: s('ask_why'), buttons: [{ label: s('not_now') }, pick, yes] });
}

/**
 * Leaving the app. Android has two ways out: Back (0.8: asks «وقفت فين؟» before closing) and Home (onStop: the
 * ayah is kept in pendingAsk and asked about on the next open). An iPhone has no Back, and a page that is being
 * hidden cannot show a dialog. So leaving = Android's Home path: 'visibilitychange' → hidden (home swipe, app
 * switcher, lock) and 'pagehide' (closed) both run onStop; the next 'visible' (or the next start, if iOS killed the
 * page) runs onStart, which asks with the same three answers.
 */
function onStop() {
  if (stopped) return;
  stopped = true; resumed = false;
  if (shouldAsk()) rs.pendingAsk = lastSeen();
  savePlace();
  PLog.log('onStop pendingAsk=' + rs.pendingAsk);
}
function onStart() {
  stopped = false; resumed = document.visibilityState === 'visible';
  sessionRead = 0; askedThisSession = false; lastAct = performance.now();
  paintProgress();
  const n = rs.pendingAsk;
  if (n != null) setTimeout(() => showAsk(n), 0);
}

function paperStart() {
  const a = rs.active;
  if (a && a.kind === 'app' && a.sec >= 10) closeApp(a, Math.max(a.from, firstVisibleAyah()));
  rs.active = { kind: 'paper', start: Date.now(), sec: 0, from: Progress.nextFrom(rs.stop) };
  paintProgress();
}

function fillSelect(sel, lo, hi, v) {
  sel.innerHTML = '';
  for (let i = lo; i <= hi; i++) sel.add(new Option(num(i), i));
  sel.value = String(Math.min(hi, Math.max(lo, v)));
}

/** Paper finished (finish) or a past session: last page (or ayah) + minutes. */
function openPaper(finish) {
  const body = $('paperBody').content.cloneNode(true).firstElementChild;
  const q = sel => body.querySelector(sel);
  const pPage = q('.pPage'), pAyah = q('.pAyah'), ayahRow = q('.pAyahRow'), pMin = q('.pMin'), err = q('.pErr');
  const first = pages[0].page, last = pages[pages.length - 1].page;
  fillSelect(pPage, first, last, rs.stop ? pageOfAyah(rs.stop) : first);
  const fillAyat = () => {
    const ns = pages.find(p => p.page === +pPage.value).verses.map(v => v.n);
    fillSelect(pAyah, ns[0], ns[ns.length - 1], ns[ns.length - 1]);
  };
  fillAyat();
  pPage.onchange = fillAyat;
  q('.pToAyah').onclick = e => { e.currentTarget.hidden = true; ayahRow.hidden = false; };
  const a = rs.active;
  if (finish && a) {
    const m = Math.max(1, Math.round((Date.now() - a.start) / 60000));
    pMin.value = num(m);
    q('.pLong').hidden = !(m > 120);
  }
  dialog({ id: 'paper', title: s(finish ? 'paper_q' : 'past_session'), body, buttons: [
    { label: s('skip') },
    { label: s('save'), primary: true, keep: true, on: () => {
      const m = KhatmCore._jvm.toIntOrNull(KhatmCore._jvm.kTrim(pMin.value));
      if (m == null || m < 1 || m > 300) { err.textContent = s('min_err'); err.hidden = false; pMin.focus(); return false; }
      const p = pages.find(x => x.page === +pPage.value);
      const n = !ayahRow.hidden ? +pAyah.value : p.verses[p.verses.length - 1].n;
      const act = rs.active;
      const start = finish && act ? act.start : Date.now();
      if (finish) rs.active = null;
      closeDialog();
      setStop(n, [finish ? 'paper' : 'past', start, 60 * m]);
      return true;
    } },
  ] });
}

function openGoal() {
  const body = $('goalBody').content.cloneNode(true).firstElementChild;
  const q = sel => body.querySelector(sel);
  const group = q('.gScope'), gDays = q('.gDays'), gPpd = q('.gPpd'), preview = q('.gPreview');
  const g = rs.goal;
  scopes.forEach(sc => {
    const l = document.createElement('label'); l.className = 'radio t';
    l.innerHTML = '<input type="radio" name="gScope"><span></span>';
    l.firstChild.value = sc; l.lastChild.textContent = scopeName(sc);
    group.appendChild(l);
  });
  (group.querySelector(`input[value="${scopes.includes(g.scope) ? g.scope : 'surah'}"]`)).checked = true;
  fillSelect(gDays, 1, 90, g.days); fillSelect(gPpd, 1, 48, g.pages);
  const scope = () => group.querySelector('input:checked').value;
  const refresh = () => {
    const sc = scope(), isPg = sc === 'pages';
    q('.gDaysRow').hidden = isPg; q('.gPpdRow').hidden = !isPg;
    const lps = Progress.stats(idx, rs.sessions, g, rs.stop, today()).lps;
    let per;
    if (isPg) per = +gPpd.value * idx.page;
    else { const r = idx.range(sc); per = idx.letters(r[0], r[1]) / +gDays.value; }
    preview.textContent = s('per_day', pg(per / idx.page), num(Progress.minsFor(per, lps)));
  };
  group.onchange = gDays.onchange = gPpd.onchange = refresh;
  refresh();
  dialog({ id: 'goal', title: s('goal_title'), body, buttons: [
    { label: s('cancel') },
    { label: s('save'), primary: true, on: () => { rs.goal = new Goal(scope(), +gDays.value, +gPpd.value, today(), Date.now()); paintProgress(); } },
  ] });
}

// =====================================================================================================================
// 0.10: khatma card, new khatma, index jumps
// =====================================================================================================================
const lastKhatmaKey = () => { const k = [...rs.sessions].reverse().find(x => x.khatma); return k ? k.start + k.sec * 1000 : 0; };
function checkKhatma() {
  const key = lastKhatmaKey();
  if (key === 0 || key === Number(DB.raw('khatmaSeenAt') ?? 0)) return false;
  DB.setRaw('khatmaSeenAt', String(key));
  const ss = rs.sessions;
  let i = ss.length - 1; while (i >= 0 && !ss[i].khatma) i--;
  const n = Progress.khatmas(ss), d = Progress.khatmaDays(ss, i);
  dialog({ id: 'khatma', title: s('khatma_title', num(n)), message: s('khatma_days', num(d), dayWord(d)), buttons: [
    { label: s('khatma_new_goal'), on: () => restartKhatma(true) },
    { label: s('khatma_later') },
    { label: s('khatma_new'), primary: true, on: () => restartKhatma(false) },
  ] });
  return true;
}
function offerRestart() { if (rs.stop !== 286) return; toast(s('khatma_waiting'), 8000, s('khatma_new'), () => restartKhatma(false)); }
function restartKhatma(newGoal) {
  const a = rs.active;
  if (a && a.kind === 'app') { if (a.sec >= 10) closeApp(a, lastSeen()); rs.active = null; }
  rs.stop = null; rs.pendingAsk = null;
  rs.goal = rs.goal.copy({ from: today(), startMs: Date.now() });
  askedThisSession = false; sessionRead = 0;
  showTab(true);
  jumpTo(1);
  toast(s('khatma_started', num(Progress.khatmas(rs.sessions) + 1)), 4000);
  if (newGoal) openGoal();
}
/** A jump is navigation, not reading: close the open app session at the last ayah seen, start the next at the target. */
function splitSessionForJump(target) {
  const a = rs.active;
  if (a && a.kind !== 'app') return;
  const seen = lastSeen();
  if (a && a.sec >= 10) closeApp(a, seen);
  rs.active = { kind: 'app', start: Date.now(), sec: 0, from: Progress.fromAfterJump(rs.stop, target) };
}
function jumpTo(n) {
  splitSessionForJump(n);
  lastDrag = performance.now();
  const pi = pages.findIndex(p => p.verses.some(v => v.n === n));
  if (!screens.length) { store.set('place', { page: pages[pi].page, w: n === 1 ? 0 : pageInfo[pi].starts[n] }); return; }
  if (n === 1) { if (cur !== 0) { cur = 0; render(); } } else goTo(screenOf(pages[pi].page, pageInfo[pi].starts[n]), false);
  savePlace();
}
function jumpToPage(page) {
  lastDrag = performance.now();
  const p = pages.find(x => x.page === page), first = p.verses[0].n;
  if (!screens.length || page === pages[0].page) { jumpTo(first); return; }
  splitSessionForJump(first);
  goTo(screenOf(page, 0), false);
  savePlace();
}

function openIndex() {
  const here = firstVisibleAyah(), herePage = screens[cur] ? screens[cur].page : pageOfAyah(here), stop = rs.stop;
  const go = n => { closePanels(); jumpTo(n); };
  const numEt = $('iNum'), err = $('iErr');
  numEt.value = ''; err.hidden = true;
  const goNum = () => { const n = IndexData.parseAyah(numEt.value || ''); if (n == null) { err.textContent = s('index_bad'); err.hidden = false; return; } go(n); };
  numEt.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); goNum(); } };
  $('iGo').onclick = goNum;
  $('iFirst').onclick = () => go(1);
  $('iMark').textContent = stop != null ? `${s('index_bookmark')} · ${num(stop)}` : s('index_bookmark');
  $('iMark').disabled = stop == null;
  $('iMark').onclick = () => { if (stop != null) go(stop); };
  $('iNewKhatma').hidden = stop !== 286;
  $('iNewKhatma').onclick = () => { closePanels(); restartKhatma(false); };
  const marks = IndexData.marks(verses, idx);
  const markName = { juz1: 'mark_juz1', juz2: 'mark_juz2', juz3: 'mark_juz3', half: 'mark_half' };
  const stopPage = stop != null ? pageOfAyah(stop) : null;
  const list = $('iList');
  const showPages = () => {
    list.className = 'grid'; list.innerHTML = '';
    for (const p of pages) {
      const b = document.createElement('button');
      b.className = 'cell t' + (p.page === stopPage ? ' stop' : '') + (p.page === herePage ? ' here' : '');
      const m = (marks.get(p.page) || []).map(k => (k.startsWith('hizb') ? s('mark_hizb', num(+k.slice(4))) : s(markName[k]))).join(' ');
      b.innerHTML = '<span class="n"></span>' + (m ? '<span class="m"></span>' : '');
      b.firstChild.textContent = num(p.page); if (m) b.lastChild.textContent = m;
      b.setAttribute('aria-label', s('index_page', num(p.page)));
      b.onclick = () => { closePanels(); jumpToPage(p.page); };
      list.appendChild(b);
    }
    list.querySelector('.here')?.scrollIntoView({ block: 'nearest' });
  };
  const showAyat = () => {
    list.className = 'rows'; list.innerHTML = '';
    for (const v of verses) {
      const r = document.createElement('button');
      r.className = 'row' + (v.n === stop ? ' stop' : '');
      r.innerHTML = '<span class="n t"></span><span class="w"></span><span class="p t"></span>';
      r.children[0].textContent = num(v.n); r.children[1].textContent = IndexData.firstWords(v.text);
      r.children[2].textContent = s('index_page', num(v.page));
      r.setAttribute('aria-label', num(v.n));
      r.onclick = () => go(v.n);
      list.appendChild(r);
    }
    list.scrollTop = list.children[Math.max(0, here - 1 - 2)].offsetTop - list.offsetTop;
  };
  const tabs = document.querySelectorAll('#iTabs button');
  tabs.forEach(b => { b.onclick = () => { tabs.forEach(x => x.classList.toggle('on', x === b)); (b.dataset.t === 'ayat' ? showAyat : showPages)(); }; });
  tabs.forEach(x => x.classList.toggle('on', x.dataset.t === 'pages'));
  openPanel('indexSheet');
  showPages();
}

// =====================================================================================================================
// «🔖 وقفت هنا» while text is selected (Safari allows no custom item in its own menu: a button shows instead)
// =====================================================================================================================
let selAyah = null;
function selectionAyah() {
  const g = getSelection();
  if (!g || g.isCollapsed || !g.rangeCount || !onRead) return null;
  const r = g.getRangeAt(0);
  const slide = r.commonAncestorContainer.parentElement?.closest?.('.slide[data-screen]') ??
    (r.commonAncestorContainer.closest?.('.slide[data-screen]'));
  if (!slide) return null;
  // the ayah where the selection ends (Android: the char before selectionEnd)
  const ays = [...slide.querySelectorAll('.ay')].filter(ay => g.containsNode(ay, true));
  for (let i = ays.length - 1; i >= 0; i--) {
    const t = document.createRange(); t.setStart(ays[i], 0); t.setEnd(r.endContainer, r.endOffset);
    if (r.compareBoundaryPoints(Range.END_TO_START, t) <= 0 && t.toString().trim().length) return +ays[i].dataset.n;
  }
  return ays.length ? +ays[0].dataset.n : null;
}
function setupSelMark() {
  const b = $('selMark');
  document.addEventListener('selectionchange', () => { selAyah = selectionAyah(); b.hidden = selAyah == null; });
  // keep the selection alive while the button is pressed (iOS clears it on a tap elsewhere)
  b.addEventListener('pointerdown', e => e.preventDefault());
  b.addEventListener('mousedown', e => e.preventDefault());
  b.onclick = () => { const n = selAyah; if (n == null) return; getSelection().removeAllRanges(); b.hidden = true; setStop(n); };
}

// =====================================================================================================================
// generic dialog (MaterialAlertDialog, kept right to left in English too: buttons never move)
// buttons = [neutral?, negative, positive]: drawn start → end, so the positive one sits at the end like Android RTL.
// =====================================================================================================================
let dlgCancel = null;
function dialog({ id, title, message, body, items, buttons = [], onCancel }) {
  const d = $('dlg');
  d.dataset.id = id || '';
  $('dlgTitle').textContent = title || '';
  $('dlgMsg').textContent = message || ''; $('dlgMsg').hidden = !message;
  const bx = $('dlgBody'); bx.innerHTML = '';
  if (body) { body.querySelectorAll('[data-s]').forEach(el => { el.textContent = s(el.dataset.s); }); bx.appendChild(body); }
  const it = $('dlgItems'); it.innerHTML = '';
  (items || []).forEach(x => { const b = document.createElement('button'); b.className = 't'; b.textContent = x.label; b.onclick = () => { closeDialog(); x.on?.(); }; it.appendChild(b); });
  const row = $('dlgBtns'); row.innerHTML = '';
  buttons.forEach(x => {
    const b = document.createElement('button'); b.className = (x.primary ? 'primary' : 'plain') + ' t'; b.textContent = x.label;
    b.onclick = () => { if (x.keep) { x.on?.(); return; } closeDialog(); x.on?.(); };
    row.appendChild(b);
  });
  row.hidden = !buttons.length;
  dlgCancel = onCancel || null;
  d.hidden = false; $('dlgBack').hidden = false;
}
function closeDialog() { $('dlg').hidden = true; $('dlgBack').hidden = true; dlgCancel = null; }

// =====================================================================================================================
// painting «تقدمي» (MainActivity 1297-1507, 844-951)
// =====================================================================================================================
function showTab(read) {
  onRead = read;
  if (!read) setBars(true);   // v8: the bars hide only on the Read tab
  $('readTab').hidden = !read; $('meTab').hidden = read;
  $('tabRead').classList.toggle('on', read); $('tabMe').classList.toggle('on', !read);
  for (const id of ['smaller', 'bigger', 'indexBtn']) $(id).hidden = !read;   // Android: View.GONE
  if (read) { gBar?.hide(); tBar?.hide(); }
  paintProgress();
  if (!read) { $('meTab').scrollTop = 0; animateHero(); }
}

function paintProgress() {
  if (!idx) return;
  const td = today(), goal = rs.goal;
  const st = Progress.stats(idx, rs.sessions, goal, rs.stop, td);
  const readP = st.readToday / idx.page, goalP = st.perDay / idx.page;
  const pct = st.done ? 1000 : st.perDay <= 0 ? 0 : Math.min(1000, Math.round(1000 * st.readToday / st.perDay));
  const portionDone = st.done || (st.perDay > 0 && st.readToday >= st.perDay);
  const label = st.done ? s('goal_done') : portionDone ? s('today_done') : s('today_pages', pg(readP), pg(goalP));
  setText('todayLabel', label);
  $('todayBar').firstElementChild.style.width = (pct / 10) + '%';
  $('todayBar').setAttribute('aria-label', s('cd_today_bar') + ': ' + label);
  $('todayBar').dataset.pct = pct;
  if (onRead) return;
  const goalTxt = goal.scope === 'pages' ? s('pages_goal', num(goal.pages)) : s('goal_text', scopeName(goal.scope), num(goal.days) + ' ' + dayWord(goal.days));
  setText('meGoalTxt', goalTxt);
  paintHero(td, st, goal, readP, goalP, goalTxt);
  setText('meToday', st.done ? s('goal_done') : s('today_big', pg(readP), pg(goalP)));
  const left = Progress.minsFor(Math.max(0, st.perDay - st.readToday), st.lps);
  setText('meLeft', s('left_min', num(left))); $('meLeft').hidden = st.done || left === 0;
  const lis = rs.listenedSec(td) + (Rec.since ? Math.trunc((performance.now() - Rec.since) / 1000) : 0);
  setText('meListen', s('listened', num(Math.round(lis / 60)))); $('meListen').hidden = lis < 30;
  const perMin = Progress.minsFor(st.perDay, st.lps);
  setText('meGoalSub', st.done ? s('goal_done') : goal.scope === 'pages' ? s('pages_goal_min', num(perMin))
    : s('days_left', num(st.daysLeft ?? 1) + ' ' + dayWord(st.daysLeft ?? 1)) + ' · ' + s('per_day', pg(goalP), num(perMin)));
  const a = rs.active, paper = !!a && a.kind === 'paper';
  $('paperRunTxt').hidden = !paper;
  if (paper) setText('paperRunTxt', s('paper_running', num(Math.trunc((Date.now() - a.start) / 60000))));
  $('paperStart').hidden = paper; $('paperFinish').hidden = !paper;
  setText('mePace', s('pace_val', pg(Progress.minutesPerPage(idx, st.lps))));
  setText('mePaceSub', !st.measured ? s('pace_guess') : st.n === 2 ? s('pace_from_two') : s('pace_from', num(st.n)));
  paintWeek(td, goalP);
  setText('meKhatmas', num(Progress.khatmas(rs.sessions)));
  setText('meAyah', s('ayah_of', num(rs.stop ?? firstVisibleAyah()), num(286)));
  paintInsights(td, st);
}
function setText(id, t) { const e = $(id); if (e.textContent !== t) e.textContent = t; }

function paintHero(td, st, goal, readP, goalP, goalTxt) {
  const gf = Progress.goalFraction(idx, st, goal, rs.stop, rs.sessions, td), tf = Progress.todayFraction(st);
  heroGoalF = gf; heroTodayF = tf;
  setText('heroGoal', goalTxt);
  heroGoalRest = st.done ? ' ✔' : goal.scope === 'pages' ? ' · ' + s('hero_week')
    : ' · ' + s('days_left', num(st.daysLeft ?? 1) + ' ' + dayWord(st.daysLeft ?? 1));
  setText('heroTodayVal', st.done || tf >= 1 ? '✔' : s('today_big', pg(readP), pg(goalP)));
  if (!gBar) {
    gBar = new GoalBar($('heroGoalBar'), '--primary', 12);
    tBar = new GoalBar($('heroTodayBar'), '--mark', 8);
    gBar.onValue = f => setText('heroGoalVal', s('percent', num(Math.round(f * 100))) + heroGoalRest);
  }
  $('heroGoalBar').setAttribute('aria-label', s('hero_goal') + ' ' + s('percent', num(Math.round(gf * 100))) + heroGoalRest);
  $('heroTodayBar').setAttribute('aria-label', s('hero_today') + ' ' + $('heroTodayVal').textContent);
  $('heroGoalBar').dataset.f = gf; $('heroTodayBar').dataset.f = tf;
  gBar.set(heroGoalF); tBar.set(heroTodayF);
  if (!gBar.running) gBar.onValue(gBar.shown);
  // the encouraging line: the fixed Egyptian line, then (P5, with a key) the AI line once it passes the guard
  const state = Progress.cheerState(gf, tf, st.done);
  $('heroCheer').dataset.state = state;
  setText('heroCheer', s({ done: 'cheer_done', today: 'cheer_today', almost: 'cheer_almost', half: 'cheer_half', started: 'cheer_started' }[state] || 'cheer_zero'));
  if (typeof P5 !== 'undefined' && P5.ready) P5.cheer(td, st, gf, tf, state);
}

/** Opening «تقدمي»: goal bar sweeps in 1.3 s with its % counting up, the today bar 80 ms later in 1.1 s, then the line rises 16 px and fades in (1.0 s, delay 0.7 s). */
function animateHero() {
  gBar.play(heroGoalF, 0, 1300);
  tBar.play(heroTodayF, 80, 1100);
  const c = $('heroCheer');
  c.style.transition = 'none'; c.style.opacity = '0'; c.style.transform = 'translateY(16px)';
  clearTimeout(heroCheerT);
  if (!motionOn()) { c.style.opacity = '1'; c.style.transform = 'none'; return; }
  void c.offsetWidth;
  c.style.transition = 'opacity 1000ms cubic-bezier(.16,1,.3,1) 700ms, transform 1000ms cubic-bezier(.16,1,.3,1) 700ms';
  c.style.opacity = '1'; c.style.transform = 'translateY(0)';
}

/** Seven bars, oldest at the start (right in RTL), today at the end; height = pages read that day. */
function paintWeek(td, goalP) {
  const week = $('week'); week.innerHTML = '';
  const days = [6, 5, 4, 3, 2, 1, 0].map(k => Days.minus(td, k));
  const vals = days.map(d => Progress.pagesOn(idx, rs.sessions, d));
  const top = Math.max(goalP, Math.max(...vals), 0.1);
  days.forEach((d, i) => {
    const col = document.createElement('div'); col.className = 'col';
    const h = Math.max(Math.trunc((vals[i] / top) * 80), vals[i] > 0 ? 3 : 1);
    const bar = document.createElement('div'); bar.className = 'bar' + (d === td ? ' today' : ''); bar.style.height = h + 'px';
    const lb = document.createElement('div'); lb.className = 'wd t'; lb.textContent = s('wd_' + Days.weekday(d));
    col.append(bar, lb);
    col.setAttribute('aria-label', s('wd_' + Days.weekday(d)) + ' ' + pg(vals[i]));
    col.dataset.day = d; col.dataset.pages = vals[i];
    week.appendChild(col);
  });
}

function prediction(td, st) {
  const next = rs.stop === 286;
  const remaining = next ? idx.total : idx.letters(Progress.nextFrom(rs.stop), 286);
  const rate = Insights.rate(rs.days, td);
  const need = st.done || rs.goal.scope === 'pages' || st.perDay <= 0 ? null : st.perDay / idx.page;
  return { remaining, rate, finish: Insights.finishDay(remaining, rate, td), next, need };
}

function paintInsights(td, st) {
  const p = prediction(td, st);
  setText('meFinish', p.finish == null ? s('finish_none') : p.finish === td && !p.next ? s('finish_today')
    : p.next ? s('finish_next_on', dateText(p.finish)) : s('finish_on', dateText(p.finish)));
  $('meFinish').dataset.day = p.finish ?? '';
  setText('meFinishSub', s('finish_sub', pg(p.rate / idx.page)) + (p.need != null ? '\n' + s('finish_need', pg(p.need)) : ''));
  if (typeof P5 !== 'undefined' && P5.ready) P5.paintAi(td); else { $('meAiBtn').hidden = true; $('meAiText').hidden = true; }   // P5: the helper
  const days = rs.days, sk = Insights.streaks(days, td);
  setText('meStreak', sk.current > 0 ? s('streak_now', num(sk.current), dayWord(sk.current)) : s('streak_zero'));
  const from84 = Days.minus(td, 83);
  const readDays = Object.values(days).filter(d => d.reading && d.day >= from84).length;
  const sub = s('streak_sub', num(sk.longest), dayWord(sk.longest), num(readDays));
  setText('meStreakSub', sub);
  const shades = {}; for (const k in days) shades[k] = Insights.shade(days[k], idx);
  heat.today = td; heat.shades = shades; heat.draw();
  $('meHeat').setAttribute('aria-label', sub);
  showDay(shownDay ?? td);
  const k = Insights.khatmaStats(rs.sessions);
  $('meKhatmaStats').hidden = !(k.count > 0);
  if (k.count > 0) setText('meKhatmaStats', s('khatma_stats', pg(k.avgDays), dayWord(Math.max(1, Math.round(k.avgDays))), num(k.fastestDays), dayWord(k.fastestDays)));
}

const heat = {
  today: '2026-01-01', shades: {}, selected: null,
  draw() {
    const c = $('meHeat'), W = c.clientWidth, dpr = devicePixelRatio || 1;
    if (!W) return;
    const gap = 3, cs = (W - gap * 11) / 12, H = cs * 7 + gap * 6;
    c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); c.style.height = H + 'px';
    const x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
    Heat.draw(x, 0, 0, W, gap, this.today, this.shades, this.selected, cssVar('--text'));
  },
  tap(e) {
    const c = $('meHeat'), r = c.getBoundingClientRect(), W = r.width, gap = 3, cs = (W - gap * 11) / 12;
    const col = Heat.weeks - 1 - Math.trunc((e.clientX - r.left) / (cs + gap)), rw = Math.trunc((e.clientY - r.top) / (cs + gap));
    if (col < 0 || col >= Heat.weeks || rw < 0 || rw > 6) return;
    const day = Heat.dayAt(this.today, col, rw);
    if (day > this.today) return;
    this.selected = day; shownDay = day; this.draw(); showDay(day);
  },
};

/** Sessions of a day under the heatmap: time · kind · ayat · minutes, each with a delete button (0.15). */
function showDay(day) {
  setText('meDayTitle', dateText(day));
  $('meDayTitle').dataset.day = day;
  const list = $('meDayList'); list.innerHTML = '';
  const row = t => { const p = document.createElement('p'); p.className = 'dayRow t'; p.textContent = t; list.appendChild(p); };
  const ss = rs.sessions.filter(x => x.day === day);
  for (const x of ss) {
    const kind = s({ paper: 'kind_paper', past: 'kind_past', mark: 'kind_mark' }[x.kind] || 'kind_app');
    const what = x.read <= 0 ? s('review') : x.from === x.to ? s('ayah_one', num(x.to))
      : x.to < x.from ? s('ayat_range', num(x.from), num(286)) + ' + ' + s('ayat_range', num(1), num(x.to))
      : s('ayat_range', num(x.from), num(x.to));
    const t = s('day_row', timeText(x.start), kind, what, num(Math.round(x.sec / 60)));
    const line = document.createElement('div'); line.className = 'dayLine';
    const p = document.createElement('p'); p.className = 'dayRow t'; p.textContent = t;
    const del = document.createElement('button'); del.className = 'del'; del.textContent = '🗑';
    del.setAttribute('aria-label', s('del_desc'));
    del.onclick = () => askDelete(x, t);
    line.append(p, del); list.appendChild(line);
  }
  const d = rs.days[day];
  if (!ss.length && d && d.reading) row(s('day_old', pg(d.letters / idx.page), num(Math.round((d.appS + d.paperS) / 60))));
  const lis = rs.listenedSec(day);
  if (lis >= 30) row(s('day_listen', num(Math.round(lis / 60))));
  if (!list.childElementCount) row(s('day_none'));
}

function askDelete(x, text) {
  dialog({ id: 'delete', title: s('del_title'), message: s('del_msg', text), buttons: [
    { label: s('cancel') },
    { label: s('del_ok'), primary: true, on: () => {
      if (rs.deleteSession(x)) {
        PLog.log(`Log deleted ${x.kind} ${x.day} ${x.from}..${x.to} read=${x.read} sec=${x.sec} khatma=${x.khatma}`);
        DB.setRaw('khatmaSeenAt', String(lastKhatmaKey()));
        toast(s('del_done'));
      }
      paintProgress();
    } },
  ] });
}

// =====================================================================================================================
// share: a 1080 × 1350 image (Android shareProgress), through the iPhone share sheet; a download where it has none
// =====================================================================================================================
function shareImage() {
  const w = 1080, h = 1350, td = today();
  const st = Progress.stats(idx, rs.sessions, rs.goal, rs.stop, td), p = prediction(td, st), sk = Insights.streaks(rs.days, td);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.fillStyle = cssVar('--bg'); x.fillRect(0, 0, w, h);
  x.direction = 'rtl'; x.textAlign = 'center'; x.textBaseline = 'top';
  let y = 72;
  const font = getComputedStyle(document.body).fontFamily;
  const line = (t, px, color, bold, top = 0) => {
    y += top; x.font = `${bold ? '700 ' : ''}${px}px ${font}`; x.fillStyle = color;
    // wrap at the 936 px content width, like the TextView
    const words = t.split(' '), lines = []; let cur_ = '';
    for (const wd of words) { const tryL = cur_ ? cur_ + ' ' + wd : wd; if (x.measureText(tryL).width > w - 144 && cur_) { lines.push(cur_); cur_ = wd; } else cur_ = tryL; }
    lines.push(cur_);
    for (const l of lines) { x.fillText(l, w / 2, y); y += Math.round(px * 1.17); }
  };
  line(s('app_name'), 72, cssVar('--primary'), true);
  line(s('share_khatmas', num(Progress.khatmas(rs.sessions))), 96, cssVar('--text'), true, 40);
  line(sk.current > 0 ? s('streak_now', num(sk.current), dayWord(sk.current)) : s('streak_zero'), 48, cssVar('--text'), false, 16);
  const pages84 = Object.values(rs.days).filter(d => d.day >= Days.minus(td, 83)).reduce((t, d) => t + d.letters, 0) / idx.page;
  line(s('share_pages', pg(pages84)), 40, cssVar('--muted'), false, 8);
  y += 56;
  const shades = {}; for (const k in rs.days) shades[k] = Insights.shade(rs.days[k], idx);
  y += Heat.draw(x, 72, y, w - 144, 8, td, shades, null, cssVar('--text'));
  if (p.finish) line(p.next ? s('finish_next_on', dateText(p.finish)) : s('finish_on', dateText(p.finish)), 40, cssVar('--text'), false, 56);
  // synchronous PNG → File, so navigator.share still runs inside the tap (Safari needs the user gesture)
  const url = c.toDataURL('image/png'), bin = atob(url.split(',')[1]), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  const file = new File([u8], 'progress.png', { type: 'image/png' });
  PLog.log('Share image ' + file.size + ' bytes');
  window.khatm.lastShare = { size: file.size, url };
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    navigator.share({ files: [file], text: s('share_text') }).catch(e => PLog.log('share ' + e.name));
  } else {
    const a = document.createElement('a'); a.href = url; a.download = 'progress.png';
    document.body.appendChild(a); a.click(); a.remove();
    toast(s('share_saved'));
  }
}

// =====================================================================================================================
// start
// =====================================================================================================================
const P4 = {
  get onRead() { return onRead; },
  init() {
    idx = new LetterIndex(verses);
    // 0.10: khatmas finished before this version are not celebrated again
    if (DB.raw('khatmaSeenAt') == null) DB.setRaw('khatmaSeenAt', String(lastKhatmaKey()));
    $('goalBtn').onclick = openGoal;
    $('paperStart').onclick = paperStart;
    $('paperFinish').onclick = () => openPaper(true);
    $('pastBtn').onclick = () => openPaper(false);
    $('shareBtn').onclick = shareImage;
    $('meHeat').addEventListener('click', e => heat.tap(e));
    $('dlgBack').onclick = () => { const f = dlgCancel; closeDialog(); f?.(); };
    // legend «أقل ■■■■■ أكتر»
    const lg = $('meLegend'); lg.innerHTML = '';
    const lab = k => { const e = document.createElement('span'); e.className = 't'; e.textContent = s(k); return e; };
    lg.appendChild(lab('legend_less'));
    Heat.colors().forEach(c => { const e = document.createElement('i'); e.style.background = c; lg.appendChild(e); });
    lg.appendChild(lab('legend_more'));
    for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart']) document.addEventListener(ev, () => { lastAct = performance.now(); }, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') onStop(); else onStart(); });
    addEventListener('pagehide', onStop);
    addEventListener('pageshow', e => { if (e.persisted) onStart(); });
    matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { P4.applyLang(); });
    new ResizeObserver(() => { heat.draw(); gBar?.draw(); tBar?.draw(); }).observe($('meTab'));
    setupSelMark();
    setInterval(readTick, 1000);
    P4.ready = true;
    showTab(true);
    onStart();
    setTimeout(() => { if (!checkKhatma() && rs.stop === 286) offerRestart(); }, 1200);
  },
  applyLang() {
    if (!P4.ready) return;
    const lg = $('meLegend'); if (lg.children.length) { lg.firstChild.textContent = s('legend_less'); lg.lastChild.textContent = s('legend_more'); [...lg.querySelectorAll('i')].forEach((e, i) => { e.style.background = Heat.colors()[i]; }); }
    paintProgress();
  },
  setStop, openIndex, showTab, paintProgress, rs, DB, jumpTo, jumpToPage, openGoal, openPaper, shareImage, checkKhatma,
  lastSeen, firstVisibleAyah, onStart, onStop, readTick, dialog, closeDialog,
  get idx() { return idx; }, get sessionRead() { return sessionRead; }, set lastAct(v) { lastAct = v; }, get heat() { return heat; },
};
window.khatm.p4 = P4;
