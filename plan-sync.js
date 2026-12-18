/* The plan on the site: one day at a time, and every tick saved to the same place
   the bot uses. The bot hands out a link with a short code (?k=...); the code ties
   this browser to that chat, so a session ticked here shows up in the bot and back.

   The page already filters days with the hidden attribute and its own picker, so
   this only adds: an "all days" chip, the link box, the sync, and room at the
   bottom for the floating prayer bar. */
(function () {
  'use strict';
  var KEY = 'lg_plan_k';
  var token = '';
  try {
    var q = new URLSearchParams(location.search);
    var fromUrl = (q.get('k') || '').replace(/[^a-f0-9]/gi, '').slice(0, 24);
    if (fromUrl) { localStorage.setItem(KEY, fromUrl); token = fromUrl; }
    else token = localStorage.getItem(KEY) || '';
  } catch (e) {}

  function cards() { return [].slice.call(document.querySelectorAll('.sp-day')); }
  function checks() { return [].slice.call(document.querySelectorAll('.sp-check')); }
  if (!cards().length) return;   // only the page that has the plan

  var cs = cards();
  var nav = document.querySelector('.sp-daypick');
  var host = document.querySelector('.sp-days');
  var todayCard = document.querySelector('.sp-day.is-today') || cs[0];
  var current = todayCard ? String(todayCard.getAttribute('data-day')) : 'all';

  function normalise(num) {
    var v = String(num == null ? '' : num);
    if (!v || v === 'undefined' || v === 'null' || v === 'NaN') return 'all';
    return v;
  }

  function dayOfChip(b) {
    var attr = b.getAttribute('data-day');
    if (attr && attr !== 'undefined' && attr !== 'null') return attr;
    var n = (b.querySelector('.sp-daybtn-n') || {}).textContent || '';
    var digits = n.replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); }).trim();
    return /^\d+$/.test(digits) ? digits : 'all';
  }

  function show(num) {
    current = normalise(num);
    cs.forEach(function (c) {
      var on = current === 'all' || String(c.getAttribute('data-day')) === current;
      if (on) c.removeAttribute('hidden'); else c.setAttribute('hidden', '');
    });
    [].slice.call(document.querySelectorAll('.sp-days')).forEach(function (g) {
      var any = [].slice.call(g.children).some(function (c) { return !c.hasAttribute('hidden'); });
      if (any) g.removeAttribute('hidden'); else g.setAttribute('hidden', '');
      var prev = g.previousElementSibling;
      if (prev && (prev.tagName === 'H2' || prev.tagName === 'H3')) {
        if (any) prev.removeAttribute('hidden'); else prev.setAttribute('hidden', '');
      }
    });
    if (nav) {
      [].slice.call(nav.children).forEach(function (b) {
        var isOn = normalise(dayOfChip(b)) === current;
        b.classList.toggle('is-on', isOn);
        b.setAttribute('aria-pressed', isOn ? 'true' : 'false');
      });
    }
  }

  if (nav) {
    var allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = 'sp-daybtn';
    allBtn.setAttribute('data-day', 'all');
    allBtn.innerHTML = '<span class="sp-daybtn-n">الكل</span><span class="sp-daybtn-d">الأيام</span>';
    nav.insertBefore(allBtn, nav.firstChild);

    nav.addEventListener('click', function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest('.sp-daybtn') : null;
      if (!b) return;
      var num = dayOfChip(b);
      setTimeout(function () { show(num); }, 0);
    }, true);
  }
  show(current);

  var style = document.createElement('style');
  style.textContent = 'body{padding-bottom:150px !important}'
    + '.sp-days[hidden]{display:none !important}'
    + 'h2[hidden],h3[hidden]{display:none !important}'
    + '.plan-link{margin:0 0 12px;padding:10px 12px;border:1px dashed #c9a15c;border-radius:12px;background:#fffdf8;font-size:12.5px;color:#5f574c}'
    + '.plan-link input{width:120px;padding:6px 8px;border:1px solid #e8e1d4;border-radius:8px;font:inherit;direction:ltr;text-align:center}'
    + '.plan-link button{margin-inline-start:8px;padding:6px 10px;border-radius:8px;border:0;background:#0e4f4a;color:#fff;font:inherit;font-size:12px;cursor:pointer}';
  document.head.appendChild(style);

  /* ---------- the link code ---------- */
  if (!token) {
    var box = document.createElement('div');
    box.className = 'plan-link';
    box.innerHTML = '<b>عايز تقدمك يتحفظ ويتزامن مع البوت؟</b><br>'
      + 'افتح اللينك من البوت (زرار «الجدول» ← «افتح جدولك على الموقع»)، أو الصق الكود هنا: '
      + '<input type="text" inputmode="latin" placeholder="الكود" maxlength="24">'
      + '<button type="button">ربط</button>';
    var input = box.querySelector('input');
    var btn = box.querySelector('button');
    btn.addEventListener('click', function () {
      var v = (input.value || '').replace(/[^a-f0-9]/gi, '').slice(0, 24);
      if (!v) return;
      try { localStorage.setItem(KEY, v); } catch (e) {}
      location.reload();
    });
    if (host && host.parentNode) host.parentNode.insertBefore(box, host);
    return;
  }

  /* ---------- sync ---------- */
  function post(id, done) {
    fetch('/api/plan/done', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ k: token, id: id, done: done })
    }).catch(function () {});
  }

  document.addEventListener('click', function (ev) {
    var el = ev.target && ev.target.closest ? ev.target.closest('.sp-check') : null;
    if (!el) return;
    var id = el.getAttribute('data-id');
    if (!id) return;
    setTimeout(function () { post(id, el.getAttribute('aria-checked') === 'true'); }, 0);
  }, true);

  fetch('/api/plan?k=' + encodeURIComponent(token)).then(function (r) { return r.json(); }).then(function (j) {
    if (!j || !j.ok) {
      try { localStorage.removeItem(KEY); } catch (e) {}
      return;
    }
    var done = j.done || [];
    var byId = {};
    // what this browser already ticked before it was linked: keep it, send it up
    var local = checks().filter(function (c) { return c.getAttribute('aria-checked') === 'true'; })
      .map(function (c) { return c.getAttribute('data-id'); });
    checks().forEach(function (c) { byId[c.getAttribute('data-id')] = c; });
    done.forEach(function (id) {
      var c = byId[id];
      if (c && c.getAttribute('aria-checked') !== 'true') c.click();
    });
    local.forEach(function (id) { if (done.indexOf(id) < 0) post(id, true); });
    // a day the bot marked done carries over to its sessions, but only while that
    // day has no session marks of its own: once the student ticks sessions here,
    // their own choice wins
    var mask = Number(j.dayMask) || 0;
    if (mask) {
      (j.days || []).forEach(function (d, i) {
        if (!(mask & (1 << i))) return;
        var hasOwn = d.sessions.some(function (ss) { return done.indexOf(ss.id) >= 0; });
        if (hasOwn) return;
        d.sessions.forEach(function (ss) {
          var c = byId[ss.id];
          if (c && c.getAttribute('aria-checked') !== 'true') c.click();
        });
      });
    }
  }).catch(function () {});
})();
