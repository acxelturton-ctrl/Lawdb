/* LawDB analytics choice: Google's tag (the Google tag of LawDB's Google Analytics data stream) is loaded only after a visitor says yes.
   - window.LawdbConsent.state() -> 'yes' | 'no' | 'ask'      .pending() -> true while the bar is waiting for an answer      .reopen() shows the bar again
   - What happens when a page opens:
       the browser sends Do Not Track or Global Privacy Control   nothing is loaded and no bar is shown (the signal is the answer: no);
       the visitor said yes (less than 180 days ago)               the tag loads, no bar;
       the visitor said no (less than 180 days ago)                nothing is loaded, no bar;
       otherwise                                                   a slim strip along the bottom asks. Nothing is loaded until its "Accept" is tapped.
   - The answer is kept in this browser (localStorage 'lawdb.consent': yes or no, and when), for 180 days, and then the bar asks again. It is not a cookie and is not sent anywhere.
     Changing it later: the "Change my analytics choice" button in the Privacy Policy (data-lw-consent="reopen"). A "no" after a "yes" tells Google's tag to stop
     (consent update) and removes its cookies (_ga, _gid, _gat); the tag itself goes away fully on the next page.
   - Both answers are the same size and weight, so neither is nudged. The bar is English or French like the page.
   - The answer is announced on the page ('lawdb:consent' event, detail yes or no).
   - The tag is the only thing here that talks to Google, and only after "Accept". LawDB's own visit counts (site.js) need none of this: they use no cookie and send nothing for Do Not Track.
   Tested without a browser: scripts/test-consent.mjs (createConsent takes everything it touches as arguments). */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined' && root === window) api.start(window);
})(typeof window !== 'undefined' ? window : globalThis, function () {
  var TAG = 'G-4RQ70F9Z15'; // the Google tag of LawDB's Google Analytics data stream (Admin > Data streams > Installation instructions)
  var KEY = 'lawdb.consent', DAY = 86400000, KEEP_MS = 180 * DAY;
  var TEXT = {
    // `title` is only announced to screen readers (the strip shows one line of text and the two buttons)
    en: { title: 'Analytics cookies', body: 'We would like to use Google Analytics cookies to see which pages are useful.', note: 'Nothing runs unless you accept.', yes: 'Accept', no: 'No thanks', more: 'How it works' },
    fr: { title: 'Témoins de statistiques', body: 'Nous aimerions utiliser les témoins (cookies) de Google Analytics pour savoir quelles pages sont utiles.', note: 'Rien ne s’active sans votre accord.', yes: 'Accepter', no: 'Non merci', more: 'En savoir plus' }
  };

  // ---- the choice (everything it touches is passed in, so it can be tested without a browser)
  function createConsent(env) {
    var listeners = [];
    // Do Not Track or Global Privacy Control: the browser has already answered, and the answer is no.
    function signal() { var n = env.nav || {}, d = n.doNotTrack; return n.globalPrivacyControl === true || d === '1' || d === 'yes'; }
    function saved() {
      try {
        var v = JSON.parse(env.store.getItem(KEY) || 'null'), age = env.now() - (v && v.t);
        if (v && (v.a === 'yes' || v.a === 'no') && age >= -60000 && age < KEEP_MS) return v.a; // a note dated in the future (a clock set wrong) is not trusted
      } catch (e) { /* storage blocked or note damaged: ask again */ }
      return null;
    }
    function state() { return signal() ? 'no' : (saved() || 'ask'); }
    function choose(a) {
      if (a !== 'yes' && a !== 'no') return;
      try { env.store.setItem(KEY, JSON.stringify({ a: a, t: env.now() })); } catch (e) { /* storage blocked: it asks again next page */ }
      listeners.forEach(function (fn) { try { fn(a); } catch (e) { /* a listener must not stop the others */ } });
    }
    return { state: state, signal: signal, choose: choose, on: function (fn) { listeners.push(fn); } };
  }

  // ---- Google's tag, as Google gives it (its script, and the dataLayer with its gtag function), loaded only now.
  // Consent mode: analytics is allowed, advertising storage and personalised-ads signals stay denied (this choice is about analytics only).
  function loadTag(win) {
    if (win.__lwTag) return false;
    win.__lwTag = true;
    win.dataLayer = win.dataLayer || [];
    var gtag = win.gtag || function () { win.dataLayer.push(arguments); };
    win.gtag = gtag;
    gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
    gtag('js', new Date());
    var s = win.document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtm.js?id=' + TAG;
    win.document.head.appendChild(s);
    return true;
  }

  // A "no" after a "yes": tell the tag to stop, and remove the cookies it set (best effort: host and parent domains).
  function stopTag(win) {
    if (win.gtag && win.__lwTag) win.gtag('consent', 'update', { analytics_storage: 'denied' });
    try {
      var host = win.location.hostname.split('.'), domains = [''];
      for (var i = 0; i < host.length - 1; i++) domains.push(';domain=' + (i ? '.' : '') + host.slice(i).join('.'));
      win.document.cookie.split(';').forEach(function (c) {
        var name = c.split('=')[0].replace(/^\s+/, '');
        if (!/^(_ga|_gid|_gat)/.test(name)) return;
        domains.forEach(function (d) { win.document.cookie = name + '=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/' + d; });
      });
    } catch (e) { /* cookies unavailable: nothing to remove */ }
  }

  // ---- the bar (only in a browser)
  // A slim strip along the very bottom: one line of text and the two buttons. While it shows, the page gets the strip's height as space at the bottom (--lwcons-h), so it never sits on top of content.
  var CSS = '.lwcons{position:fixed;left:0;right:0;bottom:0;z-index:850;box-sizing:border-box;display:flex;align-items:center;gap:6px 14px;background:#fffdf8;color:#2a2a2a;border-top:1px solid #ece6d3;box-shadow:0 -6px 18px rgba(42,42,42,.10);padding:8px 16px calc(8px + env(safe-area-inset-bottom,0px));font:13px/1.4 Inter,system-ui,-apple-system,"Segoe UI",sans-serif}' +
    'body:has(#menuDrawer.open) .lwcons{display:none}' + // the menu is open: the bar waits behind it
    'body.lwcons-on{padding-bottom:var(--lwcons-h,0)}' +
    '.lwcons *{box-sizing:border-box}.lwcons-t{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}.lwcons-b{flex:1 1 auto;min-width:0;margin:0;color:#5f5f5f}' +
    '.lwcons-b a{color:#2a2a2a;text-decoration:underline;white-space:nowrap}' +
    '.lwcons-row{flex:0 0 auto;display:flex;gap:8px}.lwcons button{font:700 13px Inter,system-ui,sans-serif;border-radius:8px;padding:6px 14px;cursor:pointer;border:1px solid #2a2a2a;background:#fff;color:#2a2a2a;min-height:34px}' +
    '.lwcons button:hover{background:#f7f1e0}.lwcons button:focus-visible,.lwcons-b a:focus-visible{outline:2px solid #c9a050;outline-offset:2px}' +
    '@media(max-width:560px){.lwcons{padding:7px 12px calc(7px + env(safe-area-inset-bottom,0px));font-size:12.5px;line-height:1.35}.lwcons-x{display:none}.lwcons-row{gap:6px}.lwcons-row>button{min-height:30px;padding:4px 10px;font-size:12.5px}body.has-sheet .lwcons{bottom:calc(112px + env(safe-area-inset-bottom,0px))}}'; // above the home page's sign-in sheet, not on top of it

  function start(win) {
    var doc = win.document;
    if (/^\/(admin|account)(\/|$)/.test(win.location.pathname) || win.top !== win.self) return; // not the admin or the member pages, and not inside another page
    var T = TEXT[/^fr/i.test(doc.documentElement.lang || '') ? 'fr' : 'en'];
    var store = (function () { try { return win.localStorage; } catch (e) { return { getItem: function () { return null; }, setItem: function () {} }; } })();
    var c = createConsent({ nav: win.navigator, store: store, now: function () { return Date.now(); } });
    var bar = null, waiting = c.state() === 'ask';

    function emit(a) { try { win.dispatchEvent(new win.CustomEvent('lawdb:consent', { detail: a })); } catch (e) { /* old browser: no event, nothing else depends on it */ } }
    function room() { if (bar) doc.documentElement.style.setProperty('--lwcons-h', bar.offsetHeight + 'px'); }
    function hide() { if (bar && bar.parentNode) bar.parentNode.removeChild(bar); bar = null; doc.body.classList.remove('lwcons-on'); win.removeEventListener('resize', room); }
    function el(tag, cls, text) { var n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
    function answer(a) {
      var before = c.state();
      c.choose(a); waiting = false; hide();
      if (a === 'yes' && !c.signal()) loadTag(win);
      else if (a === 'no' && before === 'yes') stopTag(win);
      emit(a);
    }
    function show() {
      if (bar || doc.getElementById('lwcons')) return;
      if (!doc.getElementById('lwcons-css')) { var st = doc.createElement('style'); st.id = 'lwcons-css'; st.textContent = CSS; doc.head.appendChild(st); }
      bar = el('div', 'lwcons'); bar.id = 'lwcons'; bar.setAttribute('role', 'dialog'); bar.setAttribute('aria-modal', 'false'); bar.setAttribute('aria-labelledby', 'lwcons-t'); bar.setAttribute('aria-describedby', 'lwcons-b');
      var title = el('b', 'lwcons-t', T.title); title.id = 'lwcons-t';
      var body = el('p', 'lwcons-b', T.body + ' '); body.id = 'lwcons-b';
      body.appendChild(el('span', 'lwcons-x', T.note + ' ')); // the second sentence is left out on a phone, to keep the strip slim (the link and the policy say the same)
      var more = el('a', '', T.more); more.href = '/privacy-policy#analytics'; body.appendChild(more);
      var yes = el('button', '', T.yes); yes.type = 'button';
      var no = el('button', '', T.no); no.type = 'button';
      var row = el('div', 'lwcons-row'); row.appendChild(yes); row.appendChild(no);
      bar.appendChild(title); bar.appendChild(body); bar.appendChild(row);
      doc.body.appendChild(bar);
      doc.body.classList.add('lwcons-on'); room(); win.addEventListener('resize', room);
      yes.addEventListener('click', function () { answer('yes'); });
      no.addEventListener('click', function () { answer('no'); });
    }

    win.LawdbConsent = { state: c.state, pending: function () { return waiting; }, reopen: function () { waiting = true; show(); } };
    // the Privacy Policy's "Change my analytics choice" button
    doc.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-lw-consent="reopen"]') : null;
      if (t) { e.preventDefault(); win.LawdbConsent.reopen(); }
    });

    var s = c.state();
    if (s === 'yes') loadTag(win);
    else if (s === 'ask') {
      if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', function () { setTimeout(show, 500); });
      else setTimeout(show, 500);
    }
  }

  return { createConsent: createConsent, loadTag: loadTag, stopTag: stopTag, start: start, TAG: TAG, KEY: KEY, KEEP_MS: KEEP_MS, TEXT: TEXT };
});
