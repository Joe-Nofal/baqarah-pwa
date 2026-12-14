// Khatm al-Baqarah PWA v10 (10 Dec: bars float over the text, Joe; Android 0.18 twin). v8 (9 Dec: whole ayat per screen, mushaf page view, tap hides the bars; SPEC-v8-reading-v1.md). v5 (P5 Settings in settings.js; P1 shell + text, P2 player, P3 pure rules in core.js, P4 progress in progress.js). Port of Android 0.15 (android/app_v15): Core.kt, Screens.kt,
// PageText.kt, IndexData.kt (quarters) and the reading part of MainActivity. Quran text only ever comes from
// assets/ (byte-identical to the Android assets; test T6), never typed here (test T3).
'use strict';

// ---------- strings (Android res/values + values-en) ----------
const STR = {
  ar: {
    app_name: 'ختم سورة البقرة', top_bar: 'البقرة · ص %1', page_divider: 'صفحة %1', page_part: '%1 · شاشة %2 من %3',
    part_label: 'الجزء %1 · الحزب %2', part_quarter: '%1 · %2', surah_header: 'سورة البقرة',
    font_smaller: 'أ−', font_bigger: 'أ+', cd_smaller: 'تصغير الخط', cd_bigger: 'تكبير الخط',
    cd_index: 'افتح الفهرس', cd_settings: 'الإعدادات', tab_read: 'القراءة', tab_me: 'تقدمي',
    install_help: 'عشان تثبّت التطبيق: دوس زر المشاركة ⬆︎ وبعدين «إضافة إلى الشاشة الرئيسية».', install_ok: 'تمام',
    settings_title: 'الإعدادات', language: 'اللغة', close: 'إغلاق',
    reciter: 'عبد الرحمن الشحات', sheet_title: 'الآية %1', mode_ayah: 'الآية', mode_from_here: 'من هنا إلى آخر السورة',
    mode_half: 'نصف الصفحة', mode_page: 'الصفحة', mode_range: 'من آية إلى آية…', repeat: 'التكرار', speed: 'السرعة',
    percent: '%1٪', times: '×%1', range_title: 'اختر الآيات', range_from: 'من الآية', range_to: 'إلى الآية',
    ok: 'تم', cancel: 'إلغاء', cd_play: 'تشغيل', cd_pause: 'إيقاف مؤقت', cd_prev: 'الآية السابقة', cd_next: 'الآية التالية',
    now_ayah: 'الآية %1', dl_dialog_title: 'تنزيل التلاوة',
    dl_body: 'لسماع الآيات تحتاج تلاوة الشيخ عبد الرحمن الشحات لسورة البقرة (٥٧ م.ب). تُنزَّل مرة واحدة، وتعمل بعدها بدون إنترنت.\nالمصدر: mp3quran.net',
    dl_start: 'تنزيل', dl_later: 'لاحقًا', dl_hide: 'إخفاء', dl_progress: 'تم %1 من %2 م.ب', dl_done: 'اكتمل التنزيل',
    dl_failed: 'تعذّر التنزيل. حاول مرة أخرى.', dl_check: 'جاري التأكد من الملف…',
    long_more: '↓ الآية مستمرة — مرّر للأسفل',
  },
  en: {
    app_name: 'Khatm al-Baqarah', top_bar: 'Al-Baqarah · p. %1', page_divider: 'Page %1', page_part: '%1 · screen %2 of %3',
    part_label: 'Juz %1 · Hizb %2', part_quarter: '%1 · %2', surah_header: 'Surat al-Baqarah',
    font_smaller: 'A−', font_bigger: 'A+', cd_smaller: 'Smaller text', cd_bigger: 'Bigger text',
    cd_index: 'Open the index', cd_settings: 'Settings', tab_read: 'Read', tab_me: 'Progress',
    install_help: 'To install: tap Share ⬆︎, then “Add to Home Screen”.', install_ok: 'OK',
    settings_title: 'Settings', language: 'Language', close: 'Close',
    reciter: 'Abdulrahman al-Shahat', sheet_title: 'Ayah %1', mode_ayah: 'This ayah', mode_from_here: 'From here to the end',
    mode_half: 'Half page', mode_page: 'Page', mode_range: 'From ayah … to ayah…', repeat: 'Repeat', speed: 'Speed',
    percent: '%1%', times: '×%1', range_title: 'Choose the ayat', range_from: 'From ayah', range_to: 'To ayah',
    ok: 'Done', cancel: 'Cancel', cd_play: 'Play', cd_pause: 'Pause', cd_prev: 'Previous ayah', cd_next: 'Next ayah',
    now_ayah: 'Ayah %1', dl_dialog_title: 'Download the recitation',
    dl_body: "To listen, the app needs Sheikh Abdulrahman al-Shahat's recitation of al-Baqarah (57 MB). It downloads once and then works offline.\nSource: mp3quran.net",
    dl_start: 'Download', dl_later: 'Later', dl_hide: 'Hide', dl_progress: '%1 of %2 MB', dl_done: 'Download complete',
    dl_failed: 'Download failed. Please try again.', dl_check: 'Checking the file…',
    long_more: '↓ The ayah continues — scroll down',
  },
};
const store = {
  get(k, d) { try { const v = localStorage.getItem('khatm.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('khatm.' + k, JSON.stringify(v)); } catch {} },
};
let lang = store.get('lang', 'ar');
const s = (k, ...a) => a.reduce((t, v, i) => t.replace('%' + (i + 1), v), STR[lang][k]);

// ---------- Core.kt ----------
const arabicDigits = n => String(n).replace(/[0-9]/g, c => String.fromCharCode(0x0660 + +c));
const uiNum = n => (lang === 'ar' ? arabicDigits(n) : String(n));
const FontSteps = { SP: [24, 28, 30, 34, 38, 44], DEFAULT: 2 };

function toPages(verses) {
  const out = [];
  for (const v of verses) {
    const last = out[out.length - 1];
    if (last && last.page === v.page) last.verses.push(v); else out.push({ page: v.page, verses: [v] });
  }
  return out;
}

// ---------- IndexData.kt (0.14): since P3 from core.js ----------
const { quarterStarts, partOf } = KhatmCore.IndexData;

/**
 * The ayah's tokens as the reader sees words. The text holds 490 pause marks (U+06D6..U+06DB) and the rub'
 * sign (U+06DE) as separate tokens with no letter. A browser may start a line with one; a mushaf never does.
 * So a pause mark stays with the word BEFORE it and ۞ with the word AFTER it (`.w` is nowrap). The text itself
 * is unchanged: same characters, same single spaces, in the same order.
 */
function wordGroups(v) {
  const toks = v.text.trimStart().split(' ').filter(x => x.length);
  const out = [];
  let carry = '';
  for (const t of toks) {
    const bare = !/\p{L}/u.test(t);
    if (bare && t === '۞') { carry += t + ' '; continue; }
    if (bare && out.length) { out[out.length - 1] += ' ' + t; continue; }
    out.push(carry + t); carry = '';
  }
  if (carry) out.push(carry.trimEnd());
  return out;
}

// ---------- PageText.kt: one mushaf page as HTML; every word is a span so its line can be measured ----------
// v8: also one HTML fragment per ayah (`frag`), because a screen now shows whole ayat only (word indices stay page-wide).
function pageHtml(block) {
  let h = '', w = 0;
  const starts = {}, ends = {}, frag = [];            // P2: word range of each ayah on this page (mark included)
  for (const v of block.verses) {
    const words = wordGroups(v);
    starts[v.n] = w;
    let f = `<span class="ay" data-n="${v.n}">`;
    // v8: the ayah's last word and its number ﴿n﴾ never part (a line never starts with the number, as in a mushaf)
    words.forEach((x, k) => {
      const wd = `<span class="w" data-i="${w++}">${x}</span> `;
      f += k < words.length - 1 ? wd : `<span class="nb">${wd}<span class="w mk" data-i="${w++}">﴿${arabicDigits(v.n)}﴾</span></span>`;
    });
    f += `</span> `;
    ends[v.n] = w; frag.push(f); h += f;
  }
  return { html: h, words: w, starts, ends, frag };
}

// ---------- state ----------
const $ = id => document.getElementById(id);
let verses, pages, basmala, quarters, pageInfo;
let sizeIdx = Math.min(5, Math.max(0, store.get('size', FontSteps.DEFAULT)));
let mushaf = store.get('mushaf', false) === true;   // v8: the mushaf page view (one page = one screen), smaller than size 0
let mushafPx = 0;                                    // its one font size for every page (fitted to the screen)
let screens = [], cur = 0, splitKey = '';
let anchor = null;      // v8: the reader's place {page, w}; moves only when he moves, so re-splits (bars, size) never drift
let barsHidden = false;   // v8: tap on the text hides the bars. v10: the bars float over the text, so this never re-splits
const SPLIT_VERSION = 'v10-1';
const DIVIDER_H = 40;

// ---------- v8 split: every screen holds whole ayat; a screen ends only where an ayah ends ----------
function textPx() { return mushaf ? mushafPx : FontSteps.SP[sizeIdx]; }
function lineHeightPx(px = textPx()) { return Math.round(px * (mushaf ? 2.0 : 2.3)); }
/** Room for Amiri's ink past the first and last line boxes (measured on v7: <= 6 px above, <= 26 px below at 38 px). */
function inkRoom(px = textPx()) { return { top: Math.ceil(px * 0.3), bot: Math.ceil(px * 0.9) + 2 }; }

function styleText(el, px = textPx()) {
  el.style.fontSize = px + 'px';
  el.style.lineHeight = lineHeightPx(px) + 'px';
}

function paginate() {
  const pager = $('pager');
  const W = pager.clientWidth, H = pager.clientHeight;
  if (!W || !H) return;
  if (mushaf) mushafPx = fitMushafPx(W, H);   // v10: the pager always has the full height (bars float over it)
  const key = `screens|${SPLIT_VERSION}|${W}x${H}|${mushaf ? 'm' + mushafPx : FontSteps.SP[sizeIdx]}`;
  if (key === splitKey) return;
  const place = screens.length && anchor ? anchor : store.get('place', null);
  splitKey = key;
  let out = store.get(key, null);
  if (!out) out = buildScreens(W, H);
  try { localStorage.setItem('khatm.' + key, JSON.stringify(out)); pruneSplits(key); } catch {}
  screens = out;
  anchor = place;
  cur = place ? screenOf(place.page, place.w) : 0;
  render();
}

function pruneSplits(keep) {
  const ks = Object.keys(localStorage).filter(k => k.startsWith('khatm.screens|') && k !== 'khatm.' + keep);
  ks.slice(0, Math.max(0, ks.length - 8)).forEach(k => localStorage.removeItem(k));
}

/** The header's height (surah card + basmala) at text size px. */
function headerHeight(W, px) {
  const m = $('measure'); m.style.width = W + 'px';
  const hd = makeHeader(px); m.appendChild(hd);
  const h = hd.getBoundingClientRect().height; hd.remove(); return h;
}

/**
 * v8 mushaf page view: ONE font size for every page (Joe: never vary it per page), the largest (0.5 px steps, at most
 * the smallest reading size) at which the densest page fits one screen whole. Fitted to the screen with the bars SHOWN,
 * so hiding the bars never changes the size.
 */
function fitMushafPx(W, Hs) {
  const ck = `mushafPx|${SPLIT_VERSION}|${W}x${Hs}`, hit = store.get(ck, 0);
  if (hit) return hit;
  const m = $('measure'); m.innerHTML = ''; m.style.width = W + 'px';
  const ds = pageInfo.map(info => { const d = document.createElement('div'); d.className = 'pg'; d.innerHTML = info.html; m.appendChild(d); return d; });
  const fits = px => {
    const LH = Math.round(px * 2.0), room = inkRoom(px), hh = headerHeight(W, px);
    ds.forEach(d => { d.style.fontSize = px + 'px'; d.style.lineHeight = LH + 'px'; });
    return ds.every((d, i) => d.getBoundingClientRect().height <= (i === 0 ? Hs - hh : Hs - DIVIDER_H) - room.top - room.bot - 4);
  };
  let lo = 16, hi = 2 * FontSteps.SP[0];               // half pixels: 8 px .. 24 px
  if (fits(hi / 2)) lo = hi;
  else { while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (fits(mid / 2)) lo = mid; else hi = mid; } }
  m.innerHTML = '';
  store.set(ck, lo / 2);
  return lo / 2;
}

function buildScreens(W, H) {
  const m = $('measure');
  m.innerHTML = '';
  m.style.width = W + 'px';
  const LH = lineHeightPx(), room = inkRoom();
  const headerH = headerHeight(W, textPx());
  const budget = H - DIVIDER_H - room.top - room.bot - 4;
  const firstBudget = H - headerH - room.top - room.bot - 4;
  const out = [];
  const push = (pi, a0, a1, o) => {
    const info = pageInfo[pi], vs = pages[pi].verses;
    out.push({ idx: pi, page: pages[pi].page, a0, a1,
      w0: a0 >= 0 ? info.starts[vs[a0].n] : 0, w1: a0 >= 0 ? info.ends[vs[a1].n] : 0,
      header: false, long: false, lines: 0, part: 0, parts: 0, ...o });
  };
  if (mushaf) {
    pages.forEach((b, pi) => push(pi, 0, b.verses.length - 1, { header: pi === 0, part: 1, parts: 1 }));
    return out;
  }
  // lines[i][j] = how many lines ayat i..j of a page take when a screen starts with ayah i. One paragraph per start
  // ayah (i .. page end) is laid out; the line of ayah j's end mark gives the count (browsers break lines greedily, so
  // the paragraph's first lines are exactly the lines of the shorter screen).
  const conts = pages.map((b, pi) => pageInfo[pi].frag.map((f, i, fr) => {
    const d = document.createElement('div'); d.className = 'pg'; styleText(d);
    d.innerHTML = fr.slice(i).join(''); m.appendChild(d); return d;
  }));
  pages.forEach((b, pi) => {
    const n = b.verses.length;
    const lines = conts[pi].map((d, i) => {
      const top0 = d.getBoundingClientRect().top, row = [];
      d.querySelectorAll('.mk').forEach((mk, k) => { const r = mk.getBoundingClientRect(); row[i + k] = Math.floor((r.top + r.height / 2 - top0) / LH) + 1; });
      return row;
    });
    const h = (i, j) => lines[i][j] * LH;
    const first = out.length;
    let start = 0, headerFirst = pi === 0;
    if (headerFirst && h(0, 0) > firstBudget) { push(pi, -1, -2, { header: true }); headerFirst = false; }
    // fewest screens, then the most even ones (smallest tallest screen); an ayah taller than a screen stands alone and scrolls
    const best = new Array(n + 1).fill(null); best[start] = { count: 0, max: 0, from: -1 };
    for (let j = start + 1; j <= n; j++) {
      for (let i = j - 1; i >= start; i--) {
        if (!best[i]) continue;
        const bud = headerFirst && i === start ? firstBudget : budget, hh = h(i, j - 1);
        if (hh > bud && i < j - 1) break;                 // more ayat only make it taller
        const c = { count: best[i].count + 1, max: Math.max(best[i].max, Math.min(hh, bud)), from: i };
        const b0 = best[j];
        if (!b0 || c.count < b0.count || (c.count === b0.count && c.max < b0.max)) best[j] = c;
      }
    }
    const groups = [];
    for (let j = n; j > start; j = best[j].from) groups.unshift([best[j].from, j - 1]);
    groups.forEach(([a0, a1]) => {
      const isFirst = headerFirst && a0 === start, bud = isFirst ? firstBudget : budget;
      push(pi, a0, a1, { header: isFirst, lines: lines[a0][a1], long: a0 === a1 && h(a0, a1) > bud });
    });
    const mine = out.slice(first);
    mine.forEach((sc, k) => { sc.part = k + 1; sc.parts = mine.length; });
  });
  m.innerHTML = '';
  return out;
}

function makeHeader(px = textPx()) {
  const h = document.createElement('div');
  h.className = 'header';
  h.innerHTML = `<div class="card t"></div><div class="basmala"></div>`;
  h.firstChild.textContent = s('surah_header');
  const b = h.lastChild; b.textContent = basmala;
  b.style.fontSize = px + 'px';
  b.style.lineHeight = Math.round(px * 2.0) + 'px';
  return h;
}

// ---------- places (Android topPlace / screenOf): page + first word index of the screen ----------
function placeOf(i) { const sc = screens[i]; return sc ? { page: sc.page, w: sc.w0 } : null; }
function screenOf(page, w) {
  let best = -1;
  screens.forEach((sc, i) => {
    if (sc.page !== page) return;
    if (best < 0 || (sc.w0 <= w && sc.w0 !== screens[best].w0)) best = i;
  });
  return best < 0 ? 0 : best;
}

// ---------- drawing a screen ----------
function partText(n) {
  const p = partOf(n, quarters);
  const base = s('part_label', uiNum(p.juz), uiNum(p.hizb));
  return p.quarter === 0 ? base : s('part_quarter', base, ['', '¼', '½', '¾'][p.quarter]);
}

function firstAyahOf(sc) {
  if (sc.w0 === sc.w1) return pages[sc.idx].verses[0].n;
  // the ayah that owns the first word on the screen (an ayah's tail at the top belongs to that ayah)
  let w = 0;
  for (const v of pages[sc.idx].verses) {
    const cnt = wordGroups(v).length + 1;
    if (sc.w0 < w + cnt) return v.n;
    w += cnt;
  }
  return pages[sc.idx].verses[0].n;
}

function slideFor(i) {
  const sc = screens[i];
  const el = document.createElement('div');
  el.className = 'slide';
  if (!sc) return el;
  el.dataset.screen = i;
  if (sc.header) el.appendChild(makeHeader());
  else {
    const d = document.createElement('div');
    d.className = 'divider';
    const label = s('page_divider', uiNum(sc.page));
    d.innerHTML = '<span class="part t"></span><span class="rule"></span><span class="label t"></span>';
    d.children[0].textContent = sc.w0 < sc.w1 ? partText(firstAyahOf(sc)) : '';
    d.children[2].textContent = sc.parts > 1 ? s('page_part', label, uiNum(sc.part), uiNum(sc.parts)) : label;
    el.appendChild(d);
  }
  const clip = document.createElement('div');
  clip.className = 'clip';
  if (sc.w0 < sc.w1) {
    const pg = document.createElement('div');
    pg.className = 'pg'; styleText(pg);
    pg.innerHTML = pageInfo[sc.idx].frag.slice(sc.a0, sc.a1 + 1).join('');
    pg.style.paddingTop = inkRoom().top + 'px';
    clip.appendChild(pg);
    if (sc.long) {
      // v8: an ayah taller than the screen keeps the reader's size and scrolls inside its screen (option C, 9 Dec)
      clip.classList.add('long');
      pg.style.paddingBottom = lineHeightPx() + 'px';
      el.classList.add('hasLong');
      const fade = document.createElement('div'), pill = document.createElement('div'), bar = document.createElement('div');
      fade.className = 'more-fade'; pill.className = 'more-pill t'; bar.className = 'more-bar';
      pill.textContent = s('long_more');
      el.append(clip, fade, pill, bar);
      const upd = () => {
        const h = clip.clientHeight, t = clip.scrollHeight;
        if (!h || !t) return;
        bar.style.height = (h * h / t) + 'px'; bar.style.top = (clip.offsetTop + clip.scrollTop / t * h) + 'px';
        const end = clip.scrollTop + h >= t - 4;
        fade.classList.toggle('gone', end); pill.classList.toggle('gone', end);
      };
      clip.addEventListener('scroll', upd, { passive: true });
      requestAnimationFrame(upd);
      return el;
    }
  }
  el.appendChild(clip);
  return el;
}

// RTL book: the next screen lies to the LEFT, the previous one to the right.
function render() {
  const track = $('track');
  track.innerHTML = '';
  track.style.transition = 'none';
  track.style.transform = 'translateX(0)';
  for (const [off, x] of [[-1, 100], [0, 0], [1, -100]]) {
    const sl = slideFor(cur + off);
    sl.style.transform = `translateX(${x}%)`;
    track.appendChild(sl);
  }
  $('where').textContent = screens[cur] ? s('top_bar', uiNum(screens[cur].page)) : '';
  paintHighlight(true);
  savePlace();
}

/** Jumps or slides to screen [i] (slides only to a neighbour, like ViewPager2's smooth scroll). */
function goTo(i, smooth) {
  if (i < 0 || i >= screens.length || i === cur) return;
  if (smooth && Math.abs(i - cur) === 1) go(i - cur); else { cur = i; render(); }
}

/** v8: the place is the anchor; it moves to this screen's first word only when the anchor is not on this screen
 * (the reader moved). So hiding/showing the bars 20 times, or a size change and back, returns to the same screen. */
function savePlace() {
  const sc = screens[cur]; if (!sc) return;
  if (!anchor || screenOf(anchor.page, anchor.w) !== cur) anchor = placeOf(cur);
  store.set('place', anchor); store.set('ayah', firstAyahOf(sc));
}

function go(delta, animate = true) {
  const to = cur + delta;
  if (to < 0 || to >= screens.length) { snapBack(); return; }
  const track = $('track');
  if (!animate) { cur = to; render(); return; }
  track.style.transition = 'transform 220ms cubic-bezier(.2,.7,.3,1)';
  track.style.transform = `translateX(${delta > 0 ? 100 : -100}%)`;
  track.addEventListener('transitionend', () => { cur = to; render(); }, { once: true });
}
function snapBack() {
  const track = $('track');
  track.style.transition = 'transform 180ms ease-out';
  track.style.transform = 'translateX(0)';
}

// ---------- swipe (horizontal only; a long press still selects text) ----------
function setupSwipe() {
  const pager = $('pager');
  let x0 = 0, y0 = 0, t0 = 0, drag = false, down = false, W = 1;
  const hasSel = () => { const g = getSelection(); return g && !g.isCollapsed && g.toString().length > 0; };
  pager.addEventListener('pointerdown', e => {
    if (e.button > 0 || hasSel()) return;
    down = true; drag = false; x0 = e.clientX; y0 = e.clientY; t0 = performance.now(); W = pager.clientWidth;
  });
  pager.addEventListener('pointermove', e => {
    if (!down) return;
    const dx = e.clientX - x0, dy = e.clientY - y0;
    if (!drag) {
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy)) return;
      if (hasSel()) { down = false; return; }
      drag = true; pager.setPointerCapture(e.pointerId);
      $('track').style.transition = 'none';
    }
    // no stretch past the first or last screen
    let d = dx;
    if ((d > 0 && cur >= screens.length - 1) || (d < 0 && cur <= 0)) d = d / 4;
    $('track').style.transform = `translateX(${d}px)`;
  });
  const end = e => {
    if (!down) return;
    down = false;
    if (!drag) {
      // v8: a tap (not a swipe, not a long press, no selection) on an ayah's number ﴿n﴾ opens its sheet (P2);
      // a tap anywhere else on the reading screen hides or shows the bars
      if (performance.now() - t0 < 450 && !hasSel()) {
        const mk = markNear(e.clientX, e.clientY);
        if (mk) openAyahSheet(+mk.closest('.ay').dataset.n);
        else setBars(barsHidden);
      }
      return;
    }
    lastDrag = performance.now();
    const dx = e.clientX - x0, v = Math.abs(dx) / Math.max(1, performance.now() - t0);
    if (Math.abs(dx) > W * 0.22 || (v > 0.5 && Math.abs(dx) > 30)) go(dx > 0 ? 1 : -1); else snapBack();
  };
  pager.addEventListener('pointerup', end);
  pager.addEventListener('pointercancel', e => { if (down && drag) snapBack(); down = false; });
  addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') go(1);
    else if (e.key === 'ArrowRight') go(-1);
  });
}

