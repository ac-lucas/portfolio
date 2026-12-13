// Swap the hero's still title for the animated GIF once the GIF has fully
// downloaded. Skipped for visitors who ask for reduced motion.
(function () {
  var wrap = document.querySelector('.hero-title');
  if (!wrap) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var anim = wrap.querySelector('.hero-title-anim');
  var src = anim.getAttribute('data-src');
  var pre = new Image();
  pre.onload = function () {
    anim.src = src;
    wrap.classList.add('is-playing');
  };
  pre.src = src;
})();
