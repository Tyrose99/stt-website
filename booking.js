/* =========================================================
   SET THE TONE LACROSSE: sign up / order panel
   Prices, times and payment are decided by the server (/api).
   Settings live in api/_lib/settings.js.
   ========================================================= */
(() => {
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const sheet = $('#sheet'), panel = $('.sheet__panel'), form = $('#bookForm'), title = $('#sheetTitle');
  const notice = $('#notice'), backBtn = $('#backBtn'), nextBtn = $('#nextBtn'), foot = $('.sheet__foot'), progress = $('#progress');
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SAVE_KEY = 'stt-checkout';
  const FIELDS = ['playerName', 'playerAge', 'position', 'level', 'parentName', 'email', 'phone', 'emergencyName', 'emergencyPhone'];
  const TITLES = { info: 'Player info', service: 'Pick a service', date: 'Date and time', pay: 'Checkout', done: 'Confirmation' };
  const SHORT = { info: 'Info', service: 'Service', date: 'Date', pay: 'Checkout' };
  // names used by the other buttons on the page
  const ALIAS = { 'Custom Stringing': 'stringing', 'STT Sandbar Showdown': 'clinics' };

  let config = null, step = 'info', busy = false, lastFocus = null, pendingService = '';
  let start = '', startLabel = '', day = '', month = '', months = {}, replace = '';

  const money = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: n % 1 ? 2 : 0 }).format(n);
  const priceText = (s) => (s.price == null ? '$XX' : money(s.price));
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
  const val = (name) => (form.elements[name]?.value || '').trim();
  const service = () => config?.services.find((s) => s.id === val('service'));
  const steps = () => ['info', 'service', ...(!service() || service().needsDate ? ['date'] : []), 'pay'];
  const store = { get() { try { return JSON.parse(sessionStorage.getItem(SAVE_KEY)); } catch { return null; } }, set(v) { try { sessionStorage.setItem(SAVE_KEY, JSON.stringify(v)); } catch {} }, clear() { try { sessionStorage.removeItem(SAVE_KEY); } catch {} } };

  /* ---------------- Load names, prices and choices ---------------- */
  let loading = null;
  const load = () => (loading ||= fetch('/api/services').then((r) => { if (!r.ok) throw new Error(); return r.json(); }).then((c) => {
    config = c;
    for (const s of c.services) { const p = $(`[data-price="${s.id}"]`); if (p) p.textContent = priceText(s); }
    for (const [name, list] of [['position', c.positions], ['level', c.levels]]) form.elements[name].append(...list.map((t) => new Option(t, t)));
    $('#options').append(...c.services.map((s) => el('label', { className: 'option' },
      el('input', { type: 'radio', name: 'service', value: s.id }), el('i'),
      el('span', {}, el('strong', { textContent: s.name }), s.blurb), el('b', { textContent: priceText(s) }))));
    $('#waiverText').textContent = c.policies.waiver;
    $('#mediaText').textContent = c.policies.media;
  }).catch((e) => { loading = null; throw e; }));

  /* ---------------- Messages ---------------- */
  const setNotice = (text = '') => { notice.textContent = text; notice.hidden = !text; if (text) form.scrollTop = 0; };
  const setError = (name, text = '') => {
    const p = $(`#e_${name}`);
    if (p) { p.textContent = text; p.classList.toggle('is-on', !!text); }
    const f = form.elements[name];
    if (f && f.classList) { f.classList.toggle('is-invalid', !!text); f.setAttribute('aria-invalid', String(!!text)); }
  };

  /* ---------------- Checks (the server checks all of this again) ---------------- */
  const phoneOk = (s) => { const n = s.replace(/\D/g, '').length; return n >= 10 && n <= 15; };
  const checks = {
    info() {
      const age = Number(val('playerAge')), e = {};
      if (!val('playerName')) e.playerName = 'Enter the player\'s name.';
      if (!val('playerAge') || !Number.isInteger(age) || age < 4 || age > 99) e.playerAge = 'Enter an age from 4 to 99.';
      if (!val('position')) e.position = 'Pick a position.';
      if (!val('level')) e.level = 'Pick an experience level.';
      if (!val('parentName') && !(age >= 18)) e.parentName = 'A parent or guardian is required for players under 18.';
      if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(val('email'))) e.email = 'Enter a valid email.';
      if (!phoneOk(val('phone'))) e.phone = 'Enter a phone number with area code.';
      if (!val('emergencyName')) e.emergencyName = 'Enter an emergency contact.';
      if (!phoneOk(val('emergencyPhone'))) e.emergencyPhone = 'Enter a phone number with area code.';
      return e;
    },
    service: () => (service() ? {} : { service: 'Pick a service to continue.' }),
    date: () => (start ? {} : { start: day ? 'Pick a time to continue.' : 'Pick a day and a time to continue.' }),
    pay() {
      const e = {};
      if (!form.elements.waiver.checked) e.waiver = 'Please agree to the waiver to continue.';
      if (!form.elements.media.checked) e.media = 'Please agree to the photo and video consent to continue.';
      return e;
    },
  };
  const ERROR_KEYS = { info: FIELDS, service: ['service'], date: ['start'], pay: ['waiver', 'media'] };
  const showErrors = (id, errors) => {
    ERROR_KEYS[id].forEach((k) => setError(k, errors[k]));
    const first = ERROR_KEYS[id].find((k) => errors[k]);
    if (!first) return true;
    const f = form.elements[first];
    if (f?.focus) f.focus({ preventScroll: true });
    ($(`#e_${first}`).closest('.field, .agree') || $(`#e_${first}`)).scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
    return false;
  };

  /* ---------------- Steps ---------------- */
  const paintFrame = () => {
    const list = steps(), at = step === 'done' ? list.length : list.indexOf(step);
    progress.replaceChildren(...list.map((id, i) => {
      const li = el('li', { textContent: SHORT[id], className: i <= at ? 'is-on' : '' });
      if (i === at) li.setAttribute('aria-current', 'step');
      return li;
    }));
    progress.hidden = step === 'done';
    title.textContent = TITLES[step];
    backBtn.hidden = step === 'info' || step === 'done';
    $('span', nextBtn).textContent = step === 'done' ? 'Back to the site' : step !== 'pay' ? 'Continue' : busy ? 'Opening payment' : 'Pay now';
    backBtn.disabled = nextBtn.disabled = busy;
  };
  const go = (id, dir = 1) => {
    step = id;
    setNotice();
    $$('.step', form).forEach((s) => {
      s.hidden = s.dataset.step !== id;
      s.classList.remove('from-right', 'from-left');
      if (!s.hidden && dir && !calm) { void s.offsetWidth; s.classList.add(dir > 0 ? 'from-right' : 'from-left'); }
    });
    form.scrollTop = 0;
    if (id === 'date') openCalendar();
    if (id === 'pay') paintSummary();
    paintFrame();
    title.focus({ preventScroll: true });
  };
  const next = () => {
    if (busy) return;
    if (step === 'done') return close();
    if (!config || !showErrors(step, checks[step]())) return;
    if (step === 'pay') return pay();
    const list = steps();
    go(list[list.indexOf(step) + 1]);
  };
  const back = () => { const list = steps(); if (!busy) go(list[Math.max(0, list.indexOf(step) - 1)], -1); };

  /* ---------------- Calendar ---------------- */
  // dates are plain 'YYYY-MM-DD' text in the business time zone; the server supplies the real moments
  const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const shiftMonth = (m, by) => { const [y, n] = m.split('-').map(Number); return new Date(Date.UTC(y, n - 1 + by, 1)).toISOString().slice(0, 7); };
  const nice = (date, opts) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...opts }).format(new Date(`${date}T12:00:00Z`));
  const slotOpen = (s) => s.open || s.start === start;
  const hasOpen = (m) => Object.values(months[m] || {}).some((d) => d.some(slotOpen));

  const fetchMonth = async (m) => {
    const id = service().id;
    const r = await fetch(`/api/availability?service=${encodeURIComponent(id)}&month=${m}`, { cache: 'no-store' });
    if (!r.ok) throw new Error();
    const { days } = await r.json();
    if (service()?.id === id) months[m] = days;
  };
  const showMonth = async (m) => {
    month = m;
    paintCalendar(true);
    try { await fetchMonth(m); } catch { if (month === m) { paintCalendar(); setNotice('Times could not be loaded. Check your connection and try again.'); } return false; }
    if (month === m) paintCalendar();
    return true;
  };
  const openCalendar = async () => {
    const m = day ? day.slice(0, 7) : thisMonth();
    if (!(await showMonth(m)) || day) return;
    // nothing left this month: start on the next one
    if (!hasOpen(m) && month === m && step === 'date') showMonth(shiftMonth(m, 1));
  };
  const paintCalendar = (isLoading) => {
    const days = months[month] || {}, [y, n] = month.split('-').map(Number);
    $('#calMonth').textContent = nice(`${month}-01`, { month: 'long', year: 'numeric' });
    $('#calPrev').disabled = month <= thisMonth();
    $('#calNext').disabled = month >= shiftMonth(thisMonth(), 3);
    const grid = $('#calDays');
    grid.classList.toggle('is-loading', !!isLoading);
    const cells = Array.from({ length: new Date(Date.UTC(y, n - 1, 1)).getUTCDay() }, () => el('span'));
    for (let d = 1; d <= new Date(Date.UTC(y, n, 0)).getUTCDate(); d++) {
      const date = `${month}-${String(d).padStart(2, '0')}`, open = (days[date] || []).some(slotOpen);
      const b = el('button', { type: 'button', className: 'day', textContent: d, disabled: !open });
      b.dataset.date = date;
      b.setAttribute('aria-label', nice(date, { weekday: 'long', month: 'long', day: 'numeric' }) + (open ? '' : ', not available'));
      b.setAttribute('aria-pressed', String(date === day));
      cells.push(b);
    }
    grid.replaceChildren(...cells);
    paintTimes();
  };
  const paintTimes = () => {
    const box = $('#times'), list = day && (months[day.slice(0, 7)] || {})[day];
    if (!list) return box.replaceChildren();
    box.replaceChildren(
      el('h3', { textContent: nice(day, { weekday: 'long', month: 'long', day: 'numeric' }) }),
      el('div', { className: 'times__grid' }, ...list.map((s) => {
        const open = slotOpen(s);
        const b = el('button', { type: 'button', className: 'time', disabled: !open }, ...(open ? [s.label] : [el('s', { textContent: s.label }), el('small', { textContent: 'Unavailable' })]));
        b.dataset.start = s.start; b.dataset.label = s.label;
        b.setAttribute('aria-pressed', String(s.start === start));
        return b;
      })));
  };
  const clearSlot = () => { start = startLabel = day = ''; };
  $('#calPrev').addEventListener('click', () => showMonth(shiftMonth(month, -1)));
  $('#calNext').addEventListener('click', () => showMonth(shiftMonth(month, 1)));
  $('#calDays').addEventListener('click', (e) => {
    const b = e.target.closest('.day');
    if (!b || b.disabled) return;
    if (day !== b.dataset.date) { day = b.dataset.date; start = startLabel = ''; }
    setError('start'); setNotice();
    $$('.day', form).forEach((d) => d.setAttribute('aria-pressed', String(d === b)));
    paintTimes();
    $('#times').scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
  });
  $('#times').addEventListener('click', (e) => {
    const b = e.target.closest('.time');
    if (!b || b.disabled) return;
    start = b.dataset.start; startLabel = b.dataset.label;
    setError('start'); setNotice();
    $$('.time', form).forEach((t) => t.setAttribute('aria-pressed', String(t === b)));
  });

  /* ---------------- Checkout ---------------- */
  const rows = (dl, list) => dl.replaceChildren(...list.filter(([, v]) => v).map(([k, v, cls]) => el('div', { className: cls || '' }, el('dt', { textContent: k }), el('dd', { textContent: v }))));
  const paintSummary = () => {
    const s = service(), noPrice = s.price == null;
    rows($('#summary'), [
      ['Player', `${val('playerName')}, age ${val('playerAge')}`], ['Position', `${val('position')}, ${val('level')}`],
      ['Parent / guardian', val('parentName')], ['Contact', `${val('email')}, ${val('phone')}`],
      ['Emergency', `${val('emergencyName')}, ${val('emergencyPhone')}`], ['Service', s.name],
      ['Date', s.needsDate && nice(day, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })], ['Time', s.needsDate && `${startLabel} (Eastern)`],
      ['Price', priceText(s)], ['Total', priceText(s), 'is-total'],
    ]);
    const note = $('#testNote');
    note.hidden = !config.testMode;
    note.textContent = 'Test mode. No real money is charged.' + (noPrice ? ` The price is not set yet, so the test payment page shows ${money(config.testAmount)}.` : '');
  };
  const snapshot = () => ({ fields: Object.fromEntries(FIELDS.map((k) => [k, val(k)])), service: val('service'), start, startLabel, day, waiver: form.elements.waiver.checked, media: form.elements.media.checked });
  const restore = (s) => {
    FIELDS.forEach((k) => { form.elements[k].value = s.fields[k] || ''; });
    form.elements.service.value = s.service;
    ({ start, startLabel, day } = s);
    form.elements.waiver.checked = s.waiver; form.elements.media.checked = s.media;
    replace = s.token || '';
    paintParentHint();
  };
  const pay = async () => {
    busy = true; setNotice(); paintFrame();
    const s = snapshot();
    let data = {};
    try {
      const r = await fetch('/api/checkout', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...s.fields, service: s.service, start: s.start, waiver: s.waiver, media: s.media, replace }),
      });
      data = await r.json();
      if (r.ok && data.url) { replace = data.token; store.set({ ...s, token: data.token }); window.location.assign(data.url); return; }
    } catch { data = { error: 'No connection. You have not been charged. Please try again.' }; }
    busy = false; paintFrame();
    if (data.code === 'already_paid') return showOrder(data.token);
    if (data.code === 'slot_taken') { start = startLabel = ''; go('date', -1); setNotice(data.error); return; }
    if (data.code === 'invalid' && data.fields) {
      const at = Object.keys(ERROR_KEYS).find((id) => ERROR_KEYS[id].some((k) => data.fields[k]));
      if (at) { if (at !== 'pay') go(at, -1); showErrors(at, data.fields); return; }
    }
    setNotice(data.error || 'Something went wrong. You have not been charged. Please try again.');
  };

  /* ---------------- Confirmation ---------------- */
  const burst = () => {
    if (calm) return;
    const box = $('#burst');
    box.replaceChildren(...Array.from({ length: 34 }, (_, i) => {
      const s = el('i');
      s.style.setProperty('--r', `${(i * 360) / 34 + Math.random() * 8}deg`);
      s.style.setProperty('--d', `${150 + Math.random() * 170}px`);
      s.style.setProperty('--c', i % 3 ? 'var(--red)' : 'var(--white)');
      return s;
    }));
    setTimeout(() => box.replaceChildren(), 1300);
  };
  const doneText = (head, sub, small) => {
    const t = $('#doneTitle');
    t.className = `done__title${small ? ' is-small' : ''}`;
    t.textContent = head; $('#doneSub').textContent = sub;
  };
  const showOrder = async (token) => {
    go('done', 0);
    $('#doneSummary').replaceChildren();
    doneText('Confirming your payment', 'This only takes a moment.', true);
    let o = null;
    for (let i = 0; i < 12; i++) {
      try {
        const r = await fetch(`/api/order?token=${encodeURIComponent(token)}`, { cache: 'no-store' });
        if (r.ok) o = await r.json();
        if (r.status === 404 || (o && o.status !== 'pending')) break;
      } catch {}
      await new Promise((r) => setTimeout(r, 1500));
    }
    if (step !== 'done') return;
    if (o?.status !== 'paid') return doneText('Not confirmed yet', 'We could not confirm the payment. If you paid, your confirmation email will arrive shortly. If not, you have not been charged.', true);
    store.clear(); replace = '';
    rows($('#doneSummary'), [
      ['Order number', o.orderNo], ['Service', o.service], ...(o.conflict ? [] : [['Date', o.date], ['Time', o.time], ['Location', o.location]]),
      ['Paid', money(o.amount) + (o.test ? ' (test)' : '')],
    ]);
    if (o.conflict) return doneText('Payment received', 'That time was taken before your payment finished. STT will contact you to pick a new one.', true);
    doneText(o.date ? 'You\'re booked!!' : 'Order confirmed!!', 'A confirmation email is on its way.');
    if (!calm) $('#doneTitle').classList.add('is-slam');
    burst();
  };

  /* ---------------- Open / close ---------------- */
  const reset = () => { form.reset(); clearSlot(); months = {}; replace = ''; Object.values(ERROR_KEYS).flat().forEach((k) => setError(k)); paintParentHint(); };
  const show = () => {
    if (sheet.classList.contains('is-open')) return;
    lastFocus = document.activeElement;
    sheet.inert = false;
    sheet.classList.add('is-open');
    sheet.setAttribute('aria-hidden', 'false');
    window.STT.lockScroll();
  };
  const open = async (name) => {
    if (step === 'done') reset();
    pendingService = ALIAS[name] || name;
    window.STT.skipIntro();
    show(); go('info', 0);
    setTimeout(() => title.focus({ preventScroll: true }), 60);
    try {
      await load();
      const saved = store.get();
      if (saved && !val('playerName')) restore(saved);
      if (config.services.some((s) => s.id === pendingService) && val('service') !== pendingService) {
        form.elements.service.value = pendingService; clearSlot(); months = {};
      }
      paintFrame();
    } catch { setNotice('Sign up could not load. Check your connection, then close and open this again.'); }
  };
  const close = () => {
    if (busy || !sheet.classList.contains('is-open')) return;
    sheet.classList.remove('is-open');
    sheet.setAttribute('aria-hidden', 'true');
    sheet.inert = true;
    setTimeout(() => sheet.classList.remove('is-return'), 500);
    window.STT.unlockScroll();
    if (lastFocus?.focus) lastFocus.focus({ preventScroll: true });
  };

  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-register]') || e.target.closest('.card--service')?.querySelector('[data-register]');
    if (t) { e.preventDefault(); open(t.dataset.register); return; }
    if (e.target.closest('[data-close]')) close();
  });
  document.addEventListener('keydown', (e) => {
    if (!sheet.classList.contains('is-open')) return;
    if (e.key === 'Escape') close();
    if (e.key === 'Tab') {
      const f = $$('button, input, select, summary', panel).filter((n) => n.offsetParent !== null && !n.disabled);
      const at = document.activeElement;
      if (e.shiftKey && (at === f[0] || at === title)) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && at === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  });
  form.addEventListener('submit', (e) => { e.preventDefault(); next(); });
  backBtn.addEventListener('click', back);

  const paintParentHint = () => { $('#parentHint').textContent = Number(val('playerAge')) >= 18 ? '(optional)' : '(required under 18)'; };
  form.addEventListener('input', (e) => {
    const { name } = e.target;
    setError(name);
    if (name === 'playerAge') { paintParentHint(); setError('parentName'); }
    if (name === 'service') { clearSlot(); months = {}; paintFrame(); }
  });

  // browser "back" from the payment page can bring this page back exactly as it was left
  window.addEventListener('pageshow', (e) => { if (e.persisted && busy) { busy = false; paintFrame(); } });

  /* ---------------- Coming back from the payment page ---------------- */
  const query = new URLSearchParams(window.location.search), token = query.get('order');
  if (token) {
    window.history.replaceState(null, '', window.location.pathname);
    sheet.classList.add('is-return');
    show();
    if (!query.has('cancelled')) { load().catch(() => {}); showOrder(token); } else {
      load().then(() => {
        const saved = store.get();
        if (!saved) { go('info', 0); setNotice('Checkout was not finished and you were not charged. Please start again.'); return; }
        restore(saved); replace = token;
        go('pay', 0);
        setNotice('Checkout was not finished and you were not charged. Everything you entered is still here.');
      }).catch(() => { go('info', 0); setNotice('Checkout was not finished and you were not charged.'); });
    }
  } else load().catch(() => {});
})();