/** v8: the ayah-number mark at (x, y) on the shown screen, with a touch-sized margin around it (else null). */
function markNear(x, y) {
  const PAD = 14;
  let best = null, bd = Infinity;
  document.querySelectorAll(`.slide[data-screen="${cur}"] .mk`).forEach(mk => {
    const r = mk.getBoundingClientRect();
    if (!r.width || x < r.left - PAD || x > r.right + PAD || y < r.top - PAD || y > r.bottom + PAD) return;
    const d = Math.hypot(x - (r.left + r.right) / 2, y - (r.top + r.bottom) / 2);
    if (d < bd) { bd = d; best = mk; }
  });
  return best;
}

// ---------- v8: bars shown (slim) or hidden (full-screen reading); the screens are split again, the place kept ----------
function setBars(show) {
  if (show === !barsHidden) return;
  barsHidden = !show;
  $('app').classList.toggle('full', barsHidden);   // v10: only the overlay bars fade/slide; the text never moves
}

// ---------- font size (Android changeSize: keeps the place). v8: below size 0 comes the mushaf page view ----------
function changeSize(i) {
  i = Math.min(5, Math.max(-1, i));
  const cur_ = mushaf ? -1 : sizeIdx;
  if (i === cur_) return;
  const place = anchor || placeOf(cur);
  mushaf = i < 0; store.set('mushaf', mushaf);
  if (!mushaf) { sizeIdx = i; store.set('size', i); }
  splitKey = '';
  if (place) store.set('place', place);
  screens = [];
  paginate();
  refreshSizeButtons();
}
function refreshSizeButtons() { $('smaller').disabled = mushaf; $('bigger').disabled = !mushaf && sizeIdx >= 5; }

