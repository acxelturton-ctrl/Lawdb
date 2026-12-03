/* The quick questions after an inquiry (your-request.html): a short chat with LawDB's assistant. The link carries a secret after the # (a browser never sends that part to a server or in a referrer; it stays in the address so a reload still works).
   The questions and every sentence on this page are fixed texts from the server (src/lib/intake.js) and below, in English or French; nothing a model wrote is shown here.
   Everything is put on the page with textContent, never as HTML. */
(function () {
  var D = document;
  var app = D.getElementById('yrApp');
  if (!app) return;
  var $ = function (id) { return D.getElementById(id); };
  var chat = $('yrChat'), form = $('yrForm'), input = $('yrInput'), chips = $('yrChips'), err = $('yrErr'), send = $('yrSend'), skip = $('yrSkip');
  var token = (location.hash || '').replace(/^#/, '');
  var T = {
    en: {
      eye: 'Your request', fine: 'LawDB is a directory, not a law firm. Nothing here is legal advice. Questions? Write to info@lawdb.ca.', title: 'A few quick questions', lede: 'Your request is in. These questions help a lawyer help you faster. They take about 2 minutes. You can skip any of them, and stop whenever you like.',
      ai: 'LawDB’s assistant is an AI. It does not give legal advice. What you write here is shared only with the one law firm that takes your request.',
      hi: function (n) { return n ? 'Hi ' + n + '. ' : ''; }, step: function (a, b) { return 'Question ' + a + ' of ' + b; }, label: 'Your answer', send: 'Send', skip: 'Skip this one', skipped: 'Skipped',
      wait: 'Reading your answer', err: 'Something went wrong. Please try again.', doneTitle: 'Thank you. Your answers are added to your request.',
      doneText: 'If a law firm takes your request, it will contact you using the details you gave. We cannot promise that a firm will, or by when.',
    },
    fr: {
      eye: 'Votre demande', fine: 'LawDB est un répertoire, pas un cabinet d’avocats. Rien ici n’est un avis juridique. Des questions? Écrivez à info@lawdb.ca.', title: 'Quelques questions rapides', lede: 'Votre demande est bien reçue. Ces questions aident un avocat à vous aider plus vite. Elles prennent environ 2 minutes. Vous pouvez en passer, et arrêter quand vous voulez.',
      ai: 'L’assistant de LawDB est une IA. Il ne donne pas de conseils juridiques. Ce que vous écrivez ici est transmis uniquement au cabinet qui prendra votre demande.',
      hi: function (n) { return n ? 'Bonjour ' + n + '. ' : ''; }, step: function (a, b) { return 'Question ' + a + ' sur ' + b; }, label: 'Votre réponse', send: 'Envoyer', skip: 'Passer', skipped: 'Passée',
      wait: 'Lecture de votre réponse', err: 'Une erreur est survenue. Veuillez réessayer.', doneTitle: 'Merci. Vos réponses sont ajoutées à votre demande.',
      doneText: 'Si un cabinet prend votre demande, il vous contactera avec les coordonnées que vous avez données. Nous ne pouvons pas promettre qu’un cabinet le fera, ni quand.',
    },
  };
  var L = T.en, data = null, busy = false;

  function say(cls, text, sub) {
    var li = D.createElement('li'); li.className = cls; li.textContent = text;
    if (sub) { var s = D.createElement('small'); s.textContent = sub; li.appendChild(s); }
    chat.appendChild(li); return li;
  }
  function words(lang) {
    L = T[lang] || T.en;
    D.documentElement.lang = lang === 'fr' ? 'fr' : 'en';
    $('yrEye').textContent = L.eye; $('yrFine').textContent = L.fine; $('yrTitle').textContent = L.title; $('yrLede').textContent = L.lede; $('yrAi').textContent = L.ai; $('yrLabel').textContent = L.label;
    send.textContent = L.send; skip.textContent = L.skip; $('yrDoneTitle').textContent = L.doneTitle; $('yrDoneText').textContent = L.doneText;
  }
  function show(d) {
    data = d; busy = false; err.hidden = true; send.disabled = false; skip.disabled = false;
    if (d.closed) { form.hidden = true; $('yrDone').hidden = true; $('yrClosed').hidden = false; return; }
    words(d.lang);
    var safety = $('yrSafety');
    if (d.safety) { safety.textContent = d.safety.text; safety.hidden = false; } else safety.hidden = true;
    chat.replaceChildren();
    d.answered.forEach(function (x, i) { say('yr-q', (i === 0 ? L.hi(d.firstName) : '') + x.text); say('yr-a' + (x.a ? '' : ' skipped'), x.a || L.skipped); });
    if (d.done) { form.hidden = true; var done = $('yrDone'); done.hidden = false; done.focus(); return; }
    if (!d.next) { form.hidden = true; return; }
    say('yr-q', (d.answered.length === 0 ? L.hi(d.firstName) : '') + d.next.text, d.next.hint);
    $('yrStep').textContent = L.step(d.step, d.of);
    chips.replaceChildren();
    d.next.chips.forEach(function (c) { var b = D.createElement('button'); b.type = 'button'; b.textContent = c; b.addEventListener('click', function () { submit(c, false); }); chips.appendChild(b); });
    input.value = ''; form.hidden = false;
    try { input.focus({ preventScroll: false }); } catch (e) { input.focus(); }
  }
  function waiting() {
    var li = D.createElement('li'); li.className = 'yr-wait'; li.setAttribute('aria-label', L.wait);
    for (var i = 0; i < 3; i++) li.appendChild(D.createElement('i'));
    chat.appendChild(li);
  }
  function fail(message) { busy = false; send.disabled = false; skip.disabled = false; err.textContent = message || L.err; err.hidden = false; var w = chat.querySelector('.yr-wait'); if (w) w.remove(); }
  function call(method, path, body) {
    return fetch('/api/marketplace/intake/' + encodeURIComponent(token) + path, { method: method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || ''); e.status = r.status; throw e; } return j; }); });
  }
  function submit(text, skipped) {
    if (busy || !data || !data.next) return;
    busy = true; send.disabled = true; skip.disabled = true; err.hidden = true;
    say('yr-a' + (skipped || !text ? ' skipped' : ''), skipped || !text ? L.skipped : text);
    form.hidden = true; waiting();
    call('POST', '/answer', { q: data.next.id, a: text, skip: !!skipped || !text }).then(show).catch(function (e) {
      if (e.status === 410 || e.status === 404) { show({ closed: true }); return; }
      form.hidden = false; fail(e.status === 409 ? '' : e.message);
      if (e.status === 409) call('GET', '').then(show).catch(function () {});
    });
  }
  form.addEventListener('submit', function (e) { e.preventDefault(); var v = input.value.trim(); if (!v) { input.focus(); return; } submit(v, false); });
  skip.addEventListener('click', function () { submit('', true); });
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true })); } });

  if (!/^[0-9a-f]{40,64}$/.test(token)) { show({ closed: true }); return; }
  call('GET', '').then(show).catch(function () { show({ closed: true }); });
})();
