// Bubble hero. See bubbles.css.
//
// Each letter is drawn as a soap bubble: an SVG filter turns the letter's
// shape into a clear body with a bright rim, pink/blue thin-film fringes and
// a glossy 3D highlight. Each letter is its own small <svg> inside an HTML
// span, so the filter renders once and the motion (a CSS transform on the
// span) stays smooth.
(function () {
  var stage = document.querySelector('.bubble-hero');
  if (!stage) return;
  var word = stage.querySelector('.bubble-word');
  var field = document.querySelector('.bubble-field');
  var hero = document.querySelector('.section-2');
  var NS = 'http://www.w3.org/2000/svg';

  var HOLD = 2800;            // ms a phrase stays before popping
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var small = window.matchMedia('(max-width: 767px)');

  var phrases = JSON.parse(stage.getAttribute('data-phrases'));
  var i = 0, timer = null, spawnTimer = null, popping = false;
  var visible = true, tabShown = !document.hidden;
  var fs = 0, filterFs = 0;
  // Safari draws this effect slightly soft, which is the intended look.
  // Other browsers draw it pixel-sharp, which reads harsh, so they get a
  // touch of blur to match.
  var IS_SAFARI = /^((?!chrome|chromium|crios|fxios|android|edg).)*safari/i.test(navigator.userAgent);
  var SOFTEN = IS_SAFARI ? 0 : 0.55;

  function running() { return visible && tabShown && !reduce.matches; }

  // Shared SVG <defs> holding the bubble filter
  var defsSvg = document.createElementNS(NS, 'svg');
  defsSvg.setAttribute('width', '0');
  defsSvg.setAttribute('height', '0');
  defsSvg.setAttribute('aria-hidden', 'true');
  defsSvg.style.position = 'absolute';
  document.body.appendChild(defsSvg);

  function setFilter(F) {
    if (Math.abs(F - filterFs) < 1) return;
    filterFs = F;
    function r(v) { return (v * F).toFixed(2); }
    defsSvg.innerHTML =
      '<defs><filter id="bubble-f" x="-30%" y="-30%" width="160%" height="160%" color-interpolation-filters="sRGB">' +
        // Height map for the 3D gloss
        '<feGaussianBlur in="SourceAlpha" stdDeviation="' + r(.05) + '" result="blur"/>' +
        '<feSpecularLighting in="blur" surfaceScale="' + r(.08) + '" specularConstant="1.15" specularExponent="24" lighting-color="#ffffff" result="spec">' +
          '<fePointLight x="' + r(-.5) + '" y="' + r(-1.3) + '" z="' + r(1.1) + '"/>' +
        '</feSpecularLighting>' +
        '<feComposite in="spec" in2="SourceAlpha" operator="in" result="specIn0"/>' +
        '<feComponentTransfer in="specIn0" result="specIn"><feFuncA type="linear" slope=".85"/></feComponentTransfer>' +
        // Small, sharp glint, like the highlight on a real bubble
        '<feGaussianBlur in="SourceAlpha" stdDeviation="' + r(.07) + '" result="blur2"/>' +
        '<feSpecularLighting in="blur2" surfaceScale="' + r(.12) + '" specularConstant="1.4" specularExponent="70" lighting-color="#ffffff" result="glint">' +
          '<fePointLight x="' + r(-.3) + '" y="' + r(-.9) + '" z="' + r(.9) + '"/>' +
        '</feSpecularLighting>' +
        '<feComposite in="glint" in2="SourceAlpha" operator="in" result="glintIn"/>' +
        // Bright rim: the letter minus a softened, shrunk copy of itself
        '<feMorphology in="SourceAlpha" operator="erode" radius="' + r(.05) + '" result="er"/>' +
        '<feGaussianBlur in="er" stdDeviation="' + r(.045) + '" result="erB"/>' +
        '<feComposite in="SourceAlpha" in2="erB" operator="out" result="edge"/>' +
        '<feFlood flood-color="#ffffff" flood-opacity=".92"/>' +
        '<feComposite in2="edge" operator="in" result="edgeW"/>' +
        // Thin-film fringes: pink, violet and blue copies of the rim, offset
        '<feOffset in="edge" dx="' + r(-.03) + '" dy="' + r(-.025) + '" result="eo1"/>' +
        '<feFlood flood-color="#ff8fd8" flood-opacity=".95"/>' +
        '<feComposite in2="eo1" operator="in" result="edgeP"/>' +
        '<feOffset in="edge" dx="' + r(.035) + '" dy="' + r(.03) + '" result="eo2"/>' +
        '<feFlood flood-color="#7fc8ff" flood-opacity=".95"/>' +
        '<feComposite in2="eo2" operator="in" result="edgeB"/>' +
        '<feOffset in="edge" dx="' + r(.02) + '" dy="' + r(-.035) + '" result="eo3"/>' +
        '<feFlood flood-color="#b98cff" flood-opacity=".8"/>' +
        '<feComposite in2="eo3" operator="in" result="edgeV"/>' +
        // Faint body so the letter reads against the sky but stays see-through
        '<feFlood flood-color="#f2f7ff" flood-opacity=".13"/>' +
        '<feComposite in2="SourceAlpha" operator="in" result="haze"/>' +
        '<feMerge>' +
          '<feMergeNode in="haze"/><feMergeNode in="edgeB"/><feMergeNode in="edgeV"/>' +
          '<feMergeNode in="edgeP"/><feMergeNode in="edgeW"/><feMergeNode in="specIn"/><feMergeNode in="glintIn"/>' +
        '</feMerge>' +
        (SOFTEN ? '<feGaussianBlur stdDeviation="' + SOFTEN + '"/>' : '') +
      '</filter></defs>';
  }

  // Text measurement
  var measureCtx = document.createElement('canvas').getContext('2d');
  function fontSpec(size) {
    var cs = getComputedStyle(document.documentElement);
    var fam = (cs.getPropertyValue('--bubble-font') || '').trim() || '"Sniglet"';
    var wt = (cs.getPropertyValue('--bubble-weight') || '').trim() || '800';
    return { css: wt + ' ' + size + 'px ' + fam + ', Montserrat, sans-serif', family: fam, weight: wt };
  }
  function upper() {
    return getComputedStyle(document.documentElement).getPropertyValue('--bubble-case').trim() !== 'none';
  }
  function advance(ch, size) {
    measureCtx.font = fontSpec(size).css;
    return measureCtx.measureText(ch).width;
  }
  function phraseWidth(text, size) {
    var gap = size * 0.03, w = 0;
    Array.from(text).forEach(function (ch) { w += (ch === ' ' ? size * 0.3 : advance(ch, size)) + gap; });
    return w;
  }
  function chooseSize(text) {
    var size = parseFloat(getComputedStyle(stage).fontSize);
    var max = stage.clientWidth * 0.94;
    while (phraseWidth(text, size) > max && size > 16) size -= 2;
    return size;
  }

  function makeLetter(ch, size, k) {
    var span = document.createElement('span');
    span.className = 'ch';
    span.style.setProperty('--k', k);
    span.style.marginRight = (size * 0.03).toFixed(1) + 'px';
    if (ch === ' ') {
      span.classList.add('sp');
      span.style.width = (size * 0.3).toFixed(1) + 'px';
      return span;
    }
    var w = advance(ch, size), h = size * 1.2;
    var f = fontSpec(size);
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('width', w.toFixed(1));
    svg.setAttribute('height', h.toFixed(1));
    svg.setAttribute('viewBox', '0 0 ' + w.toFixed(1) + ' ' + h.toFixed(1));
    var t = document.createElementNS(NS, 'text');
    t.setAttribute('x', '0');
    t.setAttribute('y', (size * 0.93).toFixed(1));
    t.setAttribute('font-size', size);
    t.setAttribute('font-family', f.family.replace(/"/g, '') + ', Montserrat, sans-serif');
    t.setAttribute('font-weight', f.weight);
    t.setAttribute('filter', 'url(#bubble-f)');
    t.textContent = ch;
    svg.appendChild(t);
    span.appendChild(svg);
    return span;
  }

  function build(text, animateIn) {
    if (upper()) text = text.toUpperCase();
    fs = chooseSize(text);
    setFilter(fs);
    word.innerHTML = '';
    word.classList.remove('is-in');
    word.classList.toggle('is-first', i === 0);
    Array.from(text).forEach(function (ch, k) { word.appendChild(makeLetter(ch, fs, k)); });
    if (animateIn) {
      void word.offsetWidth;
      word.classList.add('is-in');
    }
  }

  // Pop effect: droplets spray, then fall. Single bubbles (strength 1) also
  // flash a faint ring; letters skip it so a popping word isn't a row of rings.
  function popEffect(rect, host, strength) {
    var hr = host.getBoundingClientRect();
    var cx = rect.left + rect.width / 2 - hr.left;
    var cy = rect.top + rect.height / 2 - hr.top;
    var size = Math.max(rect.width, rect.height);

    if (strength >= 1) {
      var ring = document.createElement('i');
      ring.className = 'pop-ring';
      ring.style.width = ring.style.height = (size * 0.9).toFixed(0) + 'px';
      ring.style.left = cx + 'px';
      ring.style.top = cy + 'px';
      host.appendChild(ring);
      ring.animate([
        { transform: 'translate(-50%,-50%) scale(.9)', opacity: .55 },
        { transform: 'translate(-50%,-50%) scale(1.15)', opacity: 0 }
      ], { duration: 110, easing: 'ease-out' }).onfinish = function () { ring.remove(); };
    }

    var n = Math.round((small.matches ? 4 : 7) * strength);
    for (var j = 0; j < n; j++) {
      var d = document.createElement('i');
      d.className = 'drop';
      var ds = 2 + Math.random() * 3.5;
      d.style.width = d.style.height = ds.toFixed(1) + 'px';
      d.style.left = cx + 'px';
      d.style.top = cy + 'px';
      host.appendChild(d);
      var a = Math.random() * Math.PI * 2;
      var dist = size * (0.45 + Math.random() * 0.5);
      var dx = Math.cos(a) * dist, dy = Math.sin(a) * dist;
      var fall = 18 + Math.random() * 26;
      d.animate([
        { transform: 'translate(-50%,-50%) translate(0,0)', opacity: 1 },
        { transform: 'translate(-50%,-50%) translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)', opacity: .9, offset: .35 },
        { transform: 'translate(-50%,-50%) translate(' + (dx * 1.15).toFixed(1) + 'px,' + (dy + fall).toFixed(1) + 'px)', opacity: 0 }
      ], { duration: 520 + Math.random() * 260, easing: 'cubic-bezier(.15,.75,.4,1)' })
        .onfinish = (function (el) { return function () { el.remove(); }; })(d);
    }
  }

  // A real pop: a split-second swell, then the film is simply gone.
  function popLetter(span, delay) {
    return new Promise(function (resolve) {
      setTimeout(function () {
        if (span.classList.contains('sp')) { resolve(); return; }
        span.animate([{ scale: '1' }, { scale: '1.09' }], { duration: 70, easing: 'ease-out', fill: 'forwards' })
          .onfinish = function () {
            popEffect(span.getBoundingClientRect(), stage, 0.6);
            span.style.visibility = 'hidden';
            resolve();
          };
      }, delay);
    });
  }

  function popWord() {
    if (popping || reduce.matches) return;
    popping = true;
    clearTimeout(timer);
    var spans = Array.from(word.querySelectorAll('.ch'));
    Promise.all(spans.map(function (s) { return popLetter(s, Math.random() * 160); }))
      .then(function () {
        setTimeout(function () {
          popping = false;
          i = (i + 1) % phrases.length;
          build(phrases[i], true);
          schedule();
        }, 180);
      });
  }

  function schedule() {
    clearTimeout(timer);
    if (running()) timer = setTimeout(popWord, HOLD);
  }

  // Drifting bubbles
  function maxBubbles() { return small.matches ? 4 : 9; }

  function spawnBubble() {
    if (!running() || !field) return;
    if (field.querySelectorAll('.bub:not(.is-popped)').length >= maxBubbles()) return;
    var b = document.createElement('div');
    b.className = 'bub';
    b.setAttribute('aria-hidden', 'true');
    var size = small.matches ? 14 + Math.random() * 22 : 16 + Math.random() * 44;
    b.style.width = b.style.height = size.toFixed(0) + 'px';
    b.style.left = (4 + Math.random() * 88).toFixed(1) + '%';
    field.appendChild(b);
    var rise = field.clientHeight + size + 20;
    var sway = (18 + Math.random() * 36) * (Math.random() < 0.5 ? -1 : 1);
    var anim = b.animate([
      { transform: 'translate(0, ' + size + 'px)' },
      { transform: 'translate(' + sway + 'px, ' + (-rise * 0.33) + 'px)', offset: 0.33 },
      { transform: 'translate(' + (-sway * 0.6) + 'px, ' + (-rise * 0.66) + 'px)', offset: 0.66 },
      { transform: 'translate(' + (sway * 0.4) + 'px, ' + (-rise) + 'px)' }
    ], { duration: 11000 + Math.random() * 8000, easing: 'linear' });
    anim.onfinish = function () { b.remove(); };
    b.addEventListener('pointerdown', function () {
      if (b.classList.contains('is-popped')) return;
      b.classList.add('is-popped');
      anim.pause();
      b.animate([{ scale: '1' }, { scale: '1.1' }], { duration: 60, easing: 'ease-out', fill: 'forwards' })
        .onfinish = function () {
          popEffect(b.getBoundingClientRect(), field, 1);
          b.remove();
        };
    });
  }

  function startSpawning() {
    clearInterval(spawnTimer);
    if (!running()) return;
    spawnBubble();
    spawnTimer = setInterval(spawnBubble, small.matches ? 3200 : 1700);
  }

  function setRunning() {
    var on = running();
    document.documentElement.classList.toggle('bubble-paused', !on);
    if (field) field.getAnimations({ subtree: true }).forEach(function (a) { on ? a.play() : a.pause(); });
    if (on) { schedule(); startSpawning(); }
    else { clearTimeout(timer); clearInterval(spawnTimer); }
  }

  word.addEventListener('pointerdown', popWord);

  if ('IntersectionObserver' in window && hero) {
    new IntersectionObserver(function (entries) {
      visible = entries[0].isIntersecting;
      setRunning();
    }).observe(hero);
  }
  document.addEventListener('visibilitychange', function () {
    tabShown = !document.hidden;
    setRunning();
  });
  var resizeTimer;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { if (!popping) build(phrases[i], false); }, 150);
  });

  function start() {
    i = 0;
    if (reduce.matches) {
      build(phrases[0], false);
      if (field) field.innerHTML = '';
      return;
    }
    build(phrases[0], true);
    setRunning();
  }

  // Start right away; once the web font arrives, re-lay out the current
  // phrase (letter widths depend on the font) without replaying the intro.
  start();
  if (document.fonts) document.fonts.ready.then(function () { if (!popping) build(phrases[i], false); });
})();