// ---------- language (the layout never moves: dir stays rtl) ----------
function applyLang() {
  document.documentElement.lang = lang;
  document.title = s('app_name');
  document.querySelectorAll('[data-s]').forEach(el => { el.textContent = s(el.dataset.s); });
  document.querySelectorAll('[data-cd]').forEach(el => { el.setAttribute('aria-label', s(el.dataset.cd)); });
  document.querySelectorAll('[data-ph]').forEach(el => { el.placeholder = s(el.dataset.ph); el.setAttribute('aria-label', s(el.dataset.ph)); });
  if (typeof P4 !== 'undefined') P4.applyLang();
  $('bigger').textContent = s('font_bigger');
  $('smaller').textContent = s('font_smaller');
  document.querySelectorAll('.seg [data-lang]').forEach(b => b.classList.toggle('on', b.dataset.lang === lang));
}
function setLang(l) {
  if (l === lang) return;
  lang = l; store.set('lang', l);
  applyLang();
  // header text width differs per language: split again, keeping the place
  const place = anchor || placeOf(cur); if (place) store.set('place', place);
  splitKey = ''; screens = []; paginate();
}

// ---------- tabs, sheet, install help ----------
// showTab: P4 (progress.js)

function installHelp() {
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  if (ios && !standalone && !store.get('installSeen', false)) $('install').hidden = false;
  $('installClose').onclick = () => { $('install').hidden = true; store.set('installSeen', true); };
}

