// Khatm al-Baqarah PWA v5 (P5): the IndexedDB side of storage. Loaded before app.js.
// - IDB: one database "khatm" with two stores: "kv" (the helper key vault: a non-extractable AES-GCM CryptoKey +
//   iv/ciphertext) and "files" (the playback log files).
// - LogStore: the 0.15 PlaybackLog files, through core.js Rotate (same rotation as Android), kept in IndexedDB instead
//   of localStorage so a long log can never fill Safari's ~5 MB localStorage. A memory mirror makes appends and the
//   export synchronous (the export must stay inside the tap for navigator.share on Safari); writes reach IndexedDB
//   0.5 s later.
// Reading sessions, days and prefs stay in localStorage behind DB (progress.js): they are small (sessions.json is
// capped at 1,000 rows, ~110 KB; days.json ~120 B a day) and every P4 path reads them synchronously.
'use strict';

const IDB = {
  _db: null,
  open() {
    if (this._db) return this._db;
    this._db = new Promise((ok, bad) => {
      if (!('indexedDB' in self)) { bad(new Error('no indexedDB')); return; }
      const r = indexedDB.open('khatm', 1);
      r.onupgradeneeded = () => { const d = r.result; for (const n of ['kv', 'files']) if (!d.objectStoreNames.contains(n)) d.createObjectStore(n); };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => bad(r.error);
      r.onblocked = () => bad(new Error('blocked'));
    });
    this._db.catch(() => { this._db = null; });
    return this._db;
  },
  async _tx(store, mode, fn) {
    const d = await this.open();
    return new Promise((ok, bad) => {
      const t = d.transaction(store, mode), os = t.objectStore(store);
      let out; const r = fn(os);
      if (r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => ok(out);
      t.onerror = t.onabort = () => bad(t.error || new Error('tx'));
    });
  },
  get(store, k) { return this._tx(store, 'readonly', os => os.get(k)); },
  put(store, k, v) { return this._tx(store, 'readwrite', os => os.put(v, k)); },
  del(store, k) { return this._tx(store, 'readwrite', os => os.delete(k)); },
  clear(store) { return this._tx(store, 'readwrite', os => os.clear()); },
  async entries(store) {
    const d = await this.open();
    return new Promise((ok, bad) => {
      const out = [], t = d.transaction(store, 'readonly'), c = t.objectStore(store).openCursor();
      c.onsuccess = () => { const x = c.result; if (x) { out.push([x.key, x.value]); x.continue(); } };
      t.oncomplete = () => ok(out);
      t.onerror = t.onabort = () => bad(t.error || new Error('tx'));
    });
  },
};

/** The playback log: Rotate over a memory mirror of the "files" store. max 250 KB x keep 5 = 1.25 MB at most. */
const LogStore = {
  NAME: 'playback', MAX: 250000, KEEP: 5,
  mem: new Map(), dirty: new Set(), ready: false, queue: [],
  dir() {
    const m = this.mem, d = this.dirty;
    return { read: n => (m.has(n) ? m.get(n) : null), write: (n, t) => { m.set(n, t); d.add(n); }, remove: n => { m.delete(n); d.add(n); } };
  },
  append(line) {
    if (!this.ready) { this.queue.push(line); return; }
    try { KhatmCore.Rotate.append(this.dir(), this.NAME, line, this.MAX, this.KEEP); } catch { return; }
    clearTimeout(this.t); this.t = setTimeout(() => this.flush(), 500);
  },
  async flush() {
    const names = [...this.dirty]; this.dirty.clear();
    for (const n of names) {
      try { if (this.mem.has(n)) await IDB.put('files', n, this.mem.get(n)); else await IDB.del('files', n); } catch { /* private mode: memory only */ }
    }
  },
  /** Oldest first: playback.4.log … playback.1.log, playback.log. */
  text() {
    const parts = [];
    for (let i = this.KEEP - 1; i >= 1; i--) { const t = this.mem.get(`${this.NAME}.${i}.log`); if (t) parts.push(t); }
    const t = this.mem.get(`${this.NAME}.log`); if (t) parts.push(t);
    return parts.join('');
  },
  bytes() { let n = 0; for (const v of this.mem.values()) n += v.length; return n; },
  async load() {
    try { for (const [k, v] of await IDB.entries('files')) if (typeof v === 'string' && !this.mem.has(k)) this.mem.set(k, v); } catch { /* no IDB: memory only */ }
    this.ready = true;
    // P4 kept the last 600 lines in localStorage 'khatm.plog': move them over once, then free that space
    try {
      const old = JSON.parse(localStorage.getItem('khatm.plog') || 'null');
      if (Array.isArray(old)) { for (const l of old) this.append(String(l)); localStorage.removeItem('khatm.plog'); }
    } catch { /* ignore */ }
    const q = this.queue; this.queue = [];
    for (const l of q) this.append(l);
  },
};
