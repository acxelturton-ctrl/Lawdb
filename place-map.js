/* The small map on a location page: a province, a city (on phones) or a city's practice page (24 December 2026; the owner: "our location pages should have our map like MSPdatabase does").
   city-pages.js loads this file when #plMap is about to be seen. It loads MapLibre (the same version as the Find page), draws every firm of the place as a pin, and groups them
   into gold bubbles with a number: tapping a bubble zooms in, tapping a pin shows the firm. One finger scrolls the page, two move the map (cooperativeGestures), so the map never
   traps a thumb. If anything fails, the "Full map" link in the box stays in its middle. Pins: GET /api/place-pins?province=ON&city=...&type=... -> [[lng, lat, name, page, rating, reviews, featured, city]]. */
(function () {
  'use strict';
  var D = document, box = D.getElementById('plMap'), prov = box && box.getAttribute('data-prov'), V = 'https://cdnjs.cloudflare.com/ajax/libs/maplibre-gl/5.12.0/maplibre-gl.min.';
  if (!box || !prov || box.getAttribute('data-on')) return;
  box.setAttribute('data-on', '1');
  function script(src) { return new Promise(function (ok, no) { var s = D.createElement('script'); s.src = src; s.async = true; s.onload = ok; s.onerror = no; D.body.appendChild(s); }); }
  var css = D.createElement('link'); css.rel = 'stylesheet'; css.href = V + 'css'; D.head.appendChild(css);
  var lib = window.maplibregl ? Promise.resolve() : script(V + 'js'), sty = window.LawdbMapStyle ? Promise.resolve() : script('/map-style.js');
  var arg = function (k) { var v = box.getAttribute('data-' + k); return v ? '&' + k + '=' + encodeURIComponent(v) : ''; };
  var pins = fetch('/api/place-pins?province=' + encodeURIComponent(prov) + arg('city') + arg('type'), { credentials: 'omit' }).then(function (r) { return r.ok ? r.json() : Promise.reject(); });

  /* where most firms are: the outer 1% at each side are left out, so one far-off office does not zoom the whole province out */
  function edges(list, i) { var a = list.map(function (p) { return p[i]; }).sort(function (x, y) { return x - y; }), k = Math.floor(a.length * 0.01); return [a[k], a[a.length - 1 - k]]; }
  /* a gold circle with a white dot, the same pin as on the city maps (drawn at twice its size for sharp screens) */
  function pin(size, edge) {
    var c = D.createElement('canvas'), n = size * 2; c.width = c.height = n;
    var x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, n); g.addColorStop(0, '#f8e3a0'); g.addColorStop(0.5, '#f2cf68'); g.addColorStop(1, '#e8b93f');
    x.beginPath(); x.arc(n / 2, n / 2, n / 2 - 3, 0, 6.3); x.fillStyle = g; x.fill(); x.lineWidth = 3; x.strokeStyle = edge; x.stroke();
    x.beginPath(); x.arc(n / 2, n / 2, n / 6, 0, 6.3); x.fillStyle = '#ffffff'; x.fill();
    return { width: n, height: n, data: x.getImageData(0, 0, n, n).data };
  }

  Promise.all([lib, sty, pins]).then(function (r) { return Promise.all([r[2], window.LawdbMapStyle.load('bright')]); }).then(function (r) {
    var list = r[0], L = window.maplibregl; if (!list.length) return;
    var el = D.createElement('div'); el.className = 'pl-mapin'; box.insertBefore(el, box.firstChild);
    var x = edges(list, 0), y = edges(list, 1);
    var map = new L.Map({ container: el, style: r[1], bounds: [[x[0], y[0]], [x[1], y[1]]], fitBoundsOptions: { padding: 36, maxZoom: 13 }, cooperativeGestures: true, dragRotate: false, pitchWithRotate: false, attributionControl: false,
      locale: { 'CooperativeGesturesHandler.MobileHelpText': 'Use two fingers to move the map' } });
    map.touchZoomRotate.disableRotation();
    map.addControl(new L.NavigationControl({ showCompass: false }), 'bottom-right');
    map.addControl(new L.AttributionControl({ compact: true }), 'bottom-left');
    var fold = function () { var c = el.querySelector('.maplibregl-ctrl-attrib'); if (c) { c.removeAttribute('open'); c.classList.remove('maplibregl-compact-show'); } };
    map.on('load', function () {
      fold(); map.once('idle', fold);
      map.addSource('f', { type: 'geojson', cluster: true, clusterRadius: 46, clusterMaxZoom: 13, data: { type: 'FeatureCollection', features: list.map(function (p) { return { type: 'Feature', geometry: { type: 'Point', coordinates: [p[0], p[1]] }, properties: { n: p[2], h: p[3], r: p[4], c: p[5], f: p[6], t: p[7] } }; }) } });
      map.addImage('pl-pin', pin(26, '#ffffff'), { pixelRatio: 2 }); map.addImage('pl-pin-f', pin(32, '#c9a050'), { pixelRatio: 2 });
      var has = ['has', 'point_count'], font; (map.getStyle().layers || []).some(function (l) { font = l.layout && Array.isArray(l.layout['text-font']) && typeof l.layout['text-font'][0] === 'string' && /bold/i.test(l.layout['text-font'][0]) ? l.layout['text-font'] : font; return !!font; });
      map.addLayer({ id: 'halo', type: 'circle', source: 'f', filter: has, paint: { 'circle-color': '#e6d4a4', 'circle-opacity': 0.55, 'circle-radius': ['step', ['get', 'point_count'], 24, 15, 29, 60, 36] } });
      map.addLayer({ id: 'bubble', type: 'circle', source: 'f', filter: has, paint: { 'circle-color': '#f2cf68', 'circle-radius': ['step', ['get', 'point_count'], 17, 15, 21, 60, 27], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2.5 } });
      var lay = { 'text-field': ['get', 'point_count_abbreviated'], 'text-size': 13.5, 'text-allow-overlap': true }; if (font) lay['text-font'] = font;
      map.addLayer({ id: 'count', type: 'symbol', source: 'f', filter: has, layout: lay, paint: { 'text-color': '#2a2a2a' } });
      map.addLayer({ id: 'pin', type: 'symbol', source: 'f', filter: ['!', has], layout: { 'icon-image': ['case', ['==', ['get', 'f'], 1], 'pl-pin-f', 'pl-pin'], 'icon-allow-overlap': true, 'symbol-sort-key': ['get', 'f'] } });
      map.on('click', 'bubble', function (e) {
        var f = e.features[0], at = f.geometry.coordinates;
        Promise.resolve(map.getSource('f').getClusterExpansionZoom(f.properties.cluster_id)).then(function (z) { map.easeTo({ center: at, zoom: Math.min(z + 0.4, 16) }); }).catch(function () {});
      });
      map.on('click', 'pin', function (e) {
        var p = e.features[0].properties, c = D.createElement('div'), a = D.createElement('a'), s = D.createElement('p');
        c.className = 'pl-pop'; a.href = p.h; a.textContent = p.n; s.textContent = (p.r > 0 ? '★ ' + Number(p.r).toFixed(1) + ' (' + Number(p.c).toLocaleString('en-CA') + ') · ' : '') + p.t; c.appendChild(a); c.appendChild(s);
        new L.Popup({ offset: 16, maxWidth: '240px' }).setLngLat(e.features[0].geometry.coordinates).setDOMContent(c).addTo(map);
      });
      ['bubble', 'pin'].forEach(function (id) { map.on('mouseenter', id, function () { map.getCanvas().style.cursor = 'pointer'; }); map.on('mouseleave', id, function () { map.getCanvas().style.cursor = ''; }); });
      box.setAttribute('data-ready', '1');
    });
  }).catch(function () { box.removeAttribute('data-on'); });
})();