// =====================================================================================================================
// P2: the player. Port of core/Recite.kt (Timings, Plans, Speeds) and audio/Recitation.kt.
// The audio is the 56.6 MB m4a (exact seeking; the mp3 seeks wrongly in browsers, 3 Dec). Its timeline matches the
// mp3 the timings were measured on within 10-23 ms (ffmpeg cross-correlation at 0, 3600 and 6800 s, 8 Dec).
// =====================================================================================================================
const AUDIO = { path: 'audio/shahat-002.m4a', size: 56610906, sha256: '9c3aca131d4e4691794573bc04eadb5a894fc5704a7a2bbf6f92f0216201b600', cache: 'khatm-audio-v1' };
let timings;                // [{n, startMs, endMs}] x 286
let lastDrag = -1e9;        // performance.now() of the last swipe (the pager follows the voice only 4 s after it)

const Timings = {
  of: n => timings[n - 1],
  /** The ayah being recited at posMs: the last one that has started (it stays on through the pause after it). */
  ayahAt(posMs) {
    if (posMs < timings[0].startMs) return timings[0].n;
    let lo = 0, hi = timings.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (timings[mid].startMs <= posMs) lo = mid; else hi = mid - 1; }
    return timings[lo].n;
  },
};

const Plans = {
  LAST: 286,
  /** The half of the page that holds ayah n; an odd count puts the extra ayah in the first half. */
  halfOf(page, n) {
    const ns = page.verses.map(v => v.n), cut = Math.ceil(ns.length / 2);
    const first = [ns[0], ns[cut - 1]];
    return (n >= first[0] && n <= first[1]) || cut === ns.length ? first : [ns[cut], ns[ns.length - 1]];
  },
  make(mode, n, repeats, rangeTo = n) {
    const page = pages.find(p => p.verses.some(v => v.n === n));
    const r = mode === 'AYAH' ? [n, n]
      : mode === 'FROM_HERE' ? [n, this.LAST]
      : mode === 'HALF_PAGE' ? this.halfOf(page, n)
      : mode === 'PAGE' ? [page.verses[0].n, page.verses[page.verses.length - 1].n]
      : [Math.min(n, rangeTo), Math.min(Math.max(n, rangeTo), this.LAST)];
    return { mode, from: r[0], to: r[1], repeats: Math.min(5, Math.max(1, repeats)) };
  },
};

