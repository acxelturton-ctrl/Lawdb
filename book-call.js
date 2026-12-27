// The calendar on /book-a-call: pick a day, pick a time, type a name and an email, all on LawDB. The times and the booking go through /api/book-call (src/routes/book-call.js), so
// nothing of Calendly's is loaded here. When that cannot finish the job, Calendly's own calendar is put in its place, so there is always a way to book.
(function(){
  var box = document.getElementById('bkCal'); if(!box) return;
  var $ = function(id){ return document.getElementById(id); };
  var pick = $('bkPick'), form = $('bkForm'), note = $('bkNote'), grid = $('bkDays'), slots = $('bkSlots'), title = $('bkMonth'), prev = $('bkPrev'), next = $('bkNext'), zoneBox = $('bkZone');
  var ZONES = [['America/Vancouver','Pacific Time'],['America/Edmonton','Mountain Time'],['America/Regina','Saskatchewan Time'],['America/Winnipeg','Central Time'],['America/Toronto','Eastern Time'],['America/Halifax','Atlantic Time'],['America/St_Johns','Newfoundland Time']];
  var zone = 'America/Toronto', times = [], got = 0, more = true, busy = false, month = '', day = '', chosen = '', off = false;
  try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone || zone; } catch(e){}

  function fmt(o){ o.timeZone = zone; return new Intl.DateTimeFormat('en-CA', o); }
  function plain(o){ o.timeZone = 'UTC'; return new Intl.DateTimeFormat('en-CA', o); } // for a calendar day, which has no time zone
  function at(key){ return new Date(key + (key.length === 7 ? '-01' : '') + 'T12:00:00Z'); }
  function el(tag, cls, text){ var n = document.createElement(tag); if(cls) n.className = cls; if(text != null) n.textContent = text; return n; }
  function step(key, n){ var d = at(key); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); }
  function clock(t){ return fmt({ hour: 'numeric', minute: '2-digit' }).format(new Date(t)); }
  function zoneName(){ for(var i = 0; i < ZONES.length; i++) if(ZONES[i][0] === zone) return ZONES[i][1]; return zone.split('/').pop().replace(/_/g, ' ') + ' time'; }
  function when(t){ return fmt({ weekday: 'long', month: 'long', day: 'numeric' }).format(new Date(t)) + ' at ' + clock(t) + ' (' + zoneName() + ')'; }
  function say(text){ note.textContent = text || ''; note.hidden = !text; }

  // the open times, in days of the visitor's own time zone
  function keyer(){ var f = fmt({ year: 'numeric', month: '2-digit', day: '2-digit' }); return function(t){ var p = {}; f.formatToParts(new Date(t)).forEach(function(x){ p[x.type] = x.value; }); return p.year + '-' + p.month + '-' + p.day; }; }
  function byDay(){ var key = keyer(), out = {}; times.forEach(function(t){ var k = key(t); (out[k] = out[k] || []).push(t); }); return out; }

  function load(){
    busy = true;
    return fetch('/api/book-call/times?w=' + got, { headers: { accept: 'application/json' } }).then(function(r){ if(!r.ok) throw 0; return r.json(); }).then(function(d){
      if(!d.ready) throw 0;
      busy = false; got++; more = !!d.more;
      times = times.concat(d.times.filter(function(t){ return times.indexOf(t) < 0 && Date.parse(t) > Date.now(); }));
      if(d.asks) form.elements.about.required = !!d.asks.required; else $('bkAbout').hidden = true;
      return d;
    }).catch(function(){ busy = false; if(got) more = false; else { useCalendly(); throw 0; } });
  }

  function draw(){
    var days = byDay(), keys = Object.keys(days).sort();
    if(!keys.length){ say('There are no open times right now. Email info@lawdb.ca and we will find one.'); pick.hidden = true; return; }
    if(!month) month = keys[0].slice(0, 7);
    if(!days[day] || day.slice(0, 7) !== month) day = keys.filter(function(k){ return k.slice(0, 7) === month; })[0] || '';
    title.textContent = plain({ month: 'long', year: 'numeric' }).format(at(month));
    prev.disabled = month <= keys[0].slice(0, 7);
    next.disabled = !more && month >= keys[keys.length - 1].slice(0, 7);
    grid.textContent = '';
    var first = at(month), last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate(), today = keyer()(Date.now()), from = 1, i;
    if(today.slice(0, 7) === month) from = Math.max(1, parseInt(today.slice(8), 10) - at(today).getUTCDay()); // weeks that are over are left out, so the open days come first
    for(i = 0; from === 1 && i < first.getUTCDay(); i++) grid.appendChild(el('span'));
    for(i = from; i <= last; i++) (function(n){
      var k = month + '-' + (n < 10 ? '0' : '') + n, open = days[k], b = el(open ? 'button' : 'span', 'bk-day', n);
      if(open){
        b.type = 'button'; b.dataset.day = k; b.setAttribute('aria-pressed', k === day);
        b.setAttribute('aria-label', plain({ weekday: 'long', month: 'long', day: 'numeric' }).format(at(k)) + ', ' + open.length + (open.length === 1 ? ' time' : ' times'));
      }
      grid.appendChild(b);
    })(i);
    slots.textContent = '';
    slots.appendChild(el('h3', 'bk-dayname', day ? plain({ weekday: 'long', month: 'long', day: 'numeric' }).format(at(day)) : 'No open times this month'));
    var parts = [['Morning', 0, 12], ['Afternoon', 12, 17], ['Evening', 17, 24]], hour = fmt({ hour: 'numeric', hourCycle: 'h23' });
    parts.forEach(function(p){
      var list = (days[day] || []).filter(function(t){ var h = parseInt(hour.format(new Date(t)), 10); return h >= p[1] && h < p[2]; });
      if(!list.length) return;
      slots.appendChild(el('p', 'bk-part', p[0]));
      var row = el('div', 'bk-times'); list.forEach(function(t){ var b = el('button', 'bk-time', clock(t)); b.type = 'button'; b.dataset.at = t; row.appendChild(b); }); slots.appendChild(row);
    });
  }

  function go(n){
    if(busy) return;
    var to = step(month, n), have = Object.keys(byDay()).some(function(k){ return k.slice(0, 7) >= step(to, 1); });
    // the next stretch of days is fetched only when somebody looks that far
    if(n > 0 && more && !have){ next.disabled = true; load().then(function(){ var ks = Object.keys(byDay()).sort(), end = ks[ks.length - 1].slice(0, 7); if(to <= end) month = to; draw(); }, function(){}); return; }
    month = to; draw();
  }

  function showForm(t){
    chosen = t; $('bkChosen').textContent = when(t); say('');
    pick.hidden = true; form.hidden = false; box.scrollIntoView({ block: 'start' }); $('bkChosen').focus({ preventScroll: true }); // not the name box: that would bring up a phone's keyboard over the form
  }
  function back(){ form.hidden = true; pick.hidden = false; draw(); }

  // Calendly's own calendar, only when ours cannot be used
  function useCalendly(){
    if(off) return; off = true;
    pick.hidden = true; form.hidden = true;
    var cal = $('calendlyWidget'), s = el('script'); cal.hidden = false; $('bkAlt').hidden = false;
    s.src = 'https://assets.calendly.com/assets/external/widget.js'; s.async = true;
    s.onload = function(){ window.Calendly.initInlineWidget({ url: cal.dataset.url, parentElement: cal, prefill: { name: form.elements.name.value, email: form.elements.email.value } }); };
    document.head.appendChild(s);
  }

  grid.addEventListener('click', function(e){ var b = e.target.closest('[data-day]'); if(!b) return; day = b.dataset.day; draw(); var n = grid.querySelector('[data-day="' + day + '"]'); if(n) n.focus({ preventScroll: true }); });
  slots.addEventListener('click', function(e){ var b = e.target.closest('[data-at]'); if(b) showForm(b.dataset.at); });
  prev.addEventListener('click', function(){ go(-1); }); next.addEventListener('click', function(){ go(1); });
  $('bkBack').addEventListener('click', back);
  if(!ZONES.some(function(z){ return z[0] === zone; })) ZONES.unshift([zone, zoneName()]);
  ZONES.forEach(function(z){ var o = el('option', '', z[1]); o.value = z[0]; o.selected = z[0] === zone; zoneBox.appendChild(o); });
  zoneBox.addEventListener('change', function(){ zone = zoneBox.value; month = ''; day = ''; draw(); });

  form.addEventListener('submit', function(e){
    e.preventDefault();
    var send = $('bkSend'), f = form.elements, q = new URLSearchParams(location.search);
    if(send.disabled) return;
    send.disabled = true; send.textContent = 'Booking…'; say('');
    fetch('/api/book-call', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ start: chosen, name: f.name.value, email: f.email.value, about: f.about.value, zone: zone, botcheck: f.botcheck.checked, utm: { source: q.get('utm_source'), medium: q.get('utm_medium'), campaign: q.get('utm_campaign') } }) })
      .then(function(r){ return r.json().catch(function(){ return {}; }).then(function(d){ return { ok: r.ok && d.ok, d: d }; }); }, function(){ return { ok: false, d: { code: 'unsure', error: 'We could not confirm that. If an invite reaches your email in a few minutes, you are booked. If not, please pick a time below.' } }; })
      .then(function(r){
        send.disabled = false; send.textContent = 'Book my call';
        if(r.ok){
          form.hidden = true; $('bkWhen').textContent = when(chosen); $('bkWhen').hidden = false; say('You’re booked for ' + when(chosen) + '.');
          window.dispatchEvent(new CustomEvent('lawdb:booked')); return;
        }
        say(r.d.error || 'Something went wrong. Please try again.');
        if(r.d.code === 'taken'){ times = times.filter(function(t){ return t !== chosen; }); back(); }
        else if(r.d.code === 'off' || r.d.code === 'unsure') useCalendly();
      });
  });

  load().then(function(){ if(!times.length && more) return load(); }).then(function(){ if(off) return; $('bkWait').hidden = true; pick.hidden = false; draw(); }).catch(function(){}).then(function(){ $('bkWait').hidden = true; });
})();
