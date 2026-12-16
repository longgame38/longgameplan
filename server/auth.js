// Code access for the study site: codes, sessions, and the store behind them.
// Store: Supabase when SUPABASE_URL + SUPABASE_SERVICE_KEY are set, otherwise a JSON file
// (fine for local testing, wiped on every Render deploy because the free plan has no disk).
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const SECRET = process.env.SESSION_SECRET || 'dev-only-secret-change-me';
const DATA = process.env.DATA_DIR || path.join(__dirname, '..', '.data');
const COOKIE = 'lgs';
const ADMIN_COOKIE = 'lga';
const DAYS = 30;

/* ---------------- store ---------------- */
function fileStore() {
  fs.mkdirSync(DATA, { recursive: true });
  const p = path.join(DATA, 'codes.json');
  const read = () => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return { codes: [] }; } };
  const write = (db) => fs.writeFileSync(p, JSON.stringify(db, null, 1));
  return {
    kind: 'file',
    async all() { return read().codes; },
    async add(rec) { const db = read(); db.codes.push(rec); write(db); return rec; },
    async patch(id, fields) {
      const db = read(); const c = db.codes.find(x => x.id === id);
      if (c) { Object.assign(c, fields); write(db); } return c || null;
    },
    async remove(id) {
      const db = read(); db.codes = db.codes.filter(x => x.id !== id); write(db); return true;
    },
    async softDelete(id) { return this.patch(id, { deleted_at: new Date().toISOString() }); },
    async restore(id) { return this.patch(id, { deleted_at: null }); }
  };
}

function supabaseStore() {
  const url = process.env.SUPABASE_URL.replace(/\/$/, '');
  const key = process.env.SUPABASE_SERVICE_KEY;
  const table = process.env.SUPABASE_TABLE || 'codes';
  const h = { apikey: key, authorization: 'Bearer ' + key, 'content-type': 'application/json' };
  return {
    kind: 'supabase',
    async all() {
      const r = await fetch(url + '/rest/v1/' + table + '?select=*&order=created_at.desc', { headers: h });
      if (!r.ok) throw new Error('supabase list ' + r.status);
      return r.json();
    },
    async add(rec) {
      const r = await fetch(url + '/rest/v1/' + table, { method: 'POST', headers: Object.assign({ prefer: 'return=representation' }, h), body: JSON.stringify(rec) });
      if (!r.ok) throw new Error('supabase add ' + r.status);
      return (await r.json())[0];
    },
    async patch(id, fields) {
      const r = await fetch(url + '/rest/v1/' + table + '?id=eq.' + encodeURIComponent(id), { method: 'PATCH', headers: Object.assign({ prefer: 'return=representation' }, h), body: JSON.stringify(fields) });
      if (!r.ok) throw new Error('supabase patch ' + r.status);
      return (await r.json())[0] || null;
    },
    async remove(id) {
      const r = await fetch(url + '/rest/v1/' + table + '?id=eq.' + encodeURIComponent(id), { method: 'DELETE', headers: h });
      if (!r.ok) throw new Error('supabase delete ' + r.status);
      return true;
    },
    async softDelete(id) {
      const r = await fetch(url + '/rest/v1/' + table + '?id=eq.' + encodeURIComponent(id), { method: 'PATCH', headers: Object.assign({ prefer: 'return=representation' }, h), body: JSON.stringify({ deleted_at: new Date().toISOString() }) });
      if (!r.ok) throw new Error('supabase soft delete ' + r.status);
      return (await r.json())[0] || null;
    },
    async restore(id) {
      const r = await fetch(url + '/rest/v1/' + table + '?id=eq.' + encodeURIComponent(id), { method: 'PATCH', headers: Object.assign({ prefer: 'return=representation' }, h), body: JSON.stringify({ deleted_at: null }) });
      if (!r.ok) throw new Error('supabase restore ' + r.status);
      return (await r.json())[0] || null;
    }
  };
}

const store = (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_KEY) ? supabaseStore() : fileStore();

/* ---------------- codes ---------------- */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no I, O, 0, 1
function newCode() {
  const b = crypto.randomBytes(8);
  let s = '';
  for (let i = 0; i < 8; i++) s += ALPHABET[b[i] % ALPHABET.length];
  return s.slice(0, 4) + '-' + s.slice(4);
}
function normalise(code) {
  return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}