const Speeds = {
  PERCENT: [50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150], DEFAULT: 100,
  up: p => Speeds.PERCENT.find(x => x > p) ?? 150,
  down: p => [...Speeds.PERCENT].reverse().find(x => x < p) ?? 50,
};

// ---------- hidden playback log (0.15 PlaybackLog). P5: files in IndexedDB through Rotate (idb.js LogStore), exported
// from Settings; `lines` = this visit's last 600 lines, for the tests ----------
const PLog = {
  lines: [],
  log(msg) {
    const t = new Date(), a = $('audio');
    const line = `${t.toISOString()} pos=${a ? Math.round(a.currentTime * 1000) : -1} ${msg}`;
    this.lines.push(line); if (this.lines.length > 600) this.lines.splice(0, this.lines.length - 600);
    LogStore.append(line);
  },
};
LogStore.load();

// ---------- the downloaded file ----------
const AudioStore = {
  async has() {
    try { return !!(await (await caches.open(AUDIO.cache)).match(AUDIO.path)); } catch { return false; }
  },
  /** Downloads once with progress, checks size + SHA-256, keeps it in the Cache API. */
  async download(onProgress) {
    const r = await fetch(AUDIO.path + '?dl=1', { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const total = +r.headers.get('content-length') || AUDIO.size;
    const reader = r.body.getReader(), parts = []; let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); got += value.length; onProgress(got, total);
    }
    const blob = new Blob(parts, { type: 'audio/mp4' });
    if (blob.size !== AUDIO.size) throw new Error(`size ${blob.size} != ${AUDIO.size}`);
    onProgress(-1, total); // "checking"
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))]
      .map(b => b.toString(16).padStart(2, '0')).join('');
    if (hash !== AUDIO.sha256) throw new Error('sha256 mismatch ' + hash.slice(0, 12));
    await (await caches.open(AUDIO.cache)).put(AUDIO.path, new Response(blob, {
      headers: { 'Content-Type': 'audio/mp4', 'Content-Length': String(blob.size) } }));
    try { await navigator.storage?.persist?.(); } catch {}
    PLog.log('download ok ' + blob.size);
  },
};

