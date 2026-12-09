// Khatm al-Baqarah PWA v9: first-run guide (coach marks). Spec: Baqarah App/SPEC-guide-v1.md (9 Dec 2026).
// Runs once (khatm.guideSeen), replay from Settings. Dims the screen, spotlights one live control, bubble with
// Skip / Next / Done. Never starts audio, changes data or counts as reading (progress.js readTick checks guideOn).
// `?guide=0` in the address skips the automatic start (for the old regression tests); replay still works.
'use strict';

Object.assign(STR.ar, { guide_replay: 'عرض الدليل مرة أخرى', guide_title: 'الدليل', guide_skip: 'تخطٍّ', guide_next: 'التالي', guide_done: 'تمام', guide_count: '%1 من %2' });
Object.assign(STR.en, { guide_replay: 'Show the guide again', guide_title: 'Guide', guide_skip: 'Skip', guide_next: 'Next', guide_done: 'Done', guide_count: '%1 of %2' });

let guideOn = false;
const Guide = (() => {
  // Wording checked against v8 behaviour (9 Dec): step 3 = tap the ayah's NUMBER (a tap elsewhere hides the bars) and the
  // sheet listens or marks «وقفت هنا» (there is no share); step 2 adds "tap again"; step 7 = plays from this screen.
  const STEPS = [
    { t: 'band', ar: 'اسحب يمينًا أو يسارًا للتنقل بين الشاشات', en: 'Swipe left or right to turn screens' },
    { t: 'line', ar: 'اضغط مرة على النص لإخفاء الأشرطة والقراءة بملء الشاشة، واضغط مرة أخرى لإظهارها', en: 'Tap the text once to hide the bars and read full screen; tap again to bring them back' },
    { t: 'mark', ar: 'اضغط على رقم الآية للاستماع إليها أو لحفظ «وقفت هنا»', en: "Tap an ayah's number to listen to it or to mark where you stopped" },
    { t: '#bigger,#smaller', ar: 'كبّر أو صغّر الخط — أصغر حجم يعرض صفحة المصحف كاملة', en: 'Make the text bigger or smaller; the smallest size shows a whole mushaf page' },
    { t: '#indexBtn', ar: 'الفهرس: انتقل لأي صفحة أو آية', en: 'Index: go to any page or ayah' },
    { t: '#todayBar', ar: 'وِرد اليوم: كم قرأت من هدفك', en: "Today's portion: how much of your goal you have read" },
    { t: '#play', ar: 'شغّل التلاوة من هذه الشاشة وتابع الآية المضيئة', en: 'Play the recitation from this screen and follow the highlighted ayah' },
    { t: '#tabMe', ar: 'تقدمك وجلساتك وإحصائياتك', en: 'Your progress, sessions and stats' },
  ];
  const PAD = 6, GAP = 12, EDGE = 12;
  let root, spot, bub, txt, cnt, skipB, nextB, i = 0, lastFocus = null;

  function build() {
    root = document.createElement('div'); root.id = 'guide'; root.hidden = true;
    root.innerHTML = '<div class="gSpot"></div><section class="gBub" role="dialog" aria-modal="true" aria-labelledby="gTxt">' +
      '<p id="gTxt" class="t"></p><div class="gRow"><span class="gCnt t"></span><button class="gSkip t"></button><button class="gNext primary t"></button></div></section>';
    document.getElementById('app').appendChild(root);
    spot = root.querySelector('.gSpot'); bub = root.querySelector('.gBub'); txt = root.querySelector('#gTxt');
    cnt = root.querySelector('.gCnt'); skipB = root.querySelector('.gSkip'); nextB = root.querySelector('.gNext');
    skipB.onclick = () => end();
    nextB.onclick = () => (i < STEPS.length - 1 ? show(i + 1) : end());
    // the overlay swallows every touch: nothing under it reacts (no swipe, no bar toggle, no reading tick credit)
    for (const ev of ['pointerdown', 'pointerup', 'click', 'touchstart']) root.addEventListener(ev, e => { if (!bub.contains(e.target)) { e.stopPropagation(); e.preventDefault(); } });
    addEventListener('keydown', e => { if (!guideOn) return; if (e.key === 'Escape') end(); e.stopPropagation(); }, true);
    addEventListener('resize', () => { if (guideOn) place(); });
  }

  /** The live rectangle of step s's target (viewport px), or null. */
  function targetRect(s) {
    const pager = document.getElementById('pager').getBoundingClientRect();
    const slide = document.querySelector(`.slide[data-screen="${khatm.cur}"]`);
    if (s.t === 'band' || s.t === 'line') {
      const ws = slide ? [...slide.querySelectorAll('.pg .w:not(.mk)')].map(e => e.getBoundingClientRect()).filter(r => r.width && r.top >= pager.top && r.bottom <= pager.bottom) : [];
      const r = ws[Math.min(ws.length - 1, Math.floor(ws.length / 3))];
      const lh = khatm.lineHeightPx();
      if (!r) return { left: pager.left + 8, right: pager.right - 8, top: pager.top + pager.height * 0.3, bottom: pager.top + pager.height * 0.3 + lh };
      const mid = r.top + r.height / 2;
      const h = s.t === 'band' ? lh * 1.6 : lh * 0.9;
      return { left: pager.left + 8, right: pager.right - 8, top: mid - h / 2, bottom: mid + h / 2 };
    }
    if (s.t === 'mark') {
      const mk = slide && [...slide.querySelectorAll('.mk')].map(e => e.getBoundingClientRect()).find(r => r.width && r.top >= pager.top && r.bottom <= pager.bottom);
      return mk ? { left: mk.left, right: mk.right, top: mk.top, bottom: mk.bottom } : targetRect({ t: 'line' });
    }
    const rs = s.t.split(',').map(q => document.querySelector(q)).filter(e => e && !e.hidden).map(e => e.getBoundingClientRect()).filter(r => r.width);
    if (!rs.length) return null;
    return { left: Math.min(...rs.map(r => r.left)), right: Math.max(...rs.map(r => r.right)), top: Math.min(...rs.map(r => r.top)), bottom: Math.max(...rs.map(r => r.bottom)) };
  }

  function place() {
    const r0 = targetRect(STEPS[i]), vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
    if (!r0) return;
    const r = { left: Math.max(0, r0.left - PAD), right: Math.min(vw, r0.right + PAD), top: Math.max(0, r0.top - PAD), bottom: Math.min(vh, r0.bottom + PAD) };
    Object.assign(spot.style, { left: r.left + 'px', top: r.top + 'px', width: (r.right - r.left) + 'px', height: (r.bottom - r.top) + 'px' });
    spot.dataset.step = i + 1;
    // the bubble goes below the spotlight when it fits, else above; never over its own target
    bub.style.width = Math.min(340, vw - 2 * EDGE) + 'px';
    const bh = bub.offsetHeight, bw = bub.offsetWidth;
    const below = vh - r.bottom - GAP - EDGE >= bh, above = r.top - GAP - EDGE >= bh;
    const top = below || !above ? Math.min(r.bottom + GAP, vh - EDGE - bh) : r.top - GAP - bh;
    const cx = (r.left + r.right) / 2;
    bub.style.left = Math.round(Math.min(vw - EDGE - bw, Math.max(EDGE, cx - bw / 2))) + 'px';
    bub.style.top = Math.round(Math.max(EDGE, top)) + 'px';
  }

  function show(k) {
    i = k;
    const st = STEPS[i];
    txt.textContent = st[lang === 'ar' ? 'ar' : 'en'];
    cnt.textContent = s('guide_count', uiNum(i + 1), uiNum(STEPS.length));
    skipB.textContent = s('guide_skip');
    skipB.hidden = i === STEPS.length - 1;
    nextB.textContent = s(i === STEPS.length - 1 ? 'guide_done' : 'guide_next');
    root.dataset.step = i + 1;
    place();
    nextB.focus({ preventScroll: true });
  }

  /** Starts the tour on the Read tab with the bars shown (v8 tap-to-hide). */
  function start() {
    if (guideOn || !screens.length) return;
    if (!root) build();
    lastFocus = document.activeElement;
    closePanels();
    if (typeof closeDialog === 'function' && !$('dlg').hidden) return;   // an app question is open: not now
    if (!$('settingsPage').hidden) $('sBack').click();
    showTab(true);
    setBars(true);
    guideOn = true; root.hidden = false;
    document.documentElement.classList.add('guiding');
    show(0);
  }
  function end() {
    if (!guideOn) return;
    guideOn = false; root.hidden = true;
    document.documentElement.classList.remove('guiding');
    store.set('guideSeen', true);
    lastFocus?.focus?.({ preventScroll: true });
  }
  /** First open: once the screens exist and no app question or sheet is open. */
  function auto() {
    if (store.get('guideSeen', false) || new URLSearchParams(location.search).get('guide') === '0') return;
    let n = 0;
    const t = setInterval(() => {
      const busy = !$('dlg').hidden || !$('settingsPage').hidden || [...document.querySelectorAll('.sheet')].some(e => !e.hidden);
      if (screens.length && !busy) { clearInterval(t); start(); }
      else if (++n > 600) clearInterval(t);   // gives up after 5 min
    }, 500);
  }
  return { start, end, auto, get on() { return guideOn; }, get step() { return i + 1; }, steps: STEPS.length, targetRect: k => targetRect(STEPS[k - 1]) };
})();

// Settings: «عرض الدليل مرة أخرى»
document.getElementById('guideReplay').onclick = () => Guide.start();
window.khatm.guide = Guide;
setTimeout(() => Guide.auto(), 800);
