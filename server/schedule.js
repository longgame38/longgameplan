// The study plan, read from the site's own page — one source for the page and the bot.
// The plan markup in index.html (article.sp-day) is the source of truth; this module
// parses it at boot and stores the "done" marks server-side so both sides agree.
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = process.env.SITE_ROOT || path.resolve(__dirname, '..');
const MONTHS = {
  'يناير': 1, 'فبراير': 2, 'مارس': 3, 'أبريل': 4, 'ابريل': 4, 'مايو': 5, 'يونيو': 6,
  'يوليو': 7, 'أغسطس': 8, 'اغسطس': 8, 'سبتمبر': 9, 'أكتوبر': 10, 'اكتوبر': 10, 'نوفمبر': 11, 'ديسمبر': 12
};
const AR = (n) => String(n).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d]);
const strip = (s) => String(s || '')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ')
  .replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ')
  .trim();

let DAYS = [];

function parse(html) {
  const out = [];
  const re = /<article class="sp-day[^"]*"[^>]*data-day="(\d+)"[^>]*>([\s\S]*?)<\/article>/g;
  let m;
  while ((m = re.exec(html))) {
    const num = Number(m[1]);
    const body = m[2];
    const name = strip((body.match(/sp-day-name">([^<]*)/) || [])[1]);
    const date = strip((body.match(/sp-day-date">([^<]*)/) || [])[1]);
    const sessions = [];
    const sre = /<li class="sp-session[^"]*"[^>]*data-id="([^"]+)"[^>]*>([\s\S]*?)<\/li>/g;
    let s;
    while ((s = sre.exec(body))) {
      const id = s[1];
      const chunk = s[2];
      sessions.push({
        id,
        subject: strip((chunk.match(/sp-subject">([^<]*)/) || [])[1]),
        title: strip((chunk.match(/sp-title">([^<]*)/) || [])[1]),
        note: strip((chunk.match(/sp-note">([^<]*)/) || [])[1]),
        min: strip((chunk.match(/sp-min">([^<]*)/) || [])[1])
      });
    }
    // "19 ديسمبر" -> {m:12,d:19}
    let md = null;
    const dm = /(\d{1,2})\s+(\S+)/.exec(date);
    if (dm && MONTHS[dm[2]]) md = { d: Number(dm[1]), m: MONTHS[dm[2]] };
    out.push({ day: num, name, date, md, sessions });
  }
  return out;
}

function load() {
  try {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    DAYS = parse(html);
    console.log('[plan] parsed %d days, %d sessions', DAYS.length, DAYS.reduce((n, d) => n + d.sessions.length, 0));
  } catch (e) {
    console.error('[plan] could not read index.html:', String((e && e.message) || e).slice(0, 120));
    DAYS = [];
  }
  return DAYS;
}

function days() { return DAYS.length ? DAYS : load(); }

// which day is "today": the one dated today, else the next dated one, else day 1
function todayIndex(now = new Date()) {
  const ds = days();
  if (!ds.length) return 0;
  const t = { d: now.getDate(), m: now.getMonth() + 1 };
  const key = (x) => x.m * 100 + x.d;
  const exact = ds.findIndex((x) => x.md && key(x.md) === key(t));
  if (exact >= 0) return exact;
  const next = ds.findIndex((x) => x.md && key(x.md) > key(t));
  if (next >= 0) return next;
  return 0;
}

function dayText(i) {
  const d = days()[i];
  if (!d) return null;
  const head = '<b>يوم ' + AR(d.day) + ' · ' + d.name + ' ' + d.date + '</b>';
  const count = d.sessions.length;
  const lines = [head, AR(count) + ' جلسات'];
  d.sessions.forEach((s) => {
    lines.push('');
    lines.push('• <b>' + s.subject + '</b>' + (s.min ? ' · ' + s.min : ''));
    lines.push(s.title + (s.note ? '\n<i>' + s.note + '</i>' : ''));
  });
  return lines.join('\n');
}

function weekText() {
  const ds = days();
  const lines = ['<b>الخطة كلها</b>', AR(ds.length) + ' يوم'];
  ds.forEach((d) => {
    const subjects = [...new Set(d.sessions.map((s) => s.subject))].join(' · ');
    lines.push('');
    lines.push('<b>يوم ' + AR(d.day) + ' · ' + d.name + ' ' + d.date + '</b>');
    lines.push(subjects);
  });
  return lines.join('\n');
}

/* --------------------------- done marks (Supabase usage table) --------------------------- */
const URLB = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const KEY = process.env.SUPABASE_SERVICE_KEY || '';
const TABLE = process.env.SUPABASE_USAGE_TABLE || 'usage';
const DAYKEY = '2000-01-01';       // one row per identity, like the salawat total
const H = () => ({ apikey: KEY, authorization: 'Bearer ' + KEY, 'content-type': 'application/json' });
const has = () => !!(URLB && KEY);

async function getMask(identity) {
  if (!has()) return 0;
  try {
    const r = await fetch(URLB + '/rest/v1/' + TABLE + '?identity=eq.' + encodeURIComponent(identity) + '&day=eq.' + DAYKEY + '&select=n', { headers: H() });
    if (!r.ok) return 0;
    const rows = await r.json();
    return rows.length ? Number(rows[0].n) || 0 : 0;
  } catch (e) { return 0; }
}

async function setMask(identity, mask) {
  if (!has()) return false;
  try {
    const r = await fetch(URLB + '/rest/v1/' + TABLE, {
      method: 'POST',
      headers: Object.assign({ prefer: 'resolution=merge-duplicates,return=minimal' }, H()),
      body: JSON.stringify({ identity, day: DAYKEY, n: mask })
    });
    return r.ok;
  } catch (e) { return false; }
}

async function markDay(identity, index) {
  const mask = await getMask(identity);
  const next = mask | (1 << index);
  await setMask(identity, next);
  return next;
}

module.exports = { load, days, todayIndex, dayText, weekText, getMask, markDay, AR };
