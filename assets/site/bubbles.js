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

  // The letters change style with the sky (sky modes add a class to <html>).
  var rootEl = document.documentElement;
  function skyStyle() {
    if (rootEl.classList.contains('mode-night')) return 'night';
    if (rootEl.classList.contains('mode-storm') || rootEl.classList.contains('mode-shower')) return 'clouds';
    return 'day';
  }
  var filterStyle = '';

  // Night: light writing. The letter is drawn as a white line (an SVG
  // stroke, so it can be traced on), and this filter makes it glow like a
  // sparkler in a long-exposure photo.
  function nightFilter(F) {
    function r(v) { return (v * F).toFixed(2); }
    return '<defs><filter id="bubble-f" x="-40%" y="-40%" width="180%" height="180%" color-interpolation-filters="sRGB">' +
      '<feGaussianBlur in="SourceAlpha" stdDeviation="' + r(.006) + '" result="line"/>' +
      '<feFlood flood-color="#fffdf2"/><feComposite in2="line" operator="in" result="core"/>' +
      '<feGaussianBlur in="SourceAlpha" stdDeviation="' + r(.035) + '" result="g1"/>' +
      '<feFlood flood-color="#ffe7a3" flood-opacity=".95"/><feComposite in2="g1" operator="in" result="glow1"/>' +
      '<feGaussianBlur in="SourceAlpha" stdDeviation="' + r(.11) + '" result="g2"/>' +
      '<feFlood flood-color="#ffb35c" flood-opacity=".55"/><feComposite in2="g2" operator="in" result="glow2"/>' +
      '<feMerge><feMergeNode in="glow2"/><feMergeNode in="glow1"/><feMergeNode in="glow1"/><feMergeNode in="core"/></feMerge>' +
    '</filter></defs>';
  }

  // Storm, clouds: readable letters that look like storm clouds. Dark grey
  // bodies with softly feathered edges, silvery lit tops and near-black
  // undersides. No glow.
  function cloudFilter(F) {
    function r(v) { return (v * F).toFixed(2); }
    var f1 = (2.6 / F).toFixed(4), f2 = (4.2 / F).toFixed(4);
    return '<defs><filter id="bubble-f" x="-35%" y="-35%" width="170%" height="170%" color-interpolation-filters="sRGB">' +
      // a lumpy outline, then feathered so the edge fades out softly
      '<feTurbulence type="fractalNoise" baseFrequency="' + f1 + '" numOctaves="3" seed="4" result="noiseA"/>' +
      '<feDisplacementMap in="SourceAlpha" in2="noiseA" scale="' + r(.115) + '" xChannelSelector="R" yChannelSelector="G" result="rough"/>' +
      '<feMorphology in="rough" operator="dilate" radius="' + r(.012) + '" result="fat"/>' +
      '<feGaussianBlur in="fat" stdDeviation="' + r(.014) + '" result="cloud"/>' +
      // soft outer haze, like vapour around the edge
      '<feGaussianBlur in="fat" stdDeviation="' + r(.06) + '" result="haze0"/>' +
      '<feFlood flood-color="#9aa3b4" flood-opacity=".22"/><feComposite in2="haze0" operator="in" result="haze"/>' +
      // body
      '<feFlood flood-color="#7f899c"/><feComposite in2="cloud" operator="in" result="body"/>' +
      // gentle shading: big, faint patches
      '<feTurbulence type="fractalNoise" baseFrequency="' + f2 + '" numOctaves="3" seed="9" result="noiseB"/>' +
      '<feColorMatrix in="noiseB" type="matrix" values="0 0 0 0 .3  0 0 0 0 .34  0 0 0 0 .42  0 0 0 -1.2 .66" result="shade0"/>' +
      '<feComposite in="shade0" in2="cloud" operator="in" result="shade"/>' +
      '<feColorMatrix in="noiseB" type="matrix" values="0 0 0 0 .86  0 0 0 0 .89  0 0 0 0 .94  0 0 0 1.2 -.62" result="lit0"/>' +
      '<feComposite in="lit0" in2="cloud" operator="in" result="lit"/>' +
      // bright tops, greyer undersides
      '<feOffset in="cloud" dx="0" dy="' + r(.08) + '" result="cDown"/>' +
      '<feComposite in="cloud" in2="cDown" operator="out" result="top0"/>' +
      '<feGaussianBlur in="top0" stdDeviation="' + r(.04) + '" result="top1"/>' +
      '<feFlood flood-color="#e3e8f0" flood-opacity=".95"/><feComposite in2="top1" operator="in" result="top2"/>' +
      '<feComposite in="top2" in2="cloud" operator="in" result="tops"/>' +
      '<feOffset in="cloud" dx="0" dy="' + r(-.09) + '" result="cUp"/>' +
      '<feComposite in="cloud" in2="cUp" operator="out" result="bot0"/>' +
      '<feGaussianBlur in="bot0" stdDeviation="' + r(.05) + '" result="bot1"/>' +
      '<feFlood flood-color="#2f3545" flood-opacity=".85"/><feComposite in2="bot1" operator="in" result="bot2"/>' +
      '<feComposite in="bot2" in2="cloud" operator="in" result="bottoms"/>' +
      // faint shadow underneath for contrast on the grey sky
      '<feGaussianBlur in="cloud" stdDeviation="' + r(.07) + '" result="sh0"/>' +
      '<feOffset in="sh0" dx="0" dy="' + r(.06) + '" result="sh1"/>' +
      '<feFlood flood-color="#141926" flood-opacity=".4"/><feComposite in2="sh1" operator="in" result="shadow"/>' +
      '<feMerge result="whole"><feMergeNode in="shadow"/><feMergeNode in="haze"/><feMergeNode in="body"/><feMergeNode in="shade"/><feMergeNode in="lit"/><feMergeNode in="bottoms"/><feMergeNode in="tops"/></feMerge>' +
      // thin, wispy patches are partly see-through; dense ones stay solid
      '<feTurbulence type="fractalNoise" baseFrequency="' + (3.2 / F).toFixed(4) + '" numOctaves="3" seed="21" result="noiseC"/>' +
      '<feColorMatrix in="noiseC" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 2.4 -.12" result="density"/>' +
      '<feComposite in="whole" in2="density" operator="in"/>' +
    '</filter></defs>';
  }

  function setFilter(F) {
    var st = skyStyle();
    if (Math.abs(F - filterFs) < 1 && st === filterStyle) return;
    filterFs = F;
    filterStyle = st;
    if (st === 'night') { defsSvg.innerHTML = nightFilter(F); return; }
    if (st === 'clouds') { defsSvg.innerHTML = cloudFilter(F); return; }
    function r(v) { return (v * F).toFixed(2); }
    defsSvg.innerHTML =
      '<defs><filter id="bubble-f" x="-12%" y="-10%" width="124%" height="120%" color-interpolation-filters="sRGB">' +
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
    // Each letter's drawing starts at a random spot, so textures (which
    // follow drawing coordinates) come out different on every letter.
    // (Cloud letters only: the day bubble's shine places its light in these
    // same coordinates, so it has to stay at the origin.)
    var cloudy = skyStyle() === 'clouds';
    var ox = cloudy ? Math.round(Math.random() * 600) : 0, oy = cloudy ? Math.round(Math.random() * 600) : 0;
    svg.setAttribute('viewBox', ox + ' ' + oy + ' ' + w.toFixed(1) + ' ' + h.toFixed(1));
    var t = document.createElementNS(NS, 'text');
    t.setAttribute('x', String(ox));
    t.setAttribute('y', (oy + size * 0.93).toFixed(1));
    t.setAttribute('font-size', size);
    t.setAttribute('font-family', f.family.replace(/"/g, '') + ', Montserrat, sans-serif');
    t.setAttribute('font-weight', f.weight);
    t.setAttribute('filter', 'url(#bubble-f)');
    if (skyStyle() === 'night') {
      // A white line along the letter's outline, traced on by CSS.
      var L = Math.round(size * 9);
      t.setAttribute('fill', 'none');
      t.setAttribute('stroke', '#ffffff');
      t.setAttribute('stroke-width', (size * 0.05).toFixed(2));
      t.setAttribute('stroke-linejoin', 'round');
      t.setAttribute('stroke-linecap', 'round');
      t.style.strokeDasharray = L + ' ' + L;
      t.style.setProperty('--L', L);
    }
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
    word.classList.remove('is-in', 'is-prep');
    word.classList.toggle('is-first', i === 0);
    Array.from(text).forEach(function (ch, k) {
      var span = makeLetter(ch, fs, k);
      span.addEventListener('animationend', function (e) {
        if (e.animationName === 'ch-cloud-in') settle(span);
      });
      word.appendChild(span);
    });
    word.classList.remove('is-prep');
    if (animateIn) {
      if (skyStyle() !== 'clouds') {
        void word.offsetWidth;
        word.classList.add('is-in');
      } else {
        // Let the browser draw each letter at full size (hidden) first,
        // then start the intro from that snapshot. See bubbles.css.
        word.classList.add('is-prep');
        var built = word.firstChild;
        requestAnimationFrame(function () {
          requestAnimationFrame(function () {
            if (word.firstChild === built) word.classList.add('is-in');
          });
        });
      }
    }
  }

  // Storm letters: when the entrance ends, swap for a fresh copy that's
  // drawn normally, with no saved snapshot attached.
  function settle(span) {
    if (!span.parentNode) return;
    // Never swap while the word is being popped or blown away: the effect
    // would run on the old copy and leave the fresh one sitting there.
    if (popping) { span.classList.add('is-settled'); return; }
    var fresh = span.cloneNode(true);
    fresh.classList.add('is-settled');
    span.parentNode.replaceChild(fresh, span);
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

  // ---- Phrase-change transitions, one per sky ----
  function fxEl(cls, host, x, y) {
    var e = document.createElement('i');
    e.className = cls;
    e.style.left = x + 'px';
    e.style.top = y + 'px';
    host.appendChild(e);
    return e;
  }
  function centerIn(rect, host) {
    var hr = host.getBoundingClientRect();
    return [rect.left + rect.width / 2 - hr.left, rect.top + rect.height / 2 - hr.top, Math.max(rect.width, rect.height)];
  }
  // Streaky sparks flung out from a point; they arc and fall (sparkler), or
  // fly fast and straight (electric).
  function sparkBurst(rect, kind) {
    var c = centerIn(rect, stage), cx = c[0], cy = c[1], size = c[2];
    var flash = fxEl(kind === 'electric' ? 'elec-ring' : 'spark-flash', stage, cx, cy);
    flash.style.width = flash.style.height = (size * (kind === 'electric' ? 1 : 1.3)).toFixed(0) + 'px';
    flash.animate([
      { transform: 'translate(-50%,-50%) scale(.5)', opacity: 1 },
      { transform: 'translate(-50%,-50%) scale(' + (kind === 'electric' ? 1.9 : 1.4) + ')', opacity: 0 }
    ], { duration: kind === 'electric' ? 380 : 300, easing: 'ease-out' }).onfinish = function () { flash.remove(); };

    var n = small.matches ? (kind === 'electric' ? 7 : 10) : (kind === 'electric' ? 11 : 17);
    for (var j = 0; j < n; j++) {
      var sp = fxEl('spark ' + kind, stage, cx, cy);
      var len = kind === 'electric' ? 8 + Math.random() * 10 : 6 + Math.random() * 12;
      sp.style.height = len.toFixed(0) + 'px';
      var a = Math.random() * Math.PI * 2;
      var dist = size * (kind === 'electric' ? 0.8 + Math.random() * 0.9 : 0.6 + Math.random() * 1.1);
      var dx = Math.cos(a) * dist, dy = Math.sin(a) * dist;
      var deg = (a * 180 / Math.PI + 90).toFixed(1);
      var fall = kind === 'electric' ? 0 : 30 + Math.random() * 50;
      var frames = [
        { transform: 'translate(-50%,-50%) translate(0,0) rotate(' + deg + 'deg) scaleY(.4)', opacity: 1 },
        { transform: 'translate(-50%,-50%) translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px) rotate(' + deg + 'deg) scaleY(1)', opacity: 1, offset: kind === 'electric' ? 0.7 : 0.45 },
        { transform: 'translate(-50%,-50%) translate(' + (dx * 1.2).toFixed(1) + 'px,' + (dy + fall).toFixed(1) + 'px) rotate(' + (kind === 'electric' ? deg : 180) + 'deg) scaleY(.3)', opacity: 0 }
      ];
      sp.animate(frames, {
        duration: kind === 'electric' ? 260 + Math.random() * 160 : 520 + Math.random() * 420,
        easing: kind === 'electric' ? 'cubic-bezier(.1,.9,.3,1)' : 'cubic-bezier(.2,.7,.4,1)',
        delay: Math.random() * (kind === 'electric' ? 40 : 90)
      }).onfinish = (function (el) { return function () { el.remove(); }; })(sp);
    }
  }
  function popLetter(span, delay) {
    var st = skyStyle();
    return new Promise(function (resolve) {
      setTimeout(function () {
        if (span.classList.contains('sp')) { resolve(); return; }
        var done = function () { span.style.visibility = 'hidden'; resolve(); };
        if (st === 'night') {
          // Sparkler: the letter flares up, then bursts into streaky sparks.
          span.animate([{ scale: '1', filter: 'brightness(1)' }, { scale: '1.14', filter: 'brightness(2.4)' }],
            { duration: 140, easing: 'ease-in', fill: 'forwards' })
            .onfinish = function () { sparkBurst(span.getBoundingClientRect(), 'sparkler'); done(); };
        } else if (st === 'clouds') {
          // Blown away: the letter is pushed off sideways and thins out.
          var push = 120 + Math.random() * 90;
          span.animate([
            { transform: 'translate(0,0) scale(1,1)', opacity: 1 },
            { transform: 'translate(' + (push * 0.3).toFixed(0) + 'px,-4px) scale(1.12,.9)', opacity: 0.8, offset: 0.35 },
            { transform: 'translate(' + push.toFixed(0) + 'px,-12px) scale(1.5,.55)', opacity: 0 }
          ], { duration: 760, easing: 'cubic-bezier(.5,0,.8,.6)', fill: 'forwards' }).onfinish = done;
        } else {
          // Day: a real pop. A split-second swell, then the film is gone.
          span.animate([{ scale: '1' }, { scale: '1.09' }], { duration: 70, easing: 'ease-out', fill: 'forwards' })
            .onfinish = function () { popEffect(span.getBoundingClientRect(), stage, 0.6); done(); };
        }
      }, delay);
    });
  }

  function popWord() {
    if (popping || reduce.matches) return;
    popping = true;
    clearTimeout(timer);
    var st = skyStyle();
    var spans = Array.from(word.querySelectorAll('.ch'));
    Promise.all(spans.map(function (s, k) {
      // Clouds go in one gust (small random lag), not a left-to-right chain.
      var delay = Math.random() * (st === 'night' ? 260 : st === 'clouds' ? 140 : 160);
      return popLetter(s, delay);
    })).then(function () {
        setTimeout(function () {
          popping = false;
          i = (i + 1) % phrases.length;
          build(phrases[i], true);
          schedule();
        }, st === 'day' ? 180 : 420);
      });
  }

  function introTime() {
    var n = word.querySelectorAll('.ch').length, st = skyStyle();
    if (st === 'night') return n * (i === 0 ? 60 : 110) + 1200;
    if (st === 'clouds') return n * 60 + 1100;
    return n * (i === 0 ? 18 : 45) + 700;
  }

  function schedule() {
    clearTimeout(timer);
    if (running()) timer = setTimeout(popWord, HOLD + introTime());
  }

  // Drifting bubbles
  function maxBubbles() { return small.matches ? 4 : 9; }

  function spawnBubble() {
    if (!running() || !field) return;
    if (skyStyle() !== 'day') return;      // drifting bubbles are a day thing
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

  // When the sky mode changes, redraw the current phrase in the new style.
  // When the sky mode changes, fade the current phrase out and bring it
  // back in the new style with that style's intro.
  var restyling = false;
  new MutationObserver(function () {
    if (skyStyle() === filterStyle || popping || restyling) return;
    restyling = true;
    word.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 350, easing: 'ease-in', fill: 'forwards' })
      .onfinish = function () {
        build(phrases[i], true);
        word.getAnimations().forEach(function (a) { a.cancel(); });
        restyling = false;
        schedule();
      };
  }).observe(rootEl, { attributes: true, attributeFilter: ['class'] });

  // Start right away; once the web font arrives, re-lay out the current
  // phrase (letter widths depend on the font) without replaying the intro.
  start();
  if (document.fonts) document.fonts.ready.then(function () { if (!popping) build(phrases[i], false); });
})();