// ---------- Recitation: one audio element for the whole app ----------
const Rec = {
  plan: null, left: 0, speed: store.get('speed', Speeds.DEFAULT), src: '', since: 0, watchT: 0,
  get a() { return $('audio'); },

  /** Points the audio element at the downloaded file: a blob URL first, the service worker's Range replies if that fails. */
  async load() {
    if (this.src) return true;
    if (!(await AudioStore.has())) return false;
    const a = this.a;
    const tryOne = (url, mode) => new Promise(res => {
      const ok = () => { off(); res(true); }, bad = () => { off(); res(false); };
      const off = () => { a.removeEventListener('loadedmetadata', ok); a.removeEventListener('error', bad); clearTimeout(t); };
      a.addEventListener('loadedmetadata', ok); a.addEventListener('error', bad);
      const t = setTimeout(bad, 15000);
      a.src = url; a.load(); PLog.log('src try ' + mode);
    });
    const blob = await (await (await caches.open(AUDIO.cache)).match(AUDIO.path)).blob();
    const url = URL.createObjectURL(blob);
    if (await tryOne(url, 'blob')) this.src = 'blob';
    else { URL.revokeObjectURL(url); if (await tryOne(AUDIO.path, 'sw')) this.src = 'sw'; }
    PLog.log('src ' + (this.src || 'FAILED') + ' duration=' + a.duration);
    a.playbackRate = this.speed / 100; a.defaultPlaybackRate = this.speed / 100;
    return !!this.src;
  },

  async play(p) {
    if (!(await this.load())) return;
    this.plan = p; this.left = p.repeats;
    PLog.log(`plan ${p.mode} ${p.from}..${p.to} x${p.repeats} startMs=${Timings.of(p.from).startMs} speed=${this.speed}`);
    this.seekMs(Timings.of(p.from).startMs);
    try { await this.a.play(); } catch (e) { PLog.log('play() refused ' + e.name); }
    this.changed();
  },
  seekMs(ms) { this.a.currentTime = ms / 1000; },

  /** End of the plan's last ayah: HTML audio has no position message, so a timer aims at the end and re-checks. */
  watch() {
    clearTimeout(this.watchT);
    const p = this.plan, a = this.a;
    if (!p || a.paused) return;
    const end = Timings.of(p.to).endMs, pos = a.currentTime * 1000;
    if (pos >= end - 6) { this.onEnd(pos); return; }
    const ms = (end - pos) / (a.playbackRate || 1);
    this.watchT = setTimeout(() => this.watch(), ms > 400 ? ms - 250 : Math.max(4, ms - 6));
  },
  onEnd(pos) {
    const p = this.plan; if (!p) return;
    PLog.log(`planEnd ayah=${p.to} pos=${Math.round(pos)} endMs=${Timings.of(p.to).endMs} left=${this.left - 1}`);
    this.lastEnd = { ayah: p.to, pos, endMs: Timings.of(p.to).endMs };
    this.left--;
    if (this.left > 0) { this.seekMs(Timings.of(p.from).startMs); this.watch(); }
    else { this.a.pause(); this.stop(); }
    this.changed();
  },
  stop() { clearTimeout(this.watchT); this.plan = null; this.a.pause(); this.changed(); },
  toggle() { if (!this.plan) return; if (this.a.paused) this.a.play().catch(() => {}); else this.a.pause(); },
  current() {
    const p = this.plan; if (!p || !timings) return null;
    return Math.min(p.to, Math.max(p.from, Timings.ayahAt(this.a.currentTime * 1000)));
  },
  /** One ayah on/back. A one-ayah plan moves with it; a longer plan seeks inside its own range. */
  step(d) {
    const p = this.plan; if (!p) return;
    const n = Math.min(286, Math.max(1, (this.current() ?? p.from) + d));
    if (p.from === p.to) this.play({ ...p, from: n, to: n });
    else if (n >= p.from && n <= p.to) { this.seekMs(Timings.of(n).startMs); this.watch(); this.changed(); }
  },
  setSpeed(pc) {
    this.speed = pc; store.set('speed', pc); PLog.log('speed=' + pc);
    this.a.playbackRate = pc / 100; this.a.defaultPlaybackRate = pc / 100; this.watch(); this.changed();
  },
  changed() { refreshPlayer(); },
};