async function createCode(label, permanent) {
  const rec = {
    id: crypto.randomBytes(9).toString('hex'),
    code: newCode(),
    label: String(label || '').slice(0, 60),
    active: true,
    created_at: new Date().toISOString(),
    last_used_at: null,
    first_used_at: null,
    permanent: !!permanent
  };
  return store.add(rec);
}
async function findByCode(input) {
  const want = normalise(input);
  if (want.length !== 8) return null;
  const all = await store.all();
  return all.find(c => normalise(c.code) === want) || null;
}
async function touch(id) {
  try { await store.patch(id, { last_used_at: new Date().toISOString() }); } catch (e) { /* not fatal */ }
}

/* ---------------- code lifetime: one month from first successful login ---------------- */
const VALID_DAYS = Number(process.env.CODE_VALID_DAYS || 30);
function expiresAt(rec) {
  if (rec && rec.permanent) return null;
  if (!rec || !rec.first_used_at) return null;
  const t = new Date(rec.first_used_at).getTime();
  if (isNaN(t)) return null;
  return new Date(t + VALID_DAYS * 864e5);
}
function isExpired(rec) {
  const e = expiresAt(rec);
  return !!(e && e.getTime() <= Date.now());
}
function daysLeft(rec) {
  if (rec && rec.permanent) return null;
  const e = expiresAt(rec);
  if (!e) return VALID_DAYS;
  return Math.max(0, Math.ceil((e.getTime() - Date.now()) / 864e5));
}
// start the month on the student's first successful login
async function startMonth(rec) {
  if (!rec || rec.first_used_at) return rec;
  const now = new Date().toISOString();
  try {
    const out = await store.patch(rec.id, { first_used_at: now });
    return out || Object.assign({}, rec, { first_used_at: now });
  } catch (e) {
    return Object.assign({}, rec, { first_used_at: now });
  }
}

/* ---------------- sessions ---------------- */
function sign(value) {
  return crypto.createHmac('sha256', SECRET).update(value).digest('base64url');
}
function mint(name, payload, days) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const exp = Date.now() + (days || DAYS) * 864e5;
  const value = body + '.' + exp + '.' + sign(body + '.' + exp);
  return { name, value, exp };
}
function read(name, raw) {
  if (!raw) return null;
  const parts = String(raw).split('.');
  if (parts.length !== 3) return null;
  const [body, exp, sig] = parts;
  if (sign(body + '.' + exp) !== sig) return null;
  if (Number(exp) < Date.now()) return null;
  try { return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch (e) { return null; }
}
function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach(p => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}
function setCookie(res, c) {
  res.append('set-cookie', c.name + '=' + encodeURIComponent(c.value) + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + Math.floor((c.exp - Date.now()) / 1000));
}
function clearCookie(res, name) {
  res.append('set-cookie', name + '=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
}

function sessionOf(req) {
  const c = parseCookies(req);
  const s = read(COOKIE, c[COOKIE]);
  if (!s || !s.id) return null;
  return s;
}
function isAdmin(req) {
  const c = parseCookies(req);
  const a = read(ADMIN_COOKIE, c[ADMIN_COOKIE]);
  return !!(a && a.admin === true);
}
async function codeState(session) {
  if (!session) return 'none';
  const all = await store.all();
  const rec = all.find(c => c.id === session.id);
  if (!rec) return 'none';
  if (rec.deleted_at) return 'deleted';
  if (!rec.active) return 'inactive';
  if (isExpired(rec)) return 'expired';
  return 'ok';
}
async function codeStillActive(session) {
  return (await codeState(session)) === 'ok';
}


/* ---------------- audit trail: every change to a code ---------------- */
function audit(event, rec, note) {
  const row = {
    code_id: rec && rec.id ? rec.id : null,
    code: rec && rec.code ? rec.code : null,
    label: rec && rec.label ? rec.label : null,
    event: String(event || '').slice(0, 40),
    note: note ? String(note).slice(0, 200) : null,
    at: new Date().toISOString()
  };
  try {
    if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_KEY) {
      const url = process.env.SUPABASE_URL.replace(/\/$/, '');
      const key = process.env.SUPABASE_SERVICE_KEY;
      fetch(url + '/rest/v1/code_events', {
        method: 'POST',
        headers: { apikey: key, authorization: 'Bearer ' + key, 'content-type': 'application/json' },
        body: JSON.stringify(row)
      }).catch(() => {});
    } else {
      const p = path.join(DATA, 'code_events.jsonl');
      fs.mkdirSync(DATA, { recursive: true });
      fs.appendFile(p, JSON.stringify(row) + '\n', () => {});
    }
  } catch (e) { /* auditing never breaks the request */ }
}

/* ---------------- daily usage (survives restarts) ---------------- */
function supabaseUsage() {
  const url = process.env.SUPABASE_URL.replace(/\/$/, '');
  const key = process.env.SUPABASE_SERVICE_KEY;
  const table = process.env.SUPABASE_USAGE_TABLE || 'usage';
  const h = { apikey: key, authorization: 'Bearer ' + key, 'content-type': 'application/json' };
  return {
    async get(identity, day) {
      const r = await fetch(url + '/rest/v1/' + table + '?identity=eq.' + encodeURIComponent(identity) + '&day=eq.' + day + '&select=n', { headers: h });
      if (!r.ok) throw new Error('usage get ' + r.status);
      const rows = await r.json();
      return rows.length ? Number(rows[0].n) : 0;
    },
    async inc(identity, day) {
      // atomic: one server-side upsert that does n = n + 1
      const rpc = await fetch(url + '/rest/v1/rpc/usage_bump', {
        method: 'POST', headers: h,
        body: JSON.stringify({ p_identity: identity, p_day: day })
      });
      if (rpc.ok) {
        const v = await rpc.json();
        if (typeof v === 'number') return v;
      }
      // fallback (function not installed yet): read-then-write
      const cur = await this.get(identity, day);
      const next = cur + 1;
      const r = await fetch(url + '/rest/v1/' + table, {
        method: 'POST',
        headers: Object.assign({ prefer: 'resolution=merge-duplicates,return=representation' }, h),
        body: JSON.stringify({ identity: identity, day: day, n: next })
      });
      if (!r.ok) throw new Error('usage inc ' + r.status);
      return next;
    }
  };
}

function fileUsage() {
  fs.mkdirSync(DATA, { recursive: true });
  const p = path.join(DATA, 'usage.json');
  const read = () => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return {}; } };
  return {
    async get(identity, day) { return read()[identity + '|' + day] || 0; },
    async inc(identity, day) {
      const db = read(); const k = identity + '|' + day;
      db[k] = (db[k] || 0) + 1; fs.writeFileSync(p, JSON.stringify(db)); return db[k];
    }
  };
}


