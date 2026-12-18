(function () {
  if (window.__VIPBOT) { window.__VIPBOT.toggle(); return; }

  var CFG = { period: 60, fisherN: 9, sound: false };
  try { Object.assign(CFG, JSON.parse(localStorage.getItem('vipbot_cfg') || '{}')); } catch (e) {}
  function saveCfg() { try { localStorage.setItem('vipbot_cfg', JSON.stringify(CFG)); } catch (e) {} }

  var S = {
    mode: 'fisher', el: null, last: null, cur: null, candles: [], skipFirst: true,
    signal: null, locked: false, wins: 0, losses: 0, open: false, scanning: false, picking: false
  };

  // ---------- helpers ----------
  function bd(ts, withSec) {
    return new Date(ts).toLocaleTimeString('en-GB', { timeZone: 'Asia/Dhaka', hour12: false,
      hour: '2-digit', minute: '2-digit', second: withSec ? '2-digit' : undefined });
  }
  function readPrice() {
    if (!S.el || !document.contains(S.el)) return null;
    var t = (S.el.textContent || '').replace(/\s/g, '').replace(',', '.');
    var m = t.match(/\d+(\.\d+)?/);
    return m ? parseFloat(m[0]) : null;
  }

  // ---------- indicators ----------
  function fisher(c, n) {
    if (c.length < n + 3) return null;
    var v = 0, f = 0, pf = 0, out = [];
    for (var i = 0; i < c.length; i++) {
      var s = c.slice(Math.max(0, i - n + 1), i + 1);
      var hi = Math.max.apply(null, s.map(function (x) { return x.h; }));
      var lo = Math.min.apply(null, s.map(function (x) { return x.l; }));
      var hl2 = (c[i].h + c[i].l) / 2;
      var raw = hi === lo ? 0 : (hl2 - lo) / (hi - lo) - 0.5;
      v = 0.66 * raw + 0.67 * v;
      v = Math.max(-0.999, Math.min(0.999, v));
      pf = f; f = 0.5 * Math.log((1 + v) / (1 - v)) + 0.5 * pf;
      out.push(f);
    }
    return { f: out[out.length - 1], t: out[out.length - 2] };
  }
  function ema(a, n) { var k = 2 / (n + 1), e = a[0]; for (var i = 1; i < a.length; i++) e = a[i] * k + e * (1 - k); return e; }
  function rsi(cl, n) {
    var g = 0, l = 0;
    for (var i = cl.length - n; i < cl.length; i++) { var d = cl[i] - cl[i - 1]; if (d > 0) g += d; else l -= d; }
    return l === 0 ? 100 : 100 - 100 / (1 + g / l);
  }
  function compute() {
    var c = S.candles;
    if (S.mode === 'fisher') {
      var r = fisher(c, CFG.fisherN);
      if (!r) return null;
      var up = r.f > r.t;
      var cross = (c.length > 4) && (function () { var p = fisher(c.slice(0, -1), CFG.fisherN); return p && ((p.f <= p.t) !== (r.f <= r.t)); })();
      return { dir: up ? 'UP' : 'DOWN', note: (cross ? 'Fisher CROSS' : 'Fisher TREND') + ' · ' + r.f.toFixed(2) + ' / ' + r.t.toFixed(2) };
    }
    if (c.length < 16) return null;
    var cl = c.map(function (x) { return x.c; });
    var e5 = ema(cl, 5), e13 = ema(cl, 13), rs = rsi(cl, 7);
    if (e5 > e13 && rs > 50 && rs < 80) return { dir: 'UP', note: 'EMA5>EMA13 · RSI ' + rs.toFixed(0) };
    if (e5 < e13 && rs < 50 && rs > 20) return { dir: 'DOWN', note: 'EMA5<EMA13 · RSI ' + rs.toFixed(0) };
    return { dir: 'WAIT', note: 'No clear setup · RSI ' + rs.toFixed(0) };
  }

  // ---------- UI ----------
  var host = document.createElement('div');
  host.id = 'vipbot-host';
  host.style.cssText = 'position:fixed;z-index:2147483647;left:0;top:0;width:0;height:0';
  var root = host.attachShadow({ mode: 'open' });
  root.innerHTML = '<style>' +
    ':host{all:initial}*{box-sizing:border-box;font-family:Inter,Segoe UI,Arial,sans-serif}' +
    '.badge{position:fixed;right:18px;top:120px;width:56px;height:56px;border-radius:50%;cursor:grab;display:flex;align-items:center;justify-content:center;' +
    'background:radial-gradient(circle at 30% 25%,#1b3a8a,#0a1330 70%);border:2px solid #22d3ee;color:#e0faff;font-weight:900;font-size:15px;letter-spacing:1px;' +
    'box-shadow:0 0 14px #22d3ee,0 0 34px #6d28d9;animation:pulse 2s infinite;user-select:none;touch-action:none}' +
    '@keyframes pulse{50%{box-shadow:0 0 22px #22d3ee,0 0 48px #a855f7}}' +
    '.panel{position:fixed;right:18px;top:186px;width:290px;padding:14px;border-radius:18px;color:#e6f1ff;display:none;' +
    'background:linear-gradient(160deg,rgba(10,19,48,.96),rgba(22,8,52,.96));border:1px solid rgba(34,211,238,.5);box-shadow:0 10px 40px rgba(0,0,0,.6),0 0 24px rgba(34,211,238,.25);backdrop-filter:blur(10px)}' +
    '.panel.on{display:block}' +
    '.hd{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px}' +
    '.ttl{font-weight:900;letter-spacing:2px;background:linear-gradient(90deg,#22d3ee,#a855f7,#f59e0b);-webkit-background-clip:text;background-clip:text;color:transparent;font-size:16px}' +
    '.clk{font-size:12px;color:#7dd3fc}' +
    '.tabs{display:flex;gap:6px;margin:8px 0}' +
    '.tab{flex:1;padding:7px 0;text-align:center;border-radius:10px;border:1px solid #334;cursor:pointer;font-size:12px;font-weight:700;background:#0b1226;color:#9fb3d9}' +
    '.tab.on{background:linear-gradient(90deg,#0891b2,#7c3aed);color:#fff;border-color:#22d3ee;box-shadow:0 0 12px rgba(34,211,238,.5)}' +
    '.card{height:120px;border-radius:14px;margin:8px 0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#070d20;border:1px solid #1f2a4d;position:relative;overflow:hidden}' +
    '.card.up{border-color:#22c55e;box-shadow:0 0 26px rgba(34,197,94,.55) inset}.card.down{border-color:#ef4444;box-shadow:0 0 26px rgba(239,68,68,.55) inset}' +
    '.big{font-size:34px;font-weight:900;letter-spacing:2px}.up .big{color:#4ade80;text-shadow:0 0 14px #22c55e}.down .big{color:#f87171;text-shadow:0 0 14px #ef4444}.wait .big{color:#fbbf24}' +
    '.sub{font-size:11px;color:#9fb3d9;margin-top:4px;text-align:center;padding:0 6px}' +
    '.candle{width:14px;height:44px;border-radius:3px;margin-bottom:4px}.up .candle{background:#22c55e;box-shadow:0 0 14px #22c55e}.down .candle{background:#ef4444;box-shadow:0 0 14px #ef4444}' +
    '.row{display:flex;justify-content:space-between;font-size:12px;margin:4px 0;color:#b8c7e8}.row b{color:#fff}' +
    '.btn{width:100%;padding:8px;margin-top:6px;border-radius:10px;border:1px solid #22d3ee;background:#0b1730;color:#bff3ff;font-weight:700;font-size:12px;cursor:pointer}' +
    '.btn:hover{background:#12305a}' +
    'select{background:#0b1226;color:#fff;border:1px solid #334;border-radius:8px;padding:3px}' +
    '.warn{font-size:10px;color:#94a3b8;margin-top:8px;line-height:1.35}' +
    '.sweep{position:fixed;left:0;width:100vw;height:3px;top:0;background:linear-gradient(90deg,transparent,#22d3ee,#a855f7,transparent);box-shadow:0 0 24px #22d3ee;display:none;pointer-events:none}' +
    '.frame{position:fixed;inset:0;border:3px solid rgba(34,211,238,.0);pointer-events:none;transition:border-color .3s}.frame.on{border-color:rgba(34,211,238,.7);box-shadow:inset 0 0 60px rgba(34,211,238,.25)}' +
    '</style>' +
    '<div class="frame" id="frame"></div><div class="sweep" id="sweep"></div>' +
    '<div class="badge" id="badge">VIP</div>' +
    '<div class="panel" id="panel">' +
    '<div class="hd"><span class="ttl">VIP BOT</span><span class="clk">BD <b id="clk">--:--:--</b></span></div>' +
    '<div class="tabs"><div class="tab on" data-m="fisher">Fisher Signal</div><div class="tab" data-m="live">Live Signal</div></div>' +
    '<div class="card wait" id="card"><div class="big" id="big">SETUP</div><div class="sub" id="sub">Price pick করুন</div></div>' +
    '<div class="row"><span>Price</span><b id="px">--</b></div>' +
    '<div class="row"><span>Candles collected</span><b id="cnt">0</b></div>' +
    '<div class="row"><span>Next candle (BD)</span><b id="nxt">--</b></div>' +
    '<div class="row"><span>Candle ends in</span><b id="left">--</b></div>' +
    '<div class="row"><span>Result tally</span><b id="tally">0 W / 0 L</b></div>' +
    '<div class="row"><span>Candle time</span><select id="per"><option value="30">30s</option><option value="60">1m</option><option value="120">2m</option><option value="300">5m</option></select></div>' +
    '<button class="btn" id="pick">① Price নির্বাচন করুন</button>' +
    '<button class="btn" id="reset">Reset</button>' +
    '<div class="warn">⚠ কোনো সিগন্যালই লাভের নিশ্চয়তা নয়। Accuracy দাবি নেই; উপরের Result tally-ই আসল ফলাফল। বট নিজে ট্রেড করে না। ট্রেড আপনি নিজে নেবেন। আগে Demo-তে টেস্ট করুন।</div>' +
    '</div>';
  document.documentElement.appendChild(host);
  var $ = function (id) { return root.getElementById(id); };
  $('per').value = String(CFG.period);

  // drag + tap
  (function () {
    var b = $('badge'), sx, sy, ox, oy, moved = false, down = false;
    b.addEventListener('pointerdown', function (e) { down = true; moved = false; sx = e.clientX; sy = e.clientY; var r = b.getBoundingClientRect(); ox = r.left; oy = r.top; b.setPointerCapture(e.pointerId); b.style.cursor = 'grabbing'; });
    b.addEventListener('pointermove', function (e) {
      if (!down) return;
      var dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) + Math.abs(dy) > 6) moved = true;
      if (moved) { b.style.left = (ox + dx) + 'px'; b.style.top = (oy + dy) + 'px'; b.style.right = 'auto'; }
    });
    b.addEventListener('pointerup', function () { down = false; b.style.cursor = 'grab'; if (!moved) toggle(); });
  })();
  function toggle() { S.open = !S.open; $('panel').classList.toggle('on', S.open); }

  // tabs
  Array.prototype.forEach.call(root.querySelectorAll('.tab'), function (t) {
    t.addEventListener('click', function () {
      if (S.locked) { flash('এই ক্যান্ডেল শেষ হওয়া পর্যন্ত মোড বদল করা যাবে না'); return; }
      S.mode = t.getAttribute('data-m');
      Array.prototype.forEach.call(root.querySelectorAll('.tab'), function (x) { x.classList.toggle('on', x === t); });
    });
  });
  $('per').addEventListener('change', function () { CFG.period = parseInt(this.value, 10); saveCfg(); resetData(); });
  $('reset').addEventListener('click', resetData);

  function flash(msg) { $('sub').textContent = msg; }
  function setCard(cls, big, sub) {
    var c = $('card'); c.className = 'card ' + cls;
    c.innerHTML = (cls === 'up' || cls === 'down' ? '<div class="candle"></div>' : '') + '<div class="big">' + big + '</div><div class="sub">' + sub + '</div>';
  }
  function resetData() {
    S.candles = []; S.cur = null; S.skipFirst = true; S.signal = null; S.locked = false;
    setCard('wait', S.el ? 'WARM-UP' : 'SETUP', S.el ? 'Candle data জমা হচ্ছে…' : 'Price pick করুন');
  }

  // price picker: user clicks the live price label on the chart
  var pickHandler = function (e) {
    if (e.composedPath && e.composedPath().indexOf(host) !== -1) return;
    e.preventDefault(); e.stopPropagation();
    var el = e.target;
    var t = (el.textContent || '').replace(/\s/g, '').replace(',', '.');
    if (!/^\d+(\.\d+)?$/.test(t)) { flash('এটা price মনে হচ্ছে না, চার্টের লাইভ দামের সংখ্যাটায় ক্লিক করুন'); return; }
    S.el = el; S.picking = false;
    document.removeEventListener('click', pickHandler, true);
    el.style.outline = '2px solid #22d3ee';
    $('pick').textContent = '✔ Price নির্বাচিত (আবার বদলাতে ক্লিক)';
    resetData();
  };
  $('pick').addEventListener('click', function () {
    S.picking = true; flash('এখন চার্টের লাইভ দামের সংখ্যাটায় ক্লিক করুন');
    document.addEventListener('click', pickHandler, true);
  });

  // scan animation
  function scanFx(done) {
    S.scanning = true; var sw = $('sweep'), fr = $('frame');
    sw.style.display = 'block'; fr.classList.add('on');
    setCard('wait', 'SCANNING', 'স্ক্রিন স্ক্যান হচ্ছে…');
    var t0 = performance.now(), D = 2000;
    (function step(now) {
      var p = Math.min(1, (now - t0) / D);
      sw.style.top = (p * 100) + 'vh';
      if (p < 1) requestAnimationFrame(step);
      else { sw.style.display = 'none'; fr.classList.remove('on'); S.scanning = false; done(); }
    })(t0);
  }

  // ---------- main loop ----------
  function onCandleClose(closed, nextStart) {
    // settle previous signal
    if (S.signal && S.signal.start === closed.t) {
      var up = closed.c > closed.o, dn = closed.c < closed.o;
      if (S.signal.dir === 'UP' && up) S.wins++; else if (S.signal.dir === 'DOWN' && dn) S.losses++;
      else if (S.signal.dir !== 'WAIT' && (up || dn)) S.losses++;
      S.signal = null; S.locked = false;
      $('tally').textContent = S.wins + ' W / ' + S.losses + ' L';
    }
    var res = compute();
    if (!res) { setCard('wait', 'WARM-UP', 'আরও candle দরকার (' + S.candles.length + ' জমেছে)'); return; }
    scanFx(function () {
      if (res.dir === 'WAIT') { setCard('wait', 'WAIT', res.note + '<br>এই ক্যান্ডেলে ট্রেড নয়'); return; }
      S.signal = { dir: res.dir, start: nextStart }; S.locked = true;
      setCard(res.dir === 'UP' ? 'up' : 'down', res.dir === 'UP' ? '▲ UP' : '▼ DOWN',
        'Candle ' + bd(nextStart) + ' (BD)<br>' + res.note);
    });
  }

  function tick() {
    var now = Date.now(), p = readPrice(), per = CFG.period * 1000;
    var bucket = Math.floor(now / per) * per;
    $('clk').textContent = bd(now, true);
    $('nxt').textContent = bd(bucket + per);
    $('left').textContent = Math.max(0, Math.ceil((bucket + per - now) / 1000)) + 's';
    $('cnt').textContent = S.candles.length;
    if (p === null) { if (S.el) $('px').textContent = 'পাওয়া যাচ্ছে না'; return; }
    $('px').textContent = p;
    if (!S.cur || S.cur.t !== bucket) {
      if (S.cur) {
        if (S.skipFirst) { S.skipFirst = false; }
        else { S.candles.push(S.cur); if (S.candles.length > 200) S.candles.shift(); onCandleClose(S.cur, bucket); }
      }
      S.cur = { t: bucket, o: p, h: p, l: p, c: p };
    } else {
      S.cur.h = Math.max(S.cur.h, p); S.cur.l = Math.min(S.cur.l, p); S.cur.c = p;
    }
  }
  setInterval(tick, 500);

  window.__VIPBOT = { toggle: toggle };
  toggle();
})();