/** M3 data kept from now on: seconds listened per day (apart from reading). */
function addListen(sec) {
  if (sec <= 0) return;
  const d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const m = store.get('listen', {}); m[day] = (m[day] || 0) + sec;
  const old = KhatmCore.Days.minus(day, 400); // P4 (ReadingStore.addListen 0.11): the heatmap shows 12 weeks; keep about a year
  for (const k of Object.keys(m)) if (k < old) delete m[k];
  store.set('listen', m);
}

function setupAudio() {
  const a = Rec.a;
  a.preservesPitch = true;
  for (const ev of ['playing', 'seeked', 'ratechange']) a.addEventListener(ev, () => Rec.watch());
  a.addEventListener('play', () => { Rec.since = performance.now(); Rec.changed(); });
  a.addEventListener('pause', () => {
    if (Rec.since) { addListen(Math.round((performance.now() - Rec.since) / 1000)); Rec.since = 0; }
    Rec.changed();
  });
  for (const ev of ['waiting', 'stalled', 'error', 'ended']) a.addEventListener(ev, () => PLog.log('audio ' + ev + (a.error ? ' code=' + a.error.code : '')));
  document.addEventListener('visibilitychange', () => PLog.log('visibility ' + document.visibilityState));
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: s('surah_header'), artist: s('reciter'), album: s('app_name'),
      artwork: [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }] });
    const h = (k, f) => { try { navigator.mediaSession.setActionHandler(k, f); } catch {} };
    h('play', () => Rec.toggle()); h('pause', () => Rec.toggle());
    h('previoustrack', () => Rec.step(-1)); h('nexttrack', () => Rec.step(1));
  }
  setInterval(() => { if (Rec.plan) paintHighlight(false); }, 150);
}

// ---------- highlight + following the voice (Android refreshHighlight / follow) ----------
let hlShown = null;
function paintHighlight(force) {
  const n = Rec.current();
  const label = n == null ? '' : s('now_ayah', uiNum(n));
  if ($('now').textContent !== label) $('now').textContent = label;
  if (!force && n === hlShown) return;
  document.querySelectorAll('.pg .ay.hl').forEach(e => e.classList.remove('hl'));
  if (n != null) document.querySelectorAll(`.pg .ay[data-n="${n}"]`).forEach(e => e.classList.add('hl'));
  const changed = n !== hlShown;
  hlShown = n;
  if (changed && n != null && !Rec.a.paused && performance.now() - lastDrag > 4000) follow(n);
}
/** Keeps the recited ayah on screen: if no part of it is on this screen, turns to the screen where it starts. */
function follow(n) {
  const pi = pages.findIndex(p => p.verses.some(v => v.n === n));
  const info = pageInfo[pi], sc = screens[cur];
  if (sc && sc.idx === pi && info.starts[n] < sc.w1 && info.ends[n] > sc.w0) return;
  goTo(screenOf(pages[pi].page, info.starts[n]), true);
}

function refreshPlayer() {
  const playing = !!Rec.plan && !Rec.a.paused;
  $('play').classList.toggle('on', playing);
  $('play').setAttribute('aria-label', s(playing ? 'cd_pause' : 'cd_play'));
  $('prev').hidden = $('next').hidden = !Rec.plan;
  paintHighlight(true);
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = Rec.plan ? (playing ? 'playing' : 'paused') : 'none';
}

// ---------- sheets ----------
function openPanel(id) { closePanels(); $(id).hidden = false; $('sheetBack').hidden = false; }
function closePanels() { for (const id of ['ayahSheet', 'rangeDlg', 'dlDlg', 'indexSheet']) $(id).hidden = true; $('sheetBack').hidden = true; }

let sheetAyah = 1, repeats = 1;
function openAyahSheet(n) {
  sheetAyah = n;
  const show = () => { $('sTitle').textContent = s('sheet_title', uiNum(sheetAyah)); };
  show();
  $('sPrev').onclick = () => { if (sheetAyah > 1) { sheetAyah--; show(); } };
  $('stopHere').onclick = () => { closePanels(); P4.setStop(sheetAyah); };   // P4: «🔖 وقفت هنا»
  $('sNext').onclick = () => { if (sheetAyah < Plans.LAST) { sheetAyah++; show(); } };
  document.querySelectorAll('#sRepeat [data-rep]').forEach(b => {
    b.textContent = s('times', uiNum(+b.dataset.rep));
    b.classList.toggle('on', +b.dataset.rep === repeats);
    b.onclick = () => { repeats = +b.dataset.rep; document.querySelectorAll('#sRepeat [data-rep]').forEach(x => x.classList.toggle('on', x === b)); };
  });
  const showSpeed = () => { $('speedVal').textContent = s('percent', uiNum(Rec.speed)); };
  showSpeed();
  $('slower').onclick = () => { Rec.setSpeed(Speeds.down(Rec.speed)); showSpeed(); };
  $('faster').onclick = () => { Rec.setSpeed(Speeds.up(Rec.speed)); showSpeed(); };
  document.querySelectorAll('#ayahSheet [data-mode]').forEach(b => {
    b.onclick = () => {
      const mode = b.dataset.mode;
      if (mode === 'RANGE') return openRange(sheetAyah);
      closePanels();
      needAudio(() => Rec.play(Plans.make(mode, sheetAyah, repeats)));
    };
  });
  openPanel('ayahSheet');
}

