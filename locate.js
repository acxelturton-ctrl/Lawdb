/* LawDB location: remember where a visitor is, when they choose to share it, so the closest lawyers can come first.
   - window.LawdbLocation.get()  -> { lat, lng, t } kept in THIS browser tab for 30 minutes, or null
     .request() -> Promise 'yes' | 'no' | 'fail': the browser's own permission prompt, counted anonymously (call it from a tap: "Lawyers near me" in the search box)
     .ask() -> Promise of the position (no counting)   .state() -> 'granted' | 'denied' | 'prompt' | 'unsupported'
     .km(lat1, lng1, lat2, lng2)   .on(fn) calls fn when a position arrives
   - The position never leaves the browser: it is not sent to LawDB, not stored on our servers and not put in an address. It is rounded to about 100 m and kept in
     sessionStorage ('lawdb.near', the key the Find page already reads); the search box (suggest.js) and the Find page use it to put "near you" first.
   - Nothing is asked and nothing is drawn when a page opens (there used to be a card; the search box is the place to ask now). The one prompt is the visitor's own:
     the "Lawyers near me / Use my location" row at the top of the search box (suggest.js), which calls request(). If the browser already allows location for this site,
     the position is refreshed quietly when a page opens: no prompt, nothing shown.
   - We count, anonymously, how many people said yes, no, or could not be found, or were recognised ('loc' counts in the Traffic tab): never where anyone is.
     ('later' is no longer sent; it stays in the counts for the days the old card was up.)
   Tested without a browser: scripts/test-locate.mjs (createLocator takes everything it touches as arguments). */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined' && root === window) api.start(window);
})(typeof window !== 'undefined' ? window : globalThis, function () {
  var KEY = 'lawdb.near', COUNTED = 'lawdb.locCounted';
  var KEEP_MS = 30 * 60 * 1000;

  var isNum = function (n) { return typeof n === 'number' && isFinite(n); };
  var round3 = function (n) { return Math.round(n * 1000) / 1000; }; // about 100 m: enough to find the closest firm, too coarse to find a door

  // Great-circle distance in km.
  function km(lat1, lng1, lat2, lng2) {
    var r = Math.PI / 180, dLat = (lat2 - lat1) * r, dLng = (lng2 - lng1) * r;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
  }

  // env: { nav, session, now(), emit(position), count(choice) }. Everything it touches comes in here, so it can be tested without a browser.
  function createLocator(env) {
    var listeners = [];
    function kept() {
      try {
        var k = JSON.parse(env.session.getItem(KEY) || 'null');
        if (k && isNum(k.lat) && isNum(k.lng) && isNum(k.t) && env.now() - k.t < KEEP_MS && env.now() >= k.t - 60000) return k;
      } catch (e) { /* storage blocked or a damaged note: nothing is kept */ }
      return null;
    }
    function save(lat, lng) {
      var k = { lat: round3(lat), lng: round3(lng), t: env.now() };
      try { env.session.setItem(KEY, JSON.stringify(k)); } catch (e) { /* storage blocked: it is used once and not kept */ }
      listeners.slice().forEach(function (fn) { try { fn(k); } catch (e) { /* a listener's trouble is its own */ } });
      if (env.emit) env.emit(k);
      return k;
    }
    function state() {
      if (!env.nav || !env.nav.geolocation) return Promise.resolve('unsupported');
      if (!env.nav.permissions || !env.nav.permissions.query) return Promise.resolve('prompt');
      return env.nav.permissions.query({ name: 'geolocation' }).then(function (s) { return s.state; }, function () { return 'prompt'; });
    }
    // The browser's position. This is the only place the browser is asked.
    function ask() {
      return new Promise(function (resolve, reject) {
        if (!env.nav || !env.nav.geolocation) { reject({ code: 0 }); return; }
        env.nav.geolocation.getCurrentPosition(function (p) { resolve(save(p.coords.latitude, p.coords.longitude)); }, function (e) { reject(e || { code: 2 }); }, { timeout: 9000, maximumAge: 600000 });
      });
    }
    // What to do when a page opens: 'have' | 'auto' | 'none'. Only 'auto' does anything (a quiet refresh); a page never asks.
    function onOpen() {
      if (kept()) return Promise.resolve('have');
      return state().then(function (s) { return s === 'granted' ? 'auto' : 'none'; });
    }
    // The visitor tapped "Use my location". Resolves 'yes', 'no' (they refused) or 'fail' (no position this time). The answer is counted.
    function request() {
      return ask().then(function () { env.count && env.count('yes'); return 'yes'; }, function (e) {
        if (e && e.code === 1) { env.count && env.count('no'); return 'no'; }
        env.count && env.count('fail'); return 'fail';
      });
    }
    return { kept: kept, ask: ask, state: state, onOpen: onOpen, request: request, on: function (fn) { listeners.push(fn); }, save: save };
  }

  function start(win) {
    var doc = win.document;
    if (/^\/(admin|account)(\/|$)/.test(win.location.pathname) || win.top !== win.self) return; // not the admin or the member pages, and not inside another page
    var counted = function (v) {
      try { if (win.sessionStorage.getItem(COUNTED + v)) return; win.sessionStorage.setItem(COUNTED + v, '1'); } catch (e) { /* counted every time */ }
      (win.lwq = win.lwq || []).push({ t: 'loc', v: v });
    };
    var session = (function () { try { return win.sessionStorage; } catch (e) { return { getItem: function () { return null; }, setItem: function () {} }; } })();
    var loc = createLocator({
      nav: win.navigator, session: session, now: function () { return Date.now(); }, count: counted,
      emit: function (k) { try { win.dispatchEvent(new win.CustomEvent('lawdb:location', { detail: k })); } catch (e) { /* old browser: the search box reads the note itself */ } }
    });
    win.LawdbLocation = { get: loc.kept, ask: loc.ask, request: loc.request, state: loc.state, on: loc.on, km: km };

    // Only one thing happens on open: if the browser already allows location here, the position is refreshed quietly. No prompt, nothing on screen.
    function run() {
      loc.onOpen().then(function (what) {
        if (what === 'auto') loc.ask().then(function () { counted('auto'); }, function () { /* no position this time: nothing to show */ });
      });
    }
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', function () { setTimeout(run, 600); });
    else setTimeout(run, 600);
  }

  return { createLocator: createLocator, km: km, start: start, KEY: KEY, KEEP_MS: KEEP_MS, round3: round3 };
});
