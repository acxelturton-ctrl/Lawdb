/* The map on a firm's profile (the Location card): the firm's pin as a gold teardrop with its rating just under it and its name under that, a few of the nearest firms as smaller pins, and a card along
   the bottom (picture, name, rating and kind of firm, "Open · Closes 5 PM"), like the maps in a chat answer. It is a still picture: it does not pan or zoom, so a thumb
   scrolling the page never moves it. One tap anywhere on it (the card, a pin, the corner button or the map) opens the firm's city page with that firm selected and zoomed
   to (lawdb.ca/ontario/toronto/?firm=<slug>, which the city page already understands). A city with no page of its own sends the tap to the Find page (/find-lawyers?firm=<slug>), which opens the map on the firm.
   - The page (src/render/firm-page.js) writes the markup and a JSON block #pfMapData: { tz, hours: { 1..7: [[from, to] in minutes after midnight] }, pins: [{ s slug, n name,
     r rating (0 = none), lat, lng, h the city page's address or '', sel: 1 for this firm }] }.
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

  // The pin: a teardrop with a white dot, drawn with DOM calls (nothing is put in as HTML); its colours are in site.css (.pf-pin-body, .pf-pin-dot)
  function pinSvg(doc) {
    var NS = 'http://www.w3.org/2000/svg', svg = doc.createElementNS(NS, 'svg'), body = doc.createElementNS(NS, 'path'), dot = doc.createElementNS(NS, 'circle');
    svg.setAttribute('viewBox', '0 0 30 40'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
    body.setAttribute('d', 'M15 1C7.3 1 1 7.2 1 14.9c0 10.4 14 24.1 14 24.1s14-13.7 14-24.1C29 7.2 22.7 1 15 1z'); body.setAttribute('class', 'pf-pin-body');
    dot.setAttribute('cx', '15'); dot.setAttribute('cy', '15'); dot.setAttribute('r', '5.5'); dot.setAttribute('class', 'pf-pin-dot');
    svg.appendChild(body); svg.appendChild(dot);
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
          a.className = 'pf-pin' + (p.sel ? ' is-sel' : '');
          if (p.h) { a.setAttribute('href', p.h); a.setAttribute('data-hub', p.h); a.setAttribute('data-slug', p.s); }
          a.setAttribute('aria-label', p.n + (p.r ? ', rated ' + p.r.toFixed(1) : ''));
          // a gold teardrop whose tip is the firm's position, with its rating hanging just underneath (and, for this firm, its name under that)
          a.appendChild(pinSvg(doc));
          var pill = doc.createElement('b'), star = doc.createElement('s');
          star.textContent = '\u2605';
          pill.appendChild(star);
          pill.appendChild(doc.createTextNode(' ' + (p.r ? p.r.toFixed(1) : '\u2013')));
          var name = doc.createElement('i');
          name.textContent = p.n;
          a.appendChild(pill);
          a.appendChild(name);
          new win.maplibregl.Marker({ element: a, anchor: 'bottom' }).setLngLat([p.lng, p.lat]).addTo(map);
          bounds.extend([p.lng, p.lat]);
        });
        // leave room for the button along the top and the card along the bottom
        if (D.pins.length > 1) map.fitBounds(bounds, { padding: { top: 84, left: 48, right: 48, bottom: 124 }, maxZoom: 15, duration: 0 });
        else map.jumpTo({ center: [me.lng, me.lat], zoom: 14, padding: { top: 40, bottom: 96 } });
      });
    });
  }

  return { openLabel: openLabel, t12: t12, withFirm: withFirm, start: start };
});
