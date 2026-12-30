/* The payment page of the Client Dashboard: what is paid, a choice of ways to pay, one button.
   Card numbers are never typed here. Stripe and PayPal take them on their own pages. */
(function (win) {
  var A = win.App, h = A.h, own = A.own, icon = A.icon, btn = A.btn, mini = A.mini, field = A.field, form = A.form, note = A.note, I = win.I18N;
  var WAYS = {
    card: ['card', 'Card', 'Credit or debit card', ['visa', 'mastercard', 'amex'], 'You pay on the secure page of Stripe. Climeam never sees the card number.'],
    paypal: ['wallet', 'PayPal', 'With your PayPal account. In many countries a card works too.', [], 'You sign in and pay on the secure page of PayPal.'],
    payoneer: ['bank', 'Payoneer', 'With a Payoneer balance or a card. Our team confirms it by hand.', [], '']
  };
  // The real logos of the payment companies. Keep them unchanged: full colour, same size, white ground.
  var LOGOS = { visa: ['Visa', '/brand/pay-visa.svg'], mastercard: ['Mastercard', '/brand/pay-mastercard.svg'], amex: ['American Express', '/brand/pay-amex.svg'], paypal: ['PayPal', '/brand/pay-paypal.svg'] };
  A.payLogos = function (names) { return h('span', { class: 'pay-brands', translate: 'no' }, names.map(function (n) { return logo(n, LOGOS[n][0]); })); };
  function logo(n, alt) { return h('span', { class: 'pay-logo ' + n }, h('img', { src: LOGOS[n][1], alt: alt })); }
  var chosen = null, tries = 0, timer = null;
  function money(i) { return I.money(i.total, i.currency || 'USD'); }
  function summary(i) {
    return h('aside', { class: 'pay-sum' }, h('p', { class: 'hint' }, 'To pay'), h('p', { class: 'pay-total', translate: 'no' }, money(i)), h('dl', {}, i.items.map(function (x) { return h('div', {}, h('dt', {}, own(x.name)), h('dd', { translate: 'no' }, I.money(x.total === undefined ? i.subtotal : x.total, i.currency || 'USD'))); }), i.discount ? h('div', {}, h('dt', {}, 'Discount'), h('dd', { translate: 'no' }, '-' + I.money(i.discount, i.currency || 'USD'))) : null, i.taxAmount ? h('div', {}, h('dt', {}, own(i.taxLabel)), h('dd', { translate: 'no' }, I.money(i.taxAmount, i.currency || 'USD'))) : null),
      h('p', { class: 'hint' }, I.t('Invoice {0}, due {1}', i.number, A.day(i.dueDate))));
  }
  function after(i) { return i.kind === 'subscription' ? 'The plan starts as soon as the payment is confirmed. The next month is a new invoice. Nothing is charged by itself.' : i.kind === 'credit_pack' ? 'The credits are added as soon as the payment is confirmed.' : ''; }
  function result(kind, title, text, actions) { return h('div', { class: 'pay-result ' + kind, role: 'status' }, h('span', { class: 'pay-mark' }, kind === 'wait' ? h('span', { class: 'spin' }) : icon(kind === 'good' ? 'check' : 'warn')), h('h1', {}, title), h('p', {}, text), h('div', { class: 'row' }, actions)); }
  // PayPal and Stripe send the client back with ?payment=... in the address. It is only a hint for the text: the server decides what is paid.
  function hint() { return (/[?&]payment=(sent|stopped|failed|closed)\b/.exec(win.location.search) || [])[1]; }
  function clean() { if (win.location.search) win.history.replaceState(null, '', win.location.pathname + win.location.hash); }

  // Back from the page of Stripe or PayPal: the browser may show the old page with a waiting button. Draw it new.
  win.addEventListener('pageshow', function (e) { if (e.persisted && /billing\/pay-/.test(win.location.hash)) A.render(true); });

  A.payScreen = function (id, b, api) {
    clearTimeout(timer); var i = b.invoices.filter(function (x) { return x.id === id; })[0], from = hint(); if (!i) return [note('bad', 'This invoice was not found.'), btn('Back to Billing', '#/app/billing/invoices', 'quiet')];
    var home = [btn('Go to Home', '#/app/home'), btn('All invoices', '#/app/billing/invoices', 'quiet')];
    if (i.status === 'paid') { clean(); tries = 0; return [result('good', 'Payment received', I.t('Thank you. Invoice {0} is paid.', i.number) + ' ' + I.t(i.kind === 'subscription' ? 'Your plan is active.' : i.kind === 'credit_pack' ? 'Your credits are ready.' : ''), home)]; }
    if (i.status !== 'open') return [result('bad', 'This invoice is closed', 'There is nothing to pay here.', home)];
    if (from === 'sent' && tries < 15) { tries++; timer = setTimeout(function () { if (win.location.hash === '#/app/billing/pay-' + id) A.render(true); }, 3000); return [result('wait', 'Confirming your payment', 'This takes a few seconds. You can also close this page. The payment is safe.', [btn('All invoices', '#/app/billing/invoices', 'quiet')])]; }
    var ways = A.demo ? ['card', 'paypal', 'payoneer'] : b.methods, state = (b.started || {})[id], msg = from === 'stopped' ? note('info', 'The payment was stopped. No money was taken.') : from === 'failed' ? note('bad', h('b', {}, 'The payment did not go through'), h('p', {}, 'No money was taken. Try again or choose another way to pay.')) : from === 'sent' ? note('info', h('b', {}, 'We are still waiting for the confirmation'), h('p', {}, 'Some payments take longer. Please do not pay again. Write to Climeam support if nothing changes by tomorrow.')) : null;
    clean(); if (from === 'sent') tries = 0;
    if (ways.indexOf(chosen) < 0) chosen = state && ways.indexOf('payoneer') > -1 ? 'payoneer' : ways[0];
    if (!ways.length) return [h('h1', {}, 'Payment'), h('div', { class: 'pay' }, h('div', { class: 'pay-main' }, msg, note('info', h('b', {}, 'Online payment is not connected yet'), h('p', {}, 'Climeam confirms your payment by hand. Write to support for the bank details.')), btn('Write to support', '#/app/support')), summary(i))];
    var list = h('div', { class: 'pay-ways', role: 'radiogroup', 'aria-label': 'Way to pay' }), foot = h('div', { class: 'pay-foot' });
    function pay(method) {
      if (A.demo) return new Promise(function (r) { setTimeout(r, 700); }).then(function () { return api('POST', '/demo/pay', { invoiceId: id }); }).then(function () { A.render(true); });
      return api('POST', '/api/billing/checkout', { invoiceId: id, method: method }).then(function (r) { win.location.href = r.url; return new Promise(function () { /* the page changes now */ }); });
    }
    function payoneer() {
      if (A.demo) return [btn('Pay with Payoneer (demo)', function () { return pay('payoneer'); }, 'big')];
      function send(v) { return api('POST', '/api/billing/payoneer', Object.assign({ invoiceId: id }, v && v.reference ? { reference: v.reference } : {})).then(function () { A.toast('Thank you. The team checks it.'); A.render(true); }); }
      if (state === 'reported') return [note('info', h('b', {}, 'We are checking your Payoneer payment'), h('p', {}, 'The team confirms it by hand. This page changes when it is done.'))];
      if (!b.payoneerLink) return state === 'requested' ? [note('info', h('b', {}, 'Your request has arrived'), h('p', {}, I.t('Payoneer sends a payment request to {0}. Pay it from that email.', b.profile.sendTo)))] : [btn('Ask for a Payoneer payment request', function () { return send(); }, 'big'), h('p', { class: 'hint' }, I.t('It arrives by email at {0}.', b.profile.sendTo))];
      return [h('ol', { class: 'pay-steps' }, h('li', {}, I.t('Open the Payoneer page and pay {0}.', money(i))), h('li', {}, I.t('Write {0} in the note or description.', i.number)), h('li', {}, 'Come back here and press "I have paid".')), h('a', { class: 'btn big', href: b.payoneerLink, target: '_blank', rel: 'noopener' }, 'Open Payoneer'), form([field('Payoneer payment number, if you have it', 'reference', { maxlength: 100 })], 'I have paid', send)];
    }
    function draw() {
      list.replaceChildren.apply(list, ways.map(function (k) { var w = WAYS[k], on = k === chosen; return h('label', { class: 'pay-way' + (on ? ' on' : '') }, h('input', { type: 'radio', name: 'way', value: k, checked: on, onchange: function () { chosen = k; draw(); list.querySelector('input:checked').focus(); } }), k === 'paypal' ? logo('paypal', '') : h('span', { class: 'pay-icon' }, icon(w[0])), h('span', { class: 'pay-text' }, h('b', { translate: k === 'card' ? null : 'no' }, w[1]), h('small', {}, w[2])), w[3].length ? A.payLogos(w[3]) : null); }));
      foot.replaceChildren.apply(foot, (chosen === 'payoneer' ? payoneer() : [btn(chosen === 'card' ? I.t('Pay {0} by card', money(i)) : I.t('Pay {0} with PayPal', money(i)), function () { return pay(chosen); }, 'big')]).concat(WAYS[chosen][4] && !A.demo ? h('p', { class: 'pay-safe' }, icon('shield'), h('span', {}, WAYS[chosen][4])) : null, A.demo ? h('p', { class: 'pay-safe' }, icon('shield'), h('span', {}, 'This is a demo. No money moves and no card is asked.')) : null, after(i) ? h('p', { class: 'pay-safe' }, icon('calendar'), h('span', {}, after(i))) : null).filter(Boolean));
    }
    draw();
    return [h('div', { class: 'pay-head' }, mini('Back', '#/app/billing/invoices', '', 'back'), h('h1', {}, 'How do you want to pay?')), !A.demo && b.testMode && note('warn', 'Test mode is on. No real money moves.'), msg, h('div', { class: 'pay' }, h('div', { class: 'pay-main' }, list, foot), summary(i))];
  };
})(window);
