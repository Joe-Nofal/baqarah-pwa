// Khatm al-Baqarah PWA v3 (P3): the pure rules of Android 0.15 `core/`, ported 1:1 to plain JavaScript.
// Sources (android/app_v15/app/src/main/java/app/khatmbaqarah/core/): Progress.kt (LetterIndex, Session, Goal, Stats,
// Days, Progress, SessionJson), Insights.kt (Day, DayLog, Streaks, KhatmaStats, Insights), AiGuard.kt, Rotate.kt,
// IndexData.kt; the goal pref shape from ReadingStore.kt. No DOM, no UI: P4/P5 build on this.
// Loads in the browser (before app.js, as window.KhatmCore) and in Node (require) for test/core_*.test.js.
// Same names, same edge cases, same JSON shapes as docs/04-data-and-rules.md. Maps keyed by day are plain objects
// sorted by key (Kotlin: sorted maps); IndexData.marks is a Map (Kotlin: LinkedHashMap keyed by page).
(function (root) {
  'use strict';

  // ---------- Kotlin/JVM helpers (so edge cases match) ----------
  const INT_MAX = 2147483647, INT_MIN = -2147483648;
  /** Kotlin Double.toInt(): NaN -> 0, clamps to Int range, truncates toward zero. */
  function toInt(d) {
    if (Number.isNaN(d)) return 0;
    if (d >= INT_MAX) return INT_MAX;
    if (d <= INT_MIN) return INT_MIN;
    return Math.trunc(d);
  }
  const floorDiv = (a, b) => Math.floor(a / b);
  const floorMod = (a, b) => a - Math.floor(a / b) * b;
  const coerceIn = (x, lo, hi) => Math.min(Math.max(x, lo), hi);
  const isLetterCp = cp => /\p{L}/u.test(String.fromCodePoint(cp));     // Character.isLetter(codePoint)
  const isLetterCh = ch => /\p{L}/u.test(ch);                          // Character.isLetter(Char)
  /** Kotlin String.toLong(): throws on anything but [+-]digits. */
  function toLong(s) {
    if (!/^[+-]?[0-9]+$/.test(s)) throw new Error('NumberFormatException: ' + s);
    return Number(s);
  }
  /** Character.digit(c, 10) for a BMP decimal digit of any script (Nd blocks are runs of 0..9), else -1. */
  function digit10(ch) {
    if (!/\p{Nd}/u.test(ch)) return -1;
    const cp = ch.charCodeAt(0);
    let run = 0;                                                       // distance back to the start of the run of digits
    while (/\p{Nd}/u.test(String.fromCharCode(cp - run - 1))) run++;
    return run % 10;
  }
  /** Kotlin String.toIntOrNull(): optional sign, decimal digits of any script, Int range. */
  function toIntOrNull(s) {
    if (s.length === 0) return null;
    let i = 0, neg = false;
    if (s[0] === '-' || s[0] === '+') { if (s.length === 1) return null; neg = s[0] === '-'; i = 1; }
    let v = 0;
    for (; i < s.length; i++) {
      const d = digit10(s[i]);
      if (d < 0) return null;
      v = v * 10 + d;
      if (v > INT_MAX + 1) return null;
    }
    v = neg ? -v : v;
    return v > INT_MAX || v < INT_MIN ? null : v;
  }
  /** Kotlin String.toDoubleOrNull() for the strings this code meets (decimal, exponent, NaN, Infinity). */
  function toDoubleOrNull(s) {
    const t = s.trim();
    if (/^[+-]?(NaN|Infinity)$/.test(t)) return Number(t.replace(/^\+/, ''));
    if (!/^[+-]?([0-9]+\.?[0-9]*|\.[0-9]+)([eE][+-]?[0-9]+)?[fFdD]?$/.test(t)) return null;
    return Number(t.replace(/[fFdD]$/, ''));
  }
  /** Kotlin Double.toString() for the values canon() returns (non-integers). */
  function kDoubleStr(d) {
    if (Number.isInteger(d)) return d.toFixed(1);
    const a = Math.abs(d);
    if (a >= 1e-3 && a < 1e7) return String(d);
    const [m, e] = d.toExponential().split('e');
    return (m.includes('.') ? m : m + '.0') + 'E' + Number(e);
  }
  // Android org.json getters (coerce like JSONObject.getInt / getLong / getString / getBoolean, throw when missing)
  function jHas(o, k) { if (!(k in o) || o[k] === null) throw new Error('JSONException: No value for ' + k); return o[k]; }
  function jNum(o, k) {
    const v = jHas(o, k);
    if (typeof v === 'number') return v;
    if (typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v))) return Number(v);
    throw new Error('JSONException: ' + k + ' is not a number');
  }
  const jInt = (o, k) => toInt(jNum(o, k));
  const jLong = (o, k) => Math.trunc(jNum(o, k));
  const jString = (o, k) => String(jHas(o, k));
  function jBool(o, k) {
    const v = jHas(o, k);
    if (typeof v === 'boolean') return v;
    if (typeof v === 'string' && /^(true|false)$/i.test(v)) return v.toLowerCase() === 'true';
    throw new Error('JSONException: ' + k + ' is not a boolean');
  }
  function optNum(o, k, d) {
    const v = o == null ? undefined : o[k];
    if (typeof v === 'number') return v;
    if (typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v))) return Number(v);
    return d;
  }
  const optInt = (o, k, d = 0) => toInt(optNum(o, k, d));
  const optLong = (o, k, d = 0) => Math.trunc(optNum(o, k, d));
  function optBoolean(o, k, d = false) {
    const v = o == null ? undefined : o[k];
    if (typeof v === 'boolean') return v;
    if (typeof v === 'string' && /^(true|false)$/i.test(v)) return v.toLowerCase() === 'true';
    return d;
  }
  /** JSONObject(json) must be an object, JSONArray(json) an array. */
  function parseObj(json) { const o = JSON.parse(json); if (o === null || typeof o !== 'object' || Array.isArray(o)) throw new Error('JSONException: not an object'); return o; }
  function parseArr(json) { const a = JSON.parse(json); if (!Array.isArray(a)) throw new Error('JSONException: not an array'); return a; }
  const isBlank = s => /^\s*$/u.test(s);
  function sortedByKey(o) { const out = {}; for (const k of Object.keys(o).sort()) out[k] = o[k]; return out; }
  const sum = (xs, f) => xs.reduce((t, x) => t + f(x), 0);
  const maxOrNull = xs => (xs.length ? Math.max(...xs) : null);

  // ---------- Progress.kt: LetterIndex ----------
  /** Letters per ayah, like the prototype's /\p{L}/gu count (combining marks are category M, not counted). */
  class LetterIndex {
    constructor(verses) {
      this.perAyah = new Array(287).fill(0);
      this.cum = new Array(287).fill(0);
      for (const v of verses) if (v.n >= 1 && v.n <= 286) this.perAyah[v.n] = LetterIndex.countLetters(v.text);
      for (let n = 1; n <= 286; n++) this.cum[n] = this.cum[n - 1] + this.perAyah[n];
      let h = 0;
      while (h <= 286 && !(this.cum[h] >= this.total / 2.0)) h++;
      if (h > 286) throw new Error('NoSuchElementException');           // (0..286).first { } on no match
      this.half = h;
    }
    get total() { return this.cum[286]; }
    get page() { return this.total / 48.0; }
    letters(a, z) { return a > z ? 0 : this.cum[z] - this.cum[a - 1]; }
    /** [first, last] (Kotlin IntRange) or null. */
    range(scope) {
      switch (scope) {
        case 'surah': return [1, 286];
        case 'half1': return [1, this.half];
        case 'half2': return [this.half + 1, 286];
        case 'juz1': return [1, 141];
        case 'juz2': return [142, 252];
        case 'juz3': return [253, 286];
        default: return null;
      }
    }
    static countLetters(text) {
      let c = 0;
      for (const ch of text) if (isLetterCp(ch.codePointAt(0))) c++;
      return c;
    }
  }

  // ---------- Progress.kt: data classes ----------
  class Session {
    constructor(kind, day, start, sec, from, to, read, khatma) {
      this.kind = kind; this.day = day; this.start = start; this.sec = sec;
      this.from = from; this.to = to; this.read = read; this.khatma = khatma;
    }
    copy(c = {}) {
      const o = { ...this, ...c };
      return new Session(o.kind, o.day, o.start, o.sec, o.from, o.to, o.read, o.khatma);
    }
    /** data class equals */
    static equals(a, b) {
      return a === b || (a != null && b != null && a.kind === b.kind && a.day === b.day && a.start === b.start &&
        a.sec === b.sec && a.from === b.from && a.to === b.to && a.read === b.read && a.khatma === b.khatma);
    }
  }

  /** startMs (0.10): only khatmas that end after this count for a surah goal, so a restart the same day starts clean. */
  class Goal {
    constructor(scope, days, pages, from, startMs = 0) {
      this.scope = scope; this.days = days; this.pages = pages; this.from = from; this.startMs = startMs;
    }
    copy(c = {}) { const o = { ...this, ...c }; return new Goal(o.scope, o.days, o.pages, o.from, o.startMs); }
    static DEFAULT(today) { return new Goal('surah', 7, 7, today); }
  }

  class Stats {
    constructor(readToday, lps, measured, n, perDay, daysLeft, done) {
      this.readToday = readToday; this.lps = lps; this.measured = measured; this.n = n;
      this.perDay = perDay; this.daysLeft = daysLeft; this.done = done;
    }
  }

  // ---------- Progress.kt: Days ----------
  const Days = {
    /** yyyy-MM-dd of epochMs in time zone tz (IANA name); tz omitted = the device's zone (Kotlin TimeZone.getDefault()). */
    key(epochMs, tz) {
      if (tz === undefined) {
        const c = new Date(epochMs);
        return Days.fmt(c.getFullYear(), c.getMonth() + 1, c.getDate());
      }
      const p = {};
      for (const x of new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric' })
        .formatToParts(new Date(epochMs))) p[x.type] = x.value;
      return Days.fmt(+p.year, +p.month, +p.day);
    },
    between(a, b) { return toInt(Days.epochDay(b) - Days.epochDay(a)); },
    minus(day, n) { return Days.fromEpochDay(Days.epochDay(day) - n); },
    /** 0 = Sunday ... 6 = Saturday (1970-01-01 was a Thursday). */
    weekday(day) { return floorMod(Days.epochDay(day) + 4, 7); },
    fmt(y, m, d) { return String(y).padStart(4, '0') + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'); },
    // Howard Hinnant's days_from_civil / civil_from_days
    epochDay(day) {
      const p = day.split('-');
      let y = toLong(p[0]); const m = toLong(p[1]), d = toLong(p[2]);
      if (m <= 2) y -= 1;
      const era = floorDiv(y, 400);
      const yoe = y - era * 400;
      const doy = Math.trunc((153 * (m > 2 ? m - 3 : m + 9) + 2) / 5) + d - 1;
      const doe = yoe * 365 + Math.trunc(yoe / 4) - Math.trunc(yoe / 100) + doy;
      return era * 146097 + doe - 719468;
    },
    fromEpochDay(z0) {
      const z = z0 + 719468;
      const era = floorDiv(z, 146097);
      const doe = z - era * 146097;
      const yoe = Math.trunc((doe - Math.trunc(doe / 1460) + Math.trunc(doe / 36524) - Math.trunc(doe / 146096)) / 365);
      const doy = doe - (365 * yoe + Math.trunc(yoe / 4) - Math.trunc(yoe / 100));
      const mp = Math.trunc((5 * doy + 2) / 153);
      const d = doy - Math.trunc((153 * mp + 2) / 5) + 1;
      const m = mp < 10 ? mp + 3 : mp - 9;
      const y = yoe + era * 400 + (m <= 2 ? 1 : 0);
      return Days.fmt(y, m, d);
    },
  };

  // ---------- Progress.kt: Progress ----------
  const Progress = {
    nextFrom(stop) { return stop == null || stop >= 286 ? 1 : stop + 1; },

    /** [letters newly read, whether it completed the surah] (Kotlin Pair; second = khatma). */
    readOf(idx, from, to) {
      if (to >= from) return [idx.letters(from, to), to === 286];
      if (from >= 240 && to <= 50) return [idx.letters(from, 286) + idx.letters(1, to), true];
      return [0, false]; // went back to re-read: no new ground
    },

    record(idx, kind, start, sec, from, to, day) {
      const [read, k] = Progress.readOf(idx, from, to);
      if (sec < 10 && read === 0) return null;
      return new Session(kind, day, start, sec, from, to, read, k);
    },

    append(list, s) { return [...list, s].slice(-1000); },

    /** 0.15: list without session s (the first equal one; sessions have no id). Unchanged when not found. */
    delete(list, s) {
      const i = list.findIndex(x => Session.equals(x, s));
      return i < 0 ? list : list.filter((_, j) => j !== i);
    },

    stats(idx, sessions, goal, stop, today) {
      const readToday = sum(sessions.filter(it => it.day === today), it => it.read);
      const ps = sessions.filter(it => it.read > 0 && it.sec >= 60).slice(-10);
      const measured = ps.length >= 2;
      const lps = measured ? sum(ps, it => it.read) / sum(ps, it => it.sec) : idx.page / 120;
      let perDay, daysLeft = null, done = false;
      const r = idx.range(goal.scope);
      if (r == null) perDay = goal.pages * idx.page;
      else {
        const [a, z] = r; const pos = Progress.nextFrom(stop);
        const remaining = goal.scope === 'surah' ? idx.letters(pos, 286)
          : pos > z ? 0 : idx.letters(Math.max(a, pos), z);
        done = goal.scope === 'surah'
          ? sessions.some(it => it.khatma && it.day >= goal.from && it.start + it.sec * 1000 >= goal.startMs)
          : remaining === 0;
        const dl = Math.max(1, goal.days - Days.between(goal.from, today));
        daysLeft = dl;
        perDay = done ? 0.0 : (remaining + readToday) / dl;
      }
      return new Stats(readToday, lps, measured, ps.length, perDay, daysLeft, done);
    },

    /**
     * 0.15: share of the goal done, 0..1, for the goal card. Range goals: 1 - remaining/range (remaining as in stats);
     * a surah goal with a khatma since it started = 1. "N pages a day": letters of the last 7 days / 7 days' portion.
     */
    goalFraction(idx, st, goal, stop, sessions, today) {
      if (st.done) return 1.0;
      const r = idx.range(goal.scope);
      if (r == null) {
        const want = 7 * goal.pages * idx.page;
        if (want <= 0) return 0.0;
        let got = 0;
        for (let i = 0; i <= 6; i++) { const d = Days.minus(today, i); got += sum(sessions.filter(it => it.day === d), it => it.read); }
        return coerceIn(got / want, 0.0, 1.0);
      }
      const pos = Progress.nextFrom(stop);
      const total = idx.letters(r[0], r[1]);
      const remaining = goal.scope === 'surah' ? idx.letters(pos, 286)
        : pos > r[1] ? 0 : idx.letters(Math.max(r[0], pos), r[1]);
      return total <= 0 ? 0.0 : coerceIn(1 - remaining / total, 0.0, 1.0);
    },

    /** 0.15: share of today's portion done, 0..1. */
    todayFraction(st) {
      if (st.done) return 1.0;
      if (st.perDay <= 0) return 0.0;
      return coerceIn(st.readToday / st.perDay, 0.0, 1.0);
    },

    /** 0.15: which encouraging line fits (fixed text, and the AI cache key). */
    cheerState(goalFrac, todayFrac, done) {
      if (done || goalFrac >= 1.0) return 'done';
      if (todayFrac >= 1.0) return 'today';
      if (goalFrac >= 0.85) return 'almost';
      if (goalFrac >= 0.5) return 'half';
      if (goalFrac > 0 || todayFrac > 0) return 'started';
      return 'zero';
    },

    minsFor(letters, lps) { return Math.max(0, toInt(Math.ceil(letters / lps / 60))); },

    pagesOn(idx, sessions, day) { return sum(sessions.filter(it => it.day === day), it => it.read) / idx.page; },

    minutesPerPage(idx, lps) { return idx.page / lps / 60; },

    khatmas(sessions) { return sessions.filter(it => it.khatma).length; },

    /** 0.10: where a reading session starts after an index jump to target (skipped ground is never credited). */
    fromAfterJump(stop, target) { return Math.max(target, Progress.nextFrom(stop)); },

    /** 0.10: no credit while the khatma is finished (stop = 286) and he is still at 286 (no second, unread khatma). */
    creditable(stop, to) { return !(stop === 286 && to === 286); },

    /** Time spent with no new ground (kept for the log; pace ignores it because read = 0). */
    timeOnly(kind, start, sec, from, to, day) { return sec < 10 ? null : new Session(kind, day, start, sec, from, to, 0, false); },

    /** 0.10: marking 2:286 with no reading session open still finishes the khatma (once: not when already at 286). */
    markFinishes(stop, n) { return n === 286 && (stop ?? 0) < 286; },

    /** 0.10: days the khatma that ended with session i took: from the first session after the previous khatma. */
    khatmaDays(sessions, i) {
      let j = i;
      while (j > 0 && !sessions[j - 1].khatma) j--;
      return Days.between(sessions[j].day, sessions[i].day) + 1;
    },
  };

  // ---------- Progress.kt: SessionJson (files/sessions.json) ----------
  const SessionJson = {
    encode(list) {
      return JSON.stringify(list.map(s => ({ kind: s.kind, day: s.day, start: s.start, sec: s.sec,
        from: s.from, to: s.to, read: s.read, khatma: s.khatma })));
    },
    decode(json) {
      if (isBlank(json)) return [];
      return parseArr(json).map(o => new Session(jString(o, 'kind'), jString(o, 'day'), jLong(o, 'start'), jInt(o, 'sec'),
        jInt(o, 'from'), jInt(o, 'to'), jInt(o, 'read'), jBool(o, 'khatma')));
    },
  };

  // ---------- ReadingStore.kt: the "goal" pref (JSON string) ----------
  const GoalJson = {
    encode(v) { return JSON.stringify({ scope: v.scope, days: v.days, pages: v.pages, from: v.from, startMs: v.startMs }); },
    /** null pref = Goal("surah", 7, 7, today) */
    decode(json, today) {
      if (json == null) return new Goal('surah', 7, 7, today);
      const o = parseObj(json);
      return new Goal(jString(o, 'scope'), jInt(o, 'days'), jInt(o, 'pages'), jString(o, 'from'), optLong(o, 'startMs', 0));
    },
  };

  /** SharedPreferences "khatm" keys (docs/04-data-and-rules.md §1); the PWA stores them as localStorage 'khatm.<key>'. */
  const PrefKeys = Object.freeze(['size', 'page', 'off', 'ayah', 'stop', 'active', 'pendingAsk', 'goal', 'khatmaSeenAt',
    'listen', 'speed', 'dlMobile', 'remindOn', 'remindMin', 'theme', 'openMe', 'aiDay', 'aiText']);

  // ---------- Insights.kt ----------
  class Day {
    constructor(day, letters, appS, paperS, sessions, longest, khatma) {
      this.day = day; this.letters = letters; this.appS = appS; this.paperS = paperS;
      this.sessions = sessions; this.longest = longest; this.khatma = khatma;
    }
    /** Reading day = new letters, or one reading session of at least 60 s (re-reading counts for a weak reader). */
    get reading() { return this.letters > 0 || this.longest >= 60; }
  }

  /** Never truncated (unlike sessions.json, last 1,000): one row per day, ~120 bytes. */
  const DayLog = {
    of(day, sessions) {
      const s = sessions.filter(it => it.day === day);
      return new Day(day, sum(s, it => it.read),
        sum(s.filter(it => it.kind === 'app'), it => it.sec),
        sum(s.filter(it => it.kind !== 'app'), it => it.sec),
        s.length, maxOrNull(s.map(it => it.sec)) ?? 0, s.some(it => it.khatma));
    },

    /** Refresh log from sessions; the oldest day is kept as is when the log has it and the 1,000 cap may have cut it. */
    merge(log, sessions) {
      const out = { ...log };
      const days = [...new Set(sessions.map(it => it.day))].sort();
      const oldest = days.length ? days[0] : null;
      for (const d of days) {
        if (d === oldest && Object.prototype.hasOwnProperty.call(out, d) && sessions.length >= 1000) continue;
        out[d] = DayLog.of(d, sessions);
      }
      return sortedByKey(out);
    },

    /** 0.15: the day row after session gone was deleted; left = all sessions still kept. Subtracts, so cap-dropped sessions stay. */
    removeSession(log, gone, left) {
      const out = { ...log };
      const d = Object.prototype.hasOwnProperty.call(out, gone.day) ? out[gone.day] : null;
      if (d == null) return sortedByKey(out);
      const same = left.filter(it => it.day === gone.day);
      const n = Math.max(0, d.sessions - 1);
      if (n === 0) { delete out[gone.day]; return sortedByKey(out); }
      out[gone.day] = new Day(
        gone.day,
        Math.max(0, d.letters - gone.read),
        gone.kind === 'app' ? Math.max(0, d.appS - gone.sec) : d.appS,
        gone.kind !== 'app' ? Math.max(0, d.paperS - gone.sec) : d.paperS,
        n,
        gone.sec < d.longest ? d.longest : (maxOrNull(same.map(it => it.sec)) ?? 0),
        gone.khatma ? same.some(it => it.khatma) : d.khatma,
      );
      return sortedByKey(out);
    },

    /** files/days.json: {"yyyy-MM-dd": {"l","a","p","n","m","k"}} */
    encode(log) {
      const o = {};
      for (const [k, d] of Object.entries(log)) o[k] = { l: d.letters, a: d.appS, p: d.paperS, n: d.sessions, m: d.longest, k: d.khatma };
      return JSON.stringify(o);
    },

    decode(json) {
      const o = parseObj(json);
      const out = {};
      for (const k of Object.keys(o)) {
        const d = o[k];
        if (d === null || typeof d !== 'object' || Array.isArray(d)) throw new Error('JSONException: ' + k + ' is not an object');
        out[k] = new Day(k, optInt(d, 'l'), optInt(d, 'a'), optInt(d, 'p'), optInt(d, 'n'), optInt(d, 'm'), optBoolean(d, 'k'));
      }
      return sortedByKey(out);
    },
  };

  class Streaks { constructor(current, longest) { this.current = current; this.longest = longest; } }
  class KhatmaStats { constructor(count, avgDays, fastestDays) { this.count = count; this.avgDays = avgDays; this.fastestDays = fastestDays; } }

  const Insights = {
    /** Current streak counts today, or ends yesterday when today has no reading yet (still unbroken). */
    streaks(log, today) {
      const reading = [...new Set(Object.values(log).filter(it => it.reading).map(it => it.day))].sort();
      const set = new Set(reading);
      let longest = 0, run = 0, prev = null;
      for (const d of reading) {
        run = prev != null && Days.between(prev, d) === 1 ? run + 1 : 1;
        longest = Math.max(longest, run); prev = d;
      }
      let cur = 0;
      let d = set.has(today) ? today : Days.minus(today, 1);
      while (set.has(d)) { cur++; d = Days.minus(d, 1); }
      return new Streaks(cur, longest);
    },

    /** Letters a day over the last n calendar days, today included; days with no reading count as zero. */
    rate(log, today, n = 14) {
      const from = Days.minus(today, n - 1);
      return sum(Object.values(log).filter(it => it.day >= from && it.day <= today), it => it.letters) / n;
    },

    /** Day the remaining letters are done at perDay; null when there is no pace yet. 0 left = today. */
    finishDay(letters, perDay, today) {
      if (letters <= 0) return today;
      if (perDay <= 0.0) return null;
      // today is reading day 1: needing 3 days of reading = finish the day after tomorrow
      const days = toInt(Math.ceil(letters / perDay));
      return Days.minus(today, -(days - 1));
    },

    pagesPerReadingDay(log, idx) {
      const r = Object.values(log).filter(it => it.reading);
      if (r.length === 0) return null;
      return sum(r, it => it.letters) / idx.page / r.length;
    },

    khatmaStats(sessions) {
      const ends = sessions.map((s, i) => (s.khatma ? i : -1)).filter(i => i >= 0);
      const lens = ends.map(i => Progress.khatmaDays(sessions, i));
      return new KhatmaStats(ends.length, lens.length ? sum(lens, x => x) / lens.length : null, lens.length ? Math.min(...lens) : null);
    },

    /** Heatmap shade 0..4 from pages read: 0, <0.5, <1, <2, >=2 (a reading day with only re-reading = 1). */
    shade(d, idx) {
      if (d == null || !d.reading) return 0;
      const p = d.letters / idx.page;
      return p < 0.5 ? 1 : p < 1 ? 2 : p < 2 ? 3 : 4;
    },
  };

  // ---------- AiGuard.kt ----------
  /** 0.11: the AI line may only word numbers the app computed; otherwise the app shows its own sentence. */
  const AiGuard = {
    NUM: /[0-9]+(?:[.,][0-9]+)?/g,                                       // Java \d = [0-9]

    /** Arabic-Indic and Eastern Arabic-Indic digits -> Western; «٫» -> "."; «٬» -> ",". */
    westernize(s) {
      let out = '';
      for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i);
        if (c >= 0x0660 && c <= 0x0669) out += String.fromCharCode(48 + c - 0x0660);
        else if (c >= 0x06F0 && c <= 0x06F9) out += String.fromCharCode(48 + c - 0x06F0);
        else if (c === 0x066B) out += '.';
        else if (c === 0x066C) out += ',';
        else out += s[i];
      }
      return out;
    },

    /** Numbers in text as canonical strings ("2.0" -> "2", "07" -> "7"). */
    numbers(text) {
      return [...AiGuard.westernize(text).matchAll(AiGuard.NUM)].map(m => AiGuard.canon(m[0].replace(/,/g, '.')));
    },

    canon(s) {
      const d = toDoubleOrNull(s);
      if (d == null) return s;
      const r = Math.round(d * 10) / 10.0;                              // Java Math.round = floor(x + 0.5), like JS
      return r === Math.floor(r) ? String(Math.trunc(r)) : kDoubleStr(r);
    },

    /** Allowed set from the payload values (each canonicalised, one decimal). values: numbers. */
    allowed(values) { return new Set([...values].map(v => AiGuard.canon(kNumStr(v)))); },

    /** null = reply passes; otherwise the first number that was not sent. */
    firstUnknown(reply, allowed) { return AiGuard.numbers(reply).find(it => !allowed.has(it)) ?? null; },

    /** 0.15: no quoted Quran or hadith in an encouraging line. */
    noQuotes(reply) {
      const t = reply.toLowerCase();
      return !['﴿', '﴾', 'قال الله', 'قال تعالى', 'قال رسول', 'صلى الله عليه', 'حديث', 'hadith', 'verse', 'prophet said']
        .some(it => t.includes(it));
    },

    /** Basic shape check: non-empty, not too long, no URLs or code. */
    shapeOk(reply) {
      const t = kTrim(reply);
      return t.length > 0 && t.length <= 400 && !t.includes('http') && !t.includes('```');
    },
  };
  /** Number.toString() as Kotlin gives it for Int and Double (2 -> "2", 2.0 -> "2.0"; canon makes both "2"). */
  const kNumStr = v => String(v);
  /** Kotlin String.trim(): drops chars where Char.isWhitespace (Unicode space separators + controls 9-13, 28-31). */
  const kWs = ch => /[\t\n\u000B\f\r\u001C-\u001F\p{Zs}\p{Zl}\p{Zp}]/u.test(ch);
  function kTrim(s) {
    let a = 0, b = s.length;
    while (a < b && kWs(s[a])) a++;
    while (b > a && kWs(s[b - 1])) b--;
    return s.slice(a, b);
  }
  function kTrimStart(s) { let a = 0; while (a < s.length && kWs(s[a])) a++; return s.slice(a); }

  // ---------- Rotate.kt ----------
  /**
   * Append-only log files with a size cap: name.log grows to max bytes, then shifts to name.1.log ... name.4.log.
   * dir = a storage with read(name) -> string|null, write(name, text), remove(name) (Kotlin: a folder of files).
   * Use Rotate.memoryDir() in tests and Rotate.localDir(prefix) in the browser.
   */
  const Rotate = {
    append(dir, name, line, max = 1000000, keep = 5) {
      const f = `${name}.log`;
      const len = n => { const t = dir.read(n); return t == null ? 0 : utf8Len(t); };   // File.length() = bytes
      if (len(f) + line.length + 1 > max && len(f) > 0) {
        dir.remove(`${name}.${keep - 1}.log`);
        for (let i = keep - 2; i >= 1; i--) {
          const t = dir.read(`${name}.${i}.log`);
          if (t != null) { dir.write(`${name}.${i + 1}.log`, t); dir.remove(`${name}.${i}.log`); }
        }
        dir.write(`${name}.1.log`, dir.read(f)); dir.remove(f);
      }
      dir.write(f, (dir.read(f) ?? '') + line + '\n');
    },
    memoryDir() {
      const m = new Map();
      return { read: n => (m.has(n) ? m.get(n) : null), write: (n, t) => { m.set(n, t); }, remove: n => { m.delete(n); },
        list: () => [...m.keys()] };
    },
    localDir(prefix) {
      const k = n => `${prefix}${n}`;
      return { read: n => localStorage.getItem(k(n)), write: (n, t) => localStorage.setItem(k(n), t),
        remove: n => localStorage.removeItem(k(n)),
        list: () => Object.keys(localStorage).filter(x => x.startsWith(prefix)).map(x => x.slice(prefix.length)) };
    },
  };
  function utf8Len(s) { return new TextEncoder().encode(s).length; }

  // ---------- IndexData.kt ----------
  class Part { constructor(juz, hizb, quarter) { this.juz = juz; this.hizb = hizb; this.quarter = quarter; } }

  /** 0.10: what the index sheet shows. Quran text only ever comes from the asset. */
  const IndexData = {
    /** First n words of an ayah exactly as in the asset; tokens with no letter (waqf marks alone) are skipped. */
    firstWords(text, n = 4) {
      const words = kTrim(text).split(/[ \t\n\u000B\f\r]+/).filter(w => w.split('').some(isLetterCh));   // Java \s, Char.isLetter per UTF-16 unit
      return words.length <= n ? words.join(' ') : words.slice(0, n).join(' ') + ' …';
    },

    /** Mark keys per mushaf page: juz1..juz3, half, hizb1..hizb5 (0.14). Juz' keys come first on a page. Map page -> keys. */
    marks(verses, idx) {
      const pageOf = n => { const v = verses.find(x => x.n === n); if (!v) throw new Error('NoSuchElementException'); return v.page; };
      const out = new Map();
      const add = (n, k) => { const p = pageOf(n); if (!out.has(p)) out.set(p, []); out.get(p).push(k); };
      add(idx.range('juz1')[0], 'juz1');
      add(idx.range('juz2')[0], 'juz2');
      add(idx.range('half2')[0], 'half');
      add(idx.range('juz3')[0], 'juz3');
      const q = IndexData.quarterStarts(verses);
      for (let k = 0; k < q.length; k += 4) add(q[k], `hizb${Math.trunc(k / 4) + 1}`);
      return out;
    },

    /** 0.14: first ayah of every hizb quarter: the first ayah, then every ayah whose text starts with U+06DE «۞». */
    quarterStarts(verses) {
      if (verses.length === 0) throw new Error('NoSuchElementException');
      return [verses[0].n, ...verses.slice(1).filter(v => kTrimStart(v.text).startsWith('۞')).map(v => v.n)];
    },

    Part,
    /** Juz', hizb and quarter (0 = start of the hizb, 1 = ¼, 2 = ½, 3 = ¾) of ayah n. */
    partOf(n, starts) {
      const k = Math.max(0, starts.filter(it => it <= n).length - 1);
      const hizb = Math.trunc(k / 4) + 1;
      return new Part(Math.trunc((hizb + 1) / 2), hizb, k % 4);
    },

    /** Ayah number typed in Western or Arabic-Indic digits; null unless 1..286. */
    parseAyah(s) {
      const d = kTrim(s).split('').map(c => { const x = c.charCodeAt(0); return x >= 0x0660 && x <= 0x0669 ? String.fromCharCode(48 + x - 0x0660) : c; }).join('');
      const v = toIntOrNull(d);
      return v != null && v >= 1 && v <= 286 ? v : null;
    },
  };

  const api = { LetterIndex, Session, Goal, Stats, Days, Progress, SessionJson, GoalJson, PrefKeys,
    Day, DayLog, Streaks, KhatmaStats, Insights, AiGuard, Rotate, IndexData,
    _jvm: { toInt, toIntOrNull, toDoubleOrNull, kTrim, kDoubleStr } };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KhatmCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
