/* The person's consultation page (your-consultation.html): choose, change or cancel a time with a law firm, or stop the emails. The link carries a secret after the # (a browser never sends that part
   to a server or in a referrer); /your-consultation#<secret>/stop opens the "stop these emails" question.
   Every sentence on this page is a fixed text, here or from the server (src/lib/booking-text.js), in English or French; nothing a model wrote is shown. Everything is put on the page with
   textContent, never as HTML. Times are shown in the firm's time zone, and in the person's own when it differs. */
(function () {
  var D = document;
  var app = D.getElementById('ycApp');
  if (!app) return;
  var $ = function (id) { return D.getElementById(id); };
  var m = (location.hash || '').replace(/^#/, '').match(/^([0-9a-f]{40,64})(\/stop)?$/);
  var token = m ? m[1] : '', stopView = !!(m && m[2]);
  var T = {
    en: {
      eye: 'Your consultation', fine: 'LawDB is a directory, not a law firm. Nothing here is legal advice. Questions? Write to info@lawdb.ca.',
      ai: 'This page and its emails are automated and sent by LawDB’s assistant on behalf of the law firm. They are not legal advice.',
      choose: 'Choose a time', hi: function (n) { return n ? 'Hi ' + n + '. ' : ''; },
      lede: function (firm, mins, kind) { return firm + ' would like to set up a ' + mins + '-minute ' + ({ phone: 'phone call', video: 'video call', office: 'in-person meeting' }[kind] || 'meeting') + ' with you. Pick the time that suits you.'; },
      zone: function (z) { return 'Times are shown in the firm’s time zone (' + z + ').'; }, your: 'your time', pick: 'Pick', booking: 'Booking…',
      booked: 'You’re booked', calendar: 'Add to my calendar', move: 'Change the time', cancel: 'Cancel this consultation', confirmCancel: 'Cancel this consultation?',
      moveTitle: 'Choose a new time', moveLede: 'Pick the new time. Your current time stays booked until you do.', keep: 'Keep my current time',
      bringHead: 'If you can, have these handy', bringFine: 'It is fine if you don’t have them.', more: 'Show more days', none: 'No times are open right now. The firm may be in touch, or you can reply to the email you received.',
      taken: 'That time was just taken. Please choose another.', err: 'Something went wrong. Please try again.',
      cancelledT: 'This consultation was cancelled', cancelledX: function (f) { return 'If you still want to talk with ' + f + ', reply to the email you received and the firm will help.'; },
      doneT: 'Thank you', doneX: function (f) { return 'Your consultation with ' + f + ' took place. We hope it helped.'; },
      missedT: 'We missed each other', missedX: function (f) { return 'If you still want to talk with ' + f + ', reply to the email you received.'; },
      closedT: 'This link is no longer active', closedX: 'The offer may have expired, or your request is closed. You can send a new request any time.', gone: 'This link is not valid.',
      stopT: 'Stop these emails?', stopX: 'We will not send you any more emails about this consultation. A time you have already booked stays booked.', stopYes: 'Yes, stop', stopNo: 'No, keep them',
      stoppedT: 'Done. We will not email you again about this.', stoppedX: 'If you change your mind, reply to an earlier email and the firm will help.', stopLink: 'Stop these emails',
    },
    fr: {
      eye: 'Votre consultation', fine: 'LawDB est un répertoire, pas un cabinet d’avocats. Rien ici n’est un avis juridique. Des questions? Écrivez à info@lawdb.ca.',
      ai: 'Cette page et ses courriels sont automatiques et envoyés par l’assistant de LawDB au nom du cabinet. Ils ne constituent pas un avis juridique.',
      choose: 'Choisissez une heure', hi: function (n) { return n ? 'Bonjour ' + n + '. ' : ''; },
      lede: function (firm, mins, kind) { return firm + ' aimerait organiser avec vous un ' + ({ phone: 'appel téléphonique', video: 'appel vidéo', office: 'rendez-vous en personne' }[kind] || 'rendez-vous') + ' de ' + mins + ' minutes. Choisissez l’heure qui vous convient.'; },
      zone: function (z) { return 'Les heures sont affichées dans le fuseau horaire du cabinet (' + z + ').'; }, your: 'votre heure', pick: 'Choisir', booking: 'Réservation…',
      booked: 'C’est confirmé', calendar: 'Ajouter à mon calendrier', move: 'Changer l’heure', cancel: 'Annuler cette consultation', confirmCancel: 'Annuler cette consultation?',
      moveTitle: 'Choisissez une nouvelle heure', moveLede: 'Choisissez la nouvelle heure. Votre heure actuelle reste réservée tant que vous n’avez pas choisi.', keep: 'Garder mon heure actuelle',
      bringHead: 'Si possible, ayez ces documents à portée de main', bringFine: 'Ce n’est pas grave si vous ne les avez pas.', more: 'Voir plus de jours', none: 'Aucune plage n’est libre pour le moment. Le cabinet pourrait vous contacter, ou vous pouvez répondre au courriel reçu.',
      taken: 'Cette heure vient d’être prise. Veuillez en choisir une autre.', err: 'Une erreur est survenue. Veuillez réessayer.',
      cancelledT: 'Cette consultation a été annulée', cancelledX: function (f) { return 'Si vous voulez toujours parler à ' + f + ', répondez au courriel reçu et le cabinet vous aidera.'; },
      doneT: 'Merci', doneX: function (f) { return 'Votre consultation avec ' + f + ' a eu lieu. Nous espérons qu’elle vous a aidé.'; },
      missedT: 'On s’est manqué', missedX: function (f) { return 'Si vous voulez toujours parler à ' + f + ', répondez au courriel reçu.'; },
      closedT: 'Ce lien n’est plus actif', closedX: 'L’offre a peut-être expiré, ou votre demande est fermée. Vous pouvez envoyer une nouvelle demande en tout temps.', gone: 'Ce lien n’est pas valide.',
      stopT: 'Ne plus recevoir ces courriels?', stopX: 'Nous ne vous enverrons plus de courriels au sujet de cette consultation. Une heure déjà réservée reste réservée.', stopYes: 'Oui, arrêter', stopNo: 'Non, les garder',
      stoppedT: 'C’est fait. Nous ne vous écrirons plus à ce sujet.', stoppedX: 'Si vous changez d’avis, répondez à un courriel précédent et le cabinet vous aidera.', stopLink: 'Ne plus recevoir ces courriels',
    },
  };
  var L = T.en, data = null, moving = false, busy = false, SHOW_DAYS = 5, shown = SHOW_DAYS;
  var show = function (id, on) { $(id).hidden = !on; };

  function api(method, path, body) {
    return fetch('/api/marketplace/consult/' + encodeURIComponent(token) + path, { method: method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || ''); e.status = r.status; throw e; } return j; }); });
  }
  function words(lang) {
    L = T[lang] || T.en; D.documentElement.lang = lang === 'fr' ? 'fr' : 'en';
    $('ycEye').textContent = L.eye; $('ycFine').textContent = L.fine; $('ycAi').textContent = L.ai; $('ycBringHead').textContent = L.bringHead; $('ycBringFine').textContent = L.bringFine;
    $('ycCal').textContent = L.calendar; $('ycMove').textContent = L.move; $('ycCancel').textContent = L.cancel; $('ycStopLink').textContent = L.stopLink;
    $('ycStopTitle').textContent = L.stopT; $('ycStopText').textContent = L.stopX; $('ycStopGo').textContent = L.stopYes; $('ycStopNo').textContent = L.stopNo;
  }
  function state(title, text) {
    ['ycBooked', 'ycPick', 'ycBring', 'ycStop', 'ycStopLinkRow'].forEach(function (id) { show(id, false); });
    $('ycTitle').textContent = title; $('ycLede').textContent = ''; $('ycStateTitle').textContent = title; $('ycStateText').textContent = text;
    show('ycState', true);
  }

  // ---- times, in the firm's zone (and in the person's own when it differs)
  var loc = function () { return D.documentElement.lang === 'fr' ? 'fr-CA' : 'en-CA'; };
  function fmt(opts, iso, tz) { var o = {}; for (var k in opts) o[k] = opts[k]; if (tz) o.timeZone = tz; try { return new Intl.DateTimeFormat(loc(), o).format(new Date(iso)); } catch (e) { return ''; } }
  var timeOpts = { hour: 'numeric', minute: '2-digit' };
  function zoneName(iso, tz) { try { var p = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'short' }).formatToParts(new Date(iso)); for (var i = 0; i < p.length; i++) if (p[i].type === 'timeZoneName') return p[i].value; } catch (e) { /* none */ } return tz; }

  function renderSlots() {
    var box = $('ycDays'); box.replaceChildren();
    if (!data.slots.length) { var p = D.createElement('p'); p.className = 'yc-none'; p.textContent = L.none; box.appendChild(p); return; }
    var groups = [], by = {};
    data.slots.forEach(function (s) {
      var key = fmt({ year: 'numeric', month: '2-digit', day: '2-digit' }, s.start, data.tz);
      if (!by[key]) { by[key] = { label: fmt({ weekday: 'long', month: 'long', day: 'numeric' }, s.start, data.tz), list: [] }; groups.push(by[key]); }
      by[key].list.push(s);
    });
    groups.slice(0, shown).forEach(function (g) {
      var h = D.createElement('h3'); h.textContent = g.label; box.appendChild(h);
      var row = D.createElement('div'); row.className = 'yc-slots';
      g.list.forEach(function (s) {
        var b = D.createElement('button'); b.type = 'button'; b.className = 'yc-slot';
        var here = fmt(timeOpts, s.start, data.tz), mine = fmt(timeOpts, s.start, '');
        b.textContent = here;
        if (mine && mine !== here) { var small = D.createElement('small'); small.textContent = mine + ' ' + L.your; b.appendChild(small); }
        b.addEventListener('click', function () { choose(s.start, b); });
        row.appendChild(b);
      });
      box.appendChild(row);
    });
    if (groups.length > shown) {
      var more = D.createElement('button'); more.type = 'button'; more.className = 'yc-link'; more.textContent = L.more;
      more.addEventListener('click', function () { shown += SHOW_DAYS; renderSlots(); });
      var mp = D.createElement('p'); mp.className = 'yc-row'; mp.appendChild(more); box.appendChild(mp);
    }
  }
  function choose(start, btn) {
    if (busy) return; busy = true; $('ycErr').hidden = true; btn.disabled = true; btn.firstChild.textContent = L.booking;
    api('POST', '/pick', { start: start }).then(function (d) { busy = false; moving = false; render(d); try { $('ycBooked').focus(); } catch (e) { /* fine */ } }).catch(function (e) {
      busy = false; btn.disabled = false; var err = $('ycErr'); err.textContent = e.status === 409 ? L.taken : (e.message || L.err); err.hidden = false;
      if (e.status === 409) api('GET', '').then(function (d) { data = d; renderSlots(); }).catch(function () {});
    });
  }

  function render(d) {
    data = d; words(d.lang);
    show('ycState', false); show('ycStop', false);
    $('ycStopLinkRow').hidden = !!d.stopped || d.status === 'closed';
    if (!d.alive || d.status === 'closed') return state(L.closedT, L.closedX);
    if (d.stopped && d.status === 'offered') return state(L.stoppedT, L.stoppedX);
    if (d.status === 'cancelled') return state(L.cancelledT, L.cancelledX(d.firm.name));
    if (d.status === 'completed') return state(L.doneT, L.doneX(d.firm.name));
    if (d.status === 'no_show') return state(L.missedT, L.missedX(d.firm.name));
    var booked = d.status === 'booked' && !moving;
    show('ycBooked', booked); show('ycPick', !booked); show('ycBring', d.bring && d.bring.length > 0);
    var ul = $('ycBringList'); ul.replaceChildren();
    (d.bring || []).forEach(function (x) { var li = D.createElement('li'); li.textContent = x; ul.appendChild(li); });
    if (booked) {
      $('ycTitle').textContent = L.booked; $('ycLede').textContent = d.firm.name;
      $('ycWhen').textContent = d.booking.when; $('ycHow').textContent = d.how.text;
      $('ycCal').href = '/api/marketplace/consult/' + encodeURIComponent(token) + '/calendar.ics';
      show('ycMove', d.canMove);
      return;
    }
    $('ycTitle').textContent = d.status === 'booked' ? L.moveTitle : L.choose;
    $('ycLede').textContent = d.status === 'booked' ? L.moveLede : L.hi(d.firstName) + L.lede(d.firm.name, d.minutes, d.how.kind);
    shown = SHOW_DAYS;
    $('ycNote').textContent = d.slots.length ? L.zone(zoneName(d.slots[0].start, d.tz)) : '';
    renderSlots();
    if (d.status === 'booked') {
      var keep = D.createElement('p'); keep.className = 'yc-row'; var kb = D.createElement('button'); kb.type = 'button'; kb.className = 'yc-link'; kb.textContent = L.keep;
      kb.addEventListener('click', function () { moving = false; render(data); }); keep.appendChild(kb); $('ycDays').appendChild(keep);
    }
  }

  $('ycMove').addEventListener('click', function () { moving = true; render(data); window.scrollTo(0, 0); });
  $('ycCancel').addEventListener('click', function () {
    if (!window.confirm(L.confirmCancel)) return;
    api('POST', '/cancel', {}).then(function (d) { moving = false; render(d); }).catch(function (e) { var err = $('ycErr'); err.textContent = e.message || L.err; err.hidden = false; show('ycPick', true); });
  });
  function askStop() { show('ycBooked', false); show('ycPick', false); show('ycBring', false); show('ycState', false); show('ycStop', true); $('ycTitle').textContent = L.stopT; $('ycLede').textContent = ''; }
  $('ycStopLink').addEventListener('click', askStop);
  $('ycStopNo').addEventListener('click', function () { location.hash = token; render(data); });
  $('ycStopGo').addEventListener('click', function () {
    api('POST', '/stop', {}).then(function (d) { data = d; words(d.lang); state(L.stoppedT, L.stoppedX); }).catch(function (e) { state(L.closedT, e.status === 404 ? L.gone : L.err); });
  });

  if (!token) { state(T.en.closedT, T.en.gone); return; }
  api('GET', '').then(function (d) { render(d); if (stopView && d.alive && !d.stopped) askStop(); }).catch(function (e) { state(T.en.closedT, e.status === 404 ? T.en.gone : T.en.err); });
})();