/* ---------------- salawat counter: one row per person (their code) ---------------- */
function supabaseTasbih() {
  const url = process.env.SUPABASE_URL.replace(/\/$/, '');
  const key = process.env.SUPABASE_SERVICE_KEY;
  const table = process.env.SUPABASE_TASBIH_TABLE || 'tasbih';
  const h = { apikey: key, authorization: 'Bearer ' + key, 'content-type': 'application/json' };
  return {
    async get(identity) {
      const r = await fetch(url + '/rest/v1/' + table + '?identity=eq.' + encodeURIComponent(identity) + '&select=total,day,day_n', { headers: h });
      if (!r.ok) throw new Error('tasbih get ' + r.status);
      const rows = await r.json();
      return rows.length ? rows[0] : { total: 0, day: null, day_n: 0 };
    },
    async bump(identity, day, n) {
      const cur = await this.get(identity);
      const row = {
        identity: identity,
        total: Number(cur.total || 0) + n,
        day: day,
        day_n: (cur.day === day ? Number(cur.day_n || 0) : 0) + n,
        updated_at: new Date().toISOString()
      };
      const r = await fetch(url + '/rest/v1/' + table + '?on_conflict=identity', {
        method: 'POST',
        headers: Object.assign({ prefer: 'resolution=merge-duplicates,return=representation' }, h),
        body: JSON.stringify(row)
      });
      if (!r.ok) throw new Error('tasbih bump ' + r.status);
      const out = (await r.json())[0] || row;
      return { total: Number(out.total || row.total), today: Number(out.day_n || row.day_n) };
    }
  };
}
function fileTasbih() {
  const p = path.join(DATA, 'tasbih.json');
  const read = () => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return {}; } };
  return {
    async get(identity) { return read()[identity] || { total: 0, day: null, day_n: 0 }; },
    async bump(identity, day, n) {
      const db = read();
      const cur = db[identity] || { total: 0, day: null, day_n: 0 };
      const row = {
        total: Number(cur.total || 0) + n,
        day: day,
        day_n: (cur.day === day ? Number(cur.day_n || 0) : 0) + n,
        updated_at: new Date().toISOString()
      };
      db[identity] = row;
      fs.mkdirSync(DATA, { recursive: true });
      fs.writeFileSync(p, JSON.stringify(db));
      return { total: row.total, today: row.day_n };
    }
  };
}
const tasbih = (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_KEY) ? supabaseTasbih() : fileTasbih();

const usage = (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_KEY) ? supabaseUsage() : fileUsage();

module.exports = { store, usage, tasbih, audit, createCode, findByCode, touch, mint, setCookie, clearCookie, sessionOf, isAdmin, codeStillActive, codeState, expiresAt, isExpired, daysLeft, startMonth, VALID_DAYS, COOKIE, ADMIN_COOKIE, normalise };
