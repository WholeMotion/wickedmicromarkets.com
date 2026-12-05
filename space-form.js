/* Wicked Micro Markets website: the "Request a free site walk" form (Lucas, Nov 25, task 536; Sam's redesign Nov 27 adds the fit
   quiz answers, saved as a "Fit quiz" line). Saves to the existing waitlist
   table with the same anonymous insert the other website forms use, marked "Wicked Micro Markets space" so HQ shows it on the
   vending Outreach & leads tab (src/lib/wmm-site-leads.ts reads it back). Nothing is emailed from here and nothing is promised:
   the vending team reads it and Sam or Lucas write back. */
(function (root) {
  'use strict';
  var SB = 'https://qriqixvbiyzofdybndfo.supabase.co';
  var KEY = 'sb_publishable_Y_tKNLLO9BLRfP0AMSPjcw_9sNi3_hb';
  var KIND = 'Wicked Micro Markets space';
  var TYPES = ['Apartment building', 'Office', 'Hotel', 'Gym or studio', 'Campus or school', 'Hospital or senior living', 'Other'];
  var PEOPLE = ['Under 50', '50 to 150', '150 to 500', 'Over 500', 'Not sure'];
  var GOOD_EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

  function clean(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }

  // Common slips in the big email providers (Forge, Nov 30). A request with "gmial.com" or "gmail.con" can never be answered,
  // so the form asks once; sending the same address again goes through as typed.
  var TYPO_DOMAINS = {
    'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gnail.com': 'gmail.com', 'gamil.com': 'gmail.com',
    'gmail.co': 'gmail.com', 'gmail.con': 'gmail.com', 'gmail.cm': 'gmail.com', 'gmail.om': 'gmail.com', 'gmaill.com': 'gmail.com', 'gmail.comm': 'gmail.com',
    'yahoo.co': 'yahoo.com', 'yahoo.con': 'yahoo.com', 'yaho.com': 'yahoo.com', 'yahooo.com': 'yahoo.com',
    'hotmal.com': 'hotmail.com', 'hotmial.com': 'hotmail.com', 'hotmail.co': 'hotmail.com', 'hotmail.con': 'hotmail.com',
    'outlok.com': 'outlook.com', 'outlook.co': 'outlook.com', 'outlook.con': 'outlook.com',
    'icloud.co': 'icloud.com', 'icloud.con': 'icloud.com', 'iclod.com': 'icloud.com',
    'aol.co': 'aol.com', 'aol.con': 'aol.com', 'maine.rr.co': 'maine.rr.com',
  };

  /** The likely meant address for a slipped provider domain ("sam@gmial.com" -> "sam@gmail.com"), or '' when it looks fine. */
  function suggestEmail(email) {
    var e = clean(email).toLowerCase(), at = e.lastIndexOf('@');
    if (at < 1) return '';
    var fix = TYPO_DOMAINS[e.slice(at + 1)];
    return fix ? clean(email).slice(0, at) + '@' + fix : '';
  }

  // A number we can call back (Forge, Dec 5): a US number has 10 digits (11 with a leading 1); one starting with "+" is
  // from abroad, 8 to 15 digits. Seven digits is a local number missing its area code, so ask for that by name.
  function phoneCheck(phone) {
    var wrong = 'That phone number doesn’t look right. Leave it blank if you’d rather.';
    if (!/^[0-9+().\-\s]{7,25}$/.test(phone) || phone.lastIndexOf('+') > 0) return wrong;
    var digits = phone.replace(/\D/g, '');
    if (phone.charAt(0) === '+') return digits.length >= 8 && digits.length <= 15 ? '' : wrong;
    if (digits.length === 7) return 'Please add the area code (207 for most of Southern Maine) so we can call you back.';
    if (digits.length === 10 || (digits.length === 11 && digits.charAt(0) === '1')) return '';
    return wrong;
  }

  /** Check the fields. Returns { ok:true, value } or { ok:false, field, message }. */
  function check(f, opts) {
    var name = clean(f.name), email = clean(f.email), phone = clean(f.phone), place = clean(f.place), town = clean(f.town);
    var type = clean(f.type), people = clean(f.people), fit = clean(f.fit).slice(0, 120);
    if (!place) return { ok: false, field: 'place', message: 'What is the place called?' };
    if (!town) return { ok: false, field: 'town', message: 'Which town is it in?' };
    if (TYPES.indexOf(type) < 0) return { ok: false, field: 'type', message: 'Pick the kind of place.' };
    if (!name) return { ok: false, field: 'name', message: 'Please tell us your name.' };
    if (!GOOD_EMAIL.test(email) || email.length > 254) return { ok: false, field: 'email', message: 'That email doesn’t look quite right. Mind checking it?' };
    var meant = suggestEmail(email);
    if (meant && !(opts && opts.keepEmail === email)) return { ok: false, field: 'email', suggest: meant, message: 'Did you mean ' + meant + '? Fix it, or send again to keep it as typed.' };
    var phoneProblem = phone ? phoneCheck(phone) : '';
    if (phoneProblem) return { ok: false, field: 'phone', message: phoneProblem };
    return { ok: true, value: { name: name.slice(0, 60), email: email, phone: phone.slice(0, 25), place: place.slice(0, 80), town: town.slice(0, 60), type: type, people: PEOPLE.indexOf(people) >= 0 ? people : 'Not sure', fit: fit } };
  }

  /** The row to save (existing waitlist columns plus the free-text details column). */
  function row(v) {
    var details = [KIND, 'Place: ' + v.place, 'Town: ' + v.town, 'Type: ' + v.type, 'People a day: ' + v.people, 'Contact: ' + v.name, 'Phone: ' + (v.phone || 'none given')].concat(v.fit ? ['Fit quiz: ' + v.fit] : []).join('\n').slice(0, 800);
    return { name: ('Wicked Micro Markets: ' + v.place).slice(0, 80), email: v.email, phone: v.phone || null, wants_to_test: false, details: details };
  }

  // A phone on one bar of signal can leave a request hanging with "Sending…" for minutes (Forge, Dec 1). After this long the
  // send is given up and the visitor is offered the email route below; the request may still have arrived (HQ keeps one per email).
  var SEND_TIMEOUT_MS = 15000;

  /** Save once. Resolves { saved:true, already:bool } or rejects (also after SEND_TIMEOUT_MS with no answer). */
  function save(v, fetcher, timeoutMs) {
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer;
    var gaveUp = new Promise(function (_, reject) {
      timer = setTimeout(function () { if (ctl) ctl.abort(); reject(new Error('timeout')); }, timeoutMs || SEND_TIMEOUT_MS);
    });
    var sent = fetcher(SB + '/rest/v1/waitlist', {
      method: 'POST',
      headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify(row(v)),
      signal: ctl ? ctl.signal : undefined,
    }).then(function (res) {
      if (res.ok) return { saved: true, already: false };
      if (res.status === 409) return { saved: true, already: true };
      throw new Error('status ' + res.status);
    });
    return Promise.race([sent, gaveUp]).then(function (r) { clearTimeout(timer); return r; }, function (e) { clearTimeout(timer); throw e; });
  }

  var INBOX = 'hello@wickedmicromarkets.com';

  /** When the send fails (no signal, a hiccup), an email link with the whole request already written, so the visitor
   *  sends it from their own mail app instead of typing it again (Forge, Dec 1). Only what they typed; nothing else. */
  function mailto(v) {
    var body = ['Hi, I would like a free site walk.', '', 'Place: ' + v.place, 'Town: ' + v.town, 'Kind of place: ' + v.type,
      'People there on a normal day: ' + v.people, 'Name: ' + v.name, 'Email: ' + v.email, 'Phone: ' + (v.phone || 'none given')]
      .concat(v.fit ? ['Fit quiz: ' + v.fit] : []).join('\n');
    return 'mailto:' + INBOX + '?subject=' + encodeURIComponent('Free site walk: ' + v.place) + '&body=' + encodeURIComponent(body);
  }

  /** Counts a finished request in Google Analytics as "generate_lead" (Lucas, Nov 25). Never sends what was typed. */
  function lead(w, already) {
    try { if (w && typeof w.gtag === 'function' && !already) w.gtag('event', 'generate_lead', { form_name: 'space' }); } catch (e) { /* analytics must never break the form */ }
  }

  // Keeps what the visitor typed for this tab only (Forge, Nov 30 late): tapping "Privacy and terms", a reload or a phone
  // dropping the page in the background no longer empties a half-filled form. sessionStorage, so it is gone when the tab
  // closes; cleared the moment the request is saved; never sent anywhere.
  var DRAFT_KEY = 'wmm-space-draft';
  var DRAFT_FIELDS = ['place', 'town', 'type', 'people', 'name', 'email', 'phone', 'fit'];

  /** The fields worth keeping, as a small object ({} when nothing is typed). */
  function draftOf(get) {
    var out = {};
    DRAFT_FIELDS.forEach(function (n) { var v = String(get(n) == null ? '' : get(n)).slice(0, 254); if (v.trim()) out[n] = v; });
    return out;
  }

  /** Puts a kept draft back, only into fields that are still empty (a town filled by the map card wins). Returns how many. */
  function restore(draft, field) {
    var n = 0;
    if (!draft || typeof draft !== 'object') return 0;
    DRAFT_FIELDS.forEach(function (k) {
      var el = field(k), v = draft[k];
      if (!el || typeof v !== 'string' || !v) return;
      var isSelect = el.tagName === 'SELECT';
      // A list still on its first choice ("Choose one", "Not sure") counts as untouched.
      if (isSelect ? (el.selectedIndex > 0 && el.value) : el.value) return;
      if (isSelect && !Array.prototype.some.call(el.options, function (o) { return o.value === v; })) return;
      el.value = v.slice(0, 254); n++;
    });
    return n;
  }

  function store(w) { try { return w && w.sessionStorage; } catch (e) { return null; } }

  var api = { lead: lead, draftOf: draftOf, restore: restore, DRAFT_KEY: DRAFT_KEY, check: check, suggestEmail: suggestEmail, row: row, save: save, mailto: mailto, SEND_TIMEOUT_MS: SEND_TIMEOUT_MS, TYPES: TYPES, PEOPLE: PEOPLE, KIND: KIND };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!root || !root.document) return;

  function wire(form) {
    var ok = form.querySelector('.ok'), err = form.querySelector('.err'), btn = form.querySelector('button[type=submit]');
    var label = btn.textContent;
    var askedAbout = ''; // the slipped email we already asked about once
    var field = function (n) { return form.querySelector('[name=' + n + ']'); };
    var ss = store(root);
    try { if (ss) restore(JSON.parse(ss.getItem(DRAFT_KEY) || 'null'), field); } catch (e) { /* a broken draft is simply ignored */ }
    // A kept fit quiz result brings back its "We filled in your quiz answers" note too.
    var fitNote = form.querySelector('.fit-note'), fitEl = field('fit');
    if (fitNote && fitEl && fitEl.value) fitNote.classList.add('on');
    function keep() {
      if (!ss || form.classList.contains('sent')) return;
      try {
        var d = draftOf(function (n) { var el = field(n); return el ? el.value : ''; });
        if (Object.keys(d).length) ss.setItem(DRAFT_KEY, JSON.stringify(d)); else ss.removeItem(DRAFT_KEY);
      } catch (e) { /* storage full or blocked: the form still works */ }
    }
    form.addEventListener('change', keep);
    function done(already) {
      form.classList.add('sent');
      try { if (ss) ss.removeItem(DRAFT_KEY); } catch (e) { /* nothing to clear */ }
      lead(root, already);
      ok.textContent = already ? 'We already have a request from that email, so you are on our list. Write to hello@wickedmicromarkets.com to add anything.' : 'Thank you. We read every request ourselves and will write back about your space.';
      ok.hidden = false;
      err.hidden = true;
      // The form folds down to this note, so on a phone the visitor would be left looking at the footer (Forge, Nov 29).
      ok.focus({ preventScroll: true });
      if (ok.scrollIntoView) ok.scrollIntoView({ block: 'center' });
    }
    // A field problem is written right under that field, not under the button (Forge, Dec 5): on a phone the
    // button sits far below the first fields, so the visitor saw an empty, focused box and no reason.
    function clearHint(el) {
      if (!el || !el.removeAttribute) return;
      el.removeAttribute('aria-invalid');
      var hint = el.parentNode && el.parentNode.querySelector && el.parentNode.querySelector('.field-err');
      if (hint) hint.parentNode.removeChild(hint);
      if (el.getAttribute && el.getAttribute('aria-describedby') === 'field-err-' + el.name) el.removeAttribute('aria-describedby');
    }
    function showHint(el, message) {
      var hint = root.document.createElement('span');
      hint.className = 'field-err';
      hint.id = 'field-err-' + el.name;
      hint.textContent = message;
      el.parentNode.appendChild(hint);
      el.setAttribute('aria-invalid', 'true');
      el.setAttribute('aria-describedby', hint.id);
    }
    form.addEventListener('input', function (e) { clearHint(e.target); err.hidden = true; keep(); });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      form.querySelectorAll('[aria-invalid]').forEach(clearHint);
      err.hidden = true;
      var hp = form.querySelector('[name=website2]');
      if (hp && hp.value) return; // a bot filled the hidden field
      var get = function (n) { var el = form.querySelector('[name=' + n + ']'); return el ? el.value : ''; };
      var res = check({ name: get('name'), email: get('email'), phone: get('phone'), place: get('place'), town: get('town'), type: get('type'), people: get('people'), fit: get('fit') }, { keepEmail: askedAbout });
      if (!res.ok) {
        if (res.suggest) askedAbout = clean(get('email'));
        var bad = form.querySelector('[name=' + res.field + ']');
        if (bad && bad.type !== 'hidden') {
          showHint(bad, res.message);
          bad.focus({ preventScroll: true });
          if (bad.scrollIntoView) bad.scrollIntoView({ block: 'center' });
        } else {
          err.textContent = res.message;
          err.hidden = false;
        }
        return;
      }
      btn.disabled = true;
      btn.textContent = 'Sending…';
      save(res.value, root.fetch.bind(root)).then(function (r) { done(r.already); }).catch(function () {
        // The draft stays kept, so "try again" needs no retyping; the link hands the same request to their mail app.
        err.textContent = 'That didn’t go through. Check your connection and try again, or ';
        var a = root.document.createElement('a');
        a.href = mailto(res.value);
        a.className = 'mail-it';
        a.textContent = 'email it to us instead';
        err.appendChild(a);
        err.appendChild(root.document.createTextNode(' (your details are already written in).'));
        err.hidden = false;
      }).then(function () {
        btn.disabled = false;
        btn.textContent = label;
      });
    });
  }
  function start() { root.document.querySelectorAll('form[data-space]').forEach(wire); }
  if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', start); else start();
})(typeof window !== 'undefined' ? window : null);