function openRange(n) {
  const fill = (sel, v0) => {
    if (!sel.options.length || sel.dataset.lang !== lang) {
      sel.innerHTML = ''; sel.dataset.lang = lang;
      for (let i = 1; i <= Plans.LAST; i++) sel.add(new Option(uiNum(i), i));
    }
    sel.value = v0;
  };
  fill($('rFrom'), n); fill($('rTo'), Math.min(n + 4, Plans.LAST));
  $('rCancel').onclick = closePanels;
  $('rOk').onclick = () => {
    const f = +$('rFrom').value, t = +$('rTo').value;
    PLog.log(`rangePicked ${f}..${t} tapped=${n}`);
    closePanels();
    needAudio(() => Rec.play(Plans.make('RANGE', f, repeats, t)));
  };
  openPanel('rangeDlg');
}

// ---------- the one-time download (Android needAudio / showDownload) ----------
async function needAudio(action) {
  if (await Rec.load()) { action(); return; }
  showDownload(action);
}
let dlRunning = false;
function showDownload(then) {
  const status = $('dlStatus'), bar = $('dlBar'), wrap = $('dlBarWrap'), start = $('dlStart'), later = $('dlLater');
  if (!dlRunning) { status.textContent = ''; wrap.hidden = true; start.disabled = false; later.textContent = s('dl_later'); }
  later.onclick = closePanels;
  start.onclick = async () => {
    dlRunning = true; start.disabled = true; later.textContent = s('dl_hide'); wrap.hidden = false; status.textContent = '';
    try {
      await AudioStore.download((got, total) => {
        if (got < 0) { status.textContent = s('dl_check'); return; }
        bar.style.width = (got * 100 / total).toFixed(1) + '%';
        status.textContent = s('dl_progress', uiNum(Math.floor(got / 1e6)), uiNum(Math.round(total / 1e6)));
      });
      dlRunning = false;
      closePanels(); toast(s('dl_done'));
      if (await Rec.load()) then();
    } catch (e) {
      dlRunning = false; PLog.log('download failed ' + e.message);
      wrap.hidden = true; status.textContent = s('dl_failed'); start.disabled = false;
    }
  };
  openPanel('dlDlg');
}
/** Toast; with [act] + [fn] it is a snackbar (P4: «ابدأ ختمة جديدة»). */
function toast(t, ms = 2500, act, fn) {
  const el = $('toast'), b = $('toastAct');
  $('toastText').textContent = t; el.hidden = false;
  b.hidden = !act; if (act) { b.textContent = act; b.onclick = () => { el.hidden = true; fn(); }; }
  clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, ms);
}

// ---------- start ----------
async function start() {
  const [pj, bj, tj] = await Promise.all([
    fetch('assets/qurancom-pages-2.json').then(r => r.json()),
    fetch('assets/qurancom-uthmani-1-1.json').then(r => r.json()),
    fetch('assets/timings-shahat.json').then(r => r.json()),
  ]);
  timings = tj.ayat.map(o => ({ n: o.n, startMs: o.startMs, endMs: o.endMs }));
  if (timings.length !== 286 || timings.some((a, i) => a.n !== i + 1)) throw new Error('timings must be ayat 1..286 in order');
  verses = pj.verses.map(o => ({ n: o.verse_number, page: o.page_number, text: o.text_uthmani }));
  basmala = bj.verses[0].text_uthmani.trim();
  pages = toPages(verses);
  quarters = quarterStarts(verses);
  pageInfo = pages.map(pageHtml);
  applyLang();
  await document.fonts.load(`24px "Amiri Quran"`);
  await document.fonts.ready;
  setupSwipe();
  $('bigger').onclick = () => changeSize(mushaf ? 0 : sizeIdx + 1);
  $('smaller').onclick = () => changeSize(mushaf ? -1 : sizeIdx - 1);
  refreshSizeButtons();
  $('tabRead').onclick = () => showTab(true);
  $('tabMe').onclick = () => showTab(false);
  // ⚙️ opens the Settings screen (P5, settings.js)
  $('sheetBack').onclick = closePanels; // a running download goes on behind (as «إخفاء»)
  setupAudio();
  $('play').onclick = () => {
    if (Rec.plan) Rec.toggle();
    else needAudio(() => Rec.play(Plans.make('FROM_HERE', screens[cur] ? firstAyahOf(screens[cur]) : 1, 1)));
  };
  $('prev').onclick = () => Rec.step(-1);
  $('next').onclick = () => Rec.step(1);
  refreshPlayer();
  document.querySelectorAll('.seg [data-lang]').forEach(b => { b.onclick = () => setLang(b.dataset.lang); });
  installHelp();
  let t;
  new ResizeObserver(() => { clearTimeout(t); t = setTimeout(paginate, 120); }).observe($('pager'));
  paginate();
  // P4: index (icon, or a tap on «البقرة · ص ٤» on the Read tab), sessions and «تقدمي»
  $('indexBtn').disabled = false;
  $('indexBtn').onclick = () => P4.openIndex();
  $('where').onclick = () => { if (P4.onRead) P4.openIndex(); };
  P4.init();
  P5.init();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
}

window.khatm = { get screens() { return screens; }, get cur() { return cur; }, go, goTo, changeSize, setLang, buildScreens,
  setBars, get barsHidden() { return barsHidden; }, get mushaf() { return mushaf; }, get mushafPx() { return mushafPx; },
  get anchor() { return anchor; }, textPx, lineHeightPx, markNear,
  pageInfo: () => pageInfo, Rec, Plans, Timings, AudioStore, PLog, openAyahSheet, STR,
  core: KhatmCore, get verses() { return verses; } };   // P3: the pure rules (core.js), for P4
start();
