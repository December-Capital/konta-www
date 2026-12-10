/* Snow for the winter holidays, konta.md only (the app, the demo and the consoles are other sites).
 *
 * Flakes fall on one canvas laid over the page, under the header's frosted glass and never in the
 * way of the pointer. A visitor who stays a while sees a little snow gather on the tops of the
 * buttons and cards it falls past: a few pixels at most, rounded off at the ends, and a press on
 * a button shakes its snow off.
 *
 * It shows from 1 December to 15 January by the visitor's own clock, so nothing has to be taken
 * down after the holidays; never to anyone who asked their device for less motion, and never in
 * print. One canvas and no inline style attribute, so the CSP needs nothing new.
 */
(function () {
  'use strict';

  var today = new Date();
  var inSeason = today.getMonth() === 11 || (today.getMonth() === 0 && today.getDate() <= 15);
  if (!inSeason) return;
  if (!window.requestAnimationFrame || !document.createElement('canvas').getContext) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  // What snow may settle on: what you press and the cards, never the header's own controls.
  var SURFACES = [
    '.btn', '.card', '.cal-btn', '.cal-view__btn', '.cal-feed-card', '.tabs__link',
    '.offer', '.ruleset', 'form button'
  ].join(',');
  var NOT_IN = '.masthead, .notice, .foot';

  var GATHER_AFTER = 12;  // seconds on the page, while it is shown, before anything settles
  var FALL_RATE = 1 / 230; // clumps a second per pixel of width, besides the flakes seen landing
  var COL = 2;            // width of one column of a pile, in CSS pixels
  var MAX_FLAKES = 110;

  var root = document.documentElement;
  var canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.className = 'snow';
  var s = canvas.style;
  s.position = 'fixed';
  s.left = '0';
  s.top = '0';
  s.width = '100%';
  s.height = '100%';
  s.pointerEvents = 'none';
  // Over the page, under the header (z-index 50), whose glass then blurs what falls behind it.
  s.zIndex = '45';
  document.body.appendChild(canvas);
  var ctx = canvas.getContext('2d');

  var W = 0, H = 0, dpr = 1;
  var flakes = [];
  var crumbs = [];
  var surfaces = [];
  var sprites = [];
  var dark = false;
  var shown = 0;          // seconds the page has been on screen
  var last = 0;

  function isDark() { return root.getAttribute('data-theme') === 'dark'; }

  // One small drawn flake per size, so a frame is only drawImage calls. On the light paper ground a
  // white dot disappears, so there a flake is pale lilac round a white heart.
  var RADII = [0.9, 1.3, 1.8, 2.4, 3.1];
  function makeSprites() {
    dark = isDark();
    sprites = RADII.map(function (r) {
      var size = Math.ceil((r + 1.5) * 2 * dpr);
      var c = document.createElement('canvas');
      c.width = c.height = size;
      var g = c.getContext('2d');
      var mid = size / 2;
      var grad = g.createRadialGradient(mid, mid, 0, mid, mid, mid);
      if (dark) {
        grad.addColorStop(0, 'rgba(255,255,255,1)');
        grad.addColorStop(0.5, 'rgba(255,255,255,0.95)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
      } else {
        grad.addColorStop(0, 'rgba(255,255,255,1)');
        grad.addColorStop(0.3, 'rgba(232,226,240,1)');
        grad.addColorStop(0.68, 'rgba(170,152,192,0.8)');
        grad.addColorStop(1, 'rgba(170,152,192,0)');
      }
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
      return { c: c, half: size / 2 / dpr, size: size / dpr };
    });
  }

  function newFlake(anywhere) {
    // Mostly small far flakes, a few large near ones; the near ones fall faster and are the only
    // ones that can land, so the far ones read as falling behind the page.
    var k = Math.random();
    var i = k < 0.3 ? 0 : k < 0.55 ? 1 : k < 0.78 ? 2 : k < 0.93 ? 3 : 4;
    var r = RADII[i];
    return {
      x: Math.random() * W,
      y: anywhere ? Math.random() * H : -6 - Math.random() * 40,
      i: i,
      vy: 26 + r * 20 + Math.random() * 12,
      amp: 8 + Math.random() * 18,
      freq: 0.25 + Math.random() * 0.5,
      ph: Math.random() * Math.PI * 2,
      alpha: 0.5 + i * 0.12,
      lands: i >= 2 && Math.random() < 0.6
    };
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    makeSprites();
    var want = Math.max(24, Math.min(MAX_FLAKES, Math.round((W * H) / 16000)));
    while (flakes.length < want) flakes.push(newFlake(true));
    flakes.length = want;
  }

  // Where each surface is, in page coordinates, so its pile follows it as the page scrolls. Read
  // again every second: a filter, a tab or a reflow moves things, and a pile whose surface moved
  // or changed width starts again.
  function measure() {
    var sx = window.scrollX, sy = window.scrollY;
    var found = [];
    var els = document.querySelectorAll(SURFACES);
    for (var n = 0; n < els.length; n++) {
      var el = els[n];
      if (el.closest(NOT_IN) || !hasBox(el)) continue;
      var r = el.getBoundingClientRect();
      if (r.width < 56 || r.height < 18) continue;
      var x = r.left + sx, y = r.top + sy, w = r.width;
      var old = null;
      for (var m = 0; m < surfaces.length; m++) {
        if (surfaces[m].el === el) { old = surfaces[m]; break; }
      }
      if (old && Math.abs(old.x - x) < 2 && Math.abs(old.y - y) < 2 && Math.abs(old.w - w) < 2) {
        found.push(old);
        continue;
      }
      found.push(makeSurface(el, x, y, w, getComputedStyle(el).borderTopLeftRadius));
    }
    surfaces = found;
  }

  // Snow lies only on something with a top to lie on: a filled box or a bordered one, never a
  // bare rule or a link of text.
  var boxless = typeof WeakSet === 'function' ? new WeakSet() : null;
  function hasBox(el) {
    if (boxless && boxless.has(el)) return false;
    var cs = getComputedStyle(el);
    var bg = cs.backgroundColor;
    var filled = bg && bg !== 'transparent' && !/,\s*0\)$/.test(bg);
    var bordered = parseFloat(cs.borderTopWidth) > 0 && parseFloat(cs.borderLeftWidth) > 0 &&
      !/,\s*0\)$/.test(cs.borderTopColor);
    if (filled || bordered) return true;
    if (boxless) boxless.add(el);
    return false;
  }

  function makeSurface(el, x, y, w, radius) {
    // Nothing stays on a rounded corner: the pile starts where the top is flat.
    var inset = Math.max(1.5, Math.min(parseFloat(radius) || 0, 12) * 0.85);
    var span = Math.max(COL * 2, w - inset * 2);
    var cols = Math.max(2, Math.round(span / COL));
    var cap = new Float32Array(cols);
    var h = new Float32Array(cols);
    // How much each spot can hold: drifts of their own width and height over a thin floor, with
    // spots nearly bare between them, so no two buttons wear the same cap; never more than about
    // 5px, less on a small button.
    var most = Math.min(5.5, 2 + w / 100);
    var drifts = [];
    var nd = 2 + Math.floor(Math.random() * 2 + w / 90);
    for (var k = 0; k < nd; k++) {
      drifts.push({
        c: Math.random() * cols,
        wd: cols * (0.05 + Math.random() * 0.16),
        a: 0.3 + Math.random() * 0.7
      });
    }
    var ph = Math.random() * 6.28;
    for (var i = 0; i < cols; i++) {
      var v = 0.12;
      for (var d = 0; d < drifts.length; d++) {
        var z = (i - drifts[d].c) / drifts[d].wd;
        v += drifts[d].a * Math.exp(-z * z);
      }
      v *= 0.85 + 0.15 * Math.sin(i * 0.7 + ph);
      var edge = Math.min(i, cols - 1 - i) * COL;
      var taper = Math.min(1, (edge + 0.5) / (most * 1.4));
      cap[i] = most * Math.min(1, v) * Math.sqrt(taper);
    }
    return { el: el, x: x, y: y, w: w, inset: inset, span: span, cols: cols, cap: cap, h: h };
  }

  // A clump of snow lands at one spot of a pile, heaped in the middle.
  function deposit(sf, at, peak, spread) {
    var c = Math.round(at / COL);
    var reach = Math.max(1, Math.round(spread / COL));
    for (var d = -reach; d <= reach; d++) {
      var i = c + d;
      if (i < 0 || i >= sf.cols) continue;
      var t = d / (reach + 1);
      sf.h[i] = Math.min(sf.cap[i], sf.h[i] + peak * (1 - t * t));
    }
  }

  // Snow keeps no cliffs: where one column stands much above the next, the excess slides down
  // to it, and a little evens out besides. What falls off an end, or past a spot's cap, is gone.
  function settle(sf) {
    var h = sf.h, cap = sf.cap, n = sf.cols, STEEP = 0.8;
    for (var pass = 0; pass < 2; pass++) {
      for (var i = 0; i < n - 1; i++) {
        var diff = h[i] - h[i + 1];
        if (diff > STEEP) { var m = (diff - STEEP) / 2; h[i] -= m; h[i + 1] += m; }
        else if (diff < -STEEP) { var m2 = (-diff - STEEP) / 2; h[i + 1] -= m2; h[i] += m2; }
      }
    }
    for (var j = 1; j < n - 1; j++) {
      h[j] = Math.min(cap[j], 0.1 * h[j - 1] + 0.8 * h[j] + 0.1 * h[j + 1]);
    }
    h[0] = Math.min(h[0], cap[0]);
    h[n - 1] = Math.min(h[n - 1], cap[n - 1]);
  }

  function shakeOff(sf) {
    var sy = window.scrollY, sx = window.scrollX;
    for (var i = 0; i < sf.cols; i += 3) {
      if (sf.h[i] < 0.4) continue;
      crumbs.push({
        x: sf.x - sx + sf.inset + i * COL,
        y: sf.y - sy - sf.h[i] * Math.random(),
        vx: (Math.random() - 0.5) * 40,
        vy: -20 - Math.random() * 40,
        i: Math.random() < 0.5 ? 1 : 2,
        life: 1.6
      });
    }
    sf.h.fill(0);
  }

  document.addEventListener('pointerdown', function (e) {
    for (var n = 0; n < surfaces.length; n++) {
      if (surfaces[n].el.contains(e.target)) shakeOff(surfaces[n]);
    }
  }, { passive: true });

  var sinceMeasure = 0, sinceRelax = 0;

  function frame(now) {
    var dt = last ? Math.min((now - last) / 1000, 0.05) : 0.016;
    last = now;
    shown += dt;
    if (isDark() !== dark) makeSprites();

    sinceMeasure += dt;
    if (sinceMeasure > 1) { sinceMeasure = 0; measure(); }

    var sx = window.scrollX, sy = window.scrollY;
    var gathering = shown > GATHER_AFTER;
    var wind = 9 * Math.sin(now / 7000) + 5 * Math.sin(now / 2700);

    // Surfaces on screen, in screen coordinates for this frame.
    var live = [];
    for (var n = 0; n < surfaces.length; n++) {
      var sf = surfaces[n];
      var top = sf.y - sy, left = sf.x - sx;
      if (top < -10 || top > H + 10 || left > W || left + sf.w < 0) continue;
      live.push({ sf: sf, top: top, left: left });
    }

    sinceRelax += dt;
    var settleNow = sinceRelax > 0.2;
    if (settleNow) sinceRelax = 0;
    if (gathering) {
      // More snow lands than the few flakes drawn: clumps of their own size at spots of their own,
      // which is what makes a cap lumpy rather than a line that thickens.
      for (var a = 0; a < live.length; a++) {
        var s1 = live[a].sf;
        if (Math.random() < dt * s1.w * FALL_RATE) {
          deposit(s1, Math.random() * s1.span, 0.5 + Math.random() * 1.4, 2 + Math.random() * 6);
        }
        if (settleNow) settle(s1);
      }
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // The piles first, so falling flakes pass in front of them.
    ctx.fillStyle = dark ? 'rgba(244,241,247,0.96)' : '#ffffff';
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.35)' : 'rgba(61,44,75,0.22)';
    ctx.lineWidth = 1;
    for (var b = 0; b < live.length; b++) {
      var L = live[b], sf2 = L.sf, h = sf2.h, any = false;
      for (var q = 0; q < sf2.cols; q++) { if (h[q] > 0.15) { any = true; break; } }
      if (!any) continue;
      // Its foot a pixel into the element's top edge, so it sits on it rather than above it, and
      // its top a smooth curve through the columns.
      var x0 = L.left + sf2.inset, base = L.top + 1;
      ctx.beginPath();
      ctx.moveTo(x0, base);
      var px = x0 + COL / 2, py = base - h[0];
      ctx.lineTo(px, py);
      for (var j = 1; j < sf2.cols; j++) {
        var nx = x0 + j * COL + COL / 2, ny = base - h[j];
        ctx.quadraticCurveTo(px, py, (px + nx) / 2, (py + ny) / 2);
        px = nx; py = ny;
      }
      ctx.lineTo(px, py);
      ctx.lineTo(x0 + sf2.span, base);
      ctx.fill();
      ctx.stroke();
    }

    for (var f = 0; f < flakes.length; f++) {
      var fl = flakes[f];
      var py = fl.y;
      fl.ph += fl.freq * dt * 6.28;
      fl.x += (Math.cos(fl.ph) * fl.amp * fl.freq + wind * (0.4 + fl.i * 0.15)) * dt;
      fl.y += fl.vy * dt;
      if (fl.x < -10) fl.x += W + 20;
      else if (fl.x > W + 10) fl.x -= W + 20;

      if (fl.lands && gathering) {
        for (var k = 0; k < live.length; k++) {
          var S = live[k];
          var rel = fl.x - S.left - S.sf.inset;
          if (rel < 0 || rel >= S.sf.span) continue;
          var col = Math.min(S.sf.cols - 1, Math.floor(rel / COL));
          var surfaceY = S.top - S.sf.h[col];
          if (py < surfaceY && fl.y >= surfaceY) {
            deposit(S.sf, rel, RADII[fl.i] * (0.4 + Math.random() * 0.5), RADII[fl.i] * 2);
            fl.y = H + 100; // gone into the pile; it starts again at the top below
            break;
          }
        }
      }

      if (fl.y > H + 8) {
        flakes[f] = newFlake(false);
        continue;
      }
      var sp = sprites[fl.i];
      ctx.globalAlpha = fl.alpha;
      ctx.drawImage(sp.c, fl.x - sp.half, fl.y - sp.half, sp.size, sp.size);
    }

    for (var u = crumbs.length - 1; u >= 0; u--) {
      var cr = crumbs[u];
      cr.vy += 420 * dt;
      cr.x += cr.vx * dt;
      cr.y += cr.vy * dt;
      cr.life -= dt;
      if (cr.life <= 0 || cr.y > H + 10) { crumbs.splice(u, 1); continue; }
      var cs = sprites[cr.i];
      ctx.globalAlpha = Math.min(1, cr.life * 1.5);
      ctx.drawImage(cs.c, cr.x - cs.half, cr.y - cs.half, cs.size, cs.size);
    }
    ctx.globalAlpha = 1;

    window.requestAnimationFrame(frame);
  }

  var resizeTimer = 0;
  window.addEventListener('resize', function () {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(function () { resize(); measure(); }, 120);
  });
  window.addEventListener('beforeprint', function () { canvas.hidden = true; });
  window.addEventListener('afterprint', function () { canvas.hidden = false; });
  // A hidden tab draws nothing (the browser stops the frames); coming back must not count the
  // time away as one long step.
  document.addEventListener('visibilitychange', function () { last = 0; });

  resize();
  measure();
  window.requestAnimationFrame(frame);
})();
