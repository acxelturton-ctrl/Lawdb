/* The map on a firm's profile (the Location card): the firm's pin (a gold teardrop with the white database mark if the firm is Featured, a gold circle with a white dot if not) with its rating just under it and its name above it, a few of the nearest firms as smaller pins, and a card along
   the bottom (picture, name, rating and kind of firm, "Open · Closes 5 PM"), like the maps in a chat answer. It is a still picture: it does not pan or zoom, so a thumb
   scrolling the page never moves it. One tap anywhere on it (the card, a pin, the corner button or the map) opens the firm's city page with that firm selected and zoomed
   to (lawdb.ca/ontario/toronto/?firm=<slug>, which the city page already understands). A city with no page of its own sends the tap to the Find page (/find-lawyers?firm=<slug>), which opens the map on the firm.
   - The page (src/render/firm-page.js) writes the markup and a JSON block #pfMapData: { tz, hours: { 1..7: [[from, to] in minutes after midnight] }, pins: [{ s slug, n name,
     r rating (0 = none), lat, lng, h the city page's address or '', f: 1 for a Featured firm, sel: 1 for this firm }] }.
   - The links in the page are the plain city page address; "?firm=" is added in the moment before a tap (pointer down, hover, focus), so a search engine never sees a
     thousand addresses with a question mark.
   - Tested without a browser: scripts/test-profile-map.mjs (openLabel takes the time as an argument). */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined' && root === window) api.start(window);
})(typeof window !== 'undefined' ? window : globalThis, function () {
  var DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  var WD = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

  // 540 -> "9 AM", 1020 -> "5 PM", 570 -> "9:30 AM"
  function t12(m) {
    var h = Math.floor(m / 60) % 24, mm = m % 60, ap = h >= 12 ? 'PM' : 'AM', x = h % 12 || 12;
    return x + (mm ? ':' + (mm < 10 ? '0' : '') + mm : '') + ' ' + ap;
  }

  // The day (1 = Monday ... 7 = Sunday) and the minutes after midnight in the firm's own time zone.
  function localNow(tz, date) {
    var parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', hour: 'numeric', minute: 'numeric', hour12: false }).formatToParts(date);
    var get = function (t) { for (var i = 0; i < parts.length; i++) if (parts[i].type === t) return parts[i].value; return ''; };
    return { day: WD[get('weekday')] || 1, min: (Number(get('hour')) % 24) * 60 + Number(get('minute')) };
  }

  // { open: true, text: 'Closes 5 PM' } or { open: false, text: 'Opens tomorrow 9 AM' }, or null when the firm gave no hours.
  function openLabel(hours, tz, date) {
    if (!hours || !Object.keys(hours).length) return null;
    var now;
    try { now = localNow(tz, date); } catch (e) { return null; }
    var today = hours[now.day] || [], i;
    for (i = 0; i < today.length; i++) if (now.min >= today[i][0] && now.min < today[i][1]) return { open: true, text: 'Closes ' + t12(today[i][1]) };
    for (i = 0; i < today.length; i++) if (now.min < today[i][0]) return { open: false, text: 'Opens ' + t12(today[i][0]) };
    for (var k = 1; k <= 7; k++) {
      var d = ((now.day - 1 + k) % 7) + 1;
      if (hours[d] && hours[d].length) return { open: false, text: 'Opens ' + (k === 1 ? 'tomorrow' : DAYS[d]) + ' ' + t12(hours[d][0][0]) };
    }
    return null;
  }

  // The pins, drawn with DOM calls (nothing is put in as HTML), in the same bright gold as the map on the city pages and the Find page: a Featured firm is a gold teardrop with the
  // white LawDB database mark; every other firm is a gold circle with a white dot. Their edges are in site.css (.pf-pin-body, .pf-pin-dot); the gold is the gradient below.
  var pinN = 0;
  function pinSvg(doc, featured) {
    var NS = 'http://www.w3.org/2000/svg', svg = doc.createElementNS(NS, 'svg'), defs = doc.createElementNS(NS, 'defs'), g = doc.createElementNS(NS, 'linearGradient'), id = 'pfg' + (pinN++);
    var el = function (name, attrs, cls) { var n = doc.createElementNS(NS, name); for (var k in attrs) n.setAttribute(k, attrs[k]); if (cls) n.setAttribute('class', cls); return n; };
    svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
    g.setAttribute('id', id); g.setAttribute('x1', '0'); g.setAttribute('y1', '0'); g.setAttribute('x2', '0'); g.setAttribute('y2', '1');
    [['0', '#f8e3a0'], ['0.5', '#f2cf68'], ['1', '#e8b93f']].forEach(function (s) { var st = el('stop', { offset: s[0], 'stop-color': s[1] }); g.appendChild(st); });
    defs.appendChild(g); svg.appendChild(defs);
    if (featured) {
      svg.setAttribute('viewBox', '0 0 30 40');
      svg.appendChild(el('path', { d: 'M15 1C7.3 1 1 7.2 1 14.9c0 10.4 14 24.1 14 24.1s14-13.7 14-24.1C29 7.2 22.7 1 15 1z', fill: 'url(#' + id + ')' }, 'pf-pin-body'));
      // the database mark: a white stack of three discs, the two gold rings between them
      svg.appendChild(el('path', { d: 'M8.8 11.1v7.8a6.2 2.5 0 0 0 12.4 0v-7.8z', fill: '#fff' }, 'pf-pin-dot'));
      svg.appendChild(el('ellipse', { cx: '15', cy: '11.1', rx: '6.2', ry: '2.5', fill: '#fff' }, 'pf-pin-dot'));
      svg.appendChild(el('path', { d: 'M9.3 13.9a5.7 2.4 0 0 0 11.4 0M9.3 16.6a5.7 2.4 0 0 0 11.4 0', fill: 'none', stroke: '#eec45a', 'stroke-width': '1' }));
    } else {
      svg.setAttribute('viewBox', '0 0 30 30');
      svg.appendChild(el('circle', { cx: '15', cy: '15', r: '13', fill: 'url(#' + id + ')' }, 'pf-pin-body'));
      svg.appendChild(el('circle', { cx: '15', cy: '15', r: '5.2' }, 'pf-pin-dot'));
    }
    return svg;
  }

  // A link to the city page, with the firm to select added just before it is used.
  function withFirm(hub, slug) { return hub + '?firm=' + encodeURIComponent(slug); }

  function start(win) {
    var doc = win.document, wrap = doc.getElementById('pfMap'), el = doc.getElementById('firmMap'), dn = doc.getElementById('pfMapData');
    if (!wrap || !el || !dn) return;
    var D;
    try { D = JSON.parse(dn.textContent); } catch (e) { return; }
    if (!D || !D.pins || !D.pins.length) return;
    if (D.offices) { startOffices(win, D); return; }
    var me = D.pins[0];

    function arm(a) {
      var h = a.getAttribute('data-hub'), s = a.getAttribute('data-slug');
      if (h && s) a.setAttribute('href', withFirm(h, s));
    }
    ['pointerdown', 'mouseover', 'focusin', 'touchstart'].forEach(function (t) {
      wrap.addEventListener(t, function (e) { var a = e.target && e.target.closest && e.target.closest('a[data-hub]'); if (a) arm(a); }, true);
    });
    // a tap on the map itself (not on a link or on the map credit) goes where the card goes
    wrap.addEventListener('click', function (e) {
      if (!me.h || (e.target && e.target.closest && e.target.closest('a, .maplibregl-ctrl'))) return;
      win.location.href = withFirm(me.h, me.s);
    });

    var st = doc.getElementById('pfMapSt');
    if (st) {
      var label = openLabel(D.hours, D.tz || 'America/Toronto', new Date());
      if (label) {
        st.querySelector('b').textContent = label.open ? 'Open' : 'Closed';
        st.querySelector('b').className = label.open ? 'open' : '';
        st.querySelector('i').textContent = ' · ' + label.text;
        st.hidden = false;
      }
    }

    win.addEventListener('load', function () {
      if (!win.maplibregl) return;
      var styled = win.LawdbMapStyle ? win.LawdbMapStyle.load('bright') : Promise.resolve('https://tiles.openfreemap.org/styles/bright');
      styled.then(function (style) {
        var map = new win.maplibregl.Map({ container: el, style: style, center: [me.lng, me.lat], zoom: 14, interactive: false, attributionControl: false, dragRotate: false });
        map.addControl(new win.maplibregl.AttributionControl({ compact: true }), 'top-left');
        // the credit starts as just its "i" button (it opens by itself on a still map)
        var fold = function () { var c = el.querySelector('.maplibregl-ctrl-attrib'); if (c) { c.removeAttribute('open'); c.classList.remove('maplibregl-compact-show'); } };
        map.once('load', fold); map.once('idle', fold);
        var bounds = new win.maplibregl.LngLatBounds();
        D.pins.forEach(function (p) {
          var a = doc.createElement(p.h ? 'a' : 'span');
          a.className = 'pf-pin' + (p.f ? ' is-feat' : ' is-dot') + (p.sel ? ' is-sel' : '');
          if (p.h) { a.setAttribute('href', p.h); a.setAttribute('data-hub', p.h); a.setAttribute('data-slug', p.s); }
          a.setAttribute('aria-label', p.n + (p.r ? ', rated ' + p.r.toFixed(1) : ''));
          // a Featured firm is a gold teardrop whose tip is the firm's position; any other firm a gold circle centred on it. The rating hangs just underneath and, for this firm, its name sits above
          a.appendChild(pinSvg(doc, !!p.f));
          var pill = doc.createElement('b'), star = doc.createElement('s');
          star.textContent = '\u2605';
          pill.appendChild(star);
          pill.appendChild(doc.createTextNode(' ' + (p.r ? p.r.toFixed(1) : '\u2013')));
          var name = doc.createElement('i');
          name.textContent = p.n;
          a.appendChild(pill);
          a.appendChild(name);
          new win.maplibregl.Marker({ element: a, anchor: p.f ? 'bottom' : 'center' }).setLngLat([p.lng, p.lat]).addTo(map);
          bounds.extend([p.lng, p.lat]);
        });
        // leave room for the button along the top and the card along the bottom
        if (D.pins.length > 1) map.fitBounds(bounds, { padding: { top: 84, left: 48, right: 48, bottom: 124 }, maxZoom: 15, duration: 0 });
        else map.jumpTo({ center: [me.lng, me.lat], zoom: 14, padding: { top: 40, bottom: 96 } });
      });
    });
  }

  function km(a, b) {
    var r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2), y = Math.sin((b.lng - a.lng) * r / 2);
    return 12742 * Math.asin(Math.sqrt(x * x + Math.cos(a.lat * r) * Math.cos(b.lat * r) * y * y));
  }

  // The office nearest to the visitor, from the position they already shared on LawDB this visit ({ lat, lng, t }, kept in the browser by locate.js). Nothing is asked here.
  // null when there is none, or when even the nearest office is more than 300 km away (then "nearest to you" helps nobody).
  function nearestOffice(pins, me) {
    if (!me || typeof me.lat !== 'number' || typeof me.lng !== 'number' || pins.length < 2) return null;
    var best = null, bd = Infinity;
    pins.forEach(function (p) { var d = km(me, p); if (d < bd) { bd = d; best = p; } });
    return bd <= 300 ? best : null;
  }

  // A firm with several offices: every office is a pin with its city under it, and the rows under the map (li[data-office]) and the pins move the map to one office. "All offices" goes back.
  function startOffices(win, D) {
    var doc = win.document, box = doc.getElementById('pfOffices'), el = doc.getElementById('firmMap'), all = doc.getElementById('ofAll');
    if (!box) return;
    var map = null, on = -1, marks = {}, bounds = null;
    var row = function (i) { return box.querySelector('li[data-office="' + i + '"]'); };
    var pinOf = function (i) { return D.pins.filter(function (p) { return p.i === i; })[0]; };

    try {
      var me = JSON.parse(win.sessionStorage.getItem('lawdb.near') || 'null'), near = nearestOffice(D.pins, me), nr = near && row(near.i);
      if (nr) { var tag = doc.createElement('span'); tag.className = 'of-near'; tag.textContent = 'Nearest to you'; nr.querySelector('.office-name').after(tag); }
    } catch (e) { /* no shared position */ }

    // two cities close together on the screen: only the first keeps its name (the other shows its own when it is picked or the map is closer)
    function labels() {
      var kept = [];
      D.pins.forEach(function (p) {
        var m = marks[p.i]; if (!m) return;
        var q = map.project([p.lng, p.lat]), w = p.n.length * 7 + 20;
        var hit = kept.some(function (k) { return Math.abs(k.x - q.x) < (k.w + w) / 2 && Math.abs(k.y - q.y) < 27; });
        m.classList.toggle('no-label', hit);
        if (!hit) kept.push({ x: q.x, y: q.y, w: w });
      });
    }
    function show() {
      D.pins.forEach(function (p) { var r = row(p.i), sel = p.i === on; if (marks[p.i]) marks[p.i].classList.toggle('is-sel', sel); if (r) { r.classList.toggle('is-on', sel); var b = r.querySelector('button.of-pick'); if (b) b.setAttribute('aria-pressed', sel ? 'true' : 'false'); } });
      if (all) all.hidden = on < 0;
    }
    function fit(quick) {
      if (!map) return;
      if (D.pins.length > 1) map.fitBounds(bounds, { padding: { top: 40, left: 56, right: 56, bottom: 52 }, maxZoom: 13, duration: quick ? 0 : 700 });
      else map.jumpTo({ center: [D.pins[0].lng, D.pins[0].lat], zoom: 12 });
    }
    function pick(i) {
      var p = pinOf(i); if (!p) return;
      if (i === on) { on = -1; show(); fit(); return; }
      on = i; show();
      if (map) map.flyTo({ center: [p.lng, p.lat], zoom: p.a ? 11 : 14.5, duration: 1100 });
      // a row far down a long list: bring the map back into view
      var r = el.getBoundingClientRect();
      if (r.bottom < 140) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    box.addEventListener('click', function (e) {
      if (!e.target || !e.target.closest) return;
      if (e.target.closest('#ofAll')) { on = -1; show(); fit(); return; }
      var b = e.target.closest('button.of-pick'), li = b && b.closest('li[data-office]');
      if (li) pick(Number(li.getAttribute('data-office')));
    });

    win.addEventListener('load', function () {
      if (!win.maplibregl) return;
      var styled = win.LawdbMapStyle ? win.LawdbMapStyle.load('bright') : Promise.resolve('https://tiles.openfreemap.org/styles/bright');
      styled.then(function (style) {
        bounds = new win.maplibregl.LngLatBounds();
        D.pins.forEach(function (p) { bounds.extend([p.lng, p.lat]); });
        map = new win.maplibregl.Map({ container: el, style: style, center: bounds.getCenter(), zoom: 3, interactive: false, attributionControl: false, dragRotate: false });
        map.addControl(new win.maplibregl.AttributionControl({ compact: true }), 'top-left');
        var fold = function () { var c = el.querySelector('.maplibregl-ctrl-attrib'); if (c) { c.removeAttribute('open'); c.classList.remove('maplibregl-compact-show'); } };
        map.once('load', fold); map.once('idle', fold);
        D.pins.forEach(function (p) {
          var a = doc.createElement('button'), b = doc.createElement('b');
          a.type = 'button'; a.className = 'pf-pin of-pin' + (p.f ? ' is-feat' : ' is-dot');
          a.setAttribute('aria-label', 'Show the ' + p.n + ' office on the map');
          a.appendChild(pinSvg(doc, !!p.f));
          b.textContent = p.n; a.appendChild(b);
          a.addEventListener('click', function () { pick(p.i); });
          marks[p.i] = a;
          new win.maplibregl.Marker({ element: a, anchor: p.f ? 'bottom' : 'center' }).setLngLat([p.lng, p.lat]).addTo(map);
        });
        fit(true); labels(); show();
        map.on('moveend', labels);
        if (on >= 0) { var i = on; on = -1; pick(i); }
      });
    });
  }

  return { nearestOffice: nearestOffice, openLabel: openLabel, t12: t12, withFirm: withFirm, start: start };
});
