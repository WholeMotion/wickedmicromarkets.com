/*
 * Scroll scene: plays a frame sequence as the visitor scrolls (the "Apple product page" effect).
 * No libraries. Drop into any of our sites.
 *
 * Markup:
 *   <section class="scene" data-frames="frames/f_{n}.webp" data-count="72" data-pad="3"
 *            data-frames-small="frames-sm/f_{n}.webp" data-length="300">
 *     <div class="scene__stage">
 *       <canvas class="scene__canvas" aria-hidden="true"></canvas>
 *       <div class="scene__beat" data-from="0" data-to="0.3">Words for the first third</div>
 *       <div class="scene__beat" data-from="0.35" data-to="0.7">Then these</div>
 *       <div class="scene__beat" data-from="0.75" data-to="1">Then the call to action</div>
 *     </div>
 *   </section>
 *
 * data-length: how tall the scroll runway is, in % of the screen height (default 300).
 * data-frames-small: optional lighter set used on phones (<= 760px wide).
 * Reduced motion: shows the last frame and every beat, no scrubbing.
 * Data saver or a 2G-speed connection: loads every 4th frame only (a quarter of the download), so the page and its
 * form come first on a weak phone signal; scrolling still plays the scene, just with fewer steps.
 */
(function () {
  'use strict';
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var conn = navigator.connection || {};
  var lite = !!conn.saveData || /(^|-)2g$/.test(conn.effectiveType || '');

  function framePath(pattern, n, pad) {
    var s = String(n);
    while (s.length < pad) s = '0' + s;
    return pattern.replace('{n}', s);
  }

  function setup(section) {
    var small = window.innerWidth <= 760 && section.dataset.framesSmall;
    var pattern = small ? section.dataset.framesSmall : section.dataset.frames;
    var count = parseInt(section.dataset.count, 10) || 1;
    var pad = parseInt(section.dataset.pad, 10) || 3;
    var canvas = section.querySelector('.scene__canvas');
    var ctx = canvas.getContext('2d');
    var beats = Array.prototype.slice.call(section.querySelectorAll('.scene__beat'));
    var frames = new Array(count);
    var current = -1;
    var wanted = 0;
    var ticking = false;

    section.style.setProperty('--scene-length', (parseInt(section.dataset.length, 10) || 300) + 'vh');

    function load(i) {
      if (frames[i]) return frames[i];
      var img = new Image();
      img.decoding = 'async';
      img.src = framePath(pattern, i + 1, pad);
      img.onload = function () { if (i === wanted) draw(i, true); };
      frames[i] = img;
      return img;
    }

    // Load the first and last frames now, then every 8th, then fill the gaps when the browser is idle.
    // On a lite connection stop at every 4th frame; drawing falls back to the nearest loaded frame.
    function preload() {
      load(0); load(count - 1);
      var order = [];
      var finest = lite ? 4 : 1;
      for (var step = 8; step >= finest; step = Math.floor(step / 2)) {
        for (var i = 0; i < count; i += step) if (order.indexOf(i) < 0) order.push(i);
        if (step === finest) break;
      }
      var k = 0;
      (function next() {
        for (var j = 0; j < 6 && k < order.length; j++, k++) load(order[k]);
        if (k < order.length) {
          if (window.requestIdleCallback) window.requestIdleCallback(next, { timeout: 200 });
          else setTimeout(next, 40);
        }
      })();
    }

    function nearestLoaded(i) {
      for (var d = 0; d < count; d++) {
        var a = frames[i - d], b = frames[i + d];
        if (a && a.complete && a.naturalWidth) return a;
        if (b && b.complete && b.naturalWidth) return b;
      }
      return null;
    }

    function size() {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var r = canvas.getBoundingClientRect();
      canvas.width = Math.round(r.width * dpr);
      canvas.height = Math.round(r.height * dpr);
      current = -1;
      draw(wanted, true);
    }

    // Cover-fit, like background-size: cover.
    function draw(i, force) {
      if (i === current && !force) return;
      var img = frames[i] && frames[i].complete && frames[i].naturalWidth ? frames[i] : nearestLoaded(i);
      if (!img) return;
      var cw = canvas.width, ch = canvas.height;
      // data-fit: "cover" fills the screen, "contain" shows the whole frame, "auto" (default) covers
      // on wide screens and shows the whole frame on tall phone screens so the subject isn't cropped.
      var fit = section.dataset.fit || 'auto';
      var useContain = fit === 'contain' || (fit === 'auto' && cw / ch < 0.9);
      var s = useContain ? Math.min(cw / img.naturalWidth, ch / img.naturalHeight) * 1.25
                         : Math.max(cw / img.naturalWidth, ch / img.naturalHeight);
      ctx.clearRect(0, 0, cw, ch);
      var w = img.naturalWidth * s, h = img.naturalHeight * s;
      ctx.drawImage(img, (cw - w) / 2, (ch - h) / 2, w, h);
      current = i;
    }

    function progress() {
      var r = section.getBoundingClientRect();
      var run = r.height - window.innerHeight;
      if (run <= 0) return 0;
      return Math.min(1, Math.max(0, -r.top / run));
    }

    function render() {
      ticking = false;
      var p = progress();
      wanted = Math.min(count - 1, Math.round(p * (count - 1)));
      draw(wanted);
      for (var b = 0; b < beats.length; b++) {
        var el = beats[b];
        var from = parseFloat(el.dataset.from || '0'), to = parseFloat(el.dataset.to || '1');
        el.classList.toggle('is-on', p >= from && p <= to);
      }
    }

    function onScroll() {
      if (!ticking) { ticking = true; requestAnimationFrame(render); }
    }

    if (reduce) {
      section.classList.add('scene--still');
      wanted = count - 1;
      load(count - 1);
      beats.forEach(function (el) { el.classList.add('is-on'); });
      window.addEventListener('resize', size);
      size();
      return;
    }

    if (lite) section.classList.add('scene--lite');
    preload();
    size();
    render();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', size);
  }

  function init() {
    var scenes = document.querySelectorAll('.scene[data-frames]');
    if (!scenes.length) return;
    if (!('IntersectionObserver' in window)) { Array.prototype.forEach.call(scenes, setup); return; }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { io.unobserve(e.target); setup(e.target); }
      });
    }, { rootMargin: '100% 0px' });
    Array.prototype.forEach.call(scenes, function (s) { io.observe(s); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
