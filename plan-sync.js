/* The plan on the site: one day at a time, and every tick saved to the same place
   the bot uses. The bot hands out a link with a short code (?k=...); the code ties
   this browser to that chat, so a session ticked here shows up in the bot and back. */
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

  /* ---------- day by day ---------- */
  var bar = document.createElement('div');
  bar.className = 'plan-bar';
  bar.innerHTML = '<div class="plan-bar-t"><b>الجدول يوم بيوم</b><span class="plan-bar-n"></span></div>'
    + '<div class="plan-bar-b"></div>';
  var strip = bar.querySelector('.plan-bar-b');
  var cs = cards();
  var todayCard = document.querySelector('.sp-day.is-today') || cs[0];

  function show(num) {
    cs.forEach(function (c) { c.style.display = (num === 'all' || c.getAttribute('data-day') === String(num)) ? '' : 'none'; });
    [].slice.call(strip.children).forEach(function (b) {
      b.classList.toggle('is-on', b.getAttribute('data-day') === String(num));
    });
    bar.querySelector('.plan-bar-n').textContent = num === 'all' ? 'كل الأيام' : 'يوم ' + num;
  }

  var allBtn = document.createElement('button');
  allBtn.type = 'button';
  allBtn.className = 'plan-day-btn';
  allBtn.textContent = 'كل الأيام';
  allBtn.setAttribute('data-day', 'all');
  allBtn.addEventListener('click', function () { show('all'); });
  strip.appendChild(allBtn);

  cs.forEach(function (c) {
    var num = c.getAttribute('data-day');
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'plan-day-btn';
    b.textContent = num;
    b.setAttribute('data-day', num);
    b.addEventListener('click', function () { show(num); });
    strip.appendChild(b);
  });

  var host = document.querySelector('.sp-days');
  if (host && host.parentNode) host.parentNode.insertBefore(bar, host);
  show(todayCard ? todayCard.getAttribute('data-day') : 'all');

  var style = document.createElement('style');
  style.textContent = '.plan-bar{margin:0 0 14px}'
    + '.plan-bar-t{display:flex;justify-content:space-between;align-items:baseline;font-size:13px;color:#5f574c;margin-bottom:8px}'
    + '.plan-bar-n{font-size:12px;color:#8b8375}'
    + '.plan-bar-b{display:flex;gap:6px;overflow-x:auto;padding-bottom:6px;-webkit-overflow-scrolling:touch}'
    + '.plan-day-btn{flex:0 0 auto;min-width:34px;height:32px;padding:0 9px;border-radius:10px;border:1px solid #e8e1d4;'
    + 'background:#fffdf8;color:#221f1b;font:inherit;font-size:12.5px;font-weight:700;cursor:pointer}'
    + '.plan-day-btn.is-on{background:#0e4f4a;border-color:#0e4f4a;color:#fff}'
    + '.plan-link{margin:0 0 12px;padding:10px 12px;border:1px dashed #c9a15c;border-radius:12px;background:#fffdf8;font-size:12.5px;color:#5f574c}'
    + '.plan-link input{width:120px;padding:6px 8px;border:1px solid #e8e1d4;border-radius:8px;font:inherit;direction:ltr;text-align:center}'
    + '.plan-link button{margin-inline-start:8px;padding:6px 10px;border-radius:8px;border:0;background:#0e4f4a;color:#fff;font:inherit;font-size:12px;cursor:pointer}'
    + '.plan-link .ok{color:#0e4f4a;font-weight:700}';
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
    host.parentNode.insertBefore(box, host);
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
    // a day the bot marked done means all of its sessions are done here too
    var mask = Number(j.dayMask) || 0;
    if (mask) {
      var days = j.days || [];
      days.forEach(function (d, i) {
        if (!(mask & (1 << i))) return;
        d.sessions.forEach(function (ss) {
          var c = byId[ss.id];
          if (c && c.getAttribute('aria-checked') !== 'true') c.click();
        });
      });
    }
  }).catch(function () {});
})();
