/*
  Theme and language for konta.md.

  Romanian is the source language and lives in the HTML itself. Every indexable page also exists
  in Russian under /ru/ and in English under /en/, written from assets/ru.json and assets/en.json
  when the site is packaged (tools/languages.py), so a crawler and a visitor both read real text
  in their language at its own address. On those pages the language control is a link to the
  next language's copy, and this script only remembers the choice on the way.

  Pages with no copies (the status page, the 404 page) are translated here instead, from the same
  catalogues fetched on demand. Keys match the data-t attributes in the markup; a key missing from
  a catalogue leaves the Romanian in place, which is visible rather than silently wrong.
*/

(function () {
  'use strict';

  var root = document.documentElement;
  var LANGS = ['ro', 'ru', 'en'];
  // The language the page was written in: Romanian, or the language of its /ru/ or /en/ copy.
  var SOURCE = LANGS.indexOf(root.lang) !== -1 ? root.lang : 'ro';
  // A page with copies in the other languages names them in hreflang alternates. The head script
  // has already moved an address without /ru/ or /en/ to the remembered language's copy.
  var hasCopies = !!document.querySelector('link[rel="alternate"][hreflang]');

  // Resolve catalogues against this script rather than the page, so /status/ works too.
  var here = document.currentScript && document.currentScript.src;
  var ASSETS = here ? here.replace(/[^/]*$/, '') : 'assets/';

  /* ---------------------------------------------------------------- storage */

  // Language and theme are shared with app.konta.md: two cookies on the whole konta.md domain,
  // konta_lang and konta_theme, kept a year, each with konta_lang_at and konta_theme_at saying
  // when it was chosen, so that signing in to the app keeps the newer of this choice and the
  // account's. Choosing English and dark here means arriving in the app in English and dark, and
  // the reverse; the app's src/preferences.ts reads and writes the same four. Before them each
  // site kept its own copy in localStorage (konta.lang, konta.theme), which is still read so
  // nobody loses a choice already made.
  var YEAR = 365 * 24 * 60 * 60;
  var host = window.location.hostname;
  var SHARED = host === 'konta.md' || /\.konta\.md$/.test(host) ? '; Domain=konta.md; Secure' : '';

  function read(name) {
    var match = new RegExp('(?:^|;\\s*)konta_' + name + '=([^;]*)').exec(document.cookie);
    if (match) {
      try {
        return decodeURIComponent(match[1]);
      } catch (e) {
        // A malformed value (a stray %) throws URIError: treat it as no cookie at all.
      }
    }
    try {
      return localStorage.getItem('konta.' + name);
    } catch (e) {
      return null;
    }
  }

  function cookie(name, value) {
    document.cookie =
      'konta_' + name + '=' + encodeURIComponent(value) + '; Path=/; Max-Age=' + YEAR + '; SameSite=Lax' + SHARED;
  }

  function write(name, value) {
    cookie(name, value);
    cookie(name + '_at', String(Date.now()));
    try {
      localStorage.setItem('konta.' + name, value);
    } catch (e) {
      /* private mode: the cookie carries it */
    }
  }

  /* ------------------------------------------------------------------ theme */

  var themeBtn = document.querySelector('[data-theme-btn]');
  var lessMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  var deviceDark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  // Three modes: light, dark, and automatic, which is the device's theme and what nobody having
  // chosen means. The page's first script has already set data-theme-mode from the shared cookie
  // and data-theme from it or the device. The app reads "auto" as no choice, which is what it is.
  var MODES = ['light', 'dark', 'auto'];

  function mode() {
    var saved = root.dataset.themeMode;
    return MODES.indexOf(saved) !== -1 ? saved : 'auto';
  }

  function deviceTheme() {
    return deviceDark && deviceDark.matches ? 'dark' : 'light';
  }

  function themeFor(m) {
    return m === 'auto' ? deviceTheme() : m;
  }

  function isDark() {
    return root.dataset.theme === 'dark';
  }

  // The first press always changes what you see: from automatic to the opposite of the device,
  // then to the device's own theme chosen for good, then back to automatic. On a light device
  // that is auto, dark, light; on a dark one auto, light, dark.
  function nextMode(m) {
    var device = deviceTheme();
    var other = device === 'dark' ? 'light' : 'dark';
    if (m === 'auto') return other;
    if (m === other) return device;
    return 'auto';
  }

  var logos = Array.prototype.slice.call(document.querySelectorAll('[data-logo]'));

  // The control's icon is drawn by CSS from data-theme-mode, so only the mark is left to swap
  // here, and the hover label, which names the mode a press would bring in the reader's language.
  function paintToggle() {
    var dark = isDark();

    logos.forEach(function (logo) {
      var wanted = dark ? 'logo-dark.png' : 'logo.png';
      var next = logo.src.replace(/logo(-dark)?\.png/, wanted);
      if (logo.src !== next) logo.src = next;
    });

    if (themeBtn) {
      var tip = word('theme.' + nextMode(mode()));
      if (tip) themeBtn.dataset.tip = tip;
    }
  }

  // Hold the sweep until the new logo is decoded, so it arrives with the new colours rather than
  // swapping halfway through. Never wait long: a slow connection gets the sweep on time and the
  // mark a moment later.
  function logosReady() {
    var decoded = Promise.all(
      logos.map(function (logo) {
        return logo.decode ? logo.decode().catch(function () {}) : null;
      })
    );
    var patience = new Promise(function (resolve) {
      setTimeout(resolve, 300);
    });
    return Promise.race([decoded, patience]);
  }

  if (themeBtn) {
    themeBtn.addEventListener('click', function () {
      var next = nextMode(mode());
      var changes = themeFor(next) !== root.dataset.theme;

      function apply() {
        root.dataset.themeMode = next;
        root.dataset.theme = themeFor(next);
        write('theme', next);
        paintToggle();
      }

      // The sweep from site.css, where the browser can do it, the visitor has not asked for less
      // motion, and the colours actually change. Everywhere else the theme changes at once, and
      // the icon turns on its own.
      if (!changes || !document.startViewTransition || lessMotion.matches) {
        apply();
        return;
      }

      document.startViewTransition(function () {
        apply();
        return logosReady();
      });
    });
  }

  // In automatic mode a device that switches between light and dark takes the page with it.
  if (deviceDark) {
    var follow = function () {
      if (mode() !== 'auto') return;
      root.dataset.theme = deviceTheme();
      paintToggle();
    };
    if (deviceDark.addEventListener) deviceDark.addEventListener('change', follow);
    else if (deviceDark.addListener) deviceDark.addListener(follow);
  }

  /* --------------------------------------------------------------- masthead */

  // The top bar stays at the top of the window (site.css). Two things it needs from here: its
  // height, so a jump to an anchor lands under it rather than behind it, and on a narrow screen,
  // where the sections wrap onto rows of their own, folding those rows away while the reader
  // scrolls down, so the bar keeps to one row. Scrolling back up, or reaching the top, unfolds
  // them. Folding only paints: the bar keeps its place in the page, so nothing under it moves.
  var masthead = document.querySelector('.masthead');
  var sections = masthead && masthead.querySelector('.sections');

  if (masthead && sections) {
    var folded = false;
    var lastY = window.scrollY;
    var full = 0;
    var fold = 0;
    var tabs = document.querySelector('.tabs');

    var measureBar = function () {
      full = masthead.offsetHeight;
      fold = 0;
      // Everything under the row holding the mark and the controls, when the sections have a row
      // of their own (site.css decides that by width and language).
      // Layout offsets inside the bar, which a fold's own movement does not change.
      var brand = masthead.querySelector('.brand');
      var controls = masthead.querySelector('.controls');
      var topRow = Math.max(brand.offsetTop + brand.offsetHeight, controls.offsetTop + controls.offsetHeight);
      if (sections.offsetTop >= topRow) {
        var pad = parseFloat(getComputedStyle(masthead.firstElementChild).paddingTop) || 0;
        fold = Math.max(0, Math.round(full - topRow - pad));
      }
      masthead.style.setProperty('--masthead-fold', fold + 'px');
      root.style.setProperty('--masthead-h', full - fold + 'px');
      // The tools' tabs stay under the bar (instrumente.css): its whole height while unfolded,
      // and their own height for an anchor to land under them too.
      root.style.setProperty('--masthead-full', full + 'px');
      if (tabs) root.style.setProperty('--tabs-h', tabs.offsetHeight + 'px');
      if (!fold) setFolded(false);
    };

    var setFolded = function (on) {
      if (on === folded) return;
      folded = on;
      masthead.toggleAttribute('data-folded', on);
    };

    var onScroll = function () {
      var y = window.scrollY;
      if (fold && !masthead.contains(document.activeElement)) {
        if (y <= full) setFolded(false);
        else if (y > lastY + 4) setFolded(true);
        else if (y < lastY - 8) setFolded(false);
      }
      if (Math.abs(y - lastY) > 4 || y <= full) lastY = y;
    };

    measureBar();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', measureBar);
    if (typeof ResizeObserver === 'function') {
      var watch = new ResizeObserver(measureBar);
      watch.observe(masthead);
      if (tabs) watch.observe(tabs);
    }
    if (document.fonts) document.fonts.ready.then(measureBar);
    // A keyboard reader tabbing into the folded rows gets them back.
    masthead.addEventListener('focusin', function () {
      setFolded(false);
    });
  }

  /* -------------------------------------------------------------- copyright */

  // The site went up in 2026. The markup says 2026 for anyone without script; after that the
  // footer runs from 2026 to the visitor's current year.
  var FIRST_YEAR = 2026;
  var thisYear = new Date().getFullYear();
  Array.prototype.forEach.call(document.querySelectorAll('[data-year]'), function (node) {
    node.textContent = thisYear > FIRST_YEAR ? FIRST_YEAR + ' - ' + thisYear : String(FIRST_YEAR);
  });

  /* --------------------------------------------------------------- language */

  var nodes = Array.prototype.slice.call(document.querySelectorAll('[data-t]'));
  var labelled = Array.prototype.slice.call(document.querySelectorAll('[data-t-aria-label]'));
  var cycler = document.querySelector('[data-lang-cycle]');

  // Each language names itself, and never in translation. On hover the control offers the next
  // one in that language's own words (tools/languages.py has the same lists).
  var NAMES = { ro: 'Română', ru: 'Русский', en: 'English' };
  var SWITCH = { ro: 'Schimbă în Română', ru: 'Переключить на русский', en: 'Switch to English' };

  function nextAfter(lang) {
    return LANGS[(LANGS.indexOf(lang) + 1) % LANGS.length];
  }

  // The words already in the document are its own language's catalogue, and the fallback.
  var source = {};
  nodes.forEach(function (node) {
    source[node.dataset.t] = node.tagName === 'META' ? node.content : node.textContent.trim();
  });
  labelled.forEach(function (node) {
    source[node.dataset.tAriaLabel] = node.getAttribute('aria-label');
  });

  // Strings a page swaps in at runtime have no element to be read off at load, so the Romanian
  // for them is seeded from the page instead. Source language still lives in the document.
  var seed = document.querySelector('script[type="application/json"][data-seed]');
  if (seed) {
    try {
      var extra = JSON.parse(seed.textContent);
      Object.keys(extra).forEach(function (key) {
        source[key] = extra[key];
      });
    } catch (e) {
      /* a broken seed leaves the page as authored */
    }
  }

  var catalogues = {};
  catalogues[SOURCE] = source;
  var current = SOURCE;

  // A word in the language on screen, else the page's own.
  function word(key) {
    var words = catalogues[current] || source;
    return typeof words[key] === 'string' ? words[key] : source[key];
  }

  paintToggle();

  function apply(lang) {
    current = lang;
    var words = catalogues[lang] || source;

    nodes.forEach(function (node) {
      var value = words[node.dataset.t];
      if (typeof value !== 'string') return;
      if (node.tagName === 'META') {
        node.content = value;
      } else {
        node.textContent = value;
      }
    });

    labelled.forEach(function (node) {
      var value = words[node.dataset.tAriaLabel];
      if (typeof value === 'string') node.setAttribute('aria-label', value);
    });

    root.lang = lang;
    root.dataset.lang = lang;

    // The control shows the language you are reading, and pressing it moves to the next one.
    // The accessible name keeps the visible code in it, so a voice-control user can say what they
    // can see, and then names where a press would take them.
    if (cycler) {
      var next = nextAfter(lang);
      var hint = lang.toUpperCase() + '. ' + (words['lang.next'] || '') + ' ' + NAMES[next];

      cycler.textContent = lang.toUpperCase();
      cycler.setAttribute('lang', lang);
      cycler.setAttribute('aria-label', hint.replace(/\s+/g, ' ').trim());
      cycler.removeAttribute('title');
      cycler.dataset.tip = SWITCH[next];
    }

    paintToggle();

    document.dispatchEvent(new CustomEvent('konta:lang', { detail: { lang: lang } }));
  }

  function select(lang, remember) {
    if (LANGS.indexOf(lang) === -1) return;
    if (remember) write('lang', lang);

    if (catalogues[lang]) {
      apply(lang);
      return;
    }

    fetch(ASSETS + lang + '.json', { credentials: 'omit' })
      .then(function (response) {
        if (!response.ok) throw new Error(String(response.status));
        return response.json();
      })
      .then(function (words) {
        catalogues[lang] = words;
        apply(lang);
      })
      .catch(function () {
        // A missing catalogue leaves Romanian on screen rather than a half-empty page.
        apply(SOURCE);
      });
  }

  if (cycler) {
    cycler.addEventListener('click', function (event) {
      var next = nextAfter(current);
      if (hasCopies && cycler.getAttribute('href')) {
        // A link to the next language's copy: remember the choice, here and for the app, and let
        // the browser follow it.
        write('lang', next);
        return;
      }
      event.preventDefault();
      select(next, true);
    });
  }

  // Pages that rewrite a data-t at runtime call this to re-label in the current language.
  window.konta = {
    relabel: function () {
      apply(current);
    },
    lang: function () {
      return current;
    },
  };

  // A page with copies is already in its language. One without is translated in place: to the
  // language named by ?lang= (links from the /ru/ and /en/ copies carry it) or by a /ru/ or /en/
  // address the 404 page answers, neither remembered, else to the remembered one.
  if (!hasCopies) {
    var asked = new URLSearchParams(window.location.search).get('lang');
    var prefix = /^\/(ru|en)\//.exec(window.location.pathname);
    if (LANGS.indexOf(asked) === -1) asked = prefix ? prefix[1] : null;
    var initial = asked || read('lang');
    if (initial && initial !== SOURCE) select(initial, asked === null);
  }
})();

// Figures for more than one year (tools/years.py): the radios named "year" choose which year's
// [data-for-year] figures show. The reader's own year in Chișinău is chosen first, so on 1 January the
// next year's figures show without the site being published again; before the first year the site
// has, the first, after the last, the last. A change is announced to the page's form, whose
// calculator reads the checked year.
(function () {
  var picks = Array.prototype.slice.call(document.querySelectorAll('input[type="radio"][data-year-pick]'));
  if (!picks.length) return;

  function show(year) {
    Array.prototype.forEach.call(document.querySelectorAll('[data-for-year]'), function (el) {
      el.hidden = el.getAttribute('data-for-year') !== year;
    });
  }

  var now;
  try {
    now = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Chisinau', year: 'numeric' }).format(new Date());
  } catch (e) {
    now = String(new Date().getFullYear());
  }
  var years = picks.map(function (p) { return p.value; });
  var year = years.indexOf(now) !== -1 ? now : (now < years[0] ? years[0] : years[years.length - 1]);

  picks.forEach(function (p) {
    p.checked = p.value === year;
    p.addEventListener('change', function () {
      if (p.checked) show(p.value);
    });
  });
  show(year);
})();
