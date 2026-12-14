/* LawDB AI: a help bot on every public page. A round button at the bottom right opens a chat that reads what the visitor describes and shows matching
   firms (POST /api/ai/match), answers general legal questions from LawDB's own guides (the same request; the answer comes with its source links) and then asks
   for a one-sentence reason for each firm card (POST /api/ai/why). The chat is in English or French, as the visitor chooses. A page may hold a place for it (#aiMount); the chat moves into the panel when the button is used.
   Everything the server sends is written with textContent, never as HTML. Nothing typed here is sent anywhere but /api/ai/match (the firm cards' slugs go to /api/ai/why); the chat is
   kept in this tab's sessionStorage only, so it follows the visitor from page to page and is gone when the tab closes. */
(function () {
  if (window.__lawdbAI) return;
  if (/^\/(admin|account)(\/|$)/.test(location.pathname)) return;
  window.__lawdbAI = true;

  var KEY = 'lawdb-ai-v1', NUDGE = 'lawdb-ai-nudge';
  var mount = document.getElementById('aiMount');
  var S = { texts: [], ctx: {}, events: [], busy: false };
  try { var sv = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (sv) { S.texts = sv.texts || []; S.ctx = sv.ctx || {}; S.events = sv.events || []; } } catch (e) {}
  function save() { try { sessionStorage.setItem(KEY, JSON.stringify({ texts: S.texts.slice(-6), ctx: S.ctx, events: S.events.slice(-30) }, function (k, v) { return k === '_el' || k === '_fit' ? undefined : v; })); } catch (e) {} }
  var UI = {
    en: { greet: 'Hi! Tell me what’s going on in your own words, and where you are, and I’ll find law firms that handle it. You can also ask a general legal question.', suggest: ['I was rear-ended in Toronto', 'I need a divorce lawyer in Montreal', 'What is probate in Ontario?', 'How long do I have to sue someone?'],
      sub: 'Describe your situation, or ask a legal question.', ph: 'e.g. I was rear-ended in Toronto, or: what is probate?', label: 'Describe your legal situation', launch: 'Ask LawDB AI', launchAria: 'Ask LawDB AI, the help bot', close: 'Close chat', toggle: 'FR', toggleAria: 'Passer au français',
      note: 'LawDB AI matches you with law firms and answers general questions from LawDB’s own guides. It can’t give legal advice, AI-generated information is general in nature and can be wrong, and using it doesn’t create a lawyer-client relationship. Featured firms are listed first. Please don’t share confidential details.', from: 'From LawDB’s guides: ', general: 'General information, not legal advice.', quoted: 'From our guide', fit: 'Why it fits',
      view: 'View profile', call: 'Call', ask: 'Request consultation', why: 'Why this matches: ', loc: 'Use my location', browse: 'Browse all lawyers', featured: 'Featured', verified: 'Verified',
      err: 'I couldn’t reach the matcher just now. You can still search by case type and city.', nogeo: 'Your browser can’t share a location. Type your city instead.', denied: 'No problem. Type your city, or pick one of the cities above.', nudge: 'Need a lawyer? Ask LawDB AI', dismiss: 'Dismiss' },
    fr: { greet: 'Bonjour! Racontez-moi ce qui se passe, dans vos propres mots, et où vous êtes, et je chercherai des cabinets d’avocats qui s’en occupent. Vous pouvez aussi poser une question juridique générale.', suggest: ['J’ai eu un accident de voiture à Montréal', 'Je cherche un avocat en divorce à Québec', 'Qu’est-ce que l’homologation d’un testament?', 'Quel est le délai pour poursuivre quelqu’un?'],
      sub: 'Décrivez votre situation ou posez une question juridique.', ph: 'p. ex. J’ai eu un accident à Montréal, ou : qu’est-ce que l’homologation?', label: 'Décrivez votre situation juridique', launch: 'Demandez à LawDB AI', launchAria: 'Demandez à LawDB AI, l’assistant', close: 'Fermer le clavardage', toggle: 'EN', toggleAria: 'Switch to English',
      note: 'LawDB AI vous met en relation avec des cabinets d’avocats et répond aux questions générales à partir des guides de LawDB. Il ne donne pas de conseils juridiques, l’information générée par l’IA est de nature générale et peut être inexacte, et son utilisation ne crée pas de relation avocat-client. Les cabinets en vedette sont listés en premier. Veuillez ne pas partager de détails confidentiels.', from: 'Tiré des guides de LawDB (en anglais) : ', general: 'Information générale, pas un avis juridique.', quoted: 'Extrait de notre guide', fit: 'Pourquoi il convient',
      view: 'Voir le profil', call: 'Appeler', ask: 'Demander une consultation', why: 'Pourquoi cela correspond : ', loc: 'Utiliser ma position', browse: 'Voir tous les avocats', featured: 'En vedette', verified: 'Vérifié',
      err: 'Je n’ai pas pu joindre le moteur de recherche pour le moment. Vous pouvez toujours chercher par type de dossier et par ville.', nogeo: 'Votre navigateur ne peut pas partager la position. Tapez votre ville.', denied: 'Pas de souci. Tapez votre ville ou choisissez l’une des villes ci-dessus.', nudge: 'Besoin d’un avocat? Demandez à LawDB AI', dismiss: 'Fermer' },
  };
  var lang = S.ctx.lang === 'fr' ? 'fr' : 'en';
  if (!S.ctx.lang) S.ctx.lang = lang;
  function t(k) { return UI[lang][k]; }
  var SPARK = 'M12 2l2.2 6.3L20.5 10l-6.3 2.2L12 18.5l-2.2-6.3L3.5 10l6.3-1.7zM19 15l.9 2.4 2.4.9-2.4.9L19 21.6l-.9-2.4-2.4-.9 2.4-.9z';

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function svg(path, cls) { var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); if (cls) s.setAttribute('class', cls); var p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', path); s.appendChild(p); return s; }

  /* ---------- the chat itself ---------- */
  var card = el('div', 'aic aic-on'); card.setAttribute('role', 'region'); card.setAttribute('aria-label', 'LawDB AI');
  var head = el('div', 'aic-head'), badge = el('span', 'aic-badge'); badge.appendChild(svg(SPARK));
  var htSub = el('small'); var ht = el('div'); ht.appendChild(el('b', null, 'LawDB AI')); ht.appendChild(htSub);
  var closeBtn = el('button', 'aic-x'); closeBtn.type = 'button'; closeBtn.setAttribute('aria-label', 'Close chat'); closeBtn.textContent = '×';
  var langBtn = el('button', 'aic-lang'); langBtn.type = 'button';
  head.appendChild(badge); head.appendChild(ht); head.appendChild(langBtn); head.appendChild(closeBtn);
  var log = el('div', 'aic-log'); log.id = 'aiLog'; log.setAttribute('role', 'log'); log.setAttribute('aria-live', 'polite');
  var form = el('form', 'aic-form'); form.autocomplete = 'off';
  var lab = el('label', 'aic-sr'); lab.htmlFor = 'aiInput';
  var input = el('textarea'); input.id = 'aiInput'; input.rows = 1; input.maxLength = 500;
  var send = el('button'); send.type = 'submit'; send.setAttribute('aria-label', 'Send');
  var arrow = svg('M5 12h14M13 6l6 6-6 6'); arrow.setAttribute('fill', 'none'); arrow.setAttribute('stroke', 'currentColor'); arrow.setAttribute('stroke-width', '2.2'); arrow.setAttribute('stroke-linecap', 'round'); arrow.setAttribute('stroke-linejoin', 'round'); send.appendChild(arrow);
  form.appendChild(lab); form.appendChild(input); form.appendChild(send);
  var note = el('p', 'aic-note');
  card.appendChild(head); card.appendChild(log); card.appendChild(form); card.appendChild(note);

  function scroll() { log.scrollTop = log.scrollHeight; }
  function initials(n) { var w = String(n || '').split(/\W+/).filter(Boolean); return ((w[0] || '?')[0] + (w[1] ? w[1][0] : '')).toUpperCase(); }

  // one renderer per kind of event; `still` is true when a saved chat is put back (no animation)
  function drawBubble(ev, still) { var b = el('div', 'aic-msg ' + (ev.w === 'me' ? 'aic-me' : 'aic-bot') + (still ? ' still' : ''), ev.t); log.appendChild(b); }
  // a general answer: the words, a line saying it is general information, and the pages it came from (links to our own guides)
  function drawAnswer(ev, still) {
    var b = el('div', 'aic-msg aic-bot aic-ans' + (still ? ' still' : '')); b.appendChild(el('p', null, ev.t));
    var g = el('small', 'aic-gen', t('general')); b.appendChild(g);
    var src = (ev.sources || []).filter(function (x) { return /^\/[A-Za-z0-9\/_.-]*$/.test(x.url || ''); });
    if (src.length) {
      var w = el('div', 'aic-src'); w.appendChild(el('span', null, t('from')));
      src.forEach(function (x, i) { var a = el('a', null, x.title); a.href = x.url; if (i) w.appendChild(document.createTextNode(' · ')); w.appendChild(a); });
      b.appendChild(w);
    }
    log.appendChild(b);
  }
  function drawSafety(ev) { var s = el('div', 'aic-safety', ev.t); s.setAttribute('role', 'alert'); log.appendChild(s); }
  function drawChips(ev) {
    var wrap = el('div', 'aic-chips' + (ev.used ? ' used' : ''));
    (ev.list || []).forEach(function (c) {
      var b = el('button', 'aic-chip' + (c.active ? ' on' : ''), c.label); b.type = 'button';
      b.addEventListener('click', function () { choose(c.label, c.pick, c.text); });
      wrap.appendChild(b);
    });
    if (ev.locate) { var l = el('button', 'aic-chip loc', t('loc')); l.type = 'button'; l.addEventListener('click', locate); wrap.appendChild(l); }
    if (ev.browse) { var a = el('a', 'aic-chip', t('browse')); a.href = '/find-lawyers'; wrap.appendChild(a); }
    ev._el = wrap; log.appendChild(wrap);
  }
  function logo(f) {
    var l = el('span', 'aic-logo');
    if (/^(https:\/\/|\/(images\/logos|img)\/)/.test(f.logo || '')) { var i = new Image(); i.src = f.logo; i.alt = ''; i.referrerPolicy = 'no-referrer'; i.onerror = function () { i.remove(); l.textContent = initials(f.name); }; l.appendChild(i); }
    else l.textContent = initials(f.name);
    return l;
  }
  function showFit(p, w, text) { p.textContent = ''; p.appendChild(el('b', null, t('fit') + ': ')); p.appendChild(document.createTextNode(text)); p.hidden = false; if (w) w.hidden = true; }
  // one short sentence for each firm, written by the model from the firm's listed facts (and checked by the server); the cards are already on screen when it arrives
  function fetchFits(ev) {
    var c = S.ctx || {}; if (!c.caseType || !ev.list || !ev.list.length) return;
    fetch('/api/ai/why', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slugs: ev.list.map(function (f) { return f.slug; }), caseType: c.caseType, city: c.city || '', province: c.province || '', lang: lang }) })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (!j || !j.fits) return;
        ev.list.forEach(function (f) { var x = j.fits[f.slug]; if (typeof x !== 'string' || !x) return; f.fit = x; var h = ev._fit && ev._fit[f.slug]; if (h) { showFit(h.p, h.w, x); } });
        save();
      }).catch(function () {});
  }
  function drawFirms(ev, still) {
    var wrap = el('div', 'aic-firms');
    ev.list.forEach(function (f) {
      var c = el('article', 'aic-firm' + (still ? ' still' : '')), top = el('div', 'aic-firm-top'), body = el('div');
      var name = el('b', null, f.name); if (f.featured) name.appendChild(el('span', null, t('featured'))); body.appendChild(name);
      body.appendChild(el('small', null, f.city + ', ' + f.province + (f.tags && f.tags.length ? ' · ' + f.tags.join(', ') : '')));
      top.appendChild(logo(f)); top.appendChild(body); c.appendChild(top);
      var pills = el('div', 'aic-pills');
      if (f.verified) pills.appendChild(el('span', 'v', t('verified')));
      if (pills.childNodes.length) c.appendChild(pills);
      var whyEl = f.why ? el('small', 'aic-why', t('why') + f.why) : null; if (whyEl) c.appendChild(whyEl);
      var fitEl = el('p', 'aic-fit'); fitEl.hidden = true; c.appendChild(fitEl);
      if (f.fit) showFit(fitEl, whyEl, f.fit);
      (ev._fit = ev._fit || {})[f.slug] = { p: fitEl, w: whyEl };
      if (f.blurb) c.appendChild(el('p', null, f.blurb));
      var btns = el('div', 'aic-btns');
      var v = el('a', 'go', t('view')); v.href = '/' + encodeURIComponent(f.handle || f.slug); btns.appendChild(v);
      if (f.phone) { var p = el('a', 'call', t('call')); p.href = 'tel:' + f.phone; btns.appendChild(p); }
      var q = el('a', 'ask', t('ask')); q.href = '/' + encodeURIComponent(f.handle || f.slug) + (ev.summary ? '?ask=' + encodeURIComponent(ev.summary) + (lang === 'fr' ? '&lang=fr' : '') : '') + '#contact'; btns.appendChild(q);
      c.appendChild(btns); wrap.appendChild(c);
    });
    log.appendChild(wrap);
  }
  function draw(ev, still) { if (ev.k === 'b') drawBubble(ev, still); else if (ev.k === 'ans') drawAnswer(ev, still); else if (ev.k === 'safe') drawSafety(ev); else if (ev.k === 'chips') drawChips(ev); else if (ev.k === 'firms') drawFirms(ev, still); }
  function add(ev) { S.events.push(ev); draw(ev, false); scroll(); save(); }
  function retire() { S.events.forEach(function (e) { if (e.k === 'chips' && !e.used) { e.used = true; if (e._el) e._el.classList.add('used'); } }); }
  function typing(on) {
    var t = log.querySelector('.aic-typing-wrap');
    if (on && !t) { t = el('div', 'aic-msg aic-bot aic-typing-wrap'); var d = el('span', 'aic-typing'); d.appendChild(el('i')); d.appendChild(el('i')); d.appendChild(el('i')); t.appendChild(d); log.appendChild(t); scroll(); }
    if (!on && t) t.remove();
  }

  /* ---------- talking to the server ---------- */
  function setLang(l) { if (l !== 'fr' && l !== 'en') return; lang = l; S.ctx.lang = l; applyLang(); save(); }
  function render(j) {
    S.ctx = j.ctx || S.ctx;
    if (S.ctx.lang && S.ctx.lang !== lang) setLang(S.ctx.lang);
    if (j.safety) add({ k: 'safe', t: j.safety.text });
    if (j.urgent) add({ k: 'safe', t: j.urgent });
    if (j.reply && j.answer) add({ k: 'ans', t: j.reply, sources: j.answer.sources || [], via: j.answer.via });
    else if (j.reply) add({ k: 'b', w: 'bot', t: j.reply });
    if (j.firms && j.firms.length) { var fe = { k: 'firms', list: j.firms, summary: (S.ctx && S.ctx.summary) || '' }; add(fe); fetchFits(fe); }
    if (j.ask && j.ask.chips) add({ k: 'chips', list: j.ask.chips, locate: !!j.ask.locate });
    if (j.offerLang === 'fr') add({ k: 'chips', list: [{ label: 'Passer au fran\u00e7ais', pick: { lang: 'fr' } }] });
  }
  function post(payload) {
    S.busy = true; send.disabled = true; typing(true);
    fetch('/api/ai/match', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) { typing(false); if (!x.ok) throw new Error((x.j && x.j.error) || 'error'); render(x.j); })
      .catch(function (e) {
        typing(false);
        add({ k: 'b', w: 'bot', t: /Too many/.test(e.message) ? e.message : t('err') });
        add({ k: 'chips', list: [], browse: true });
      })
      .then(function () { S.busy = false; send.disabled = false; });
  }
  function choose(label, pick, text) {
    if (S.busy) return;
    retire(); add({ k: 'b', w: 'me', t: label });
    if (text) { S.texts.push({ role: 'user', content: text }); post({ messages: S.texts.slice(-6), context: S.ctx }); }
    else post({ messages: [], context: S.ctx, pick: pick });
  }
  function ask(text) {
    text = String(text || '').replace(/\s+/g, ' ').trim(); if (!text || S.busy) return;
    retire(); add({ k: 'b', w: 'me', t: text }); S.texts.push({ role: 'user', content: text }); input.value = ''; grow();
    post({ messages: S.texts.slice(-6), context: S.ctx });
  }
  function locate() {
    if (!navigator.geolocation) { add({ k: 'b', w: 'bot', t: t('nogeo') }); return; }
    retire(); add({ k: 'b', w: 'me', t: t('loc') }); typing(true);
    navigator.geolocation.getCurrentPosition(function (p) { typing(false); post({ messages: [], context: S.ctx, pick: { lat: p.coords.latitude, lng: p.coords.longitude } }); },
      function () { typing(false); add({ k: 'b', w: 'bot', t: t('denied') }); }, { timeout: 9000, maximumAge: 600000 });
  }
  function grow() { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 110) + 'px'; }
  form.addEventListener('submit', function (e) { e.preventDefault(); ask(input.value); });
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(input.value); } });
  input.addEventListener('input', grow);

  // a saved chat is put back; a new one starts with a greeting and a few examples
  if (S.events.length) S.events.forEach(function (e) { draw(e, true); });
  else {
    add({ k: 'b', w: 'bot', t: 'Welcome! Choose your language to start. / Bienvenue! Choisissez votre langue pour commencer.' });
    add({ k: 'chips', list: [{ label: 'English', pick: { lang: 'en' } }, { label: 'Fran\u00e7ais', pick: { lang: 'fr' } }] });
  }
  function applyLang() {
    htSub.textContent = t('sub'); input.placeholder = t('ph'); lab.textContent = t('label'); note.textContent = t('note');
    langBtn.textContent = t('toggle'); langBtn.setAttribute('aria-label', t('toggleAria')); closeBtn.setAttribute('aria-label', t('close'));
    if (typeof launch !== 'undefined') { launch.setAttribute('aria-label', t('launchAria')); launch.title = t('launch'); launch.lastChild.textContent = t('launch'); }
    document.documentElement.setAttribute('data-aic-lang', lang);
  }
  langBtn.addEventListener('click', function () { if (S.busy) return; var next = lang === 'fr' ? 'en' : 'fr'; retire(); setLang(next); post({ messages: [], context: S.ctx, pick: { lang: next } }); });
  applyLang();
  scroll();

  /* ---------- the button and the panel ---------- */
  var launch = el('button', 'aic-launch'); launch.type = 'button'; launch.setAttribute('aria-label', t('launchAria')); launch.setAttribute('aria-expanded', 'false');
  launch.title = t('launch'); launch.appendChild(svg(SPARK)); launch.appendChild(el('i', null, 'AI')); launch.appendChild(el('span', null, t('launch')));
  var panel = el('div', 'aic-panel'); panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'LawDB AI help bot');
  var nudge = null;
  document.body.appendChild(launch); document.body.appendChild(panel);
  document.body.classList.add('aic-ready');
  if (mount) mount.appendChild(card); else { card.classList.add('aic-float'); panel.appendChild(card); }

  function isOpen() { return panel.classList.contains('open'); }
  function open() {
    if (nudge) { nudge.remove(); nudge = null; }
    try { sessionStorage.setItem(NUDGE, '1'); } catch (e) {}
    card.classList.add('aic-float'); panel.appendChild(card);
    panel.classList.add('open'); launch.setAttribute('aria-expanded', 'true'); launch.classList.add('hide');
    document.documentElement.classList.add('aic-lock'); scroll();
    setTimeout(function () { input.focus({ preventScroll: true }); }, 60);
  }
  function close() {
    panel.classList.remove('open'); launch.setAttribute('aria-expanded', 'false'); document.documentElement.classList.remove('aic-lock');
    if (mount) { card.classList.remove('aic-float'); mount.appendChild(card); watch(); } else launch.classList.remove('hide');
    launch.focus({ preventScroll: true });
    if (onPhone()) { clearTimeout(peekTimer); peekOut(); } // just closed the chat: the button stays out ten seconds, then tucks away
  }
  launch.addEventListener('click', open);
  if (window.__aiOpenPending) { window.__aiOpenPending = false; open(); } // the menu item was used before this file had loaded
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-open-ai]'); if (!a) return;
    e.preventDefault();
    var d = document.getElementById('menuDrawer'), o = document.getElementById('menuOverlay'); if (d) d.classList.remove('open'); if (o) o.classList.remove('open');
    if (!isOpen()) open();
  });
  closeBtn.addEventListener('click', close);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && isOpen()) close(); });

  // on the home page the hero already shows the chat, so the button waits until the hero is scrolled away
  var io = null;
  function watch() {
    if (!mount || !('IntersectionObserver' in window)) { launch.classList.remove('hide'); return; }
    if (!io) io = new IntersectionObserver(function (es) { if (!isOpen()) launch.classList.toggle('hide', es[0].isIntersecting); }, { threshold: 0.15 });
    io.disconnect(); io.observe(mount);
  }
  if (mount) { launch.classList.add('hide'); watch(); }

  /* peek:start */
  // On a phone the round button does not sit on the page all the time (the owner, 14 December 2026: "there is too much going on"). It is tucked away, comes out about once a minute and stays
  // out for ten seconds, then tucks away again. It stays out while the chat is open or a finger or the keyboard is on it, and it waits while a field is being typed in. On a computer it is
  // always there, and with reduced motion it simply appears and goes without sliding (the stylesheet).
  var PEEK_FIRST = 8000, PEEK_OUT = 10000, PEEK_CYCLE = 60000, PEEK_RETRY = 4000;
  var phoneMq = window.matchMedia ? window.matchMedia('(max-width: 719px)') : null, peekTimer = 0, held = false;
  function onPhone() { return !!phoneMq && phoneMq.matches; }
  function typingNow() { var a = document.activeElement; return !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); }
  function peekOut() {
    if (!onPhone()) return;
    if (isOpen() || document.hidden || typingNow()) { peekTimer = setTimeout(peekOut, PEEK_RETRY); return; }
    launch.classList.remove('away'); launch.classList.add('pop');
    peekTimer = setTimeout(peekAway, PEEK_OUT);
  }
  function peekAway() {
    if (held || isOpen()) { peekTimer = setTimeout(peekAway, PEEK_RETRY); return; }
    launch.classList.add('away'); launch.classList.remove('pop');
    peekTimer = setTimeout(peekOut, PEEK_CYCLE - PEEK_OUT);
  }
  function peekStart() {
    clearTimeout(peekTimer); held = false;
    if (!onPhone()) { launch.classList.remove('away'); launch.classList.remove('pop'); return; }
    launch.classList.add('away');
    peekTimer = setTimeout(peekOut, PEEK_FIRST);
  }
  var kbd = function () { try { return launch.matches(':focus-visible'); } catch (e) { return false; } };
  launch.addEventListener('focus', function () { if (kbd()) { held = true; launch.classList.remove('away'); } });
  launch.addEventListener('blur', function () { held = false; });
  launch.addEventListener('touchstart', function () { held = true; }, { passive: true });
  launch.addEventListener('touchend', function () { held = false; }, { passive: true });
  if (phoneMq) { if (phoneMq.addEventListener) phoneMq.addEventListener('change', peekStart); else if (phoneMq.addListener) phoneMq.addListener(peekStart); }
  peekStart();
  /* peek:end */

  // A small hint on pages where the chat is not already in view. Calm on purpose (the owner did not want it popping up the moment a page opens, or every time):
  // it waits a while, stays a few seconds, fades by itself, and is not shown again for a day on this device. It also keeps quiet while anything else is asking for
  // attention (the location question, the sign-in sheet, a field being typed in) and tries again a little later, a few times at most.
  var NUDGE_AT = 'lawdb-ai-nudge-at', NUDGE_WAIT = 9000, NUDGE_SHOWN = 6000, NUDGE_RETRY = 5000, NUDGE_TRIES = 3, NUDGE_DAY = 24 * 3600 * 1000;
  if (!mount && !onPhone()) { // on a phone the button coming out is the hint
    var seen = false;
    try { seen = sessionStorage.getItem(NUDGE) === '1' || S.events.length > 2 || Date.now() - Number(localStorage.getItem(NUDGE_AT) || 0) < NUDGE_DAY; } catch (e) {}
    var remember = function () { try { sessionStorage.setItem(NUDGE, '1'); localStorage.setItem(NUDGE_AT, String(Date.now())); } catch (er) {} };
    var busy = function () {
      var a = document.activeElement, typing = a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
      return isOpen() || document.hidden || typing || document.documentElement.classList.contains('aic-lock');
    };
    var gone = function () { if (nudge) { nudge.remove(); nudge = null; } };
    var tryShow = function (left) {
      if (nudge) return;
      if (busy()) { if (left > 0) setTimeout(function () { tryShow(left - 1); }, NUDGE_RETRY); return; }
      nudge = el('div', 'aic-nudge'); nudge.appendChild(el('span', null, t('nudge')));
      var x = el('button', null, '\u00d7'); x.type = 'button'; x.setAttribute('aria-label', t('dismiss')); x.addEventListener('click', function (e) { e.stopPropagation(); gone(); });
      nudge.appendChild(x); nudge.addEventListener('click', open); document.body.appendChild(nudge);
      remember(); // counted as shown now, so a reload does not show it again
      setTimeout(function () { if (!nudge) return; var n = nudge; n.classList.add('out'); setTimeout(function () { if (nudge === n) gone(); }, 450); }, NUDGE_SHOWN);
    };
    if (!seen) setTimeout(function () { tryShow(NUDGE_TRIES); }, NUDGE_WAIT);
  }
})();
