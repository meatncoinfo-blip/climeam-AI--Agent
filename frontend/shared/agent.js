// The built-in rules agent. It needs no AI provider. It answers only from the business's own information,
// books, takes orders, saves leads and calls a person when it is not sure.
// It powers the sample chats on the website, and real website chat until an AI provider is connected.
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(require('./slots')); else (root.Climeam = root.Climeam || {}).agent = make(root.Climeam.slots); })(typeof self !== 'undefined' ? self : this, function (S) {
  const STOP = new Set('a an and are at be by can could do does for from have how i in is it me my of on or our please the there this to want we what when where which will with would you your hi hello much many get need like'.split(' '));
  const words = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w && !STOP.has(w)).map((w) => w.length > 4 ? w.replace(/(ing|es|s)$/, '') : w);
  const SYMBOL = { USD: '$', GBP: '£', EUR: '€', BDT: '৳', AUD: 'A$', INR: '₹' };
  function money(n, currency) { const v = Number(n); return (SYMBOL[currency] || currency + ' ') + v.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 }); }
  function findProducts(p, text) {
    const said = new Set(words(text));
    return (p.products || []).filter((x) => x.active !== false).map((x) => { const w = words(x.name), hit = w.filter((y) => said.has(y)).length; return { x, score: hit / Math.max(w.length, 1), hit }; })
      .filter((r) => r.hit).sort((a, b) => b.hit - a.hit || b.score - a.score).filter((r, i, all) => r.hit === all[0].hit).map((r) => r.x);
  }
  function findFaq(p, text) {
    const said = new Set(words(text)); let best = null;
    for (const f of p.faqs || []) { const w = [...new Set(words(f.q))], hit = w.filter((y) => said.has(y)).length; if (w.length && hit >= Math.min(2, w.length) && hit / w.length >= .5 && (!best || hit > best.hit)) best = { hit, f }; }
    return best && best.f;
  }
  const PHONE = /(\+?\d[\d\s().-]{6,17}\d)/, EMAIL = /[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}/i;
  function readPhone(t) { const m = PHONE.exec(t.replace(/\d{4}-\d{2}-\d{2}/g, '')); const d = m && m[1].replace(/\D/g, ''); return d && d.length >= 8 && d.length <= 15 ? m[1].trim() : null; }
  function readName(t) {
    let s = t.replace(EMAIL, ' ').replace(PHONE, ' ').replace(/\b(my name is|name is|i am|i'm|this is|it is|it's|call me|phone|number|email|and my|and)\b/gi, ' ').replace(/[^\p{L}\p{M}\s.'-]/gu, ' ').replace(/\s+/g, ' ').trim().replace(/^[.'\- ]+|[.'\- ]+$/g, '');
    return s && s.length <= 60 && s.split(' ').length <= 5 && !/^(yes|no|ok|okay|sure|thanks|thank you|hello|hi|hey|please)$/i.test(s) ? s : null;
  }
  const HUMAN = /\b(human|real person|person|agent|staff|manager|someone|call me|talk to|speak to)\b/i;
  const BOT = /\b(are|r) (you|u) (a |an )?(real |live )?(bot|robot|ai|machine|human|person|computer)\b|\bis this (a |an )?(real )?(bot|robot|ai|human|person)\b/i;
  const UPSET = /\b(complain|complaint|refund|angry|terrible|awful|worst|scam|lawyer|legal|disgusting|rude|unacceptable)\b/i;
  const HEALTH = /\b(pain|hurts?|bleed\w*|swollen|swelling|infect\w*|fever|symptom\w*|medicine|medication|antibiotic\w*|dose|dosage|prescri\w*|diagnos\w*|pregnan\w*|allerg\w*|emergency|broken tooth|side effect\w*)\b/i;
  const NO = /^\s*(no|nope|cancel|stop|never ?mind|not now)\b/i, YES = /^\s*(yes|yeah|yep|ok|okay|sure|confirm|correct|please do|go ahead)\b/i;

  // Returns { text, state, actions, intent }. Actions: lead, booking, order, handover, optout.
  function reply(p, state, message, now) {
    const st = Object.assign({ data: {} }, state, { data: Object.assign({}, state && state.data) }), t = String(message).trim(), actions = [], cur = p.currency || 'USD', can = p.can || { booking: true, orders: true };
    const out = (text, intent) => ({ text, state: st, actions, intent });
    const phone = readPhone(t), mail = EMAIL.exec(t);
    if (phone && !st.phone) st.phone = phone;
    if (mail && !st.email) st.email = mail[0];
    const lead = (interest) => { if ((st.phone || st.email) && !st.leadSaved) { st.leadSaved = true; actions.push({ type: 'lead', name: st.name || null, phone: st.phone || null, email: st.email || null, interest: interest || null }); } };
    const handover = (reason, text) => { st.flow = null; actions.push({ type: 'handover', reason }); lead(reason); return out(text, 'handover'); };

    if (/^\s*(stop|unsubscribe)\s*$/i.test(t) && !st.flow) { actions.push({ type: 'optout' }); return out('You will not get any more offers from us. You can still write here any time.', 'optout'); }
    if (p.healthRules && HEALTH.test(t)) return handover('Health question', 'I am sorry you are dealing with this. I cannot give medical advice. A member of the team will answer you here as soon as possible. If it is an emergency, please call your local emergency number now.' + (p.phone ? ' You can also call us on ' + p.phone + '.' : ''));
    if (UPSET.test(t)) return handover('Complaint', 'I am sorry about this. I have passed your chat to a member of the team, with everything you wrote, so you do not need to repeat it.');
    if (BOT.test(t)) return out('I am an AI assistant, not a person. I can help right away, or I can ask a member of the team to join. What would you like?', 'ai');
    if (HUMAN.test(t) && !st.flow) return handover('Asked for a person', 'Of course. I have asked a member of the team to join this chat.' + (st.phone || st.email ? '' : ' If you leave a phone number or email, they can also reach you if you go offline.'));

    if (st.flow && NO.test(t)) { st.flow = null; st.data = {}; return out('No problem, I stopped that. What else can I help with?', 'cancel'); }
    if (st.flow === 'booking') return bookingStep();
    if (st.flow === 'order') return orderStep();

    const found = findProducts(p, t), one = found.length === 1 ? found[0] : null;
    const wantsBook = /\b(book|booking|appointment|reserve|reservation|table|slot|schedule|test drive|visit)\b/i.test(t), wantsBuy = /\b(order|buy|deliver to|send me|purchase|i want|i need|add)\b/i.test(t), asksPrice = /\b(prices?|costs?|how much|fees?|charges?|rates?|menu|list)\b/i.test(t);
    if (wantsBook && can.booking) { st.flow = 'booking'; st.data = {}; if (one) st.data.service = one.name; return bookingStep(true); }
    if (wantsBuy && !asksPrice && can.orders && (p.products || []).some((x) => x.kind === 'product')) { st.flow = 'order'; st.data = { items: [] }; return orderStep(true); }
    if (/\b(deliver\w*|shipping|courier|cod|cash on delivery)\b/i.test(t) && p.delivery) return out(p.delivery, 'delivery');
    if (/\b(pay|payment|card|cash|bkash|nagad)\b/i.test(t) && p.payment) return out(p.payment, 'payment');
    if (/\b(hours?|open|opening|close|closed|closing)\b/i.test(t)) return out('We are open ' + S.hoursText(p.hours) + '.', 'hours');
    if (/\b(where|address|location|located|directions?|find you)\b/i.test(t) && p.address) return out('We are at ' + p.address + '.', 'address');
    const faq = findFaq(p, t);
    if (faq && !(asksPrice && found.length)) return out(faq.a, 'faq');
    if (found.length) {
      st.interest = found[0].name; lead(found[0].name);
      const list = found.slice(0, 4).map((x) => x.name + (x.price == null ? '' : ': ' + money(x.price, cur)) + (x.unit ? ' per ' + x.unit : '')).join('. ');
      return out(list + '.' + (found[0].description ? ' ' + found[0].description : '') + (found[0].kind === 'product' && can.orders ? ' Would you like to order?' : can.booking ? ' Would you like to book?' : ''), 'price');
    }
    if (asksPrice && (p.products || []).length) return out('Here are our prices. ' + p.products.slice(0, 6).map((x) => x.name + (x.price == null ? '' : ': ' + money(x.price, cur)) + (x.unit ? ' per ' + x.unit : '')).join('. ') + '. Which one are you interested in?', 'price');
    if (st.lastAsk && YES.test(t)) { if (st.lastAsk === 'order' && can.orders) { st.flow = 'order'; st.data = { items: [] }; return orderStep(true); } if (can.booking) { st.flow = 'booking'; st.data = st.interest ? { service: st.interest } : {}; return bookingStep(true); } }
    if (/\b(thanks?|thank you|great|perfect)\b/i.test(t)) return out('You are welcome. Is there anything else I can help with?', 'thanks');
    if (/^\s*(hi|hello|hey|good (morning|afternoon|evening)|salam|assalam\w*)\b/i.test(t)) return out(p.greeting || 'Hello. How can I help you today?', 'greeting');
    if ((phone || mail) && !st.flow) { const n = readName(t); if (n) st.name = st.name || n; lead(st.interest); return out('Thank you' + (st.name ? ', ' + st.name : '') + '. Your details are saved. Is there anything else I can help with?', 'lead'); }
    st.unknown = (st.unknown || 0) + 1;
    if (st.unknown >= 2) { st.unknown = 0; return handover('Could not answer', 'I do not want to guess, so I have asked a member of the team to answer this.' + (st.phone || st.email ? '' : ' You can leave a phone number or email, so they can reach you.')); }
    return out('I am not sure about that. I can help with prices' + (can.booking ? ', bookings' : '') + (can.orders ? ', orders' : '') + ' and opening hours. What would you like to know?', 'unknown');

    function bookingStep(first) {
      const d = st.data, w = S.parseWhen(t, p.timezone, now); if (w.date) d.date = w.date; if (w.time) d.time = w.time;
      if (!d.service && !first) { const f = findProducts(p, t)[0]; if (f) d.service = f.name; else if (d.asked === 'service') d.service = t.slice(0, 80); }
      const services = (p.products || []).filter((x) => x.kind !== 'product');
      if (p.industry === 'restaurant') { d.service = d.service || 'Table booking'; const g = /\b(\d{1,3})\s*(people|persons|guests|pax|of us)\b/i.exec(t) || /\b(?:for|table for)\s+(\d{1,2})\b(?!\s*(?:am|pm|:|\d))/i.exec(t) || (d.asked === 'party' && /\b(\d{1,3})\b/.exec(t)); if (g) d.party = Number(g[1]); }
      if (!d.service && services.length) { d.asked = 'service'; return out('Sure. What would you like to book? For example: ' + services.slice(0, 4).map((x) => x.name).join(', ') + '.', 'booking'); }
      d.service = d.service || 'Appointment';
      if (p.industry === 'restaurant' && !d.party) { d.asked = 'party'; return out('Sure. For how many people?', 'booking'); }
      if (d.date) {
        const free = S.openSlots(p, d.date, now);
        if (!free.length) { const bad = d.date; d.date = null; d.time = null; return out('Sorry, there is no free time on ' + S.showDate(bad) + '. ' + offer(), 'booking'); }
        if (d.time && !free.includes(d.time)) { const near = free.slice().sort((a, b) => gap(a, d.time) - gap(b, d.time)).slice(0, 3).sort(), asked = d.time; d.time = null; return out('Sorry, ' + S.show(asked) + ' is not free on ' + S.showDate(d.date) + '. These times are free: ' + near.map(S.show).join(', ') + '. Which one suits you?', 'booking'); }
        if (!d.time) { d.asked = 'time'; return out('On ' + S.showDate(d.date) + ' these times are free: ' + spread(free).map(S.show).join(', ') + '. Which one suits you?', 'booking'); }
      } else { if (d.time) { const day = nextDay(); if (day) return out('Which day would you like ' + S.show(d.time) + '? The next open day is ' + S.showDate(day) + '.', 'booking'); } d.asked = 'date'; return out(offer(), 'booking'); }
      if (!st.name) { const n = d.asked === 'name' && readName(t); if (n) st.name = n; }
      if (!st.name) { d.asked = 'name'; return out(S.showDate(d.date) + ' at ' + S.show(d.time) + ' is free. What name and phone number should I use for the booking?', 'booking'); }
      if (!st.phone && !st.email) { d.asked = 'phone'; return out('Thank you, ' + st.name + '. What phone number can we use to confirm?', 'booking'); }
      st.flow = null; st.leadSaved = true; st.data = {};
      actions.push({ type: 'booking', service: d.service, date: d.date, time: d.time, partySize: d.party || null, name: st.name, phone: st.phone || null, email: st.email || null });
      return out('Your booking is saved: ' + d.service + (d.party ? ' for ' + d.party + ' people' : '') + ', ' + S.showDate(d.date) + ' at ' + S.show(d.time) + '. Name: ' + st.name + '. Reference: {ref}. Is there anything else?', 'booked');
    }
    function nextDay() { let d = S.local(now || new Date(), p.timezone).date; for (let i = 0; i < 21; i++, d = S.addDays(d, 1)) if (S.openSlots(p, d, now).length) return d; return null; }
    function offer() { const d = nextDay(); return d ? 'The next open day is ' + S.showDate(d) + ', for example ' + spread(S.openSlots(p, d, now)).slice(0, 3).map(S.show).join(', ') + '. Which day and time suit you?' : 'There is no free time in the next 3 weeks. Leave a phone number and the team will call you.'; }
    function gap(a, b) { return Math.abs((+a.slice(0, 2)) * 60 + (+a.slice(3)) - (+b.slice(0, 2)) * 60 - (+b.slice(3))); }
    function spread(list) { if (list.length <= 4) return list; const n = Math.floor(list.length / 4); return [0, 1, 2, 3].map((i) => list[i * n]); }

    function orderStep(first) {
      const d = st.data, goods = (p.products || []).filter((x) => x.kind === 'product' && x.active !== false);
      const f = d.asked === 'address' || d.asked === 'name' || d.asked === 'confirm' ? [] : findProducts({ products: goods }, t);
      const q = /(\d+(?:\.\d+)?)\s*(kg|kilos?|g|grams?|pcs|pieces?|packs?|x|boxes|box|dozen)?\b/i.exec(t.replace(PHONE, ' '));
      const qty = q && (/^g|gram/i.test(q[2] || '') ? Number(q[1]) / 1000 : Number(q[1]));
      if (f.length === 1 || (f.length && !first)) { d.item = f[0]; }
      else if (f.length > 1) { d.asked = 'item'; return out('Which one would you like: ' + f.slice(0, 4).map((x) => x.name + ' (' + money(x.price, cur) + (x.unit ? ' per ' + x.unit : '') + ')').join(', ') + '?', 'order'); }
      if (d.item && qty > 0 && qty <= 1000 && d.asked !== 'address' && d.asked !== 'name' && d.asked !== 'confirm') { d.items.push({ name: d.item.name, quantity: qty, unitPrice: Number(d.item.price || 0), unit: d.item.unit || null }); d.item = null; d.asked = 'more'; }
      if (d.item) { d.asked = 'qty'; return out(d.item.name + ' is ' + money(d.item.price, cur) + (d.item.unit ? ' per ' + d.item.unit : '') + '. How ' + (d.item.unit === 'kg' ? 'many kg' : 'many') + ' would you like?', 'order'); }
      if (!d.items.length) { d.asked = 'item'; return out('Sure. What would you like to order? We have ' + goods.slice(0, 5).map((x) => x.name + ' (' + money(x.price, cur) + (x.unit ? ' per ' + x.unit : '') + ')').join(', ') + '.', 'order'); }
      if (!st.name) { const n = d.asked === 'name' && readName(t); if (n) st.name = n; }
      if (!st.name || (!st.phone && !st.email)) { d.asked = 'name'; return out(basket() + (st.name ? 'Thank you, ' + st.name + '. What is your phone number?' : 'What name and phone number should I use?'), 'order'); }
      if (!d.address) { if (d.asked === 'address' && t.length >= 5) d.address = t.slice(0, 300); else { d.asked = 'address'; return out('Thank you, ' + st.name + '. What is the delivery address?', 'order'); } }
      const sum = d.items.reduce((s, x) => s + x.quantity * x.unitPrice, 0), fee = p.deliveryFee && !(p.freeDeliveryOver && sum >= p.freeDeliveryOver) ? p.deliveryFee : 0;
      if (d.asked !== 'confirm') { d.asked = 'confirm'; return out(basket() + 'Delivery: ' + (fee ? money(fee, cur) : 'free') + '. Total: ' + money(sum + fee, cur) + ', cash on delivery. Address: ' + d.address + '. Reply YES to confirm, or NO to stop.', 'order'); }
      if (!YES.test(t)) return out('Please reply YES to confirm this order, or NO to stop.', 'order');
      st.flow = null; st.leadSaved = true; st.data = {};
      actions.push({ type: 'order', items: d.items, deliveryCharge: fee, address: d.address, name: st.name, phone: st.phone || null, email: st.email || null, paymentMethod: 'Cash on delivery', codConfirmed: true });
      return out('Your order is confirmed. Reference: {ref}. Total: ' + money(sum + fee, cur) + ', cash on delivery. Thank you, ' + st.name + '.', 'ordered');
      function basket() { return 'Your order: ' + d.items.map((x) => x.quantity + (x.unit === 'kg' ? ' kg ' : ' x ') + x.name).join(', ') + '. '; }
    }
  }
  function next(p, state, message, now) { const r = reply(p, state, message, now); r.state.lastAsk = /like to order\?$/.test(r.text) ? 'order' : /like to book\?$/.test(r.text) ? 'booking' : null; if (r.intent !== 'unknown') r.state.unknown = 0; return r; }
  return { reply: next, money, HEALTH, UPSET };
});
