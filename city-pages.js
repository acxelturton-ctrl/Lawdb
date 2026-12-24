/* City and case-type pages. Loaded with city-pages.css after site.js. The page is complete without this file (a table of firms, the numbers, the text);
   this turns it into a list people can search and sort, with each firm's logo, and fades things in as they are scrolled to.
     - Case-type page (<body data-city data-prov data-type>): reads the baked table, then asks /api/firms for the city's current list, so a firm that
       listed itself, was renamed, got a logo or became Featured after the page was built shows up straight away. If that request fails the baked table is used.
     - Every location page: firms to swipe through, news from the area's firms and firm rows (place(), from /api/place).
     - City hub (.seo-city): count-up numbers and fade-ins (a province hub, .seo-prov, also turns a firm logo that fails to load into the firm's initials).
   The street buttons over the list come from the firms' addresses: each street with two or more of the page's firms.
   Nothing here sends anything about the visitor. */
(function () {
  'use strict';
  var D = document, B = D.body;
  var RM = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var PAGE = 12;

  var esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var fmt = function (n) { return Number(n).toLocaleString('en-CA'); };
  var digits = function (s) { return String(s || '').replace(/\D/g, ''); };
  var prettyPhone = function (p) { var d = digits(p).slice(-10); return d.length === 10 ? '(' + d.slice(0, 3) + ') ' + d.slice(3, 6) + '-' + d.slice(6) : ''; };
  var rated = function (f) { return f.rating > 0; };
  var initials = function (name) {
    var t = String(name).split(/[\s&,.\-/()]+/).filter(function (w) { return /[A-Za-zÀ-ɏЀ-ӿ぀-鿿]/.test(w) && !/^(the|and|of|law|llp|lp|pc|professional|corporation)$/i.test(w); });
    if (!t.length) t = String(name).split(/\s+/);
    var a = (t[0] || '?').charAt(0), b = t.length > 1 ? t[1].charAt(0) : '';
    return (a + b).toUpperCase();
  };
  /* Featured firms are always at the top, whatever the list is sorted by */
  var feat = function (a, b) { return (b.featured ? 1 : 0) - (a.featured ? 1 : 0); };
  var rank = function (a, b) {
    return feat(a, b) || b.rating - a.rating || b.count - a.count || a.name.localeCompare(b.name);
  };

  /* ---------- motion helpers ---------- */
  function countUp(el) {
    var target = el._t != null ? el._t : el.textContent;
    var m = String(target).match(/^([\d,]*\.?\d+)$/);
    if (!m || RM) { el.textContent = target; return; }
    var end = parseFloat(m[1].replace(/,/g, '')), dec = (m[1].split('.')[1] || '').length, t0 = null, dur = 1100;
    el.textContent = dec ? (0).toFixed(dec) : '0';
    function step(t) {
      if (!t0) t0 = t;
      var p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      var live = el._t != null ? el._t : target;
      var mm = String(live).match(/^([\d,]*\.?\d+)$/); if (mm) end = parseFloat(mm[1].replace(/,/g, ''));
      el.textContent = p < 1 ? (dec ? (end * e).toFixed(dec) : fmt(Math.round(end * e))) : String(live);
      if (p < 1) requestAnimationFrame(step); else el._done = true;
    }
    requestAnimationFrame(step);
  }
  function whenSeen(els, fn, opts) {
    if (!els.length) return;
    if (RM || !('IntersectionObserver' in window)) { els.forEach(fn); return; }
    var io = new IntersectionObserver(function (es) { es.forEach(function (en) { if (en.isIntersecting) { io.unobserve(en.target); fn(en.target); } }); }, opts || { threshold: 0.15 });
    els.forEach(function (e) { io.observe(e); });
  }
  /* things below the fold fade up as they arrive (site.css .rv / .in, the same motion as the home page) */
  function reveal(sel, root) {
    if (RM || !('IntersectionObserver' in window)) return;
    var vh = window.innerHeight, list = [].slice.call((root || D).querySelectorAll(sel)).filter(function (e) { return !e.classList.contains('rv') && e.getBoundingClientRect().top > vh * 0.92; });
    if (!list.length) return;
    var io = new IntersectionObserver(function (es) { es.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } }); }, { threshold: 0.08, rootMargin: '0px 0px -6% 0px' });
    list.forEach(function (e) { var sib = [].indexOf.call(e.parentNode.children, e); e.style.setProperty('--rvd', (Math.min(sib % 4, 3) * 0.07) + 's'); e.classList.add('rv'); io.observe(e); });
    setTimeout(function () { [].forEach.call(D.querySelectorAll('.rv:not(.in)'), function (e) { if (e.getBoundingClientRect().top < window.innerHeight) e.classList.add('in'); }); }, 2500);
  }
  function statCountUps() {
    var bs = [].slice.call(D.querySelectorAll('.seo-stats b'));
    bs.forEach(function (b) { b._t = b.textContent; });
    whenSeen(bs, function (b) { countUp(b); });
  }

  /* ---------- the baked table -> firms ---------- */
  function fromTable() {
    var rows = [].slice.call(D.querySelectorAll('.seo-table tbody tr')), out = [];
    rows.forEach(function (tr) {
      var td = tr.children, a = td[0] && td[0].querySelector('a');
      if (!a) return;
      var rt = parseFloat(td[1].textContent), ct = parseInt(td[2].textContent.replace(/\D/g, ''), 10);
      out.push({
        slug: (a.getAttribute('href') || '').replace(/^\/firms\//, ''), name: a.textContent.trim(), featured: !!td[0].querySelector('.seo-feat'),
        rating: isNaN(rt) ? 0 : rt, count: isNaN(ct) ? 0 : ct, address: td[3].textContent.trim(), phone: td[4].textContent.trim(), tags: [], logo: ''
      });
    });
    return out;
  }
  var same = function (a, b) {
    if (a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) if (a[i].slug !== b[i].slug || a[i].rating !== b[i].rating || a[i].count !== b[i].count || !!a[i].featured !== !!b[i].featured || a[i].name !== b[i].name) return false;
    return true;
  };

  /* ---------- streets: "199 Bay St #5300, Toronto, ON ..." -> "Bay St" ---------- */
  var ABBR = { street: 'st', avenue: 'ave', road: 'rd', boulevard: 'blvd', drive: 'dr', west: 'w', east: 'e', north: 'n', south: 's' };
  function streetLabel(address) {
    var s = String(address || '').split(',')[0]
      .replace(/\s+\d+(?:st|nd|rd|th)\s+(?:Floor|Fl)\b.*$/i, '').replace(/\s+(?:#|Suite|Ste|Unit|Floor|Fl)\b.*$/i, '')
      .replace(/^(?:#?\s*\d+[A-Za-z]*\s*[-–]\s*)?\d+[A-Za-z-]*\s+/, '').replace(/\s+/g, ' ').trim();
    return /^[A-Za-zÀ-ɏ]/.test(s) && s.length > 3 ? s : '';
  }
  function streetKey(address) {
    return streetLabel(address).toLowerCase().replace(/\./g, '').split(' ').map(function (w) { return ABBR[w] || w; }).join(' ');
  }
  /* districts: up to four streets that have two or more firms, then everything else */
  function zonesFor(firms) {
    var groups = {}, order = [];
    firms.forEach(function (f) {
      f._street = streetLabel(f.address); var k = streetKey(f.address);
      if (!k) return;
      if (!groups[k]) { groups[k] = { key: k, label: f._street, items: [] }; order.push(k); }
      groups[k].items.push(f);
    });
    var multi = order.map(function (k) { return groups[k]; }).filter(function (g) { return g.items.length >= 2; })
      .sort(function (a, b) { return b.items.length - a.items.length || a.label.localeCompare(b.label); }).slice(0, 4);
    var inTop = {}; multi.forEach(function (g) { g.items.forEach(function (f) { inTop[f.slug] = 1; }); });
    var rest = firms.filter(function (f) { return !inTop[f.slug]; });
    var zones = multi.map(function (g) { return { key: g.key, label: g.label, items: g.items.slice() }; });
    if (rest.length) zones.push({ key: 'other', label: multi.length ? 'Other streets' : 'All firms', items: rest });
    zones.sort(function (a, b) { return b.items.length - a.items.length || (a.key === 'other' ? 1 : -1); });
    zones.forEach(function (z) { z.items.forEach(function (f) { f._zone = z.key; }); });
    return zones;
  }
  /* where the districts sit on the drawing (viewBox 600 x 760), biggest first */

  /* ---------- rendering ---------- */
  function stars(r) { return '<span class="cp-stars" role="img" aria-label="' + r.toFixed(1) + ' out of 5 stars"><i data-w="' + Math.round(r / 5 * 100) + '"></i></span>'; }
  function logoTile(f, cls) {
    return '<span class="cp-lg ' + (cls || '') + (f.logo ? '' : ' cp-lgm') + '">' + (f.logo
      ? '<img class="cp-lgi" src="' + esc(f.logo) + '" alt="" loading="lazy" decoding="async" data-mono="' + esc(initials(f.name)) + '">'
      : '<b class="cp-mono" aria-hidden="true">' + esc(initials(f.name)) + '</b>') + '</span>';
  }
  function card(f) {
    var ph = prettyPhone(f.phone), tags = (f.tags || []).filter(Boolean).slice(0, 3);
    var rate = rated(f)
      ? '<div class="cp-rate">' + stars(f.rating) + '<b>' + f.rating.toFixed(1) + '</b><span>' + fmt(f.count) + ' Google review' + (f.count === 1 ? '' : 's') + '</span></div>'
      : '<div class="cp-rate"><span>No Google rating on LawDB yet</span></div>';
    return '<article class="cp-card' + (f.featured ? ' cp-feat' : '') + '" data-slug="' + esc(f.slug) + '">'
      + logoTile(f)
      + '<div class="cp-body">' + (f._street ? '<div class="cp-street">' + esc(f._street) + '</div>' : '')
      + '<h3><a class="cp-link" href="/' + esc(f.handle || f.slug) + '">' + esc(f.name) + '</a>' + (f.featured ? '<span class="seo-feat">Featured</span>' : (!rated(f) ? '<span class="cp-new">New</span>' : '')) + '</h3>'
      + rate + (f.address ? '<p class="cp-addr">' + esc(f.address) + '</p>' : '')
      + (tags.length ? '<div class="cp-tags">' + tags.map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('') + '</div>' : '') + '</div>'
      + (ph ? '<a class="cp-call" href="tel:+1' + digits(f.phone).slice(-10) + '">Call ' + esc(ph) + '</a>' : '')
      + '</article>';
  }
  /* widths and delays are set through the style object, not inline attributes, so the markup carries no inline styles */
  function paint(root) {
    [].forEach.call(root.querySelectorAll('[data-w]'), function (e) { e.style.setProperty('--w', e.getAttribute('data-w') + '%'); });
    [].forEach.call(root.querySelectorAll('[data-n]'), function (e) { e.style.setProperty('--n', e.getAttribute('data-n')); });
  }

  function enhance() {
    var wrap = D.querySelector('.wrap'), tableWrap = D.querySelector('.seo-tablewrap'), h2 = tableWrap && tableWrap.previousElementSibling;
    if (!wrap || !tableWrap || !h2) return;
    var base = fromTable();
    if (!base.length) return;
    var city = B.getAttribute('data-city'), prov = B.getAttribute('data-prov'), type = B.getAttribute('data-type');
    var firms = base, zones = [], st = { q: '', sort: 'rec', hi: false, rev: false, feat: false, zone: '', shown: PAGE, view: 'cards' };

    var tools = D.createElement('div');
    tools.className = 'cp-tools';
    tools.innerHTML = '<label class="cp-search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input type="search" placeholder="Search by firm, street or focus" aria-label="Search these firms" autocomplete="off"></label>'
      + '<select class="cp-select" aria-label="Sort firms"><option value="rec">Recommended</option><option value="rating">Highest rated</option><option value="reviews">Most reviews</option><option value="az">A to Z</option></select>'
      + '<div class="cp-view" role="group" aria-label="View"><button type="button" data-v="cards" aria-pressed="true">Cards</button><button type="button" data-v="table" aria-pressed="false">Table</button></div>'
      + '<div class="cp-pills"><span class="cp-zones" role="group" aria-label="Streets"></span><button type="button" class="cp-pill" data-f="hi" aria-pressed="false">4.5 stars and up</button><button type="button" class="cp-pill" data-f="rev" aria-pressed="false">10+ reviews</button><button type="button" class="cp-pill" data-f="feat" aria-pressed="false" hidden>Featured partners</button></div>';
    var split = D.createElement('div'); split.className = 'cp-split';
    var left = D.createElement('div'); left.className = 'cp-left';
    var count = D.createElement('p'); count.className = 'cp-count'; count.setAttribute('aria-live', 'polite');
    var list = D.createElement('div'); list.className = 'cp-list';
    var more = D.createElement('button'); more.type = 'button'; more.className = 'cp-more'; more.hidden = true;
    left.appendChild(count); left.appendChild(list); left.appendChild(more); split.appendChild(left);
    h2.id = h2.id || 'cp-firms';
    h2.insertAdjacentElement('afterend', tools);
    tools.insertAdjacentElement('afterend', split);
    tableWrap.hidden = true;
    B.classList.add('cp-ready');

    /* the numbers become one sentence and a bar, floating over the bottom edge of the background */
    var floatEl = D.createElement('div'); floatEl.className = 'cp-float';
    var oldStats = D.querySelector('.wrap .seo-stats');
    if (oldStats) oldStats.replaceWith(floatEl); else h2.insertAdjacentElement('beforebegin', floatEl);
    function renderCard() {
      var r = firms.filter(rated), n = firms.length, hi = r.filter(function (f) { return f.rating >= 4.5; }).length;
      var avg = r.length ? (r.reduce(function (a, f) { return a + f.rating; }, 0) / r.length).toFixed(1) : '0.0', rev = firms.reduce(function (a, f) { return a + (f.count || 0); }, 0);
      var head = hi ? '<em>' + hi + ' of ' + n + '</em> firms are rated 4.5 stars or higher.' : r.length ? '<em>' + n + ' firms</em>, rated ' + avg + ' on average.' : '<em>' + n + ' firms</em> listed so far.';
      var sub = r.length ? 'Average ' + avg + ' stars across ' + fmt(rev) + ' Google review' + (rev === 1 ? '' : 's') + '.' : 'None has a Google rating on LawDB yet.';
      var seg = [['4.5 and up', hi, 's1'], ['4.0 to 4.4', r.filter(function (f) { return f.rating >= 4 && f.rating < 4.5; }).length, 's2'], ['Below 4.0', r.filter(function (f) { return f.rating < 4; }).length, 's3'], ['No rating yet', n - r.length, 's4']].filter(function (x) { return x[1] > 0; });
      floatEl.innerHTML = '<div><h3>' + head + '</h3><p>' + sub + '</p></div><div><div class="cp-seg" role="img" aria-label="' + seg.map(function (x) { return x[1] + ' ' + x[0]; }).join(', ') + '">'
        + seg.map(function (x) { return '<i class="' + x[2] + '" data-n="' + x[1] + '"></i>'; }).join('') + '</div><div class="cp-leg">'
        + seg.map(function (x) { return '<span class="' + x[2] + '"><b>' + x[1] + '</b>' + x[0] + '</span>'; }).join('') + '</div></div>';
      paint(floatEl);
      var bar = floatEl.querySelector('.cp-seg');
      if (RM) bar.classList.add('on'); else setTimeout(function () { bar.classList.add('on'); }, 250);
    }
    var q = tools.querySelector('input'), sel = tools.querySelector('select');
    var pillFeat = tools.querySelector('[data-f="feat"]'), zoneBox = tools.querySelector('.cp-zones');

    function view() {
      var out = firms.filter(function (f) {
        if (st.zone && f._zone !== st.zone) return false;
        if (st.hi && !(f.rating >= 4.5)) return false;
        if (st.rev && !(f.count >= 10)) return false;
        if (st.feat && !f.featured) return false;
        if (st.q) { var hay = (f.name + ' ' + (f.address || '') + ' ' + (f.tags || []).join(' ')).toLowerCase(); if (hay.indexOf(st.q) < 0) return false; }
        return true;
      });
      if (st.sort === 'rating') out.sort(function (a, b) { return feat(a, b) || (rated(b) - rated(a)) || b.rating - a.rating || b.count - a.count; });
      else if (st.sort === 'reviews') out.sort(function (a, b) { return feat(a, b) || b.count - a.count || b.rating - a.rating; });
      else if (st.sort === 'az') out.sort(function (a, b) { return feat(a, b) || a.name.localeCompare(b.name); });
      else out.sort(rank);
      return out;
    }
    var drawnFrom = 0;
    function draw(append) {
      var v = view(), n = v.length <= 24 ? v.length : Math.min(st.shown, v.length); /* a short list is shown whole: no firm hides behind a button */
      if (!append) { list.innerHTML = ''; drawnFrom = 0; }
      var html = '';
      for (var i = drawnFrom; i < n; i++) html += card(v[i]);
      if (html) {
        var tmp = D.createElement('div'); tmp.innerHTML = html;
        [].slice.call(tmp.children).forEach(function (c, k) { paint(c); c.style.setProperty('--cpd', (Math.min(k, 8) * 0.045) + 's'); list.appendChild(c); });
      }
      drawnFrom = n;
      if (!v.length) list.innerHTML = '<div class="cp-empty">No firms match that search. <br><button type="button" class="cp-pill" data-clear>Clear filters</button></div>';
      count.innerHTML = 'Showing <b>' + n + '</b> of <b>' + v.length + '</b> ' + (v.length === firms.length ? 'firms' : 'matching firms') + (v.length !== firms.length ? ' (out of ' + firms.length + ')' : '');
      more.hidden = n >= v.length;
      if (!more.hidden) more.textContent = 'Show ' + Math.min(PAGE, v.length - n) + ' more firm' + (Math.min(PAGE, v.length - n) === 1 ? '' : 's');
    }

    /* the streets that have two or more of the page's firms, as buttons that narrow the list */
    function buildStreets() {
      zones = zonesFor(firms);
      var multi = zones.some(function (z) { return z.key !== 'other'; });
      zoneBox.innerHTML = multi ? '<button type="button" class="cp-pill cp-z" data-z="" aria-pressed="' + (st.zone === '') + '">All <span>' + firms.length + '</span></button>' + zones.map(function (z) {
        return '<button type="button" class="cp-pill cp-z" data-z="' + esc(z.key) + '" aria-pressed="' + (st.zone === z.key) + '">' + esc(z.label) + ' <span>' + z.items.length + '</span></button>';
      }).join('') : '';
      if (st.zone && !zones.some(function (z) { return z.key === st.zone; })) st.zone = '';
      pillFeat.hidden = !firms.some(function (f) { return f.featured; });
    }
    function setZone(k) {
      st.zone = k; st.shown = PAGE;
      [].forEach.call(zoneBox.querySelectorAll('.cp-z'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-z') === k)); });
      draw(false);
    }

    /* controls */
    var timer;
    q.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(function () { st.q = q.value.trim().toLowerCase(); st.shown = PAGE; draw(false); }, 120); });
    sel.addEventListener('change', function () { st.sort = sel.value; st.shown = PAGE; draw(false); });
    tools.addEventListener('click', function (e) {
      var z = e.target.closest('.cp-z'), p = e.target.closest('.cp-pill[data-f]'), v = e.target.closest('.cp-view button');
      if (z) setZone(z.getAttribute('data-z') === st.zone ? '' : z.getAttribute('data-z'));
      if (p) { var k = p.getAttribute('data-f'); st[k] = !st[k]; p.setAttribute('aria-pressed', String(st[k])); st.shown = PAGE; draw(false); }
      if (v) {
        st.view = v.getAttribute('data-v');
        [].forEach.call(tools.querySelectorAll('.cp-view button'), function (b) { b.setAttribute('aria-pressed', String(b === v)); });
        var t = st.view === 'table'; tableWrap.hidden = !t; split.hidden = t;
        if (!t) draw(false);
      }
    });
    list.addEventListener('click', function (e) {
      if (e.target.closest('[data-clear]')) {
        st.q = ''; st.hi = st.rev = st.feat = false; st.zone = ''; q.value = ''; st.shown = PAGE;
        [].forEach.call(tools.querySelectorAll('.cp-pill[data-f]'), function (b) { b.setAttribute('aria-pressed', 'false'); });
        [].forEach.call(zoneBox.querySelectorAll('.cp-z'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-z') === '')); });
        draw(false);
      }
    });
    /* a logo that fails to load turns into the firm's initials */
    list.addEventListener('error', function (e) {
      var im = e.target; if (!im || im.tagName !== 'IMG') return;
      var b = D.createElement('b'); b.className = 'cp-mono'; b.textContent = im.getAttribute('data-mono') || ''; if (im.parentNode) im.parentNode.classList.add('cp-lgm'); im.replaceWith(b);
    }, true);
    more.addEventListener('click', function () { st.shown += PAGE; draw(true); });

    buildStreets(); draw(false); renderCard();

    /* the live list: same city, same case type */
    if (!window.fetch || !prov || !city || !type) return;
    fetch('/api/firms?province=' + encodeURIComponent(prov) + '&city=' + encodeURIComponent(city) + '&limit=500', { headers: { accept: 'application/json' } })
      .then(function (r) { if (!r.ok) throw new Error('bad'); return r.json(); })
      .then(function (all) {
        if (!Array.isArray(all)) return;
        var live = all.filter(function (f) { return (f.caseTypes || []).indexOf(type) >= 0 && f.slug && f.name; }).map(function (f) {
          return { slug: f.slug, name: f.name, featured: !!f.featured, rating: Number(f.rating) || 0, count: Number(f.count) || 0, address: f.address || '', phone: f.phone || '', tags: f.tags || [],
            logo: f.type === 'logo' && /^(?:images\/logos\/[\w.-]+|img\/[\w-]+)$/.test(f.src || '') ? '/' + f.src : '' };
        }).sort(rank);
        if (!live.length) return;
        var baked = base.slice().sort(rank);
        /* same firms and numbers as the page: keep the order and add what only the live list has (logos, focus areas) */
        if (same(baked, live)) {
          var by = {}; live.forEach(function (f) { by[f.slug] = f; });
          firms.forEach(function (f) { var l = by[f.slug]; f.tags = l.tags; f.logo = l.logo; });
        } else { firms = live; }
        buildStreets(); draw(false); renderCard();
      })
      .catch(function () { /* the baked list stays */ });
  }

  /* ---------- the top of every location page (#place, scripts/lib/place-block.mjs): a small map, firms to swipe, the news of the area's firms, firm rows (src/routes/place.js) ----------
     If the request fails the page is as it was: its title, its count, the link to the map and its own list. */
  function ago(iso, now) {
    var t = Date.parse(iso), m = Math.round((now - t) / 60000), one = function (n, w) { return n + ' ' + w + (n === 1 ? '' : 's') + ' ago'; };
    if (!(t > 0)) return '';
    if (m < 60) return m < 2 ? 'Just now' : one(m, 'minute');
    if (m < 1440) return one(Math.round(m / 60), 'hour');
    if (m < 20160) return one(Math.round(m / 1440), 'day');
    if (m < 86400) return one(Math.round(m / 10080), 'week');
    return new Date(t).toLocaleDateString('en-CA', { month: 'long', day: 'numeric', year: 'numeric' });
  }
  var PIN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s6-5.6 6-11a6 6 0 1 0-12 0c0 5.4 6 11 6 11z"/><circle cx="12" cy="10" r="2.2"/></svg>';
  var tile = function (f, cls) { return '<span class="pl-logo ' + cls + (f.logo ? '' : ' mono') + '">' + (f.logo ? '<img src="' + esc(f.logo) + '" alt="" loading="lazy" decoding="async" data-mono="' + esc(initials(f.name || f.firm)) + '">' : '<b>' + esc(initials(f.name || f.firm)) + '</b>') + '</span>'; };
  var stars = function (r) { return '<span class="pl-stars" aria-hidden="true">' + new Array(Math.max(1, Math.round(r)) + 1).join('★') + '</span>'; };
  var rate = function (f) { return f.rating > 0 ? '<p class="pl-rate"><b>' + f.rating.toFixed(1) + '</b> ' + stars(f.rating) + ' ' + fmt(f.count) + ' Google review' + (f.count === 1 ? '' : 's') + (f.featured ? '<span class="pl-feat">Featured</span>' : '') + '</p>' : f.featured ? '<p class="pl-rate"><span class="pl-feat">Featured</span></p>' : ''; };
  var follow = function (f) { return '<button type="button" class="lw-fbtn pl-follow" data-follow="' + esc(f.slug) + '" aria-label="Follow ' + esc(f.name) + '">+ Follow</button>'; };
  function cardHtml(f) {
    return '<li class="pl-card"><a class="pl-cover' + (f.cover ? '' : ' plain') + '" href="' + esc(f.href) + '" tabindex="-1" aria-hidden="true">' + (f.cover ? '<img src="' + esc(f.cover) + '" alt="" loading="lazy" decoding="async">' : '') + '</a>' + tile(f, 'big') +
      '<h3><a href="' + esc(f.href) + '">' + esc(f.name) + '</a></h3><p class="pl-tag">' + esc([f.tag, f.city].filter(Boolean).join(' · ')) + '</p>' + rate(f) + '</li>';
  }
  function rowHtml(f, prov) {
    return '<li class="pl-row"><div class="pl-rtop">' + tile(f, 'mid') + '<div class="pl-who">' + (f.host ? '<span class="pl-site">' + esc(f.host) + '</span>' : '') + '<h3><a href="' + esc(f.href) + '">' + esc(f.name) + '</a></h3>' + (f.handle ? '<span class="pl-at">@' + esc(f.handle) + '</span>' : '') + '</div>' + follow(f) + '</div>' +
      rate(f) + (f.text ? '<p class="pl-text">' + esc(f.text) + '</p>' : f.tag ? '<p class="pl-text">' + esc(f.tag) + '</p>' : '') + '<p class="pl-place">' + PIN + esc(f.city + ', ' + prov) + '</p></li>';
  }
  function newsHtml(n) {
    return '<li class="pl-story"><p class="pl-from">' + tile(n, 'tiny') + '<a href="' + esc(n.firmHref) + '">' + esc(n.firm) + '</a> <span>- ' + esc(n.place) + '</span></p>' +
      '<a class="pl-head" href="' + esc(n.href) + '"><span>' + esc(n.title) + '</span><img src="' + esc(n.image) + '" alt="" width="72" height="72" loading="lazy" decoding="async" referrerpolicy="no-referrer"></a>' +
      '<time datetime="' + esc(n.at) + '">' + esc(ago(n.at, Date.now())) + '</time></li>';
  }
  /* a picture that does not load: a logo turns into the firm's initials, a cover or a story's picture just goes */
  function mend(e) {
    var im = e.target; if (!im || im.tagName !== 'IMG') return;
    var t = im.closest('.pl-logo');
    if (t) { var b = D.createElement('b'); b.textContent = im.getAttribute('data-mono') || ''; t.classList.add('mono'); im.replaceWith(b); } else { var c = im.closest('.pl-cover'); if (c) c.classList.add('plain'); im.remove(); }
  }
  function drawNews(box, news, ask) {
    if (!news || !news.items || !news.items.length) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = '<h2>' + esc(news.lead) + '<b>' + esc(news.where) + '</b></h2><ul>' + news.items.map(newsHtml).join('') + '</ul>';
    var next = news.next, ul = box.querySelector('ul');
    if (next === null) return;
    var btn = D.createElement('button'); btn.type = 'button'; btn.className = 'pl-more'; btn.textContent = 'Show more news'; box.appendChild(btn);
    btn.addEventListener('click', function () {
      btn.disabled = true; btn.textContent = 'Loading…';
      ask('&news=' + next).then(function (d) {
        var first = ul.children.length; ul.insertAdjacentHTML('beforeend', d.news.items.map(newsHtml).join('')); next = d.news.next;
        btn.disabled = false; btn.textContent = 'Show more news'; if (next === null || !d.news.items.length) btn.remove();
        var a = ul.children[first] && ul.children[first].querySelector('.pl-head'); if (a) a.focus({ preventScroll: true });
      }).catch(function () { btn.disabled = false; btn.textContent = 'Try again'; });
    });
  }
  /* the Find page: news from the firms in the list (lawdb-map.js writes which on the box), or from all of Canada before a search */
  function findNews() {
    var box = D.getElementById('findNews'); if (!box) return;
    var now = null, wait;
    var load = function () {
      var q = box.getAttribute('data-q') || ''; if (q === now) return; now = q;
      var ask = function (more) { return fetch('/api/firm-news?' + q + (more || ''), { credentials: 'omit' }).then(function (r) { return r.ok ? r.json() : Promise.reject(); }); };
      ask().then(function (d) { if (q === now) drawNews(box, d.news, ask); }).catch(function () { if (q === now) now = null; });
    };
    box.addEventListener('error', mend, true);
    D.addEventListener('lawdb:firms', function () { clearTimeout(wait); wait = setTimeout(load, 250); });
    /* the results are on their way when the address already holds a search: their firms' news comes instead of Canada's */
    if (box.getAttribute('data-q') || !/[?&](case|city|province|near|firm|region|q)=/.test(location.search)) load();
  }
  function drawCards(box, cards, name) {
    if (!cards.length) { box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = '<h2 class="pl-sr">Law firms in ' + esc(name) + '</h2><ul tabindex="0" aria-label="Law firms in ' + esc(name) + ', swipe for more">' + cards.map(cardHtml).join('') + '</ul><button type="button" class="pl-next" aria-label="More firms"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>';
    var ul = box.querySelector('ul'), nx = box.querySelector('.pl-next');
    nx.addEventListener('click', function () {
      var end = ul.scrollLeft + ul.clientWidth >= ul.scrollWidth - 8;
      ul.scrollTo({ left: end ? 0 : ul.scrollLeft + Math.max(240, ul.clientWidth * 0.8), behavior: RM ? 'auto' : 'smooth' });
    });
  }
  /* the numbers written in the page when it was built follow the live ones, so one page never shows two counts */
  function liveNumbers(n, hub) {
    var c = D.querySelector('.pl-count b'), st = D.querySelectorAll('.seo-stats b'), l = D.querySelector(hub ? '.seo-lede' : '.wrap .seo-text p');
    if (c) c.textContent = c.textContent.replace(/^[\d,]+/, fmt(n.firms)).replace(/firms?$/, n.firms === 1 ? 'firm' : 'firms');
    if (l && l.firstChild && l.firstChild.nodeType === 3 && n.avg) l.firstChild.nodeValue = l.firstChild.nodeValue.replace(/lists [\d,]+/, 'lists ' + fmt(n.firms)).replace(/average Google rating of [\d.]+ across [\d,]+ reviews/, 'average Google rating of ' + n.avg + ' across ' + fmt(n.reviews) + ' reviews').replace(/[\d,]+ of them have/, fmt(n.top) + ' of them have');
    if (hub && st.length === 4 && n.avg) [fmt(n.firms), n.avg, fmt(n.reviews), fmt(n.top)].forEach(function (v, i) { st[i]._t = v; if (st[i]._done || RM) st[i].textContent = v; });
  }
  /* On a phone the whole search map (lawdb-map.js) opens over the page from "Full map", and the phone's Back button or "Back to ..." closes it. On a computer it is part of the page. */
  function fullMap(host, city) {
    var phone = window.matchMedia('(max-width: 899px)'), res = D.getElementById('results'); if (!res) return;
    var bar = D.createElement('button'); bar.type = 'button'; bar.className = 'pl-back'; bar.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>Back to ' + esc(city);
    res.insertBefore(bar, res.firstChild);
    /* the page opened at #map: the browser scrolls to the map and would push the bar off the top */
    res.addEventListener('scroll', function () { if (res.scrollTop && B.classList.contains('pl-full')) res.scrollTop = 0; });
    var sync = function () {
      var on = phone.matches && location.hash === '#map', was = B.classList.contains('pl-full');
      if (on === was) return;
      B.classList.toggle('pl-full', on);
      if (on) { D.dispatchEvent(new CustomEvent('lawdb:fullmap')); bar.focus({ preventScroll: true }); } else { var o = host.querySelector('.pl-open'); if (o) o.focus({ preventScroll: true }); }
    };
    host.addEventListener('click', function (e) { var a = e.target.closest('.pl-open'); if (!a) return; e.preventDefault(); history.pushState({ plMap: 1 }, '', '#map'); sync(); });
    bar.addEventListener('click', function () { if (history.state && history.state.plMap) history.back(); else { history.replaceState(null, '', location.pathname + location.search); sync(); } });
    window.addEventListener('popstate', sync); window.addEventListener('hashchange', sync);
    if (phone.addEventListener) phone.addEventListener('change', sync);
    /* a link to one firm (?firm=) opens on the map, where that firm is shown */
    if (phone.matches && /[?&]firm=/.test(location.search) && location.hash !== '#map') history.replaceState(null, '', location.pathname + location.search + '#map');
    sync();
  }
  function place() {
    var host = D.getElementById('place'), map = D.getElementById('plMap'); if (!host || !map) return;
    var hub = D.querySelector('.seo-city'), app = D.getElementById('results'), prov = map.getAttribute('data-prov'), city = map.getAttribute('data-city') || '', baked = map.getAttribute('data-type') || '';
    var type = baked || (app && (location.search.match(/[?&]case=([a-z]+)/) || [])[1]) || '';
    var keyOf = function (p, c, t) { return 'province=' + p + (c ? '&city=' + encodeURIComponent(c) : '') + (t ? '&type=' + t : ''); }, key = keyOf(prov, city, type);
    var ask = function (more) { return fetch('/api/place?' + key + (more || ''), { credentials: 'omit' }).then(function (r) { return r.ok ? r.json() : Promise.reject(); }); };
    var cards = host.querySelector('.pl-cards'), news = host.querySelector('.pl-news'), rows = host.querySelector('.pl-rows');
    var show = function (d) { host.classList.remove('pl-wait'); drawCards(cards, d.cards, d.name); drawNews(news, d.news, ask); };
    if (type && !baked) map.setAttribute('data-type', type);
    host.addEventListener('error', mend, true);
    if (app) fullMap(host, city || D.querySelector('.pl-count strong').textContent);
    ask().then(function (d) {
      show(d);
      var c = host.querySelector('.pl-count b');
      if (type && !baked && d.what && c) { c.textContent = d.stats.firms + ' ' + d.what + ' law firm' + (d.stats.firms === 1 ? '' : 's'); host.querySelector('.pl-legend').lastChild.nodeValue = d.what.charAt(0).toUpperCase() + d.what.slice(1) + ' firms in ' + d.name; }
      if (type === baked) liveNumbers(d.stats, !!hub);
      if (!rows || !d.rows.length) return;
      /* the page's own list of top firms (plain links, for search engines and for when scripts are off) gives way to the fuller rows, under the news */
      var old = hub && hub.querySelector('.flist'), h = old && old.previousElementSibling; if (h && h.tagName !== 'H3') h = null;
      rows.hidden = false; rows.innerHTML = '<h2>' + (type && !baked && d.what ? esc(d.what.charAt(0).toUpperCase() + d.what.slice(1)) + ' firms in ' + esc(d.name) : h ? esc(h.textContent) : 'Law firms in ' + esc(d.name)) + '</h2><ul>' + d.rows.map(function (f) { return rowHtml(f, d.province); }).join('') + '</ul>';
      if (old) { old.hidden = true; if (h) h.hidden = true; }
    }).catch(function () { host.classList.remove('pl-wait'); });
    /* a new search on the page's full map (another kind of lawyer): the cards and the news follow it (lawdb-map.js) */
    D.addEventListener('lawdb:place', function (e) {
      var p = e.detail || {}, k = keyOf(p.province, p.city, p.type);
      if (!p.province || k.toLowerCase() === key.toLowerCase()) return;
      key = k; ask().then(function (d) { if (key === k) show(d); }).catch(function () {});
    });
    whenSeen([map], function () { var s = D.createElement('script'); s.src = '/place-map.js?v=1'; s.async = true; B.appendChild(s); }, { rootMargin: '200px 0px' });
  }

  function init() {
    place(); findNews();
    if (B.getAttribute('data-type') && B.getAttribute('data-city')) {
      enhance();
      reveal('.wrap > .seo-h, .wrap > .seo-text, .wrap > .seo-ul, .wrap > .seo-ol, .wrap > .seo-faq, .wrap > .seo-chips, .wrap > .cta-box, .wrap > .seo-note');
    } else if (D.querySelector('.seo-city')) {
      statCountUps();
      reveal('.seo-city .seo-wrap > h3, .seo-city .seo-wrap > .seo-chips, .seo-city .seo-wrap > .seo-cta, .seo-city .flist, .seo-city .seo-all, .seo-city .seo-faq, .seo-city .seo-ul, .seo-city .seo-ol');
      /* a province hub's long list of city and practice-area pages starts folded to a dozen links; every link stays in the page for search engines */
      Array.prototype.forEach.call(D.querySelectorAll('.seo-prov .seo-wrap > h3'), function (h) {
        var list = h.nextElementSibling;
        if (!/City and practice-area pages/i.test(h.textContent) || !list || !list.classList.contains('seo-chips') || list.children.length < 20) return;
        var total = list.children.length, btn = D.createElement('button');
        list.classList.add('seo-fold'); btn.type = 'button'; btn.className = 'seo-foldbtn'; btn.setAttribute('aria-expanded', 'false'); btn.textContent = 'Show all ' + total + ' pages';
        btn.addEventListener('click', function () {
          var open = list.classList.toggle('open'); btn.setAttribute('aria-expanded', open ? 'true' : 'false'); btn.textContent = open ? 'Show fewer' : 'Show all ' + total + ' pages';
        });
        list.insertAdjacentElement('afterend', btn);
      });
      /* a logo on a province hub's firm rows that fails to load turns into the firm's initials */
      D.addEventListener('error', function (e) {
        var im = e.target; if (!im || im.tagName !== 'IMG' || !im.closest || !im.closest('.rlogo')) return;
        var b = D.createElement('b'); b.textContent = im.getAttribute('data-mono') || ''; im.parentNode.classList.add('rmono'); im.replaceWith(b);
      }, true);
    }
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', init); else init();
})();
