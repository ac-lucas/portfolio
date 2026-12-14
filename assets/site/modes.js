// Sky modes: day, night, storm, plus a passing shower. See modes.css.
//
//  - Night: follows the visitor's light/dark setting until they flip the
//    silver charm in the nav (their choice is remembered).
//  - Storm (easter egg): pop 8 bubbles within 12 seconds (day only). Dark
//    clouds roll in, rain, lightning bolts; it clears after ~20 s.
//  - Passing shower: about 1 visit in 20 starts with a short rain shower.
//  - The moon shows tonight's real phase.
(function () {
  var root = document.documentElement;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var darkPref = window.matchMedia('(prefers-color-scheme: dark)');

  // ---------- Layers behind the page ----------
  // The sky itself (tints, clouds, stars, moon) covers the whole page and
  // scrolls with it, like the day photo. Weather (rain, lightning) stays
  // fixed to the window, since it falls wherever you're looking.
  var fx = document.createElement('div');
  fx.className = 'sky-fx page';
  fx.setAttribute('aria-hidden', 'true');
  fx.innerHTML =
    '<div class="sky-tint night"></div>' +
    '<div class="sky-tint storm"></div>' +
    '<div class="sky-tint shower"></div>' +
    '<div class="sky-clouds"></div>' +
    '<div class="sky-stars"><div class="twinkles"></div></div>' +
    '<div class="sky-moon"><svg viewBox="-50 -50 100 100"></svg></div>';
  var screenFx = document.createElement('div');
  screenFx.className = 'sky-fx screen';
  screenFx.setAttribute('aria-hidden', 'true');
  screenFx.innerHTML =
    '<div class="sky-rain"><canvas></canvas></div>' +
    '<div class="sky-flash"></div>' +
    '<div class="sky-bolt"><canvas></canvas></div>';
  document.body.insertBefore(screenFx, document.body.firstChild);
  document.body.insertBefore(fx, document.body.firstChild);
  var cloudLayer = fx.querySelector('.sky-clouds');
  var starLayer = fx.querySelector('.sky-stars');
  var twinkles = fx.querySelector('.twinkles');
  var moonSvg = fx.querySelector('.sky-moon svg');
  var rainCanvas = screenFx.querySelector('.sky-rain canvas');
  var boltCanvas = screenFx.querySelector('.sky-bolt canvas');
  var flash = screenFx.querySelector('.sky-flash');

  // Draws onto a small canvas and uses it as a repeating background tile,
  // so the stars and storm clouds can cover a long page cheaply.
  function tile(layer, w, h, draw) {
    var dpr = window.devicePixelRatio || 1;
    var c = document.createElement('canvas');
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    var ctx = c.getContext('2d');
    ctx.scale(dpr, dpr);
    draw(ctx, w, h);
    c.toBlob(function (b) {
      if (!b) return;
      var old = layer.getAttribute('data-url');
      var url = URL.createObjectURL(b);
      layer.style.backgroundImage = 'url(' + url + ')';
      layer.style.backgroundSize = w + 'px ' + h + 'px';
      layer.setAttribute('data-url', url);
      if (old) URL.revokeObjectURL(old);
    });
  }

  function sizeCanvas(c, wMul) {
    var dpr = window.devicePixelRatio || 1;
    c.width = Math.round(innerWidth * (wMul || 1) * dpr);
    c.height = Math.round(innerHeight * dpr);
    var ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
  }

  // ---------- Moon: tonight's real phase ----------
  // Phase from a known new moon (6 Jan 2000, 18:14 UTC) and the average
  // length of a lunar month. 0 = new, 0.5 = full.
  function moonPhase(date) {
    var SYNODIC = 29.530588853;
    var days = (date - Date.UTC(2000, 0, 6, 18, 14)) / 86400000;
    return ((days % SYNODIC) + SYNODIC) % SYNODIC / SYNODIC;
  }
  function drawMoon() {
    var p = moonPhase(Date.now());
    var R = 40, k = Math.cos(2 * Math.PI * p), rx = Math.abs(k) * R;
    var waxing = p < 0.5;
    // Lit part: outer edge on the lit side, then the terminator back up.
    var outerSweep = waxing ? 1 : 0;
    var termSweep = waxing ? (k > 0 ? 0 : 1) : (k > 0 ? 1 : 0);
    var lit = 'M0,' + (-R) + ' A' + R + ',' + R + ' 0 0 ' + outerSweep + ' 0,' + R +
              ' A' + rx.toFixed(2) + ',' + R + ' 0 0 ' + termSweep + ' 0,' + (-R) + ' Z';
    moonSvg.innerHTML =
      '<defs><radialGradient id="moonlit" cx="40%" cy="35%" r="70%">' +
        '<stop offset="0" stop-color="#fffdf0"/><stop offset="1" stop-color="#e9e2c4"/></radialGradient></defs>' +
      '<circle r="' + R + '" fill="rgba(200,205,230,.10)"/>' +           // the dark part, faintly visible
      (p > 0.015 && p < 0.985 ? '<path d="' + lit + '" fill="url(#moonlit)"/>' : '');
    fx.querySelector('.sky-moon').setAttribute('data-phase', p.toFixed(3));
    if (moonTip) moonTip.textContent = "Tonight's moon: " + phaseName(p);
  }
  function phaseName(p) {
    if (p < 0.02 || p > 0.98) return 'New moon';
    if (p < 0.235) return 'Waxing crescent';
    if (p < 0.265) return 'First quarter';
    if (p < 0.485) return 'Waxing gibbous';
    if (p < 0.515) return 'Full moon';
    if (p < 0.735) return 'Waning gibbous';
    if (p < 0.765) return 'Last quarter';
    return 'Waning crescent';
  }

  // Hovering (or tapping) the moon shows tonight's phase. The sky layers sit
  // behind the page, so the moon gets an invisible button on top of it.
  var moonHit = document.createElement('button');
  moonHit.type = 'button';
  moonHit.className = 'moon-hit';
  moonHit.setAttribute('aria-label', "Tonight's moon phase");
  var moonTip = document.createElement('span');
  moonTip.className = 'moon-tip';
  moonTip.setAttribute('role', 'tooltip');
  moonHit.appendChild(moonTip);
  document.body.appendChild(moonHit);
  moonHit.addEventListener('click', function () { moonHit.classList.toggle('is-open'); });
  moonHit.addEventListener('blur', function () { moonHit.classList.remove('is-open'); });

  // ---------- Shooting stars (night, now and then) ----------
  var shootTimer = null;
  function shootingStar() {
    var box = starLayer;
    var el = document.createElement('i');
    el.className = 'shooting-star';
    var x = innerWidth * (0.2 + Math.random() * 0.7), y = window.scrollY + innerHeight * (0.05 + Math.random() * 0.3);
    var len = 140 + Math.random() * 160;
    var ang = 155 + Math.random() * 20;               // down and to the left
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.style.width = len + 'px';
    box.appendChild(el);
    var rad = ang * Math.PI / 180, dist = len * 1.6;
    el.animate([
      { transform: 'rotate(' + ang + 'deg) translateX(0) scaleX(.2)', opacity: 0 },
      { transform: 'rotate(' + ang + 'deg) translateX(' + (dist * 0.3) + 'px) scaleX(1)', opacity: 1, offset: 0.25 },
      { transform: 'rotate(' + ang + 'deg) translateX(' + dist + 'px) scaleX(.6)', opacity: 0 }
    ], { duration: 900, easing: 'cubic-bezier(.3,.6,.5,1)' }).onfinish = function () { el.remove(); };
  }
  function scheduleShooting() {
    clearTimeout(shootTimer);
    if (mode !== 'night' || reduce.matches) return;
    shootTimer = setTimeout(function () {
      if (!document.hidden) shootingStar();
      scheduleShooting();
    }, 6000 + Math.random() * 12000);
  }

  // ---------- Storm clouds (a seamless repeating tile) ----------
  var cloudsDrawn = false;
  function drawClouds() {
    if (cloudsDrawn) return;
    cloudsDrawn = true;
    tile(cloudLayer, 1400, 900, function (ctx, W, H) {
      var n = 70;
      for (var i = 0; i < n; i++) {
        var x = Math.random() * W, y = Math.random() * H;
        var r = 70 + Math.random() * 190;
        var shade = 28 + Math.random() * 30;
        var c = shade + ',' + (shade + 4) + ',' + (shade + 14);
        // draw wrapped copies so the tile's edges line up
        [-W, 0, W].forEach(function (ox) {
          [-H, 0, H].forEach(function (oy) {
            var g = ctx.createRadialGradient(x + ox, y + oy, r * 0.1, x + ox, y + oy, r);
            g.addColorStop(0, 'rgba(' + c + ',.5)');
            g.addColorStop(0.6, 'rgba(' + c + ',.22)');
            g.addColorStop(1, 'rgba(' + c + ',0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.ellipse(x + ox, y + oy, r * 1.5, r * 0.75, 0, 0, Math.PI * 2);
            ctx.fill();
          });
        });
      }
    });
  }

  // ---------- Stars (a repeating tile) + twinkles across the page ----------
  var starsDrawn = false;
  function drawStars() {
    if (!starsDrawn) {
      starsDrawn = true;
      tile(starLayer, 520, 520, function (ctx, w, h) {
        var n = Math.round(w * h / 4200);
        for (var i = 0; i < n; i++) {
          var r = Math.random() < 0.88 ? 0.5 + Math.random() * 0.7 : 1.1 + Math.random() * 0.7;
          ctx.globalAlpha = 0.3 + Math.random() * 0.6;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(Math.random() * w, Math.random() * h, r, 0, Math.PI * 2);
          ctx.fill();
        }
      });
    }
    twinkles.innerHTML = '';
    var screens = Math.max(1, document.body.scrollHeight / innerHeight);
    var count = Math.round((innerWidth < 768 ? 6 : 12) * screens);
    for (var j = 0; j < count; j++) {
      var t = document.createElement('i');
      t.className = 'twinkle';
      var s = 9 + Math.random() * 12;
      t.style.width = t.style.height = s.toFixed(0) + 'px';
      t.style.left = (Math.random() * 96 + 2).toFixed(1) + '%';
      t.style.top = (Math.random() * 98 + 1).toFixed(1) + '%';
      t.style.animationDuration = (2.2 + Math.random() * 2.6).toFixed(2) + 's';
      t.style.animationDelay = (-Math.random() * 4).toFixed(2) + 's';
      twinkles.appendChild(t);
    }
  }

  // ---------- Rain ----------
  var drops = [], rainRaf = 0, lastT = 0, WIND = 0.28, raining = false;
  function sizeRain(heavy) {
    sizeCanvas(rainCanvas);
    var n = Math.round(innerWidth / (innerWidth < 768 ? 9 : 6) * (heavy ? 1 : 0.6));
    drops = [];
    for (var i = 0; i < n; i++) drops.push(newDrop(true));
  }
  function newDrop(anywhere) {
    return {
      x: Math.random() * (innerWidth + 200) - 100,
      y: anywhere ? Math.random() * innerHeight : -20 - Math.random() * 100,
      len: 10 + Math.random() * 16,
      speed: 650 + Math.random() * 450,
      alpha: 0.25 + Math.random() * 0.35
    };
  }
  function drawRain(t) {
    var ctx = rainCanvas.getContext('2d');
    var dt = lastT ? Math.min(0.05, (t - lastT) / 1000) : 0;
    lastT = t;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    ctx.lineWidth = 1;
    ctx.lineCap = 'round';
    for (var i = 0; i < drops.length; i++) {
      var d = drops[i];
      d.y += d.speed * dt;
      d.x += d.speed * dt * WIND;
      if (d.y > innerHeight + 20) drops[i] = d = newDrop(false);
      ctx.strokeStyle = 'rgba(210, 222, 245,' + d.alpha + ')';
      ctx.beginPath();
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x - d.len * WIND, d.y - d.len);
      ctx.stroke();
    }
  }
  function rainLoop(t) {
    rainRaf = 0;
    if (!raining || document.hidden) return;
    drawRain(t);
    rainRaf = requestAnimationFrame(rainLoop);
  }
  function startRain(heavy) {
    raining = true;
    sizeRain(heavy);
    lastT = 0;
    if (reduce.matches) { drawRain(0); return; }
    if (!rainRaf) rainRaf = requestAnimationFrame(rainLoop);
  }
  function stopRain() {
    raining = false;
    rainCanvas.getContext('2d').clearRect(0, 0, rainCanvas.width, rainCanvas.height);
  }

  // ---------- Lightning bolts ----------
  function boltPath(x0, y0, x1, y1, rough, out) {
    var pts = [[x0, y0], [x1, y1]];
    for (var pass = 0; pass < 6; pass++) {
      var next = [pts[0]];
      for (var i = 1; i < pts.length; i++) {
        var a = pts[i - 1], b = pts[i];
        next.push([(a[0] + b[0]) / 2 + (Math.random() - 0.5) * rough,
                   (a[1] + b[1]) / 2 + (Math.random() - 0.5) * rough * 0.35], b);
      }
      pts = next;
      rough *= 0.55;
    }
    out.push(pts);
    return pts;
  }
  function drawBolt() {
    var ctx = sizeCanvas(boltCanvas);
    var w = innerWidth, h = innerHeight;
    var x0 = w * (0.15 + Math.random() * 0.7);
    var paths = [];
    var main = boltPath(x0, -10, x0 + (Math.random() - 0.5) * w * 0.25, h * (0.45 + Math.random() * 0.25), w * 0.12, paths);
    var forks = 1 + Math.floor(Math.random() * 3);
    for (var f = 0; f < forks; f++) {
      var p = main[Math.floor(main.length * (0.2 + Math.random() * 0.5))];
      boltPath(p[0], p[1], p[0] + (Math.random() - 0.5) * w * 0.2, p[1] + h * (0.08 + Math.random() * 0.15), w * 0.05, paths);
    }
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    paths.forEach(function (pts, k) {
      var isMain = k === 0;
      [[isMain ? 10 : 6, 'rgba(160,190,255,.18)', 24], [isMain ? 4 : 2.5, 'rgba(200,220,255,.55)', 12], [isMain ? 1.8 : 1.1, '#ffffff', 4]]
        .forEach(function (s) {
          ctx.lineWidth = s[0];
          ctx.strokeStyle = s[1];
          ctx.shadowColor = 'rgba(180,205,255,.9)';
          ctx.shadowBlur = s[2];
          ctx.beginPath();
          ctx.moveTo(pts[0][0], pts[0][1]);
          for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
          ctx.stroke();
        });
    });
  }
  var boltTimer = null;
  function strike() {
    drawBolt();
    [flash, boltCanvas.parentNode].forEach(function (el) {
      el.classList.remove('is-striking');
      void el.offsetWidth;
      el.classList.add('is-striking');
    });
  }
  function scheduleBolts(first) {
    clearTimeout(boltTimer);
    if (mode !== 'storm' || reduce.matches) return;
    boltTimer = setTimeout(function () {
      if (!document.hidden) strike();
      scheduleBolts(false);
    }, first ? 1500 : 7000 + Math.random() * 7000);
  }

  // ---------- Modes ----------
  var mode = 'day';
  function setMode(next) {
    if (next === mode) return;
    mode = next;
    root.classList.toggle('mode-night', mode === 'night');
    root.classList.toggle('mode-storm', mode === 'storm');
    root.classList.toggle('mode-shower', mode === 'shower');
    if (mode === 'night') { drawStars(); drawMoon(); scheduleShooting(); } else clearTimeout(shootTimer);
    if (mode === 'storm' || mode === 'shower') { drawClouds(); startRain(mode === 'storm'); }
    else stopRain();
    if (mode === 'storm') scheduleBolts(true); else clearTimeout(boltTimer);
    updateCharm();
  }

  var STORE = 'amyclucas-sky';
  function savedChoice() { try { return localStorage.getItem(STORE); } catch (e) { return null; } }
  function baseMode() {
    var s = savedChoice();
    if (s === 'day' || s === 'night') return s;
    return darkPref.matches ? 'night' : 'day';
  }
  var weather = null;
  function applyBase() { if (!weather) setMode(baseMode()); }
  if (darkPref.addEventListener) darkPref.addEventListener('change', applyBase);

  function runWeather(kind, ms) {
    if (weather) return;
    weather = kind;
    setMode(kind);
    setTimeout(function () { weather = null; applyBase(); }, ms);
  }

  // Easter egg: pop 8 bubbles within 12 seconds (bubbles only exist by day).
  var pops = [];
  var field = document.querySelector('.bubble-field');
  if (field) field.addEventListener('pointerdown', function (e) {
    if (!e.target.classList.contains('bub') || weather || mode !== 'day') return;
    var now = Date.now();
    pops = pops.filter(function (t) { return now - t < 12000; });
    pops.push(now);
    if (pops.length >= 8) { pops = []; runWeather('storm', 20000); }
  });

  // ---------- The charm ----------
  // A two-sided silver charm hanging on a chain from the top of the screen:
  // a sun on one face, a moon on the other. Tapping it flips it over (and it
  // jangles), switching between day and night.
  var SUN =
    '<circle cx="12" cy="12" r="5" fill="url(#silver)" stroke="#8b93a3" stroke-width=".5"/>' +
    [0, 45, 90, 135, 180, 225, 270, 315].map(function (a) {
      return '<rect x="11.25" y="2.4" width="1.5" height="3.4" rx=".75" fill="url(#silver)" stroke="#8b93a3" stroke-width=".35" transform="rotate(' + a + ' 12 12)"/>';
    }).join('') +
    '<circle cx="10.4" cy="10.4" r="1.3" fill="#fff" opacity=".9"/>';
  var MOON =
    '<path d="M15.2 4.4a8 8 0 1 0 4.4 12.6A6.6 6.6 0 0 1 15.2 4.4z" fill="url(#silver)" stroke="#8b93a3" stroke-width=".5"/>' +
    '<circle cx="8.6" cy="9.6" r="1.2" fill="#fff" opacity=".9"/>';
  var charm = null;
  function buildCharm() {
    var host = document.querySelector('.navigation-wrap');
    if (!host) return;
    charm = document.createElement('div');
    charm.className = 'sky-charm';
    charm.innerHTML =
      '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>' +
        '<linearGradient id="silver" x1="0" y1="0" x2="1" y2="1">' +
          '<stop offset="0" stop-color="#ffffff"/><stop offset=".35" stop-color="#d9dde5"/>' +
          '<stop offset=".55" stop-color="#9aa2b1"/><stop offset=".75" stop-color="#eef0f4"/><stop offset="1" stop-color="#8c94a4"/>' +
        '</linearGradient>' +
        '<linearGradient id="silverline" x1="0" y1="0" x2="1" y2="1">' +
          '<stop offset="0" stop-color="#f4f6f9"/><stop offset=".5" stop-color="#9aa2b1"/><stop offset="1" stop-color="#e1e5eb"/>' +
        '</linearGradient></defs></svg>' +
      '<button type="button" class="charm-hang" role="switch" aria-checked="false" aria-label="Night sky">' +
        '<svg class="charm-chain" viewBox="0 0 8 60" preserveAspectRatio="xMidYMax slice" aria-hidden="true">' +
          [5, 13, 21, 29, 37, 45, 53].map(function (y, k) {
            return '<ellipse cx="4" cy="' + y + '" rx="' + (k % 2 ? 1.4 : 2.5) + '" ry="3.4" fill="none" stroke="url(#silverline)" stroke-width="1.2"/>';
          }).join('') +
        '</svg>' +
        '<span class="charm-coin" aria-hidden="true">' +
          '<svg class="charm-face front" viewBox="0 0 24 24">' + SUN + '</svg>' +
          '<svg class="charm-face back" viewBox="0 0 24 24">' + MOON + '</svg>' +
        '</span>' +
      '</button>';
    host.insertBefore(charm, host.firstChild);
    charm.querySelector('.charm-hang').addEventListener('click', function () {
      var night = weather ? baseMode() === 'night' : mode === 'night';
      var next = night ? 'day' : 'night';
      try { localStorage.setItem(STORE, next); } catch (e) {}
      jangle();
      if (!weather) setMode(next); else updateCharm();
    });
    updateCharm();
  }
  function updateCharm() {
    if (!charm) return;
    var night = weather ? baseMode() === 'night' : mode === 'night';
    charm.querySelector('.charm-hang').setAttribute('aria-checked', night ? 'true' : 'false');
    charm.classList.toggle('is-night', night);
  }
  function jangle() {
    var hang = charm.querySelector('.charm-hang');
    hang.classList.remove('is-jangling');
    void hang.offsetWidth;
    hang.classList.add('is-jangling');
  }

  window.addEventListener('resize', function () {
    if (mode === 'night') drawStars();
    if (mode === 'storm' || mode === 'shower') sizeRain(mode === 'storm');
  });
  document.addEventListener('visibilitychange', function () {
    if (raining && !document.hidden && !rainRaf && !reduce.matches) rainRaf = requestAnimationFrame(rainLoop);
  });

  drawMoon();
  buildCharm();
  applyBase();
  if (!reduce.matches && Math.random() < 0.05) setTimeout(function () { runWeather('shower', 12000); }, 2500);
})();
