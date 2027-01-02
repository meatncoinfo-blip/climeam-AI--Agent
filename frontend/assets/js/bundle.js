/* assets/js/i18n.js */
/* Languages. The page is written in English. Translations live in /locales/<code>.json, never in the code:
     { "English text": "translated text", "{0} of {1} contacts shown.": "..." }
   {0}, {1} stand for the parts that change. To add a language, add one file and list it in /locales/index.json,
   or let a company admin add texts in Settings. No component changes.
   Any language can be chosen: dates, numbers, money and direction follow it at once. Text with no translation stays in English. */
(function (win) {
  var KEY = 'climeam.language', SKIP = 'script,style,code,svg,[translate=no],.code-box,.notranslate', ATTRS = ['placeholder', 'aria-label', 'title', 'data-label', 'label', 'alt'];
  var exact = {}, patterns = [], cache = {}, cached = 0, listeners = [], sources = new WeakMap(), attrSources = new WeakMap(), lang = 'en', active = false, request = 0;
  var RTL = ['ar', 'arc', 'ckb', 'dv', 'fa', 'he', 'ks', 'ps', 'sd', 'ug', 'ur', 'yi'];

  function base(code) { return code.split('-')[0]; }
  function isRtl(code) { return RTL.indexOf(base(code)) > -1; }
  function valid(code) { try { return Intl.getCanonicalLocales(code)[0]; } catch (e) { return null; } }
  var nf = {};
  function number(value, options) { var k = JSON.stringify(options || 0); return (nf[k] = nf[k] || new Intl.NumberFormat(lang, options)).format(value); }
  function money(value, currency) { var d = Number.isInteger(value) ? 0 : 2; return number(value, { style: 'currency', currency: currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: d, maximumFractionDigits: d }); }
  function date(value, options) { return new Intl.DateTimeFormat(lang, options || { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value)); }
  var MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Sept Oct Nov Dec'.split(' ');

  // Numbers, money, percent and dates that stand alone are shown the local way. Phone numbers and codes are left as they are.
  function format(s) {
    var m;
    if ((m = /^([+-]?)([$৳])([\d,]+(?:\.\d+)?)$/.exec(s))) return m[1] + money(Number(m[3].replace(/,/g, '')), m[2] === '$' ? 'USD' : 'BDT');
    if ((m = /^(\d{1,3}(?:,\d{3})*|\d{1,6})(\.\d+)?(%?)$/.exec(s))) {
      var n = Number(s.replace(/[,%]/g, '')), f = m[2] ? m[2].length - 1 : 0, o = { minimumFractionDigits: f, maximumFractionDigits: f };
      if (m[3]) { o.style = 'percent'; n = n / 100; }
      return number(n, o);
    }
    if ((m = /^(\d{1,2}) ([A-Z][a-z]{2,3}) (\d{4})$/.exec(s)) && MONTHS.indexOf(m[2]) > -1) { var i = MONTHS.indexOf(m[2]); return date(new Date(+m[3], i > 8 ? i - 1 : i, +m[1])); }
    return null;
  }
  function translate(s) {
    if (Object.prototype.hasOwnProperty.call(cache, s)) return cache[s];
    var out = Object.prototype.hasOwnProperty.call(exact, s) ? exact[s] : null;
    if (out === null) out = format(s);
    for (var i = 0; out === null && i < patterns.length; i++) {
      var p = patterns[i], m = p.re.exec(s);
      if (m) out = p.to.replace(/\{(\d+)\}/g, function (_, n) { var v = m[p.order.indexOf(+n) + 1]; return v === s ? v : translate(v); });
    }
    if (++cached > 5000) { cache = {}; cached = 0; }
    return (cache[s] = out === null ? s : out);
  }
  // Wording that staff changed in Customize: { "English text of the page": "new text" }. It comes first, then the translation of the new text.
  var own = {}, owns = false, made = new Map();
  function mine(s) { return owns && Object.prototype.hasOwnProperty.call(own, s) ? own[s] : s; }
  function text(s) {
    if ((!active && !owns) || !/[A-Za-z0-9]/.test(s)) return s;
    var m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s), core = mine(m[2].replace(/\s+/g, ' '));
    return m[1] + (lang === 'en' ? core : translate(core)) + m[3];
  }
  // For text made in code: t('Hello {0}', name)
  function t(source) {
    var a = arguments, w = mine(source), s = active ? (exact[w] || w) : w, out = s.replace(/\{(\d+)\}/g, function (_, n) { return a[+n + 1]; });
    if (made.size > 3000) made.clear(); made.set(out.replace(/\s+/g, ' ').trim(), source); return out;
  }

  function doText(node) {
    var known = sources.get(node), now = node.nodeValue;
    var src = known && known.shown === now ? known.src : now;
    if (!src.trim()) return;
    var shown = text(src);
    if (known || shown !== src) sources.set(node, { src: src, shown: shown });
    if (shown !== now) node.nodeValue = shown;
  }
  function doAttrs(el) {
    var known = attrSources.get(el);
    ATTRS.forEach(function (a) {
      if (!el.hasAttribute(a)) return;
      var now = el.getAttribute(a), k = known && known[a], src = k && k.shown === now ? k.src : now, shown = text(src);
      if (k || shown !== src) { known = known || {}; known[a] = { src: src, shown: shown }; attrSources.set(el, known); }
      if (shown !== now) el.setAttribute(a, shown);
    });
  }
  function walk(root) {
    if (root.nodeType === 3) { if (root.parentElement && !root.parentElement.closest(SKIP) && root.parentElement.tagName !== 'TEXTAREA') doText(root); return; }
    if (root.nodeType !== 1 || root.closest(SKIP)) return;
    doAttrs(root);
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, { acceptNode: function (n) { return n.nodeType === 1 && (n.matches(SKIP)) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT; } }), n;
    while ((n = w.nextNode())) { if (n.nodeType === 1) doAttrs(n); else if (n.parentElement.tagName !== 'TEXTAREA') doText(n); }
  }
  // An option with no value attribute uses its text as its value. Keep the English value, so choices still work after translation.
  function pinOptions(root) { if (root.querySelectorAll) (root.tagName === 'OPTION' ? [root] : root.querySelectorAll('option:not([value])')).forEach(function (o) { if (!o.hasAttribute('value')) o.setAttribute('value', o.textContent.trim()); }); }
  var observer = new MutationObserver(function (list) {
    if (!active && !owns) return;
    list.forEach(function (m) {
      if (m.type === 'childList') m.addedNodes.forEach(function (n) { pinOptions(n); walk(n); });
      else if (m.type === 'characterData') walk(m.target);
      else if (!m.target.closest(SKIP)) doAttrs(m.target);
    });
    observer.takeRecords();
  });

  function repaint(on) { pinOptions(document.body); active = true; walk(document.body); active = on; }
  function wording(map) { map = map || {}; if (JSON.stringify(map) === JSON.stringify(own)) return; own = map; owns = Object.keys(map).length > 0; if (document.body) repaint(lang !== 'en'); }
  // The English text behind a text on the page, so Customize knows what was there first.
  function source(node, attr) { var k = attr ? (attrSources.get(node) || {})[attr] : sources.get(node), now = attr ? node.getAttribute(attr) : node.nodeValue, s = (k && k.shown === now ? k.src : now || '').replace(/\s+/g, ' ').trim(); return made.get(s) || s; }

  function build(map) {
    exact = {}; patterns = []; cache = {}; nf = {};
    Object.keys(map).forEach(function (k) {
      if (!map[k]) return;
      if (!/\{\d+\}/.test(k)) { exact[k] = map[k]; return; }
      exact[k] = map[k];
      var order = [], re = k.split(/(\{\d+\})/).map(function (part) { var h = /^\{(\d+)\}$/.exec(part); if (h) { order.push(+h[1]); return '(.+?)'; } return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('');
      patterns.push({ re: new RegExp('^' + re + '$'), to: map[k], order: order, size: k.replace(/\{\d+\}/g, '').length });
    });
    patterns.sort(function (a, b) { return b.size - a.size; });
  }
  function fetchJson(url) { if (win.CLIMEAM_LOCALES) return Promise.resolve(win.CLIMEAM_LOCALES[url] || {}); return fetch(url).then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; }); }
  var indexPromise;
  function index() { return (indexPromise = indexPromise || fetchJson('/locales/index.json')); }
  function set(code) {
    code = valid(code) || 'en'; var mine = ++request;
    return index().then(function (ix) {
      var file = ix[code] ? code : ix[base(code)] ? base(code) : null;
      return code === 'en' ? [{}, {}] : Promise.all([file ? fetchJson('/locales/' + file + '.json') : {}, fetchJson('/api/languages/' + code)]);
    }).then(function (r) {
      if (mine !== request) return lang; // a newer choice was made while this one loaded
      try { win.localStorage.setItem(KEY, code); } catch (e) { /* private window */ }
      lang = code; build(Object.assign({}, r[0], (r[1] && r[1].translations) || {}));
      document.documentElement.lang = code; document.documentElement.dir = isRtl(code) ? 'rtl' : 'ltr';
      repaint(code !== 'en');
      listeners.forEach(function (f) { f(code); });
      return code;
    });
  }
  var LIST = 'af am ar as ay az be bg bho bm bn bs ca ceb ckb co cs cy da de dv ee el en eo es et eu fa ff fi fil fo fr fy ga gd gl gn gu ha haw he hi hmn hr ht hu hy id ig is it ja jv ka kk km kn ko kri ku ky la lb lg ln lo lt lus lv mai mg mi mk ml mn mni mr ms mt my nb ne nl nn no nso ny om or pa pl ps pt pt-BR qu ro ru rw sa sd si sk sl sm sn so sq sr st su sv sw ta te tg th ti tk tn to tr ts tt ug uk ur uz vi wo xh yi yo zh-Hans zh-Hant zu'.split(' ');
  function names(code) {
    function n(inLang) { try { return new Intl.DisplayNames([inLang], { type: 'language' }).of(code); } catch (e) { return code; } }
    return { code: code, own: n(code), english: n('en') };
  }
  win.I18N = { wording: wording, source: source, t: t, set: set, get: function () { return lang; }, index: index, list: function () { return LIST.slice(); }, names: names, valid: valid, isRtl: isRtl, date: date, number: number, money: money,
    onChange: function (f) { listeners.push(f); } };
  function start() {
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    var saved; try { saved = win.localStorage.getItem(KEY); } catch (e) { saved = null; }
    if (saved && saved !== 'en') return set(saved);
    // English is the main language. Another language starts only when the visitor chooses it.
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(window);

;
/* shared/index.js */
// Plans, services and the counting rule. The API and the web page read this same file.
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else (root.Climeam = root.Climeam || {}).plans = make(); })(typeof self !== 'undefined' ? self : this, function () {
  const PLANS = {
    starter: { key: 'starter', name: 'Starter', priceUsdMonthly: 49, conversationsPerMonth: 300, crmLevel: 'simple', channels: ['whatsapp'], teamSeats: 2,
      services: ['whatsapp', 'inbox', 'live_replies', 'ai_setup', 'simple_crm', 'lead_capture', 'human_takeover', 'basic_reports', 'invoices'] },
    growth: { key: 'growth', name: 'Growth', priceUsdMonthly: 99, conversationsPerMonth: 1000, crmLevel: 'standard', channels: ['whatsapp', 'instagram', 'facebook'], teamSeats: 5,
      services: ['whatsapp', 'instagram', 'facebook', 'inbox', 'live_replies', 'ai_setup', 'standard_crm', 'lead_capture', 'human_takeover', 'booking', 'orders', 'invoices', 'follow_up', 'pipeline', 'tags_groups', 'quick_replies', 'templates', 'basic_automations', 'analytics'] },
    pro: { key: 'pro', name: 'Pro', priceUsdMonthly: 199, conversationsPerMonth: 2000, crmLevel: 'advanced', channels: ['whatsapp', 'instagram', 'facebook', 'website', 'telegram', 'tiktok', 'x'], teamSeats: 15,
      services: ['whatsapp', 'instagram', 'facebook', 'website_chat', 'telegram', 'tiktok', 'x', 'all_social_media', 'ecommerce_sync', 'erp_sync', 'inbox', 'live_replies', 'ai_setup', 'advanced_crm', 'lead_capture', 'human_takeover', 'booking', 'orders', 'invoices', 'follow_up', 'pipeline', 'tags_groups', 'quick_replies', 'templates', 'campaigns', 'basic_automations', 'advanced_automations', 'chatbot_flows', 'fraud_checker', 'lead_finder', 'api_webhooks', 'white_label', 'analytics', 'advanced_analytics', 'custom_fields', 'multi_location'] }
  };
  const SERVICE_KEYS = ['whatsapp', 'facebook', 'instagram', 'website_chat', 'telegram', 'tiktok', 'x', 'all_social_media', 'ecommerce_sync', 'erp_sync', 'booking', 'orders', 'invoices', 'campaigns', 'basic_automations', 'advanced_automations', 'chatbot_flows', 'fraud_checker', 'lead_finder', 'api_webhooks', 'white_label', 'simple_crm', 'standard_crm', 'advanced_crm', 'inbox', 'live_replies', 'ai_setup', 'lead_capture', 'human_takeover', 'follow_up', 'pipeline', 'tags_groups', 'quick_replies', 'templates', 'analytics', 'advanced_analytics', 'custom_fields', 'multi_location', 'basic_reports'];
  // The switches staff use most, in the order they are shown.
  const ADMIN_SERVICES = [['whatsapp', 'WhatsApp'], ['facebook', 'Facebook'], ['instagram', 'Instagram'], ['website_chat', 'Website chat'], ['telegram', 'Telegram'], ['tiktok', 'TikTok'], ['x', 'X'], ['ecommerce_sync', 'Ecommerce sync'], ['erp_sync', 'ERP/CRM sync'], ['booking', 'Booking'], ['orders', 'Orders'], ['invoices', 'Invoices'], ['campaigns', 'Campaigns'], ['basic_automations', 'Automations'], ['chatbot_flows', 'Chatbot flows'], ['fraud_checker', 'Fraud checker'], ['lead_finder', 'Lead finder'], ['api_webhooks', 'API and webhooks'], ['white_label', 'White-label']];
  // Sold later: shown as "Planned" everywhere, never as ready.
  const PLANNED_SERVICES = ['ecommerce_sync', 'lead_finder', 'api_webhooks'];
  // During the free trial these are open too, so a new customer can test a whole sale from chat to invoice.
  const TRIAL_SERVICES = ['website_chat', 'booking', 'orders'];
  const TRIAL_DAYS = 14;
  const CREDIT_PACK = { key: 'pack500', conversations: 500, priceUsd: 19 };
  const CRM_LEVELS = {
    simple: { key: 'simple', name: 'Simple CRM', features: ['Contacts and customer profile', 'Chat history', 'Tags and notes', 'Lead list', 'Follow-up list', 'Search and filter'] },
    standard: { key: 'standard', name: 'Standard CRM', features: ['Everything in Simple', 'Lead pipeline board', 'Assigned team member', 'Follow-up tasks and due dates', 'Quick replies', 'Message templates', 'Basic automations', 'Reports by channel'] },
    advanced: { key: 'advanced', name: 'Advanced CRM', features: ['Everything in Standard', 'Campaign audiences', 'Chatbot flows', 'ERP/CRM sync', 'Fraud checker', 'Activity log', 'White-label chat'] }
  };
  // Fair counting rule: 1 counted conversation = same customer, same channel, within 24 hours, up to 10 AI replies.
  const CONVERSATION_RULE = { windowHours: 24, aiRepliesPerCountedConversation: 10 };
  function countedConversations(aiReplies) { return Math.max(1, Math.ceil((aiReplies || 0) / CONVERSATION_RULE.aiRepliesPerCountedConversation)); }
  // Cloudflare Workers AI USD per 1 million tokens, checked 31 December 2026. Free allocation: 10,000 Neurons/day.
  const AI_MODELS = {
    '@cf/meta/llama-3.1-8b-instruct-fp8-fast': { name: 'Cloudflare Workers AI - Llama 3.1 8B Fast', input: 0.045, cached: 0, output: 0.384 },
    'gemini-3.1-flash-lite': { name: 'Gemini Flash Lite (fallback)', input: 0, cached: 0, output: 0 }
  };
  return { PLANS, SERVICE_KEYS, ADMIN_SERVICES, PLANNED_SERVICES, TRIAL_SERVICES, TRIAL_DAYS, CREDIT_PACK, CRM_LEVELS, CONVERSATION_RULE, AI_MODELS, countedConversations };
});

;
/* shared/slots.js */
// Free appointment times. All times are the business's own local time.
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else (root.Climeam = root.Climeam || {}).slots = make(); })(typeof self !== 'undefined' ? self : this, function () {
  const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const DAY_NAMES = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
  const pad = (n) => String(n).padStart(2, '0');
  // What the clock on the wall shows in a time zone.
  function local(at, zone) {
    const p = {}; for (const x of new Intl.DateTimeFormat('en-GB', { timeZone: zone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at)) p[x.type] = x.value;
    return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
  }
  // The moment that a local date and time stand for. Works across summer time changes.
  function toUtc(date, time, zone) {
    const wanted = Date.parse(`${date}T${time}:00Z`); let guess = wanted;
    for (let i = 0; i < 3; i++) { const l = local(new Date(guess), zone), shown = Date.parse(`${l.date}T${l.time}:00Z`); if (shown === wanted) break; guess += wanted - shown; }
    return new Date(guess);
  }
  const dayOf = (date) => DAYS[new Date(date + 'T12:00:00Z').getUTCDay()];
  const addDays = (date, n) => new Date(Date.parse(date + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const clock = (m) => pad(Math.floor(m / 60)) + ':' + pad(m % 60);
  // profile: { hours, slotMinutes, slotCapacity, timezone, taken: { "2026-12-30 15:00": 1 } }
  function openSlots(profile, date, now) {
    const h = (profile.hours || {})[dayOf(date)]; if (!h || !h[0]) return [];
    const step = profile.slotMinutes || 30, today = local(now || new Date(), profile.timezone), out = [];
    if (date < today.date) return [];
    for (let m = minutes(h[0]); m + step <= minutes(h[1]); m += step) {
      const t = clock(m);
      if (date === today.date && t <= today.time) continue;
      if (((profile.taken || {})[date + ' ' + t] || 0) < (profile.slotCapacity || 1)) out.push(t);
    }
    return out;
  }
  function show(time) { const m = minutes(time), h = Math.floor(m / 60); return (h % 12 || 12) + ':' + pad(m % 60) + (h < 12 ? ' AM' : ' PM'); }
  function showDate(date) { return new Date(date + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }); }
  function hoursText(hours) {
    const order = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], rows = [];
    for (const d of order) { const h = (hours || {})[d], v = h && h[0] ? show(h[0]) + ' to ' + show(h[1]) : 'closed', last = rows[rows.length - 1]; if (last && last.v === v) last.to = d; else rows.push({ from: d, to: d, v }); }
    return rows.map((r) => (r.from === r.to ? DAY_NAMES[r.from] : DAY_NAMES[r.from] + ' to ' + DAY_NAMES[r.to]) + ' ' + r.v).join(', ');
  }
  // Reads "tomorrow at 3 pm", "Friday 10:30", "30 Dec 2pm" or "2026-12-30 14:00". Returns only what was found.
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  function parseWhen(text, zone, now) {
    const s = String(text).toLowerCase(), today = local(now || new Date(), zone).date, out = {}; let m, rest = s;
    if ((m = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(s))) { out.date = m[0]; rest = s.replace(m[0], ' '); }
    else if (/day after tomorrow/.test(s)) out.date = addDays(today, 2);
    else if (/\btomorrow\b|\btmrw?\b/.test(s)) out.date = addDays(today, 1);
    else if (/\btoday\b|\btonight\b/.test(s)) out.date = today;
    else if ((m = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/.exec(s)) || (m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?\b/.exec(s))) {
      const word = isNaN(m[1]) ? m[1] : m[2], day = Number(isNaN(m[1]) ? m[2] : m[1]); rest = s.replace(m[0], ' ');
      let y = Number(today.slice(0, 4)), d = `${y}-${pad(MONTHS.indexOf(word) + 1)}-${pad(day)}`; if (d < today) d = `${y + 1}` + d.slice(4);
      if (day >= 1 && day <= 31 && new Date(d + 'T12:00:00Z').toISOString().slice(0, 10) === d) out.date = d;
    } else if ((m = /\b(sun|mon|tue|wed|thu|fri|sat)(?:day|sday|nesday|rsday|urday|s|rs|r)?\b/.exec(s))) {
      for (let i = 1; i <= 7; i++) if (dayOf(addDays(today, i)) === m[1]) out.date = addDays(today, i);
    }
    if ((m = /\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)\b/.exec(rest))) { let h = Number(m[1]) % 12; if (m[3] === 'pm') h += 12; if (Number(m[1]) <= 12 && Number(m[2] || 0) < 60) out.time = pad(h) + ':' + (m[2] || '00'); }
    else if ((m = /\b([01]?\d|2[0-3]):([0-5]\d)\b/.exec(rest))) out.time = pad(m[1]) + ':' + m[2];
    else if (/\bnoon\b/.test(rest)) out.time = '12:00';
    return out;
  }
  return { DAYS, DAY_NAMES, local, toUtc, dayOf, addDays, openSlots, show, showDate, hoursText, parseWhen };
});

;
/* shared/agent.js */
// The built-in rules agent. It needs no AI provider. It answers only from the business's own information,
// books, takes orders, saves leads and calls a person when it is not sure.
// It powers website chat until an AI provider is connected.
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
    if (BOT.test(t)) return out('You are chatting with our team here. I can help right away, or I can ask a colleague to join. What would you like?', 'team');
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

;
/* shared/industries.js */
// The five business types of the site and of sign-up: names, icons, what customers ask, what the agent does and what the team gets.
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else (root.Climeam = root.Climeam || {}).industries = make(); })(typeof self !== 'undefined' ? self : this, function () {
  return {
    clinic: { key: 'clinic', label: 'Clinic', outcome: 'More appointments, fewer missed enquiries', icon: 'heart',
      problem: 'Patients write in the evening and book with whoever answers first.', does: ['Answers prices and opening hours', 'Offers only free times and books them', 'Sends health questions to a person, always'],
      asks: ['What does a checkup cost?', 'Is there a free time tomorrow morning?', 'Are you open on Saturday?'],
      gets: ['A booking in the calendar', 'The name and phone number of the patient', 'A note when a health question needs a person'] },
    restaurant: { key: 'restaurant', label: 'Restaurant', outcome: 'More table bookings and more orders', icon: 'cup',
      problem: 'The phone rings at the busiest hour and nobody can pick it up.', does: ['Books tables by day, time and group size', 'Takes delivery orders with address and total', 'Answers menu, hours and parking questions'],
      asks: ['Is there a table for 4 tonight?', 'Do you have vegetarian food?', 'Do you deliver to my street?'],
      gets: ['A table booking with the group size', 'A delivery order with address and total', 'An invoice for each order'] },
    salon: { key: 'salon', label: 'Salon', outcome: 'Empty slots get filled', icon: 'scissors',
      problem: 'Hands are busy with a client while new clients wait for a reply.', does: ['Shares prices and free times', 'Books the slot and avoids double booking', 'Reminds the team to invite regulars back'],
      asks: ['What does a haircut cost?', 'Can I come on Friday afternoon?', 'Where is the salon?'],
      gets: ['A booking that blocks the time', 'The contact with past visits and notes', 'A follow-up task when a lead goes quiet'] },
    automobile: { key: 'automobile', label: 'Automobile', outcome: 'Faster lead reply, more test drives', icon: 'car',
      problem: 'Buyers write to five dealers. The first good answer gets the visit.', does: ['Replies in seconds, day and night', 'Books services and test drives', 'Saves name, phone and the car they want'],
      asks: ['Is this car still available?', 'Can I book a test drive?', 'What does a full service cost?'],
      gets: ['A new lead with phone number and wish', 'A booking for the visit or test drive', 'The full chat, so nobody asks twice'] },
    ecommerce: { key: 'ecommerce', label: 'Ecommerce', outcome: 'More orders, cash on delivery confirmed', icon: 'bag',
      problem: 'Price questions pile up in the inbox, and some cash on delivery orders are not real.', does: ['Answers price and delivery questions', 'Takes the full order with address', 'Asks for a clear YES before cash on delivery'],
      asks: ['What is the price today?', 'How much is the delivery?', 'Can I pay when it arrives?'],
      gets: ['A confirmed order with address', 'An invoice for the order', 'A warning when past orders look risky'] }
  };
});

;
/* shared/invoice.js */
// Money sums, invoice status and the invoice page. The server, the PDF and the screen use the same sums.
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else (root.Climeam = root.Climeam || {}).invoice = make(); })(typeof self !== 'undefined' ? self : this, function () {
  const round = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  const SYMBOL = { USD: '$', GBP: '£', EUR: '€', BDT: '৳', AUD: 'A$', INR: '₹' };
  const money = (n, currency) => (SYMBOL[currency] || (currency || 'USD') + ' ') + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  // Discount comes off first, then tax, then the delivery charge is added.
  function totals({ items, discount = 0, taxRate = 0, deliveryCharge = 0 }) {
    const subtotal = round((items || []).reduce((s, i) => s + round(i.quantity * i.unitPrice), 0)), off = Math.min(round(discount), subtotal);
    const taxAmount = round((subtotal - off) * taxRate / 100);
    return { subtotal, discount: off, taxAmount, deliveryCharge: round(deliveryCharge), total: round(subtotal - off + taxAmount + round(deliveryCharge)) };
  }
  const LABEL = { draft: 'Draft', sent: 'Sent', partially_paid: 'Partially paid', paid: 'Paid', overdue: 'Overdue', cancelled: 'Cancelled', refunded: 'Refunded' };
  // "Overdue" is never stored. It is worked out, so it is always right.
  function status(inv, today) { return ['sent', 'partially_paid'].includes(inv.status) && String(inv.dueDate).slice(0, 10) < (today || new Date().toISOString().slice(0, 10)) ? 'overdue' : inv.status; }
  function afterPayment(inv, amount) { const paid = round(Number(inv.paidAmount) + Number(amount)); return { paidAmount: paid, status: amount < 0 && paid <= 0 ? 'refunded' : paid >= Number(inv.total) && inv.total > 0 ? 'paid' : paid > 0 ? 'partially_paid' : 'sent' }; }
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const showDate = (d) => d ? new Date(String(d).slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';
  const qty = (n) => String(Number(n));
  function rows(inv) {
    const m = (n) => money(n, inv.currency), out = [['Subtotal', m(inv.subtotal)]];
    if (Number(inv.discount)) out.push(['Discount', '-' + m(inv.discount)]);
    if (Number(inv.taxRate)) out.push([`${inv.taxLabel} ${Number(inv.taxRate)}%`, m(inv.taxAmount)]);
    if (Number(inv.deliveryCharge)) out.push(['Delivery charge', m(inv.deliveryCharge)]);
    out.push(['Total', m(inv.total)], ['Paid', m(inv.paidAmount)], ['Amount due', m(round(inv.total - inv.paidAmount))]); return out;
  }
  function html(inv, business) {
    const m = (n) => esc(money(n, inv.currency)), b = business || {};
    return `<article class="invoice-paper"><header><div><h2>${esc(b.name)}</h2><p>${esc(b.address)}${b.phone ? '<br>' + esc(b.phone) : ''}${b.taxId ? '<br>' + esc(inv.taxLabel) + ' number: ' + esc(b.taxId) : ''}</p></div>
<div class="invoice-no"><p class="invoice-word">Invoice</p><strong>${esc(inv.number)}</strong><span class="status status-${status(inv)}">${LABEL[status(inv)]}</span></div></header>
<section class="invoice-people"><div><h3>Bill to</h3><p><strong>${esc(inv.customerName)}</strong>${[inv.phone, inv.email, inv.address].filter(Boolean).map((x) => '<br>' + esc(x)).join('')}</p></div>
<div><h3>Dates</h3><p>Issued: ${showDate(inv.issueDate)}<br>Due: ${showDate(inv.dueDate)}</p></div></section>
<table><thead><tr><th scope="col">Item</th><th scope="col">Qty</th><th scope="col">Price</th><th scope="col">Amount</th></tr></thead><tbody>${(inv.items || []).map((i) => `<tr><td>${esc(i.name)}</td><td>${qty(i.quantity)}</td><td>${m(i.unitPrice)}</td><td>${m(round(i.quantity * i.unitPrice))}</td></tr>`).join('')}</tbody></table>
<dl>${rows(inv).map(([k, v]) => `<div${k === 'Total' || k === 'Amount due' ? ' class="strong"' : ''}><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>${inv.notes ? `<p class="invoice-notes">${esc(inv.notes)}</p>` : ''}${b.footer ? `<footer>${esc(b.footer)}</footer>` : ''}</article>`;
  }
  return { totals, status, afterPayment, money, rows, html, showDate, round, esc, LABEL };
});

;
/* shared/billing.js */
// Climeam billing its own customers: the time plan and the emails. The email preview in the admin page uses the same text.
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(require('./invoice')); else (root.Climeam = root.Climeam || {}).billing = make(root.Climeam.invoice); })(typeof self !== 'undefined' ? self : this, function (I) {
  const SCHEDULE = { invoiceDaysBefore: 3, reminderDaysBefore: 1, retryDays: [1, 3, 5], graceDays: 7 };
  const SETTINGS = { fromName: 'Climeam Billing', billingEmail: 'billing@example.com', replyTo: 'support@example.com', currency: 'USD', taxLabel: 'VAT', taxRate: 0, companyAddress: '', companyTaxId: '', paymentLink: '', footer: 'Thank you for using Climeam.', fixedCostUsd: 3, paymentFeePercent: 5 };
  function invoiceSums({ price, percentOff = 0, taxRate = 0 }) { const discount = I.round(price * percentOff / 100), taxAmount = I.round((price - discount) * taxRate / 100); return { subtotal: I.round(price), discount, taxAmount, amount: I.round(price - discount + taxAmount) }; }
  const KINDS = ['invoice', 'reminder', 'receipt', 'payment_failed', 'credit_low', 'credit_finished', 'renewal', 'trial_ending', 'paused', 'cancellation', 'reactivation', 'trial_access', 'account_exists'];
  const ACCOUNT_KINDS = ['trial_access', 'account_exists'], SECRET = '[[temporary password]]'; // the mailer puts the real password in this place
  const TITLES = { invoice: 'Invoice', reminder: 'Payment reminder', receipt: 'Payment receipt', payment_failed: 'Payment failed notice', credit_low: 'Credit low warning', credit_finished: 'Credits finished', renewal: 'Renewal reminder', trial_ending: 'Trial ending', paused: 'Service paused', cancellation: 'Cancellation', reactivation: 'Reactivation', trial_access: 'Trial sign-in', account_exists: 'Account already exists' };
  // d: business, plan, number, amount, currency, dueDate, periodEnd, used, limit, day, payUrl, lines. For account emails: name, email, password, days, link
  function render(kind, d, settings) {
    const s = Object.assign({}, SETTINGS, settings), amount = d.amount == null ? '' : I.money(d.amount, d.currency || s.currency), due = I.showDate(d.dueDate), end = I.showDate(d.periodEnd), left = SCHEDULE.graceDays - (d.day || 0);
    const T = {
      invoice: [`Your Climeam invoice ${d.number}`, `Here is the invoice for the ${d.plan} plan. The amount is ${amount}. Please pay by ${due}.`, 'Your service continues without a break when the payment arrives.'],
      reminder: [`Reminder: invoice ${d.number} is due ${due}`, `Invoice ${d.number} for ${amount} is due on ${due}.`, 'If the payment is already on its way, no action is needed.'],
      receipt: [`Payment received for invoice ${d.number}`, `The payment of ${amount} for invoice ${d.number} has arrived. Thank you.`, d.periodEnd ? `The plan is paid until ${end}.` : 'The new credits are ready to use.'],
      payment_failed: [`Payment for invoice ${d.number} has not arrived`, `The payment of ${amount} for invoice ${d.number} did not go through or has not arrived.`, `The service keeps working for ${left} more days. After that it is paused until the invoice is paid. No data is deleted.`],
      credit_low: ['80% of the monthly conversations are used', `${d.business} has used ${d.used} of ${d.limit} conversations in this period.`, 'Add a credit pack, turn on auto top-up or choose a larger plan, so the AI agent keeps replying.'],
      credit_finished: ['All monthly conversations are used', `${d.business} has used all ${d.limit} conversations in this period.`, 'The AI agent has stopped replying. New messages still arrive in the inbox, and the team can answer them. Add a credit pack to start the agent again.'],
      renewal: [`The ${d.plan} plan renews on ${end}`, `The ${d.plan} plan renews on ${end} for ${amount}.`, 'To change or cancel the plan, open Billing in the Client Dashboard before that day.'],
      trial_ending: [`The free trial ends on ${end}`, `The free trial of ${d.business} ends on ${end}. Nothing is charged automatically.`, 'To keep the AI agent running, open Billing and choose a plan.'],
      paused: ['The Climeam service is paused', `The service for ${d.business} is paused because ${d.reason || 'the last invoice was not paid'}.`, 'All data is safe. The service starts again as soon as a plan is paid.'],
      cancellation: ['The Climeam plan is cancelled', `The plan for ${d.business} is cancelled. The service works until ${end}.`, 'The data stays available for 30 days after that day. The plan can be started again in Billing at any time.'],
      reactivation: ['The Climeam plan is active again', `Good news. The ${d.plan} plan for ${d.business} is active again until ${end}.`, 'The AI agent is ready to reply to customers.'],
      trial_access: ['Your Climeam sign-in is ready', `Hello ${d.name}. The free trial for ${d.business} is ready. Sign in with this email and this temporary password.`, `The temporary password works for ${d.days} days. At the first sign-in you choose your own password, and the 14 free days start. If you did not ask for this, ignore this email.`],
      account_exists: ['You already have a Climeam account', `Hello ${d.name}. Someone asked for a new trial with this email, but it already has an account.`, 'Sign in with your own password. If you forgot it, reply to this email. If you did not ask for this, ignore this email. Nothing has changed.']
    };
    const [subject, first, second] = T[kind], e = I.esc, lines = kind === 'invoice' || kind === 'receipt' ? d.lines || [] : kind === 'trial_access' ? [['Email', d.email], ['Temporary password', d.password]] : [];
    const pay = d.payUrl && ['invoice', 'reminder', 'payment_failed', 'renewal'].includes(kind) ? d.payUrl : ACCOUNT_KINDS.includes(kind) ? d.link : '', button = ACCOUNT_KINDS.includes(kind) ? 'Sign in' : 'Pay ' + amount;
    const html = `<!doctype html><html lang="en"><body style="margin:0;background:#F3F7FB;font-family:Arial,Helvetica,sans-serif;color:#00243D"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" style="max-width:560px;background:#FFFFFF;border:1px solid #D1E0EE;border-radius:16px" cellpadding="0" cellspacing="0"><tr><td style="padding:28px 28px 8px"><p style="margin:0 0 18px;font-size:14px;font-weight:bold;color:#0B4AF0">${e(ACCOUNT_KINDS.includes(kind) ? 'Climeam' : s.fromName)}</p><h1 style="margin:0 0 14px;font-size:21px;line-height:1.3">${e(subject)}</h1><p style="margin:0 0 12px;font-size:16px;line-height:1.55">${e(first)}</p><p style="margin:0 0 18px;font-size:16px;line-height:1.55;color:#425E75">${e(second)}</p>${lines.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:15px;border-top:1px solid #D1E0EE">${lines.map(([k, v]) => `<tr><td style="padding:9px 0;border-bottom:1px solid #D1E0EE">${e(k)}</td><td align="right" style="padding:9px 0;border-bottom:1px solid #D1E0EE">${e(v)}</td></tr>`).join('')}</table>` : ''}${pay ? `<p style="margin:22px 0 8px"><a href="${e(pay)}" style="display:inline-block;background:#2860F5;color:#FFFFFF;text-decoration:none;font-weight:bold;font-size:16px;padding:13px 24px;border-radius:999px">${e(button)}</a></p>` : ''}</td></tr><tr><td style="padding:14px 28px 26px;font-size:13px;line-height:1.5;color:#425E75">${e(s.footer)}${s.companyAddress ? '<br>' + e(s.companyAddress) : ''}${s.companyTaxId ? '<br>' + e(s.taxLabel) + ' number: ' + e(s.companyTaxId) : ''}<br>Questions? Reply to this email.</td></tr></table></td></tr></table></body></html>`;
    return { subject, html, text: [subject, '', first, second, ...lines.map(([k, v]) => k + ': ' + v), pay ? `\n${ACCOUNT_KINDS.includes(kind) ? 'Sign in here' : 'Pay here'}: ` + pay : '', '', s.footer].join('\n') };
  }
  return { SCHEDULE, SETTINGS, KINDS, ACCOUNT_KINDS, SECRET, TITLES, render, invoiceSums };
});

;
/* shared/customize.js */
/* What Climeam staff can change without a programmer: texts, menus, sections, notices, contact details and colours.
   The page and the API use this same file, so both know the same list and the same rules.
   Nothing here gives or takes a right. Rights, plans and prices stay in their own places. */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else (root.Climeam = root.Climeam || {}).customize = make(); })(typeof self !== 'undefined' ? self : this, function () {
  // key, name on the page. A menu item with true can be renamed and moved, but not hidden.
  var SITE_MENU = [['home', 'Home', true], ['product', 'Product'], ['industries', 'Industries'], ['pricing', 'Pricing'], ['workspace', 'Workspace']];
  var SITE_SECTIONS = [['steps', 'Five steps to go live'], ['industries', 'What each business gains'], ['path', 'One message, one clear path'], ['pricing', 'Three plans, one counting rule'], ['trust', 'Safe by design'], ['contact', 'Questions before starting?']];
  // Billing, Support and Settings always stay, so a client can always pay, ask and leave.
  var CLIENT_MENU = [['home', 'Home', true], ['inbox', 'Inbox', true], ['contacts', 'Contacts'], ['bookings', 'Bookings'], ['orders', 'Orders'], ['invoices', 'Invoices'], ['ai', 'AI setup'], ['channels', 'Channels'], ['ecommerce', 'Online store'], ['erp', 'ERP and CRM link'], ['tools', 'Message tools'], ['billing', 'Billing and credits', true], ['reports', 'Reports'], ['team', 'Team'], ['planned', 'Planned services'], ['support', 'Support', true], ['settings', 'Settings', true]];
  var HOME = [['today', 'Today'], ['credits', 'Credits'], ['stats', 'Four numbers'], ['started', 'Getting started'], ['chats', 'Latest chats']];
  var LOOKS = [['soft', 'Soft colour'], ['grid', 'Clean grid'], ['beam', 'Bold blue']];
  var PALETTES = ['climeam', 'ocean', 'emerald', 'royal', 'sunset', 'slate', 'rose', 'minimal', 'forest', 'navy'];
  var SOCIAL = [['facebook', 'Facebook'], ['instagram', 'Instagram'], ['linkedin', 'LinkedIn'], ['youtube', 'YouTube'], ['tiktok', 'TikTok'], ['x', 'X']];
  // These sentences tell people the truth about AI. Nobody can edit them away.
  var LOCKED = ['AI assistant', 'AI assistant: ', 'AI agent', 'Turn on two-step sign-in first'];
  var GONE = ['pilot']; // parts of earlier versions: an old saved list with them stays valid
  var EMPTY = { on: false, text: '', linkText: '', link: '', tone: 'info' };
  var DEFAULTS = {
    site: { texts: {}, menu: { hidden: [], order: [] }, sections: { hidden: [], order: [] }, notice: EMPTY, contact: { email: '', phone: '', whatsapp: '', address: '' }, social: {}, colours: { palette: 'climeam', primary: '' }, look: 'soft' },
    client: { texts: {}, menu: { hidden: [], order: [] }, home: { hidden: [], order: [] }, notice: EMPTY, colours: { palette: 'climeam', primary: '' }, logo: '' }
  };
  var LIMITS = { texts: 600, logo: 60 * 1024 };

  function holes(s) { return (s.match(/\{\d+\}/g) || []).sort().join(); }
  function plain(v) { return Boolean(v) && typeof v === 'object' && !Array.isArray(v); }
  // A text that is only a number, a price or a sign comes from the plan or the data, so it cannot be typed over.
  function editable(source) { return /[A-Za-z]{2}/.test(source) && LOCKED.indexOf(source) < 0 && !/^[^A-Za-z]*\d[\d.,]* ?(k|h|min|USD|BDT)?$/.test(source); }
  function fail(where, text) { var e = new Error(text); e.where = where; throw e; }
  function str(v, where, max, pattern, message) {
    if (typeof v !== 'string') fail(where, 'Must be text.'); v = v.trim();
    if (/[\u0000-\u001f\u007f]/.test(v)) fail(where, 'Contains characters that are not allowed.');
    if (v.length > max) fail(where, 'Use at most ' + max + ' characters.');
    if (v && pattern && !pattern.test(v)) fail(where, message); return v;
  }
  function keys(v, list, where, locked) {
    if (!Array.isArray(v)) fail(where, 'This list is not valid.');
    v = v.filter(function (k) { return GONE.indexOf(k) < 0; });
    v.forEach(function (k, i) { var x = list.filter(function (y) { return y[0] === k; })[0]; if (!x || v.indexOf(k) !== i) fail(where, 'This list has an unknown entry.'); if (locked && x[2]) fail(where, x[1] + ' must stay in the menu.'); }); return v.slice();
  }
  var CHECK = {
    texts: function (v) {
      if (!plain(v)) fail('texts', 'The texts are not valid.'); var out = {}, all = Object.keys(v); if (all.length > LIMITS.texts) fail('texts', 'Change at most ' + LIMITS.texts + ' texts.');
      all.forEach(function (k) {
        if (k.length > 1200 || k === '__proto__' || !editable(k)) fail('texts', 'This text is fixed: ' + k.slice(0, 60)); var t = str(v[k], 'texts', 1200); if (!t) fail('texts', 'A text cannot be empty. Hide the section instead.');
        if (holes(k) !== holes(t)) fail('texts', 'Keep the {0} {1} marks. They stand for numbers and names.'); if (t !== k) out[k] = t;
      }); return out;
    },
    notice: function (v) {
      if (!plain(v) || typeof v.on !== 'boolean') fail('notice', 'The notice is not valid.');
      var n = { on: v.on, text: str(v.text, 'noticeText', 240), linkText: str(v.linkText, 'noticeLinkText', 40), link: str(v.link, 'noticeLink', 300, /^(#\/[\w\/-]*|https:\/\/[^\s"<>]+)$/, 'Start with https:// or #/'), tone: v.tone };
      if (['info', 'good', 'warn'].indexOf(n.tone) < 0) fail('notice', 'Choose one of the listed options.'); if (n.on && !n.text) fail('noticeText', 'Write the notice first.'); if (n.linkText && !n.link) fail('noticeLink', 'Add the address of the link.'); return n;
    },
    contact: function (v) { if (!plain(v)) fail('contact', 'The contact details are not valid.'); return { email: str(v.email, 'email', 200, /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/, 'Enter a valid email address.'), phone: str(v.phone, 'phone', 30, /^\+?[\d ()-]{6,}$/, 'Use numbers only, for example +880 1700 000000.'), whatsapp: str(v.whatsapp, 'whatsapp', 30, /^\+?[\d ()-]{8,}$/, 'Use the full number with the country code.'), address: str(v.address, 'address', 200) }; },
    social: function (v) { if (!plain(v)) fail('social', 'The links are not valid.'); var out = {}; Object.keys(v).forEach(function (k) { if (!SOCIAL.some(function (x) { return x[0] === k; })) fail('social', 'This list has an unknown entry.'); var u = str(v[k], k, 300, /^https:\/\/[^\s"<>]+$/, 'Start with https://'); if (u) out[k] = u; }); return out; },
    colours: function (v) { if (!plain(v) || PALETTES.indexOf(v.palette) < 0) fail('palette', 'Choose one of the listed options.'); return { palette: v.palette, primary: str(v.primary, 'primary', 7, /^#[0-9a-fA-F]{6}$/, 'Use a colour such as #2860F5.') }; },
    look: function (v) { if (!LOOKS.some(function (x) { return x[0] === v; })) fail('look', 'Choose one of the listed options.'); return v; },
    logo: function (v) { if (typeof v !== 'string') fail('logo', 'The logo is not valid.'); if (v && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/]+=*$/.test(v)) fail('logo', 'Use a PNG, JPG or WebP picture.'); if (v.length > LIMITS.logo * 4 / 3 + 40) fail('logo', 'The picture is too large. Use at most 60 KB.'); return v; }
  };
  function list(all, name, locked) { return function (v) { if (!plain(v)) fail(name, 'This list is not valid.'); return { hidden: keys(v.hidden, all, name, locked), order: keys(v.order, all, name) }; }; }
  var PARTS = {
    site: Object.assign({}, CHECK, { menu: list(SITE_MENU, 'menu', true), sections: list(SITE_SECTIONS, 'sections') }),
    client: Object.assign({}, CHECK, { menu: list(CLIENT_MENU, 'menu', true), home: list(HOME, 'home') })
  };
  // Checks what staff send. Parts that are left out stay as they are for everybody. Throws an error that names the wrong field.
  function check(scope, value) {
    if (!plain(value)) fail('', 'The settings are not valid.'); var out = {};
    Object.keys(value).forEach(function (k) { if (!Object.prototype.hasOwnProperty.call(DEFAULTS[scope], k)) fail(k, 'This setting does not exist.'); out[k] = PARTS[scope][k](value[k]); }); return out;
  }
  // Defaults, then the setting for everybody, then the setting for one client. Texts are joined one by one.
  function merge(scope) {
    var out = JSON.parse(JSON.stringify(DEFAULTS[scope]));
    [].slice.call(arguments, 1).forEach(function (v) { Object.keys(v || {}).forEach(function (k) { if (!Object.prototype.hasOwnProperty.call(out, k)) return; out[k] = k === 'texts' ? Object.assign({}, out.texts, v.texts) : v[k]; }); });
    return out;
  }
  // The full list in the chosen order. New entries of later versions come at the end by themselves.
  function arrange(all, set) { var o = (set && set.order) || [], place = function (x, i) { var p = o.indexOf(x[0]); return p < 0 ? 100 + i : p; }; return all.map(function (x, i) { return { x: x, p: place(x, i) }; }).sort(function (a, b) { return a.p - b.p; }).map(function (y) { return y.x; }); }
  function shown(all, set) { return arrange(all, set).filter(function (x) { return !set || set.hidden.indexOf(x[0]) < 0; }); }

  return { SITE_MENU: SITE_MENU, SITE_SECTIONS: SITE_SECTIONS, CLIENT_MENU: CLIENT_MENU, HOME: HOME, LOOKS: LOOKS, PALETTES: PALETTES, SOCIAL: SOCIAL, LOCKED: LOCKED, DEFAULTS: DEFAULTS, LIMITS: LIMITS, check: check, merge: merge, arrange: arrange, shown: shown, editable: editable, holes: holes };
});

;
/* assets/js/core.js */
/* Small building blocks for every screen. Everything is built with DOM nodes, never with HTML strings from saved data,
   so a customer's text can never run as code. */
(function (win) {
  var doc = document, I = win.I18N, A = win.App = { me: { signedIn: false }, online: false };

  function h(tag, props) {
    var el = doc.createElement(tag), p = props || {};
    Object.keys(p).forEach(function (k) {
      var v = p[k]; if (v === undefined || v === null || v === false) return;
      if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v === true ? '' : v);
    });
    [].slice.call(arguments, 2).forEach(function add(c) { if (Array.isArray(c)) c.forEach(add); else if (c !== null && c !== undefined && c !== false && c !== true) el.append(c); });
    return el;
  }
  function own(text) { return h('bdi', { translate: 'no' }, text == null || text === '' ? '-' : String(text)); } // a person's own text: never translated

  // Outline icons, 2px strokes with round ends.
  var ICONS = {
    down: 'M6 9l6 6 6-6', home: 'M4 11 12 4l8 7M6 10v9h12v-9', inbox: 'M4 13h4l2 3h4l2-3h4M4 13V6h16v7M4 13v6h16v-6', chat: 'M5 5h14v10H11l-4 4v-4H5z', users: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 19c0-3 2.5-5 6-5s6 2 6 5M16 5.3a3 3 0 0 1 0 5.4M18 14.4c1.9.7 3 2.400 3 4.600',
    calendar: 'M5 6h14v14H5zM5 10h14M9 3v4M15 3v4', bag: 'M6 8h12l1 12H5zM9 8a3 3 0 0 1 6 0', receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6', card: 'M3 6h18v12H3zM3 10h18M7 15h3', plug: 'M9 3v5M15 3v5M7 8h10v3a5 5 0 0 1-10 0zM12 16v5',
    link: 'M10 14a4 4 0 0 0 5.700 0l2.800-2.800a4 4 0 0 0-5.700-5.700L11.500 7M14 10a4 4 0 0 0-5.700 0l-2.800 2.800a4 4 0 0 0 5.700 5.700l1.300-1.500', gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M5.600 18.400l2.100-2.100M16.300 7.700l2.100-2.100', chart: 'M5 20v-6M12 20V9M19 20V4', bell: 'M6 16V11a6 6 0 0 1 12 0v5l1.500 2h-15zM10 21h4',
    bank: 'M4 10h16L12 4zM6 10v7M10 10v7M14 10v7M18 10v7M4 20h16', check: 'M5 12.500 10 17 19 7', x: 'M6 6l12 12M18 6 6 18', menu: 'M4 7h16M4 12h16M4 17h16', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4', plus: 'M12 5v14M5 12h14', send: 'M4 12 20 4l-5 16-3.500-6.500z', arrow: 'M5 12h14M13 6l6 6-6 6', back: 'M19 12H5M11 6l-6 6 6 6',
    heart: 'M12 20s-7-4.500-7-10a4 4 0 0 1 7-2.500A4 4 0 0 1 19 10c0 5.500-7 10-7 10z', cup: 'M5 8h11v6a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 9h1.500a2.500 2.500 0 0 1 0 5H16M8 3v2M12 3v2', scissors: 'M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.500 7.500 20 18M8.500 16.500 20 6', car: 'M4 16v-4l2-5h12l2 5v4zM4 12h16M7 16v2M17 16v2M7.500 14h.1M16.500 14h.1',
    clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2', phone: 'M6 3h4l1.500 5-2.500 1.500a11 11 0 0 0 5.500 5.500L16 12.500l5 1.500v4a2 2 0 0 1-2 2A16 16 0 0 1 4 5a2 2 0 0 1 2-2z', shield: 'M12 3 5 6v6c0 4.500 3 7.500 7 9 4-1.500 7-4.500 7-9V6zM9 12l2 2 4-4', book: 'M12 6c-2-1.500-4.500-2-8-2v14c3.500 0 6 .5 8 2 2-1.500 4.500-2 8-2V4c-3.500 0-6 .5-8 2zM12 6v14', key: 'M8 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h9M17 12v4M21 12v3',
    wallet: 'M4 7h14v12H4zM4 7l10-3v3M18 11h3v4h-3a2 2 0 0 1 0-4z', download: 'M12 4v11M7 11l5 5 5-5M5 20h14', print: 'M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z', mail: 'M4 6h16v12H4zM4 7l8 6 8-6', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', edit: 'M5 19h3L19 8l-3-3L5 16z', refresh: 'M20 11a8 8 0 0 0-14.500-3.500L4 9M4 4v5h5M4 13a8 8 0 0 0 14.500 3.500L20 15M20 20v-5h-5',
    megaphone: 'M4 10v4h3l9 5V5l-9 5zM19 9.500a4 4 0 0 1 0 5M8 14l1 6h2.500', flow: 'M4 4h6v5H4zM14 15h6v5h-6zM7 9v4a4 4 0 0 0 4 4h3', code: 'M8 7l-5 5 5 5M16 7l5 5-5 5M13.500 5l-3 14', help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.4-1 .9-1 1.700M12 16.800h.1', warn: 'M12 4 2.500 20h19zM12 10v5M12 17.500h.1', more: 'M6 12h.1M12 12h.1M18 12h.1', spark: 'M12 3c.6 5 4 8.400 9 9-5 .6-8.400 4-9 9-.6-5-4-8.400-9-9 5-.6 8.400-4 9-9z', globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 2.500 4 5.500 4 9s-1 6.500-4 9c-3-2.500-4-5.500-4-9s1-6.500 4-9z', rocket: 'M9 15l-3-3c1.500-5 5-8.500 13-9-.5 8-4 11.500-9 13zM6 12l-3 1 2-4 3-.5M12 18l-1 3 4-2 .5-3M14.500 9.500h.1', store: 'M4 10v10h16V10M3 10l2-6h14l2 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM10 20v-5h4v5', out: 'M14 4h6v16h-6M4 12h11M11 8l4 4-4 4', eye: 'M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM12 14.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z', palette: 'M12 3a9 9 0 0 0 0 18c1.500 0 2-1 1.500-2-.8-1.600.2-3 2-3H18a3 3 0 0 0 3-3c0-5.500-4-10-9-10zM7.500 11h.1M10.500 7.500h.1M15 8h.1',
    whatsapp: 'M21 11.500a8.500 8.500 0 0 1-12.400 7.500L3 21l2-5.400A8.500 8.500 0 1 1 21 11.500zM9 9.300c0 3 2.700 5.700 5.700 5.700l1-2.100-2.600-1-1 .900a6.800 6.800 0 0 1-2.400-2.400l.900-1-1-2.600z',
    facebook: 'M15.500 3H13a3.500 3.500 0 0 0-3.500 3.500V9H6.500v3.500h3V21h3.500v-8.500h2.700l.800-3.500h-3.500V6.800c0-.500.300-.800.800-.800h2.700z',
    instagram: 'M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM17.500 6.500h.1',
    telegram: 'M21 4 3 11l6 2.500L11 20l3-4 5 3.500zM9 13.500 18 6',
    tiktok: 'M14 4v10.500a4.500 4.500 0 1 1-4.500-4.500M14 4c.500 3 2.500 5 6 5.500',
    x: 'M4 4l16 16M20 4L4 20'
  };
  function icon(name, cls) {
    var s = doc.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'icon ' + (cls || '')); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', ICONS[name] || ICONS.help); s.append(p); return s;
  }

  // ---------- Server ----------
  function storedToken() { try { return win.localStorage.getItem('climeam.session') || ''; } catch (e) { return ''; } }
  function clearStoredToken(sent) { // an old request must never delete a newer login
    if (sent !== undefined && storedToken() !== sent) return false;
    try { win.localStorage.removeItem('climeam.session'); } catch (e) {}
    win.__authGen = (win.__authGen || 0) + 1; win.__homePromise = null; win.__apiCache = {}; return true;
  }
  function checkVersion(r) {
    try {
      var meta = doc.querySelector('meta[name="climeam-version"]'), mine = meta && meta.content, theirs = r.headers.get('x-climeam-version');
      if (!mine || !theirs || mine === theirs) return;
      var key = 'climeam.reload.' + theirs;
      if (win.sessionStorage.getItem(key)) return; win.sessionStorage.setItem(key, '1');
      var u = new URL(win.location.href); u.searchParams.set('v', theirs.split('-')[0]);
      win.location.replace(u.pathname + u.search + u.hash);
    } catch (e) {}
  }
  function raw(method, path, body) {
    // The one-file demo (scripts/build-demo.js) has no server behind it, so it does not try to call one.
    if (win.CLIMEAM_OFFLINE) return path === '/api/auth/me' ? Promise.resolve({ offline: true }) : Promise.reject({ status: 0, message: 'This demo file has no server, so nothing was sent.', fields: {} });
    var base=''; var cacheKey=method+' '+path; var cacheable=method==='GET'&&/^\/api\/(plans|site|pending|setup|channels|billing|reports|admin\/dashboard|client\/workspaces\/[\w-]+\/dashboard|inbox\/conversations|crm\/contacts|bookings|orders|invoices|team|erp|automations|campaigns|templates|flows|quick-replies|support|audit)(\?|$)/.test(path); var timeout=/^\/api\/(auth\/me|admin\/bootstrap\/status|site|health)(\?|$)/.test(path)?4000:/^\/api\/(admin\/dashboard|client\/home|client\/workspaces\/[\w-]+\/dashboard)(\?|$)/.test(path)?6000:/ai|chat|test-reply/.test(path)?20000:method==='GET'?8000:12000;
    win.__apiCache=win.__apiCache||{}; win.__apiFlight=win.__apiFlight||{};
    if(cacheable&&win.__apiCache[cacheKey]&&Date.now()-win.__apiCache[cacheKey].at<20000)return Promise.resolve(win.__apiCache[cacheKey].data);
    if(cacheable&&win.__apiFlight[cacheKey])return win.__apiFlight[cacheKey]; var ctl=window.AbortController?new AbortController():null; var timer=ctl?setTimeout(function(){ctl.abort();},timeout):null; var tok=''; try{tok=win.localStorage.getItem('climeam.session')||'';}catch(e){} var hd=body?{'Content-Type':'application/json'}:{}; if(tok)hd.Authorization='Bearer '+tok; var flight=fetch(base+path, { method: method, credentials: 'include', headers: hd, body: body ? JSON.stringify(body) : undefined, signal: ctl?ctl.signal:undefined })
      .catch(function () { if(timer)clearTimeout(timer); throw { status: 0, message: 'This is taking too long. Check your internet, then tap Try again.' }; })
      .then(function (r) { if(timer)clearTimeout(timer); if(!/^\/api\/(auth\/login|admin\/open|admin\/recover|admin\/bootstrap)$/.test(path)) checkVersion(r); return r.text().then(function (x) { var d = {}; try { d = JSON.parse(x); } catch (e) { /* not JSON */ } if (!r.ok){ if(r.status===401&&path!=='/api/auth/login'){clearStoredToken(tok);} throw { status: r.status, code: d.error, message: d.message || 'Something went wrong. Please try again.', fields: d.fields || {} }; } if(method!=='GET'&&win.__apiCache)win.__apiCache={}; if(d&&d.sessionToken){var changed=storedToken()!==d.sessionToken;try{win.localStorage.setItem('climeam.session',d.sessionToken);}catch(e){} if(changed){win.__authGen=(win.__authGen||0)+1;win.__homePromise=null;win.__apiCache={};}} if(path==='/api/auth/logout'||(path==='/api/auth/me'&&d&&d.signedIn===false)){clearStoredToken(tok);} if(cacheable){win.__apiCache[cacheKey]={at:Date.now(),data:d};} return d; }); });
    if(cacheable){win.__apiFlight[cacheKey]=flight; flight.then(function(){delete win.__apiFlight[cacheKey];},function(){delete win.__apiFlight[cacheKey];});}
    return flight;
  }
  /* No automatic retry: retrying a timed-out dashboard doubled the stuck-loading time (12s+12s). Screens show Try again instead. */
  // In the demo the same screens talk to a sample workspace that lives in this browser tab only.
  function api(method, path, body) { return A.demo ? win.DemoApi(method, path, body) : raw(method, path, body); }
  function get(path) { return api('GET', path); }

  // ---------- Forms ----------
  var ids = 0;
  function field(label, name, props) {
    var p = Object.assign({ id: 'f' + (++ids), name: name }, props), hint = p.hint, options = p.options, area = p.area; delete p.hint; delete p.options; delete p.area;
    if (p.type === 'checkbox') { var c = h('input', p); return h('div', { class: 'field check-field' }, h('label', { for: p.id }, c, h('span', {}, label, hint && h('small', {}, hint))), h('p', { class: 'field-error', id: p.id + 'e', role: 'alert' })); }
    var input = options ? h('select', p, options.map(function (o) { return h('option', { value: o[0] }, o[1]); })) : h(area ? 'textarea' : 'input', Object.assign(area ? { rows: 3 } : {}, p));
    if (p.value !== undefined && p.value !== null) input.value = p.value;
    input.setAttribute('aria-describedby', p.id + 'e' + (hint ? ' ' + p.id + 'h' : ''));
    return h('div', { class: 'field' }, h('label', { for: p.id }, label), input, hint && h('p', { class: 'hint', id: p.id + 'h' }, hint), h('p', { class: 'field-error', id: p.id + 'e', role: 'alert' }));
  }
  function explain(er) { if (!er || er.status === undefined) { console.error(er); return { message: 'Something went wrong. Please try again.', fields: {} }; } return er; }
  // One form pattern everywhere: waits, shows errors beside the field, and never sends twice.
  function form(items, button, submit, cls) {
    var msg = h('p', { class: 'form-message', role: 'alert' }), btn = h('button', { class: 'btn', type: 'submit' }, button);
    var f = h('form', { class: 'form ' + (cls || ''), novalidate: true, onsubmit: function (e) {
      e.preventDefault(); if (btn.disabled) return;
      msg.textContent = ''; f.querySelectorAll('.field-error').forEach(function (x) { x.textContent = ''; }); f.querySelectorAll('[aria-invalid]').forEach(function (x) { x.removeAttribute('aria-invalid'); });
      var data = {}; new FormData(f).forEach(function (v, k) { data[k] = v; }); f.querySelectorAll('input[type=checkbox][name]').forEach(function (x) { data[x.name] = x.checked; });
      btn.disabled = true; var label = btn.textContent; btn.textContent = 'Please wait...'; f.setAttribute('aria-busy', 'true');
      Promise.resolve().then(function () { return submit(data, f); }).catch(function (er) {
        er = explain(er); var first = null;
        Object.keys(er.fields || {}).forEach(function (k) { var i = f.elements[k]; if (!i || !i.id) return; i.setAttribute('aria-invalid', 'true'); f.querySelector('#' + i.id + 'e').textContent = er.fields[k]; first = first || i; });
        if (first) first.focus(); else msg.textContent = er.message;
      }).then(function () { btn.disabled = false; btn.textContent = label; f.removeAttribute('aria-busy'); });
    } }, items, msg, h('div', { class: 'form-end' }, btn));
    return f;
  }
  // Empty text means "not given" for the server.
  function clean(d, numbers) { var o = {}; Object.keys(d).forEach(function (k) { var v = typeof d[k] === 'string' ? d[k].trim() : d[k]; if (v === '') return; o[k] = (numbers || []).indexOf(k) > -1 ? Number(v) : v; }); return o; }
  function bad(name, text) { var f = {}; f[name] = text; throw { status: 400, message: text, fields: f }; }

  // ---------- Pieces ----------
  function btn(label, run, cls, ic) {
    if (typeof run === 'string') return h('a', { class: 'btn ' + (cls || ''), href: run }, ic && icon(ic), label);
    return h('button', { type: 'button', class: 'btn ' + (cls || ''), onclick: function (e) { var b = e.currentTarget; if (b.disabled) return; b.disabled = true; Promise.resolve().then(function () { return run(e); }).catch(function (er) { toast(explain(er).message); }).then(function () { b.disabled = false; }); } }, ic && icon(ic), label);
  }
  function mini(label, run, cls, ic) { return btn(label, run, 'small quiet ' + (cls || ''), ic); }
  function card(title, sub) { return h('section', { class: 'card' }, title && h('h2', { class: 'card-title' }, title), sub && h('p', { class: 'card-sub' }, sub), [].slice.call(arguments, 2)); }
  function empty(ic, title, text, action) { return h('div', { class: 'empty' }, icon(ic), h('b', {}, title), h('p', {}, text), action); }
  function note(kind, text) { return h('div', { class: 'note ' + kind, role: kind === 'bad' ? 'alert' : null }, icon({ bad: 'warn', warn: 'warn', good: 'check', info: 'help' }[kind]), h('div', {}, [].slice.call(arguments, 1))); }
  function later(promise, draw) { var box = h('div', { class: 'later' }, h('p', { class: 'loading', role: 'status' }, 'Loading...')); var done=false; var slow=setTimeout(function(){ if(done||!box.isConnected) return; box.replaceChildren(note('bad','This part is slow or offline.'), btn('Try again', function(){ A.render(true); }, 'small')); },8000); promise.then(function (d) { if(!box.isConnected) return; box.replaceChildren.apply(box, [].concat(draw(d)).flat(3).filter(Boolean)); done=true; clearTimeout(slow); }).catch(function (e) { done=true; clearTimeout(slow); if(!box.isConnected) return; box.replaceChildren(note('bad', explain(e).message), btn('Try again', function(){ win.__apiCache={}; A.render(true); }, 'small')); }); return box; }
  function badge(text, tone) { return h('span', { class: 'badge ' + (tone || '') }, text); }
  // On a phone every row becomes a small card, so nothing has to scroll sideways.
  function table(heads, rows) { return h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, heads.map(function (x) { return h('th', { scope: 'col' }, x || h('span', { class: 'sr' }, 'Actions')); }))), h('tbody', {}, rows.map(function (r) { return h('tr', {}, r.map(function (c, i) { return h('td', { 'data-label': heads[i], class: heads[i] ? '' : 'act' }, h('div', {}, c == null || c === '' ? '-' : c)); })); })))); }
  function facts(list) { return h('dl', { class: 'facts' }, list.filter(Boolean).map(function (x) { return h('div', {}, h('dt', {}, x[0]), h('dd', {}, x[1] == null || x[1] === '' ? '-' : x[1])); })); }
  function stats(list) { return h('div', { class: 'stats' }, list.filter(Boolean).map(function (x) { return h(x[2] ? 'a' : 'div', { class: 'stat ' + (x[3] || ''), href: x[2] }, h('b', {}, x[1]), h('span', {}, x[0])); })); }
  function meter(percent, label) { var p = Math.max(0, Math.min(100, percent)); return h('div', { class: 'meter ' + (percent >= 100 ? 'full' : percent >= 80 ? 'high' : ''), role: 'progressbar', 'aria-valuenow': Math.round(p), 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': label }, h('i', { style: 'width:' + p + '%' })); }
  function toggle(label, on, change, disabled) {
    var b = h('button', { type: 'button', role: 'switch', class: 'switch', 'aria-checked': String(Boolean(on)), 'aria-label': label, disabled: disabled, onclick: function () { var next = b.getAttribute('aria-checked') !== 'true'; b.disabled = true; Promise.resolve().then(function () { return change(next); }).then(function () { b.setAttribute('aria-checked', String(next)); }, function (e) { toast(explain(e).message); }).then(function () { b.disabled = false; }); } }, h('i'));
    return b;
  }
  function tabs(label, list, now, pick) { return h('div', { class: 'tabs', role: 'group', 'aria-label': label }, list.map(function (x) { return h('button', { type: 'button', class: x[0] === now ? 'on' : '', 'aria-pressed': String(x[0] === now), onclick: function () { pick(x[0]); } }, x[1], x[2] ? h('i', {}, String(x[2])) : null); })); }
  var toastTimer;
  function toast(text) { var t = doc.getElementById('toast'); t.textContent = ''; t.textContent = text; t.className = 'show'; clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.className = ''; }, 5000); }
  function copy(text, done) {
    var ok = function () { toast(done || 'Copied.'); };
    if (navigator.clipboard && win.isSecureContext) return navigator.clipboard.writeText(text).then(ok, function () { toast('Copy did not work. Select the text and copy it by hand.'); });
    var a = h('textarea', { style: 'position:fixed;opacity:0' }); a.value = text; doc.body.append(a); a.select(); doc.execCommand('copy'); a.remove(); ok();
  }
  function copyBox(text, label) { var i = h('textarea', { class: 'code', readonly: true, rows: Math.min(6, Math.ceil(text.length / 60) + text.split('\n').length - 1), 'aria-label': label, translate: 'no', onclick: function (e) { e.target.select(); } }); i.value = text; return h('div', { class: 'copy-box' }, i, mini('Copy', function () { copy(text); }, '', 'link')); }

  // ---------- Dialogs ----------
  // A side sheet on desktop, a full page on a phone. It closes with Escape, the X or the back button.
  function sheet(title, content, opt) {
    var d = h('dialog', { class: 'sheet ' + ((opt || {}).cls || ''), 'aria-label': title }, h('header', {}, h('h2', {}, title), h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close', onclick: function () { d.close(); } }, icon('x'))), h('div', { class: 'sheet-body' }, content));
    var from = doc.activeElement; d.addEventListener('click', function (e) { if (e.target === d) d.close(); });
    d.addEventListener('close', function () { d.remove(); if (from && from.isConnected) from.focus(); if ((opt || {}).closed) opt.closed(); }); doc.body.append(d); d.showModal();
    d.fill = function () { d.querySelector('.sheet-body').replaceChildren.apply(d.querySelector('.sheet-body'), [].slice.call(arguments).flat(3).filter(Boolean)); }; return d;
  }
  function closeSheets() { doc.querySelectorAll('dialog[open]').forEach(function (d) { d.close(); }); }
  // Asks before anything that cannot be undone.
  function ask(title, text, action, danger) {
    return new Promise(function (done) {
      var yes = false, d = h('dialog', { class: 'ask', 'aria-labelledby': 'askTitle' }, h('h2', { id: 'askTitle' }, title), h('p', {}, text),
        h('div', { class: 'row end' }, h('button', { class: 'btn quiet', type: 'button', onclick: function () { d.close(); } }, 'Go back'), h('button', { class: 'btn ' + (danger === false ? '' : 'danger'), type: 'button', onclick: function () { yes = true; d.close(); } }, action)));
      d.addEventListener('close', function () { done(yes); d.remove(); }); doc.body.append(d); d.showModal();
    });
  }

  // ---------- Dates and money ----------
  function zone() { return A.me.workspaceZone || (A.me.preferences && A.me.preferences.timezone) || undefined; }
  function when(v) { return v ? I.date(v, { dateStyle: 'medium', timeStyle: 'short', timeZone: zone() }) : '-'; }
  function day(v) { if (!v) return '-'; var d = new Date(String(v).length === 10 ? v + 'T12:00:00Z' : v); return isNaN(d) ? String(v) : I.date(d, { day: 'numeric', month: 'short', year: 'numeric', timeZone: String(v).length === 10 ? 'UTC' : zone() }); }
  function ago(v) { if (!v) return '-'; var m = Math.round((Date.now() - new Date(v)) / 6e4); return m < 1 ? 'Now' : m < 60 ? I.t('{0} min', m) : m < 1440 ? I.t('{0} h', Math.round(m / 60)) : day(v); }
  function usd(n) { return I.money(Math.round(n * 100) / 100, 'USD'); }
  function money(n, cur) { return win.Climeam.invoice.money(n, cur); }

  // ---------- Pages ----------
  var routes = [];
  function route(re, draw) { routes.push([re, draw]); }
  function go(hash) { if (win.location.hash === hash) render(); else win.location.hash = hash; }
  function render(keep) {
    var path = (win.location.hash || '#/').replace(/^#/, '').split('?')[0] || '/';
    if (path[0] !== '/') return; // the skip link
    for (var i = 0; i < routes.length; i++) { var m = routes[i][0].exec(path); if (m) { if (keep !== true) { closeSheets(); win.scrollTo(0, 0); } try { routes[i][1].apply(null, m.slice(1)); } catch (e) { console.error(e); show('Something went wrong', [h('section', { class: 'band' }, h('h1', {}, 'This page could not open'), h('p', { class: 'lead' }, 'Your sign-in is saved. Reload the fresh version, or go to sign in.'), h('div', { class: 'row' }, btn('Reload fresh version', function () { var u = new URL(win.location.href); u.searchParams.set('v', Date.now()); win.location.replace(u.pathname + u.search + u.hash); }), btn('Go to sign in', win.ADMIN_PAGE ? '#/signin' : '#/signin', 'quiet')))]); } if (keep !== true && render.done) { var f = doc.querySelector('#main h1'); if (f) { f.tabIndex = -1; f.focus({ preventScroll: true }); } } render.done = true; return; } }
    A.notFound();
  }
  function show(title, nodes, cls) { var m = doc.getElementById('main'); m.className = cls || ''; m.dataset.path = win.location.hash || '#/'; m.replaceChildren.apply(m, [].concat(nodes).flat(3).filter(Boolean)); doc.title = (title ? I.t(title) + ' | ' : '') + 'Climeam AI Agent & CRM'; }
  win.addEventListener('hashchange', function () { render(); });
  win.addEventListener('error', function () { toast('Something went wrong. Please try again.'); });

  A.clearSession = function (sent) { if (sent !== undefined && storedToken() !== sent) return false; clearStoredToken(); win.__apiFlight = {}; A.me = { signedIn: false }; return true; };
  Object.assign(A, { h: h, own: own, icon: icon, raw: raw, api: api, get: get, field: field, form: form, clean: clean, bad: bad, btn: btn, mini: mini, card: card, empty: empty, note: note, later: later, badge: badge, table: table, facts: facts, stats: stats, meter: meter, toggle: toggle, tabs: tabs, toast: toast, copy: copy, copyBox: copyBox, sheet: sheet, closeSheets: closeSheets, ask: ask, when: when, day: day, ago: ago, usd: usd, money: money, route: route, go: go, render: render, show: show, explain: explain });
})(window);

;
/* assets/js/custom.js */
/* Puts what staff changed in Customize onto the page: wording, colours, notice bar and contact details.
   Every visitor loads this file. The screens that make the changes are in customize.js. */
(function (win) {
  var A = win.App, h = A.h, icon = A.icon, C = win.Climeam.customize, doc = document, root = doc.documentElement;
  A.site = {};          // published settings of the website, from GET /api/site

  function editing(scope) { var e = A.editing; return e && e.live && e.scope === scope ? e : null; }
  A.siteNow = function () { var e = editing('site'); return C.merge('site', e ? e.value : A.site); };
  A.clientNow = function (d) { var e = editing('client'); return e ? C.merge('client', e.everybody, e.value) : (d && d.custom) || C.merge('client'); };
  // scope: 'site', 'client', or nothing for the staff pages, which always keep the original look and words.
  A.wear = function (scope, v) {
    win.I18N.wording(scope ? v.texts : {});
    win.ClimeamTheme.base(scope ? v.colours : {}, Boolean(A.editing && A.editing.live));
    if (scope === 'site' && v.look !== 'soft') root.dataset.look = v.look; else delete root.dataset.look;
  };
  A.loadSite = function () { return A.raw('GET', '/api/site').then(function (r) { if (r && r.site) A.site = r.site; }).catch(function () { /* no server: the original design */ }); };

  function outside(url) { return /^https:/.test(url) ? { target: '_blank', rel: 'noopener' } : {}; }
  A.notice = function (n, cls) { return n && n.on && n.text ? h('div', { class: 'notice ' + n.tone + ' ' + (cls || ''), role: 'note' }, h('span', {}, n.text), n.link && h('a', Object.assign({ href: n.link }, outside(n.link)), n.linkText || 'Read more')) : null; };
  A.contactLinks = function (v) {
    var c = v.contact, out = [], digits = function (x) { return x.replace(/\D/g, ''); };
    if (c.email) out.push(['mail', c.email, 'mailto:' + c.email]);
    if (c.phone) out.push(['phone', c.phone, 'tel:' + c.phone.replace(/[^\d+]/g, '')]);
    if (c.whatsapp) out.push(['chat', 'WhatsApp ' + c.whatsapp, 'https://wa.me/' + digits(c.whatsapp)]);
    if (c.address) out.push(['store', c.address, '']);
    return out;
  };
  A.socialLinks = function (v) { return C.SOCIAL.filter(function (x) { return v.social[x[0]]; }).map(function (x) { return [x[1], v.social[x[0]]]; }); };
  A.contactBox = function (v) {
    var l = A.contactLinks(v), s = A.socialLinks(v); if (!l.length && !s.length) return null;
    return h('div', { class: 'reach' }, l.map(function (x) { return x[2] ? h('a', Object.assign({ href: x[2], translate: 'no' }, outside(x[2])), icon(x[0]), x[1]) : h('p', { translate: 'no' }, icon(x[0]), x[1]); }), s.length ? h('p', { class: 'reach-social' }, s.map(function (x) { return h('a', { href: x[1], target: '_blank', rel: 'noopener', translate: 'no' }, x[0]); })) : null);
  };
})(window);

;
/* assets/js/demo-api.js */
/* The demo workspace. It answers the same calls as the real server, with sample data that lives only in this browser tab.
   Prices, free times, invoices and the sample agent use the same shared rules as the server.
   Anything that needs a real account (Meta, email, card payment, ERP) says "not connected" here, it never pretends. */
(function (win) {
  var K = win.Climeam, P = K.plans, S = K.slots, AG = K.agent, IND = K.industries, INV = K.invoice, BILL = K.billing, KEY = 'climeam.demo', DAY = 864e5;
  var db = null, n = 0;
  function id() { return 'demo-' + Date.now().toString(36) + '-' + (++n); }
  function iso(ms) { return new Date(ms === undefined ? Date.now() : ms).toISOString(); }
  function ago(days, hours) { return iso(Date.now() - days * DAY - (hours || 0) * 36e5); }
  function fail(status, code, message, fields) { throw { status: status, code: code, message: message, fields: fields || {} }; }
  function find(list, i, what) { var x = list.filter(function (y) { return y.id === i; })[0]; if (!x) fail(404, 'not_found', 'This ' + what + ' was not found.'); return x; }
  function log(action, detail) { db.audit.unshift({ id: id(), action: action, at: iso(), actor: 'Demo user', detail: detail || {} }); }
  function ref(kind, prefix) { db.next[kind] = (db.next[kind] || 1000) + 1; return prefix + '-' + db.next[kind]; }
  function phoneKey(p) { return String(p || '').replace(/\D/g, '').slice(-9); }

  // ---------- Sample business ----------
  var PEOPLE = [['Rahim Uddin', '+880 1711 000111', 'rahim@example.com'], ['Sara Khan', '+880 1811 000222', 'sara@example.com'], ['James Miller', '+44 20 7946 0101', 'james@example.com'], ['Nadia Islam', '+880 1911 000333', ''], ['Emma Clark', '+1 555 010 0177', 'emma@example.com'], ['Omar Farouk', '+971 50 000 0444', ''], ['Lily Chen', '+1 555 010 0188', 'lily@example.com'], ['Tanvir Ahmed', '+880 1611 000555', '']];
  function seed(key) {
    var s = JSON.parse(JSON.stringify(IND[key])), now = Date.now(), shop = s.products.some(function (p) { return p.kind === 'product'; }), books = key !== 'ecommerce';
    n = 0;
    db = { industry: key, next: { booking: 1000, order: 1000, invoice: 1000, bill: 2040 }, plan: key === 'ecommerce' || key === 'clinic' ? 'pro' : 'growth', status: 'active', autoReply: true, overrides: { website_chat: true, erp_sync: true }, extra: 0,
      agent: { name: s.name, industry: s.industry, currency: s.currency, timezone: s.timezone, agentName: 'Mia', tone: 'friendly', greeting: s.greeting, about: '', address: s.address, phone: s.phone, delivery: s.delivery, deliveryFee: s.deliveryFee || 0, freeDeliveryOver: s.freeDeliveryOver || null, payment: s.payment, extraRules: '', handoverRule: 'complaints', healthRules: Boolean(s.healthRules), hours: s.hours, slotMinutes: s.slotMinutes, slotCapacity: s.slotCapacity, model: '@cf/meta/llama-3.1-8b-instruct-fp8-fast', monthlyLimitUsd: 5, useOwnKey: false,
        products: s.products.map(function (p) { return Object.assign({ id: id(), active: true, description: '', unit: null, durationMinutes: null }, p); }), faqs: s.faqs.map(function (f) { return Object.assign({ id: id() }, f); }) },
      widget: { key: 'cw_demo_sample_key', enabled: true, allowedOrigins: [], title: 'Chat with ' + s.name, colour: '#2860F5' }, marks: { logo: true }, contacts: [], chats: [], bookings: [], orders: [], invoices: [], tasks: [], audit: [], quick: [], templates: [], flows: [], campaigns: [], support: [], automations: { new_lead_task: true }, erp: [], erpLog: {},
      invoiceSettings: { prefix: 'INV', autoFromOrder: true, taxLabel: 'VAT', taxRate: 0, dueDays: 7, businessAddress: s.address, taxId: '', footer: 'Thank you for your business.' },
      billing: { companyName: s.name, billingEmail: 'accounts@example.com', sendTo: 'accounts@example.com', address: s.address, taxId: '', paymentMethodStatus: 'none', autoBilling: true, autoTopUp: false, topUpMaxPacks: 2, coupon: null }, bills: [], emails: [], walletUsd: 18.4, wallet: [], cancelAtEnd: false, usedBase: 0, periodStart: now - 19 * DAY,
      prefs: { notifications: {} }, members: [['Demo user', 'demo@example.com', 'owner'], ['Rina Das', 'rina@example.com', 'agent']].map(function (m) { return { id: id(), name: m[0], email: m[1], role: m[2], mfaEnabled: false }; }), invites: [] };
    db.usedBase = Math.round(P.PLANS[db.plan].conversationsPerMonth * .81);
    var ch = ['WhatsApp', 'Facebook', 'Instagram', 'Website', 'WhatsApp', 'Facebook', 'Website', 'WhatsApp'], st = ['ordered', 'booked', 'new', 'contacted', 'won', 'new', 'booked', 'lost'];
    db.contacts = PEOPLE.map(function (p, i) { return { id: id(), name: p[0], phone: p[1], email: p[2] || null, address: null, channel: ch[i], stage: st[i], tags: i === 0 ? ['Regular'] : i === 4 ? ['VIP'] : [], notes: [], optInAt: i % 2 ? null : ago(20), optedOutAt: i === 7 ? ago(3) : null, assignedTo: null, assignedName: null, createdAt: ago(i * 2, 3) }; });
    var c = db.contacts, goods = db.agent.products, quick = s.quick;
    talk(c[0], 'WhatsApp', [[quick[0], .30]], 'open'); talk(c[1], 'Facebook', [[quick[0], 2], [quick[2], 1.900]], 'open'); talk(c[2], 'Instagram', [['I want to complain about my last visit. Please call me.', .6]], 'needs_human'); talk(c[3], 'Website', [[quick[3], 5]], 'open'); talk(c[4], 'WhatsApp', [[quick[2], 26]], 'resolved'); [1, 3, 4].forEach(function (x) { db.chats[x].readAt = iso(); });
    if (books) { var date = S.local(new Date(), s.timezone).date, k = 0; for (var d = 1; d < 9 && k < 4; d++) { var free = S.openSlots(profile(), S.addDays(date, d)); if (free.length > 3) { var who = c[[1, 6, 4, 3][k]]; db.bookings.push(row(who, { reference: ref('booking', 'BKG'), service: key === 'restaurant' ? 'Table booking' : goods[k % goods.length].name, startsAt: S.toUtc(S.addDays(date, d), free[k + 1], s.timezone).toISOString(), partySize: key === 'restaurant' ? k + 2 : null, status: 'confirmed', source: who.channel, notes: '' })); k++; } } }
    if (shop) { [[0, 0, 2, 'pending', .1], [4, 1, 1, 'confirmed', 1], [6, 2, 1, 'delivered', 4], [0, 1, 2, 'delivered', 9]].forEach(function (o) { var p = goods[o[1]], r = makeOrder({ contactId: c[o[0]].id, items: [{ name: p.name, quantity: o[2], unitPrice: p.price }], address: 'House 12, Road 4', paymentMethod: 'Cash on delivery' }, { channel: c[o[0]].channel, cod: true, trust: true }), x = db.orders[0]; x.status = o[3]; x.createdAt = ago(o[4]); var i = db.invoices.filter(function (y) { return y.id === r.invoice.id; })[0]; i.status = 'sent'; i.issueDate = x.createdAt.slice(0, 10); i.dueDate = iso(Date.parse(x.createdAt) + 7 * DAY).slice(0, 10); if (o[4] === 4) pay(i, i.total, 'cash'); if (o[4] === 9) pay(i, Math.round(i.total / 2), 'mobile wallet'); }); }
    else { var a = makeInvoice({ contactId: c[4].id, customerName: c[4].name, phone: c[4].phone, email: c[4].email, items: [{ name: goods[1].name, quantity: 1, unitPrice: goods[1].price }] }); a.status = 'sent'; pay(a, a.total, 'card'); a = makeInvoice({ contactId: c[2].id, customerName: c[2].name, phone: c[2].phone, email: c[2].email, items: [{ name: goods[0].name, quantity: 2, unitPrice: goods[0].price }] }); a.status = 'sent'; a.issueDate = ago(12).slice(0, 10); a.dueDate = ago(5).slice(0, 10); }
    db.tasks = [{ id: id(), title: 'Call ' + c[2].name + ' about the complaint', contactId: c[2].id, dueAt: iso(now + 5e6), status: 'open' }, { id: id(), title: 'Send the price list to ' + c[5].name, contactId: c[5].id, dueAt: iso(now + DAY), status: 'open' }];
    db.quick = [{ id: id(), title: 'Thank you', body: 'Thank you for your message. We will get back to you soon.' }]; db.templates = [{ id: id(), name: 'Booking reminder', channel: 'whatsapp', body: 'Hello {{1}}, this is a reminder of your booking on {{2}}.', status: 'draft' }];
    db.flows = [{ id: id(), name: 'Wifi password', definition: { keywords: ['wifi'], reply: 'Please ask at the front desk for the wifi password.' }, enabled: true }]; db.campaigns = [{ id: id(), name: 'Welcome back offer', channel: 'whatsapp', body: 'Hello. We have free places this week. Reply to book.', status: 'draft', stage: 'won', createdAt: ago(2) }];
    var pr = P.PLANS[db.plan]; bill('subscription', pr.name + ' plan, 1 month', pr.priceUsdMonthly, 0, ago(19)).status = 'paid'; db.bills[0].paidAt = ago(19); db.wallet = [{ type: 'top_up', amount: 20, balance: 20, reference: 'Sample top-up', at: ago(15) }, { type: 'message_fee', amount: -1.6, balance: 18.4, reference: 'Sample template messages', at: ago(4) }];
    db.audit = []; log('demo_opened'); save();
  }
  function row(who, o) { return Object.assign({ id: id(), contactId: who.id, name: who.name, phone: who.phone, createdAt: iso() }, o); }
  function talk(who, channel, lines, status) {
    var chat = { id: id(), contactId: who.id, name: who.name, phone: who.phone, channel: channel, status: 'open', aiPaused: false, humanReason: null, aiReplies: 0, counted: 0, state: {}, messages: [] }; db.chats.push(chat);
    lines.forEach(function (l) { var at = Date.now() - l[1] * 36e5, r = AG.reply(profile(), chat.state, l[0]); chat.state = r.state; push(chat, 'customer', l[0], at); push(chat, 'ai', r.text, at + 4000); r.actions.forEach(function (a) { if (a.type === 'handover') { chat.status = 'needs_human'; chat.humanReason = a.reason; } }); });
    if (status !== 'open') chat.status = status; return chat;
  }
  function push(chat, from, text, at) { var m = { id: id(), from: from, text: text, at: iso(at), by: from === 'ai' ? 'rules' : null, delivery: from === 'customer' ? null : 'sent', author: from === 'human' ? 'Demo user' : null }; chat.messages.push(m); chat.lastMessage = text; chat.lastMessageAt = m.at; if (from === 'ai') { chat.aiReplies++; var c = P.countedConversations(chat.aiReplies); chat.counted = c; } return m; }

  // ---------- Views ----------
  function unread(c) { return c.messages.filter(function (m) { return m.from === 'customer' && (!c.readAt || m.at > c.readAt); }).length; }
  function notSent(c) { var l = c.messages.filter(function (m) { return m.from === 'ai' || m.from === 'human'; }).pop(); return Boolean(l && /failed|not_connected/.test(l.delivery)); }
  function showChat(c) { return Object.assign({}, c, { unread: unread(c), notSent: notSent(c), lastFrom: (c.messages[c.messages.length - 1] || {}).from }); }
  function pending() {
    var z = db.agent.timezone, day = function (v) { return S.local(new Date(v), z).date; }, today = day(Date.now());
    function few(l) { return { total: l.length, items: l.sort(function (a, b) { return a.at < b.at ? -1 : 1; }).slice(0, 5) }; }
    function chat(c) { var l = c.messages.filter(function (m) { return m.from === 'customer'; }).pop(); return { id: c.id, name: c.name, channel: c.channel, reason: c.humanReason, text: l && l.text, at: c.lastMessageAt }; }
    function sent(who) { return db.chats.reduce(function (n, c) { return n + c.messages.filter(function (m) { return m.from === who && day(m.at) === today; }).length; }, 0); }
    return { chats: few(db.chats.filter(function (c) { return c.status === 'needs_human'; }).map(chat)), unsent: few(db.chats.filter(function (c) { return !/needs_human|resolved/.test(c.status) && notSent(c); }).map(chat)),
      orders: few(db.orders.filter(function (o) { return o.status === 'pending'; }).map(function (o) { return { id: o.id, reference: o.reference, name: o.name, total: o.total, currency: o.currency, at: o.createdAt }; })),
      invoices: few(db.invoices.map(showInvoice).filter(function (i) { return i.shownStatus === 'overdue'; }).map(function (i) { return { id: i.id, number: i.number, name: i.customerName, due: i.dueAmount, currency: i.currency, at: i.dueDate }; })),
      tasks: few(db.tasks.filter(function (t) { return t.status === 'open' && t.dueAt && day(t.dueAt) <= today; }).map(function (t) { return { id: t.id, title: t.title, at: t.dueAt }; })),
      links: few(db.erp.filter(function (e) { return e.status === 'error'; }).map(function (e) { return { id: e.id, kind: 'erp', at: null }; })),
      today: { aiReplies: sent('ai'), teamReplies: sent('human'), bookings: db.bookings.filter(function (b) { return /confirmed|rescheduled/.test(b.status) && Date.parse(b.startsAt) > Date.now() - 36e5; }).sort(function (a, b) { return a.startsAt < b.startsAt ? -1 : 1; }).slice(0, 5).map(function (b) { return { id: b.id, name: b.name, service: b.service, startsAt: b.startsAt }; }) } };
  }
  function profile() {
    var a = db.agent, taken = {}; db.bookings.forEach(function (b) { if (b.status === 'confirmed' || b.status === 'rescheduled') { var l = S.local(new Date(b.startsAt), a.timezone), k = l.date + ' ' + l.time; taken[k] = (taken[k] || 0) + 1; } });
    return Object.assign({}, a, { taken: taken, products: a.products.filter(function (p) { return p.active; }), can: { booking: db.industry !== 'ecommerce', orders: a.products.some(function (p) { return p.active && p.kind === 'product'; }) } });
  }
  function services() { var inc = P.PLANS[db.plan].services; return P.SERVICE_KEYS.map(function (k) { var o = db.overrides[k], own = o !== undefined, plan = inc.indexOf(k) > -1; return { service: k, allowed: own ? o : plan, source: own ? 'admin_override' : plan ? 'plan' : 'locked_by_plan' }; }); }
  function allowed(k) { return services().some(function (s) { return s.service === k && s.allowed; }); }
  function need(k) { if (!allowed(k)) fail(403, 'service_locked', 'This service is not part of the current plan. Choose a larger plan or ask Climeam to open it.'); }
  function view() {
    var p = P.PLANS[db.plan], limit = p.conversationsPerMonth + db.extra, used = Math.min(limit, db.usedBase + db.chats.reduce(function (s, c) { return s + c.counted; }, 0)), days = Math.max(1, (Date.now() - db.periodStart) / DAY), daily = Math.round(used / days * 10) / 10, left = daily ? Math.floor((limit - used) / daily) : null, end = iso(db.periodStart + 30 * DAY), warning = used >= limit ? 'credits_finished' : used / limit >= .8 ? 'credits_low_80_percent' : null;
    return { workspace: { id: 'demo', businessName: db.agent.name, industry: db.industry, planKey: p.key, status: db.status, createdAt: ago(40), currency: db.agent.currency, timezone: db.agent.timezone, autoReply: db.autoReply }, plan: { key: p.key, name: p.name, priceUsdMonthly: p.priceUsdMonthly, conversationsPerMonth: p.conversationsPerMonth, crmLevel: p.crmLevel, teamSeats: p.teamSeats },
      credits: { limit: limit, used: used, remaining: limit - used, percentUsed: Math.round(used / limit * 100), aiReplies: used * 4, walletUsd: db.walletUsd, dailyAverage: daily, estimatedDaysLeft: left, estimatedFinishDate: left === null ? null : iso(Date.now() + left * DAY), creditEndDate: end, nextBillingDate: end, warning: warning, pack: P.CREDIT_PACK },
      subscription: { status: db.status, periodEnd: end, cancelAtPeriodEnd: db.cancelAtEnd, trialDaysLeft: null }, members: db.members.length, services: services(), nextNeed: warning ? 'Credits low, offer credit pack or upgrade' : 'Healthy, check monthly report' };
  }
  var ITEMS = ['services', 'prices', 'faq', 'logo', 'brand_colour', 'team_email', 'channel_access', 'payment_courier'];
  function setup() {
    var auto = { services: db.agent.products.length > 0, prices: db.agent.products.some(function (x) { return x.price !== null; }), faq: db.agent.faqs.length > 0 };
    return Object.assign(view(), { agent: db.agent, widget: db.widget, appUrl: win.location.origin && win.location.origin !== 'null' ? win.location.origin : 'https://app.example.com', ai: { model: db.agent.model, limitUsd: db.agent.monthlyLimitUsd, spentUsd: 0, inputTokens: 0, outputTokens: 0, calls: 0, useOwnKey: false, ownKeyHint: null, connected: false, models: Object.keys(P.AI_MODELS).map(function (k) { return { key: k, name: P.AI_MODELS[k].name }; }) },
      onboarding: ITEMS.map(function (i) { return { item: i, done: db.marks[i] !== undefined ? db.marks[i] : auto[i] || false, auto: i in auto }; }) });
  }
  function contact(c) { return Object.assign({}, c); }
  function saveContact(o) {
    var c = o.contactId ? find(db.contacts, o.contactId, 'contact') : db.contacts.filter(function (x) { return (o.phone && phoneKey(o.phone).length > 6 && phoneKey(x.phone) === phoneKey(o.phone)) || (o.email && x.email && x.email.toLowerCase() === o.email.toLowerCase()); })[0], created = !c;
    if (!c) { c = { id: id(), name: o.name || 'Website visitor', phone: null, email: null, address: null, channel: o.channel || null, stage: 'new', tags: [], notes: [], optInAt: null, optedOutAt: null, assignedTo: null, assignedName: null, createdAt: iso() }; db.contacts.unshift(c); }
    c.phone = c.phone || o.phone || null; c.email = c.email || o.email || null; if (o.address) c.address = o.address; if (o.stage && c.stage !== 'won') c.stage = o.stage; c._new = created; return c;
  }
  function makeBooking(b, channel) {
    if (S.openSlots(profile(), b.date).indexOf(b.time) < 0) fail(409, 'time_not_free', 'This time is not free. Please choose another time.');
    var c = saveContact(Object.assign({ stage: 'booked', channel: channel }, b)), r = row(c, { reference: ref('booking', 'BKG'), service: b.service || 'Appointment', startsAt: S.toUtc(b.date, b.time, db.agent.timezone).toISOString(), partySize: b.partySize || null, status: 'confirmed', source: channel, notes: b.notes || '' }); db.bookings.push(r); return r;
  }
  function makeOrder(o, opt) {
    var items = o.items.map(function (i) { var k = db.agent.products.filter(function (p) { return p.name.toLowerCase() === String(i.name).toLowerCase(); })[0]; if (!opt.trust && (!k || k.price === null)) fail(400, 'unknown_product', '"' + i.name + '" is not in the price list.'); return { name: k && !opt.trust ? k.name : i.name, quantity: Number(i.quantity), unitPrice: opt.trust && i.unitPrice != null ? Number(i.unitPrice) : k.price }; });
    var goods = items.reduce(function (s, i) { return s + i.quantity * i.unitPrice; }, 0), a = db.agent, fee = o.deliveryCharge != null && opt.trust ? o.deliveryCharge : a.deliveryFee && !(a.freeDeliveryOver && goods >= a.freeDeliveryOver) ? a.deliveryFee : 0, t = INV.totals({ items: items, discount: o.discount || 0, taxRate: db.invoiceSettings.taxRate, deliveryCharge: fee });
    var c = saveContact(Object.assign({ stage: 'ordered', channel: opt.channel }, o)), r = row(c, Object.assign({ reference: ref('order', 'ORD'), items: items, summary: items.map(function (i) { return i.quantity + ' x ' + i.name; }).join(', '), currency: a.currency, status: opt.cod ? 'confirmed' : 'pending', paymentStatus: 'unpaid', paymentMethod: o.paymentMethod || null, codConfirmedAt: opt.cod ? iso() : null, address: o.address || null, source: opt.channel, notes: o.notes || '' }, t)); db.orders.unshift(r);
    r.invoice = db.invoiceSettings.autoFromOrder ? makeInvoice({ orderId: r.id }) : null; var out = Object.assign({}, r); delete r.invoice; return out;
  }
  function makeInvoice(b) {
    var d = Object.assign({}, b), o, k; Object.keys(d).forEach(function (x) { if (d[x] === undefined || d[x] === '') delete d[x]; });
    if (b.orderId) { o = find(db.orders, b.orderId, 'order'); if (o.invoiceId && db.invoices.some(function (i) { return i.id === o.invoiceId && i.status !== 'cancelled'; })) fail(409, 'already_invoiced', 'This order already has an invoice.'); var c = find(db.contacts, o.contactId, 'contact'); d = Object.assign({ contactId: c.id, customerName: c.name, phone: c.phone, email: c.email, address: o.address || c.address, items: o.items, discount: o.discount, deliveryCharge: o.deliveryCharge, notes: 'Order ' + o.reference }, d); }
    if (b.bookingId) { k = find(db.bookings, b.bookingId, 'booking'); var cc = find(db.contacts, k.contactId, 'contact'), pr = db.agent.products.filter(function (p) { return p.name === k.service && p.price !== null; })[0]; d = Object.assign({ contactId: cc.id, customerName: cc.name, phone: cc.phone, email: cc.email, address: cc.address, notes: 'Booking ' + k.reference, items: pr ? [{ name: pr.name, quantity: 1, unitPrice: pr.price }] : [] }, d); }
    if (!d.items || !d.items.length) fail(400, 'invalid_input', 'Add at least one item with a price.', { items: 'Add at least one item with a price.' });
    if (!d.customerName) fail(400, 'invalid_input', 'Enter the customer name.', { customerName: 'Enter the customer name.' });
    var s = db.invoiceSettings, rate = d.taxRate !== undefined ? d.taxRate : s.taxRate, t = INV.totals({ items: d.items, discount: d.discount || 0, taxRate: rate, deliveryCharge: d.deliveryCharge || 0 });
    if (!d.contactId && (d.phone || d.email)) d.contactId = saveContact({ name: d.customerName, phone: d.phone, email: d.email, address: d.address }).id;
    var i = Object.assign({ id: id(), number: ref('invoice', s.prefix), contactId: d.contactId || null, orderId: b.orderId || null, bookingId: b.bookingId || null, orderReference: o ? o.reference : null, bookingReference: k ? k.reference : null, customerName: d.customerName, phone: d.phone || null, email: d.email || null, address: d.address || null, currency: db.agent.currency, taxLabel: d.taxLabel || s.taxLabel, taxRate: rate, paidAmount: 0, status: 'draft', issueDate: iso().slice(0, 10), dueDate: d.dueDate || iso(Date.now() + s.dueDays * DAY).slice(0, 10), notes: d.notes || null, sentAt: null, createdAt: iso(), items: d.items, payments: [] }, t);
    db.invoices.unshift(i); if (o) o.invoiceId = i.id; if (k) k.invoiceId = i.id; return i;
  }
  function pay(i, amount, method, note) { var r = INV.afterPayment(i, amount); i.paidAmount = r.paidAmount; i.status = r.status; i.payments.push({ amount: amount, method: method, note: note || null, at: iso() }); var o = db.orders.filter(function (x) { return x.id === i.orderId; })[0]; if (o) o.paymentStatus = { paid: 'paid', partially_paid: 'partially_paid', refunded: 'refunded' }[i.status] || 'unpaid'; }
  function showInvoice(i) { return Object.assign({}, i, { shownStatus: INV.status(i), dueAmount: INV.round(i.total - i.paidAmount) }); }
  function business() { var s = db.invoiceSettings; return { name: db.agent.name, address: s.businessAddress || db.agent.address, phone: db.agent.phone, taxId: s.taxId, footer: s.footer }; }
  function bill(kind, title, price, credits, at) { var s = BILL.invoiceSums({ price: price }), i = { id: id(), number: ref('bill', 'CLM'), kind: kind, items: [{ name: title, quantity: 1, unitPrice: price }], currency: 'USD', status: 'open', subtotal: s.subtotal, discount: s.discount, taxLabel: 'VAT', taxRate: 0, taxAmount: s.taxAmount, total: s.amount, issueDate: (at || iso()).slice(0, 10), dueDate: iso(Date.now() + 3 * DAY).slice(0, 10), paidAt: null, credits: credits, note: null }; db.bills.unshift(i); return i; }
  function mail(kind) { db.emails.unshift({ id: id(), kind: kind, subject: BILL.TITLES[kind], to: db.billing.billingEmail, status: 'not_sent_demo', at: iso() }); }

  // ---------- The sample agent ----------
  function act(r, channel, chat) {
    r.actions.forEach(function (a) {
      if (a.type === 'booking') { try { var b = makeBooking(a, channel); chat.contactId = b.contactId; chat.name = b.name; r.text = r.text.replace('{ref}', b.reference); a.reference = b.reference; } catch (e) { r.text = e.message; } }
      if (a.type === 'order') { var o = makeOrder(a, { channel: channel, cod: a.codConfirmed }); chat.contactId = o.contactId; chat.name = o.name; r.text = r.text.replace('{ref}', o.reference); a.reference = o.reference; }
      if (a.type === 'lead') { var c = saveContact({ name: a.name, phone: a.phone, email: a.email, channel: channel }); chat.contactId = c.id; chat.name = c.name; }
      if (a.type === 'handover') { chat.status = 'needs_human'; chat.humanReason = a.reason; chat.aiPaused = false; }
    }); return r;
  }
  function incoming(text, channel) {
    var chat = db.chats.filter(function (c) { return c.live === channel; })[0];
    if (!chat) { chat = { id: id(), live: channel, contactId: null, name: 'Website visitor', phone: null, channel: channel, status: 'open', aiPaused: false, humanReason: null, aiReplies: 0, counted: 0, state: {}, messages: [] }; db.chats.unshift(chat); }
    push(chat, 'customer', text); if (chat.status === 'resolved') chat.status = 'open';
    if (chat.aiPaused || !db.autoReply || view().credits.remaining <= 0) { save(); return { reply: null, waiting: true, chat: chat.id }; }
    var flow = db.flows.filter(function (f) { return f.enabled && !chat.state.flow && f.definition.keywords.some(function (k) { return text.toLowerCase().indexOf(k.toLowerCase()) > -1; }); })[0];
    var r = flow ? { text: flow.definition.reply, state: chat.state, actions: [] } : act(AG.reply(profile(), chat.state, text), channel, chat); chat.state = r.state;
    var m = push(chat, 'ai', r.text); save(); return { reply: { id: m.id, from: 'ai', text: r.text, at: m.at }, waiting: false, chat: chat.id };
  }

  // ---------- Calls ----------
  function small(name, make, service) { var o = {}; o['GET /api/' + name[0]] = function () { return { items: db[name[1]] }; }; o['POST /api/' + name[0]] = function (b) { if (service) need(service); var x = Object.assign({ id: id(), createdAt: iso() }, make(b)); db[name[1]].unshift(x); return { id: x.id }; }; o['DELETE /api/' + name[0] + '/:id'] = function (b, i) { find(db[name[1]], i, 'item'); db[name[1]] = db[name[1]].filter(function (x) { return x.id !== i; }); return { ok: true }; }; return o; }
  function must(b, name, text) { if (b[name] === undefined || String(b[name]).trim() === '') { var f = {}; f[name] = text || 'This field is required.'; fail(400, 'invalid_input', f[name], f); } }
  var AUTO = { new_lead_task: 'New lead: make a call task for the team', quiet_lead_task: 'Quiet lead: make a follow-up task after 3 days', booking_reminder: 'Booking: email a reminder one day before' };
  var OBJ = ['contacts', 'leads', 'orders', 'bookings', 'invoices', 'products', 'payments'], ONE = ['contacts'], TWO = ['contacts', 'orders'];
  var SYSTEMS = [['hubspot', 'HubSpot', TWO, ONE, null, [['token', 'Private app access token']], []], ['salesforce', 'Salesforce', TWO, ONE, 'https://yourcompany.my.salesforce.com', [['token', 'Access token']], []], ['zoho', 'Zoho CRM', TWO, ONE, 'https://www.zohoapis.com', [['token', 'OAuth access token']], []], ['gohighlevel', 'GoHighLevel', ONE, ONE, null, [['token', 'Private integration token']], [['locationId', 'Location ID']]], ['odoo', 'Odoo', ONE, ONE, 'https://yourcompany.odoo.com', [['token', 'API key']], [['database', 'Database name'], ['username', 'Login name']]], ['erpnext', 'ERPNext', ONE, ONE, 'https://yourcompany.erpnext.com', [['token', 'API key'], ['secret', 'API secret']], []], ['sap', 'SAP S/4HANA', ONE, ONE, 'https://my000000-api.s4hana.ondemand.com', [['token', 'API password']], [['username', 'Communication user']]], ['custom', 'Custom ERP/CRM (API or webhook)', OBJ, ['contacts', 'products', 'orders', 'bookings'], 'https://api.yourcompany.com/climeam', [['token', 'API key'], ['signing', 'Signing secret (optional)']], []]]
    .map(function (s) { return { key: s[0], name: s[1], objects: s[2], receives: s[3], needsUrl: s[4], secrets: s[5], settings: s[6], mapping: s[0] === 'custom' ? {} : { contacts: { phone: 'phone', email: 'email', address: 'address' } } }; });
  var FIELDS = { contacts: ['name', 'phone', 'email', 'address', 'stage', 'channel'], leads: ['name', 'phone', 'email', 'stage', 'channel'], orders: ['reference', 'name', 'phone', 'total', 'currency', 'status', 'address', 'items', 'createdAt'], bookings: ['reference', 'name', 'phone', 'service', 'startsAt', 'status'], invoices: ['number', 'customerName', 'phone', 'email', 'total', 'paidAmount', 'currency', 'status', 'dueDate'], products: ['name', 'price', 'unit', 'kind', 'description'], payments: ['invoiceNumber', 'amount', 'method', 'createdAt'] };
  function erpNote(c, dir) { var m = 'Demo: ' + c.label + ' was not called. In a real workspace this step contacts the system and shows its answer here.'; (db.erpLog[c.id] = db.erpLog[c.id] || []).unshift({ id: id(), direction: dir, object: null, ok: false, records: 0, message: m, at: iso() }); return { ok: false, message: m, pushed: 0, pulled: 0, errors: [m] }; }

  var R = Object.assign({
    'GET /api/client/workspaces/:id/dashboard': function () { var now = Date.now(); return Object.assign(view(), { counts: { inboxWaiting: db.chats.filter(function (c) { return c.status === 'needs_human' || c.status !== 'resolved' && unread(c); }).length, needsHuman: db.chats.filter(function (c) { return c.status === 'needs_human'; }).length, bookingsWeek: db.bookings.filter(function (b) { var t = Date.parse(b.startsAt); return /confirmed|rescheduled/.test(b.status) && t > now - 72e5 && t < now + 7 * DAY; }).length, openOrders: db.orders.filter(function (o) { return /pending|confirmed/.test(o.status); }).length, unpaidInvoices: db.invoices.filter(function (i) { return /sent|partially_paid/.test(i.status); }).length, contacts: db.contacts.length }, contacts: db.contacts, conversations: db.chats, bookings: db.bookings, orders: db.orders }); },
    'GET /api/setup': setup,
    'PUT /api/setup/agent': function (b) { if (b.hours) Object.keys(b.hours).forEach(function (d) { var h = b.hours[d]; if (h && h[0] >= h[1]) fail(400, 'invalid_input', 'The closing time must be after the opening time.'); }); if (b.monthlyLimitUsd > db.agent.monthlyLimitUsd) fail(403, 'not_allowed', 'Ask Climeam to raise this limit, or use your own AI key.', { monthlyLimitUsd: 'Ask Climeam to raise this limit, or use your own AI key.' }); if ('autoReply' in b) { db.autoReply = b.autoReply; delete b.autoReply; } Object.assign(db.agent, b); log('ai_setup_changed'); return { ok: true }; },
    'POST /api/setup/sample': function (b) { seed(b.industry); return { ok: true }; },
    'POST /api/setup/products': function (b) { must(b, 'name'); var p = Object.assign({ id: id(), active: true, kind: 'service', price: null, unit: null, durationMinutes: null, description: '' }, b); db.agent.products.push(p); return { id: p.id }; },
    'POST /api/setup/products/import': function (b) { var a = 0, c = 0; b.items.forEach(function (x) { var o = db.agent.products.filter(function (p) { return p.name.toLowerCase() === x.name.toLowerCase(); })[0]; if (o) { Object.assign(o, x); c++; } else { db.agent.products.push(Object.assign({ id: id(), active: true, kind: 'product', price: null }, x)); a++; } }); return { added: a, changed: c }; },
    'PATCH /api/setup/products/:id': function (b, i) { Object.assign(find(db.agent.products, i, 'item'), b); return { ok: true }; },
    'DELETE /api/setup/products/:id': function (b, i) { db.agent.products = db.agent.products.filter(function (p) { return p.id !== i; }); return { ok: true }; },
    'POST /api/setup/faqs': function (b) { must(b, 'q'); must(b, 'a'); var f = { id: id(), q: b.q, a: b.a }; db.agent.faqs.push(f); return { id: f.id }; },
    'DELETE /api/setup/faqs/:id': function (b, i) { db.agent.faqs = db.agent.faqs.filter(function (p) { return p.id !== i; }); return { ok: true }; },
    'PUT /api/setup/ai-key': function () { fail(409, 'demo', 'This is the demo. Do not type a real key here. Create an account to save your own AI key.', { key: 'This is the demo. Do not type a real key here.' }); },
    'DELETE /api/setup/ai-key': function () { return { ok: true }; },
    'PUT /api/setup/widget': function (b) { if ('allowedOrigins' in b) { if (!Array.isArray(b.allowedOrigins) || b.allowedOrigins.length > 20) fail(400, 'invalid_input', 'Use exact addresses like https://www.example.com or http://localhost:3004', { allowedOrigins: 'Use exact addresses like https://www.example.com or http://localhost:3004' }); b.allowedOrigins = [...new Set(b.allowedOrigins.map(function (o) { try { var u = new URL(String(o).trim()); if (!/^https?:$/.test(u.protocol) || !u.hostname || u.username || u.password) throw 0; return u.origin; } catch (e) { fail(400, 'invalid_input', 'Use exact addresses like https://www.example.com or http://localhost:3004', { allowedOrigins: 'Use exact addresses like https://www.example.com or http://localhost:3004' }); } }))]; } Object.assign(db.widget, b); return { widget: db.widget }; },
    'PUT /api/setup/onboarding': function (b) { db.marks[b.item] = b.done; return { ok: true }; },
    'POST /api/ai/test-reply': function (b) { var r = AG.reply(profile(), b.state || {}, b.message), t = { contactId: null }; r.text = r.text.replace('{ref}', 'TEST-1001'); return { reply: { text: r.text, state: r.state, by: 'rules', actions: r.actions.map(function (a) { return a.type; }), warning: null }, t: t }; },
    'GET /api/channels': function () { return { server: { meta: true, appId: '1541403741138669', oauthReady: false, webhookReady: false, webhookUrl: 'https://climeamai.meatnco.com/webhooks/meta' }, channels: [['whatsapp', 'WhatsApp'], ['facebook', 'Facebook'], ['instagram', 'Instagram']].map(function (c) { return { type: c[0], name: c[1], allowed: allowed(c[0]), status: 'not_connected', externalId: null, account: null, error: null }; }).concat({ type: 'website', name: 'Website chat', allowed: allowed('website_chat'), status: db.widget.enabled ? 'connected' : 'not_connected' }) }; },
    'POST /api/channels/meta/start': function () { fail(409, 'demo', 'Demo only. Create an account to connect Meta.'); },
    'PUT /api/channels/:id': function () { fail(409, 'demo', 'This is the demo, so no channel can go live here. Create an account, then connect the channel there. Do not type a real token here.'); },
    'DELETE /api/channels/:id': function () { return { ok: true }; },
    'POST /demo/incoming': function (b) { return incoming(b.text, b.channel); },
    'PATCH /api/flows/:id': function (b, i) { find(db.flows, i, 'flow').enabled = b.enabled; return { ok: true }; },
    'GET /api/automations': function () { return { items: Object.keys(AUTO).map(function (k) { return { type: k, name: AUTO[k], enabled: Boolean(db.automations[k]) }; }), emailConnected: false }; },
    'PUT /api/automations': function (b) { need('basic_automations'); db.automations[b.type] = b.enabled; return { ok: true }; },
    'POST /api/campaigns/:id/send': function () { need('campaigns'); fail(409, 'not_connected', 'Sending campaigns needs a live WhatsApp account and a message template that Meta has approved. The draft is kept.'); },
    'GET /api/reports': function () {
      var days = [], i; for (i = 13; i >= 0; i--) { var d = iso(Date.now() - i * DAY).slice(0, 10), x = 9 + (i * 7) % 13; days.push({ day: d, received: x + 5, ai: x }); }
      var by = {}; db.chats.forEach(function (c) { var b = by[c.channel] = by[c.channel] || { channel: c.channel, chats: 0, aiReplies: 0 }; b.chats++; b.aiReplies += c.aiReplies; }); var st = {}; db.contacts.forEach(function (c) { st[c.stage] = (st[c.stage] || 0) + 1; }); var live = db.orders.filter(function (o) { return o.status !== 'cancelled'; }), per = {}; live.forEach(function (o) { per[o.contactId] = (per[o.contactId] || 0) + 1; });
      return { rule: P.CONVERSATION_RULE, days: days, channels: Object.keys(by).map(function (k) { return by[k]; }), stages: Object.keys(st).map(function (k) { return { stage: k, n: st[k] }; }), totals: { leads: db.contacts.length, bookings: db.bookings.length, orders: live.length, orderValue: live.reduce(function (s, o) { return s + o.total; }, 0), toPeople: db.chats.filter(function (c) { return c.humanReason; }).length, repeatCustomers: Object.keys(per).filter(function (k) { return per[k] > 1; }).length } };
    },
    'GET /api/crm/contacts': function (b, i, q) { var s = (q.get('q') || '').toLowerCase(), l = db.contacts.filter(function (c) { return !s || (c.name + ' ' + c.phone + ' ' + c.email).toLowerCase().indexOf(s) > -1; }); return { contacts: l.map(contact), total: l.length }; },
    'POST /api/crm/contacts': function (b) { must(b, 'name'); if (b.phone && !/^[+\d][\d\s().-]*$/.test(b.phone)) fail(400, 'invalid_input', 'Enter a valid phone number.', { phone: 'Enter a valid phone number.' }); var c = Object.assign({ id: id(), phone: null, email: null, address: null, channel: 'Walk-in', stage: 'new', tags: [], notes: [], optedOutAt: null, createdAt: iso() }, b, { optInAt: b.optIn ? iso() : null }); db.contacts.unshift(c); return { contact: c }; },
    'POST /api/crm/contacts/import': function (b) { var a = 0, c = 0; b.items.forEach(function (x) { var r = saveContact(Object.assign({}, x, { name: x.name || x.phone || x.email })); if (b.optIn) r.optInAt = r.optInAt || iso(); if (r._new) a++; else c++; }); return { added: a, changed: c }; },
    'GET /api/crm/contacts/:id': function (b, i) { var c = find(db.contacts, i, 'contact'), of = function (l) { return l.filter(function (x) { return x.contactId === i; }); }; return { contact: contact(c), chats: of(db.chats).map(function (x) { return { id: x.id, channel: x.channel, status: x.status, at: x.lastMessageAt }; }), bookings: of(db.bookings).map(function (x) { return Object.assign({ at: x.startsAt }, x); }), orders: of(db.orders).map(function (x) { return Object.assign({ at: x.createdAt }, x); }), invoices: of(db.invoices).map(showInvoice) }; },
    'PATCH /api/crm/contacts/:id': function (b, i) { var c = find(db.contacts, i, 'contact'); if ('optIn' in b) { c.optInAt = b.optIn ? iso() : null; if (b.optIn) c.optedOutAt = null; delete b.optIn; } Object.assign(c, b); return { contact: contact(c) }; },
    'DELETE /api/crm/contacts/:id': function (b, i) { find(db.contacts, i, 'contact'); db.contacts = db.contacts.filter(function (c) { return c.id !== i; }); log('contact_deleted'); return { ok: true }; },
    'POST /api/crm/contacts/:id/notes': function (b, i) { must(b, 'text'); var x = { id: id(), text: b.text, by: 'Demo user', at: iso() }; find(db.contacts, i, 'contact').notes.unshift(x); return { note: x }; },
    'GET /api/crm/tasks': function () { return { tasks: db.tasks }; },
    'POST /api/crm/tasks': function (b) { must(b, 'title'); var t = { id: id(), title: b.title, contactId: b.contactId || null, dueAt: b.dueAt || null, status: 'open' }; db.tasks.unshift(t); return { task: t }; },
    'PATCH /api/crm/tasks/:id': function (b, i) { find(db.tasks, i, 'task').status = b.done ? 'done' : 'open'; return { ok: true }; },
    'GET /api/inbox/conversations': function () { return { conversations: db.chats.slice().sort(function (a, b) { return a.lastMessageAt < b.lastMessageAt ? 1 : -1; }).map(showChat) }; },
    'GET /api/pending': pending,
    'GET /api/inbox/conversations/:id': function (b, i) { var c = find(db.chats, i, 'chat'); return { conversation: showChat(c), messages: c.messages }; },
    'POST /api/inbox/conversations/:id/reply': function (b, i) { must(b, 'text'); var c = find(db.chats, i, 'chat'); c.aiPaused = true; c.status = 'open'; c.humanReason = null; var m = push(c, 'human', b.text); c.readAt = m.at; m.delivery = c.channel === 'Website' ? 'sent' : 'not_connected'; return { id: m.id, delivery: m.delivery }; },
    'PATCH /api/inbox/conversations/:id': function (b, i) { var c = find(db.chats, i, 'chat'); if (b.read === true) c.readAt = iso(); if (b.read === false) { var l = c.messages.filter(function (m) { return m.from === 'customer'; }).pop(); c.readAt = l ? iso(Date.parse(l.at) - 1) : null; } if ('aiPaused' in b) c.aiPaused = b.aiPaused; if (b.status) { c.status = b.status; if (b.status === 'resolved' && !('aiPaused' in b)) c.aiPaused = false; c.humanReason = null; } if (b.aiPaused === false) { c.status = b.status || 'open'; c.humanReason = null; } return { ok: true }; },
    'GET /api/bookings': function () { return { bookings: db.bookings.slice().sort(function (a, b) { return a.startsAt < b.startsAt ? 1 : -1; }) }; },
    'GET /api/bookings/slots': function (b, i, q) { return { times: /^\d{4}-\d\d-\d\d$/.test(q.get('date') || '') ? S.openSlots(profile(), q.get('date')) : [] }; },
    'POST /api/bookings': function (b) { if (!b.contactId) must(b, 'name', 'Choose a contact or enter a name.'); must(b, 'date'); must(b, 'time', 'Choose a time.'); need('booking'); return { booking: makeBooking(b, 'Team') }; },
    'PATCH /api/bookings/:id': function (b, i) { var x = find(db.bookings, i, 'booking'); if (b.date) { if (S.openSlots(profile(), b.date).indexOf(b.time) < 0) fail(409, 'time_not_free', 'This time is not free. Please choose another time.'); x.startsAt = S.toUtc(b.date, b.time, db.agent.timezone).toISOString(); x.status = 'rescheduled'; } else x.status = b.status; return { ok: true }; },
    'GET /api/orders': function () { return { orders: db.orders.slice().sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; }) }; },
    'POST /api/orders': function (b) { if (!b.contactId) must(b, 'name', 'Choose a contact or enter a name.'); if (!b.items || !b.items.length) fail(400, 'invalid_input', 'Add at least one item.'); need('orders'); return { order: makeOrder(b, { channel: 'Team', trust: true }) }; },
    'PATCH /api/orders/:id': function (b, i) { find(db.orders, i, 'order').status = b.status; return { ok: true }; },
    'GET /api/orders/check': function (b, i, q) { need('fraud_checker'); var k = phoneKey(q.get('phone')); if (k.length < 7) fail(400, 'invalid_input', 'Enter a full phone number.', { phone: 'Enter a full phone number.' }); var l = db.orders.filter(function (o) { return phoneKey(o.phone) === k; }), c = function (s) { return l.filter(function (o) { return o.status === s; }).length; }; return { orders: l.length, delivered: c('delivered'), cancelled: c('cancelled'), last: l[0] ? l[0].createdAt : null, advice: !l.length ? 'No past orders. Call the customer before you send a large order.' : c('cancelled') > c('delivered') ? 'More cancelled than delivered orders. Ask for part payment first.' : 'Past orders look normal.' }; },
    'GET /api/invoices': function () { return { invoices: db.invoices.slice().sort(function (a, b) { return a.number < b.number ? 1 : -1; }).map(showInvoice) }; },
    'GET /api/invoices/:id': function (b, i) { return { invoice: showInvoice(find(db.invoices, i, 'invoice')), business: business() }; },
    'POST /api/invoices': function (b) { need('invoices'); var i = makeInvoice(b); log('invoice_created', { number: i.number }); return { invoice: showInvoice(i) }; },
    'PATCH /api/invoices/:id': function (b, i) { var x = find(db.invoices, i, 'invoice'); if (x.status !== 'draft') fail(409, 'not_draft', 'Only a draft can be changed. Cancel this invoice and make a new one.'); Object.assign(x, b); if (!x.items.length || !x.customerName) fail(400, 'invalid_input', 'An invoice needs a customer name and at least one item.'); Object.assign(x, INV.totals(x)); return { invoice: showInvoice(x) }; },
    'POST /api/invoices/:id/payments': function (b, i) { var x = find(db.invoices, i, 'invoice'), wrong = function (m) { fail(400, 'invalid_input', m, { amount: m }); }, due = INV.round(x.total - x.paidAmount), a = INV.round(b.amount); if (x.status === 'cancelled') fail(409, 'cancelled', 'This invoice is cancelled.'); if (!a) wrong('Enter an amount.'); if (a > due) wrong('The amount due is ' + INV.money(due, x.currency) + '.'); if (a < 0 && -a > x.paidAmount) wrong('You cannot refund more than was paid.'); pay(x, a, b.method, b.note); return { invoice: showInvoice(x) }; },
    'POST /api/invoices/:id/cancel': function (b, i) { var x = find(db.invoices, i, 'invoice'); if (x.paidAmount > 0) fail(409, 'has_payment', 'Refund the payment first, then cancel.'); x.status = 'cancelled'; return { invoice: showInvoice(x) }; },
    'POST /api/invoices/:id/send': function (b, i) { var x = find(db.invoices, i, 'invoice'); if (x.status === 'cancelled') fail(409, 'cancelled', 'This invoice is cancelled.'); if (b.by === 'email') fail(409, 'not_connected', 'No email service is connected in the demo. Download or print the invoice and send it yourself.'); if (b.by === 'chat') { var c = db.chats.filter(function (y) { return y.contactId === x.contactId && y.channel === 'Website'; })[0]; if (!c) fail(409, 'not_connected', 'Social channels are not connected in the demo. This works for customers with an open website chat.'); push(c, 'human', 'Invoice ' + x.number + ' from ' + db.agent.name + '. Total: ' + INV.money(x.total, x.currency) + '.'); } if (x.status === 'draft') x.status = 'sent'; x.sentAt = iso(); return { invoice: showInvoice(x) }; },
    'GET /api/invoice-settings': function () { return { settings: db.invoiceSettings, emailConnected: false }; },
    'PUT /api/invoice-settings': function (b) { if (!/^[A-Z]{2,6}$/.test(b.prefix)) fail(400, 'invalid_input', 'Use 2 to 6 capital letters.', { prefix: 'Use 2 to 6 capital letters.' }); db.invoiceSettings = b; return { ok: true }; },
    'GET /api/erp': function () { return { allowed: allowed('erp_sync'), systems: SYSTEMS, fields: FIELDS, connections: db.erp }; },
    'PUT /api/erp/:id': function (b, key) { need('erp_sync'); if (!b.objects.length) fail(400, 'invalid_input', 'Choose at least one record type.'); var s = SYSTEMS.filter(function (x) { return x.key === key; })[0], c = db.erp.filter(function (x) { return x.system === key; })[0]; if (!c) { c = { id: id(), system: key, label: s.name }; db.erp.push(c); } Object.assign(c, { direction: b.direction, baseUrl: b.baseUrl || null, settings: b.settings || {}, fieldMap: b.fieldMap || {}, objects: b.objects, status: 'not_tested', lastSyncAt: null, lastError: null, keyHint: 'not saved in the demo' }); return { id: c.id }; },
    'POST /api/erp/:id/test': function (b, i) { return erpNote(find(db.erp, i, 'connection'), 'test'); },
    'POST /api/erp/:id/sync': function (b, i) { var c = find(db.erp, i, 'connection'); return erpNote(c, c.direction); },
    'POST /api/erp/:id/disconnect': function (b, i) { var c = find(db.erp, i, 'connection'); c.status = 'disconnected'; c.keyHint = null; return { ok: true }; },
    'GET /api/erp/:id/log': function (b, i) { return { log: db.erpLog[i] || [] }; },
    'GET /api/billing': function () { return Object.assign(view(), { gateway: false, methods: [], started: {}, payoneerLink: '', testMode: false, emailConnected: false, currency: 'USD', taxLabel: 'VAT', taxRate: 0, profile: db.billing, invoices: db.bills, wallet: db.wallet, emails: db.emails }); },
    'PUT /api/billing/profile': function (b) { Object.assign(db.billing, b); return { ok: true }; },
    'POST /api/billing/plan': function (b) { var p = P.PLANS[b.planKey]; var i = bill('subscription', p.name + ' plan, 1 month', p.priceUsdMonthly, 0); i.planKey = p.key; mail('invoice'); return { invoice: i, gateway: false }; },
    'POST /api/billing/pack': function (b) { var i = bill('credit_pack', 'Credit pack, ' + P.CREDIT_PACK.conversations * b.packs + ' conversations', P.CREDIT_PACK.priceUsd * b.packs, P.CREDIT_PACK.conversations * b.packs); mail('invoice'); return { invoice: i, gateway: false }; },
    'POST /api/billing/cancel': function () { db.cancelAtEnd = true; mail('cancellation'); return { ok: true, endsAt: view().subscription.periodEnd }; },
    'POST /api/billing/resume': function () { db.cancelAtEnd = false; mail('reactivation'); return { ok: true }; },
    'POST /api/billing/checkout': function () { fail(503, 'not_connected', 'Card payment is not connected in the demo.'); },
    'POST /demo/pay': function (b) { var i = find(db.bills, b.invoiceId, 'invoice'); i.status = 'paid'; i.paidAt = iso(); if (i.credits) db.extra += i.credits; if (i.planKey) { db.plan = i.planKey; db.status = 'active'; } mail('receipt'); return { ok: true }; },
    'GET /api/team': function () { return { members: db.members, invites: db.invites }; },
    'POST /api/team/invites': function (b) { must(b, 'email'); if (db.members.length + db.invites.length >= P.PLANS[db.plan].teamSeats) fail(409, 'no_seats', 'All team seats of this plan are in use.'); db.invites.push({ id: id(), email: b.email, role: b.role, expiresAt: iso(Date.now() + 7 * DAY) }); return { link: 'https://app.example.com/#link=sample-link-from-the-demo' }; },
    'PATCH /api/team/members/:id': function (b, i) { var m = find(db.members, i, 'person'); if (m.role === 'owner') fail(409, 'last_owner', 'A workspace needs at least one owner.'); m.role = b.role; return { ok: true }; },
    'DELETE /api/team/members/:id': function (b, i) { if (find(db.members, i, 'person').role === 'owner') fail(409, 'last_owner', 'A workspace needs at least one owner.'); db.members = db.members.filter(function (m) { return m.id !== i; }); return { ok: true }; },
    'DELETE /api/team/invites/:id': function (b, i) { db.invites = db.invites.filter(function (m) { return m.id !== i; }); return { ok: true }; },
    'GET /api/export/:id': function (b, kind) {
      var cols = { contacts: ['name', 'phone', 'email', 'address', 'channel', 'stage', 'createdAt'], bookings: ['reference', 'name', 'phone', 'service', 'startsAt', 'status'], orders: ['reference', 'name', 'phone', 'total', 'currency', 'status', 'createdAt'], invoices: ['number', 'customerName', 'phone', 'total', 'paidAmount', 'currency', 'status', 'dueDate'] }[kind];
      if (!cols) fail(404, 'not_found', 'This list does not exist.'); log('data_downloaded', { kind: kind });
      return { columns: cols, rows: db[kind].map(function (x) { return cols.map(function (c) { return x[c]; }); }) };
    },
    'GET /api/audit': function () { return { entries: db.audit }; },
    'PATCH /api/workspace': function (b) { must(b, 'businessName'); db.agent.name = b.businessName; return { ok: true }; }
  },
  small(['quick-replies', 'quick'], function (b) { must(b, 'title'); must(b, 'body'); return b; }, 'quick_replies'), small(['templates', 'templates'], function (b) { must(b, 'name'); must(b, 'body'); return Object.assign({ status: 'draft' }, b); }, 'templates'),
  small(['flows', 'flows'], function (b) { must(b, 'name'); must(b, 'reply'); if (!b.keywords.length) fail(400, 'invalid_input', 'Add at least one word.', { keywords: 'Add at least one word.' }); return { name: b.name, definition: { keywords: b.keywords, reply: b.reply }, enabled: true }; }, 'chatbot_flows'),
  small(['campaigns', 'campaigns'], function (b) { must(b, 'name'); must(b, 'body'); return Object.assign({ status: 'draft', channel: 'whatsapp' }, b); }, 'campaigns'), small(['support', 'support'], function (b) { must(b, 'subject'); must(b, 'body'); return Object.assign({ status: 'open' }, b); }));
  R['GET /api/campaigns'] = function () { var by = {}; db.contacts.forEach(function (c) { var b = by[c.stage] = by[c.stage] || { stage: c.stage, allowed: 0, optedOut: 0, total: 0 }; b.total++; if (c.optedOutAt) b.optedOut++; else if (c.optInAt) b.allowed++; }); return { items: db.campaigns, audience: Object.keys(by).map(function (k) { return by[k]; }) }; };
  var list = Object.keys(R).map(function (k) { var m = k.split(' '); return { method: m[0], re: new RegExp('^' + m[1].replace(/:id/g, '([^/]+)') + '$'), exact: m[1].indexOf(':') < 0, run: R[k] }; }).sort(function (a, b) { return b.exact - a.exact; });

  function save() { try { win.sessionStorage.setItem(KEY, JSON.stringify({ db: db, n: n })); } catch (e) { /* private window or full: the demo still works until the page closes */ } }
  function open() { if (db) return; try { var s = JSON.parse(win.sessionStorage.getItem(KEY)); if (s && s.db) { db = s.db; n = s.n; return; } } catch (e) { /* start fresh */ } seed('clinic'); }
  win.DemoApi = function (method, path, body) {
    return new Promise(function (ok) { setTimeout(ok, 60); }).then(function () {
      open(); var u = new URL(path, 'http://demo.local'), i, m;
      for (i = 0; i < list.length; i++) if (list[i].method === method && (m = list[i].re.exec(u.pathname))) { var out = list[i].run(body ? JSON.parse(JSON.stringify(body)) : {}, m[1] && decodeURIComponent(m[1]), u.searchParams); if (method !== 'GET') save(); return JSON.parse(JSON.stringify(out)); }
      fail(404, 'not_found', 'This action is not part of the demo.');
    });
  };
  win.DemoApi.start = function (key) { seed(key); }; win.DemoApi.industry = function () { open(); return db.industry; }; win.DemoApi.zone = function () { open(); return db.agent.timezone; }; win.DemoApi.view = function () { open(); return view(); };
})(window);

;
/* assets/js/site.js */
/* Public pages: home, product, industries, pricing, workspace, policies and the Try Demo form. */
(function (win) {
  var A = win.App, C = win.Climeam.customize, h = A.h, icon = A.icon, btn = A.btn, K = win.Climeam, P = K.plans, IND = K.industries, I = win.I18N, doc = document;
  var PAGES = [['#/', 'Home', 'home'], ['#/product', 'Product', 'spark'], ['#/industries', 'Industries', 'store'], ['#/pricing', 'Pricing', 'card'], ['#/workspace', 'Workspace', 'inbox']];
  // The menu in the order that staff chose. Home is '#/', every other page is '#/' and its key.
  function menuNow(v) { return C.shown(C.SITE_MENU, v.menu).map(function (x) { return PAGES.filter(function (p) { return p[0] === (x[0] === 'home' ? '#/' : '#/' + x[0]); })[0]; }); }
  function logo(dark) { return h('img', { class: 'logo', src: dark ? '/brand/logo-on-dark.svg' : '/brand/logo.svg', width: 4526, height: 900, alt: 'Climeam' }); }

  // ---------- Header, footer and phone menu ----------
  A.frame = function (now) {
    var v = A.siteNow(), MENU = menuNow(v); A.wear('site', v);
    var signed = A.me.signedIn, isAdmin = signed && A.me.user && A.me.user.isCompanyAdmin, hasWs = signed && (A.me.workspaceId || (A.me.workspaces && A.me.workspaces.length)), account = !signed ? ['#/signin', 'Sign in'] : isAdmin && !hasWs ? ['/admin#/company/customers', 'Admin dashboard'] : ['#/app/home', 'My dashboard'];
    function link(x) { return h('a', { href: x[0], 'aria-current': x[0] === now ? 'page' : null }, x[1]); }
    doc.body.className = 'site';
    doc.getElementById('top').replaceChildren(A.notice(v.notice, 'site-notice') || '', h('header', { class: 'site-head' }, h('div', { class: 'wrap head-row' }, h('a', { class: 'brand', href: '#/', 'aria-label': 'Climeam, home page' }, logo(), logo(true)),
      h('nav', { class: 'main-nav', 'aria-label': 'Main menu' }, MENU.map(link), link(account)), btn('Try Demo', '#/demo', 'head-demo'),
      h('button', { class: 'icon-btn head-menu', type: 'button', 'aria-label': 'Open menu', onclick: menu }, icon('menu')))));
    doc.getElementById('bottom').replaceChildren(footer(v, MENU), h('nav', { class: 'bottom-nav', 'aria-label': 'Quick menu' }, MENU.filter(function (x) { return /^#\/(industries|pricing)?$/.test(x[0]); }).concat([['#/demo', 'Try Demo', 'spark'], [account[0], account[1] === 'Sign in' ? 'Sign in' : 'Dashboard', 'users']]).map(function (x) { return h('a', { href: x[0], 'aria-current': x[0] === now ? 'page' : null }, icon(x[2]), h('span', {}, x[1])); })));
    function menu() { var d = A.sheet('Menu', h('nav', { class: 'menu-list', 'aria-label': 'Main menu' }, MENU.concat([[account[0], account[1], 'users'], ['#/demo', 'Try Demo', 'spark'], ['#/policies', 'Trust and policies', 'shield'], ['#/contact', 'Contact us', 'mail']]).map(function (x) { return h('a', { href: x[0], onclick: function () { d.close(); } }, icon(x[2]), x[1]); })), { cls: 'menu-sheet' }); }
  };
  function footer(v, menu) {
    function on(x) { return !/^#\/(product|industries|pricing)$/.test(x[0]) || menu.some(function (m) { return m[0] === x[0]; }); }
    function col(title, list) { return h('div', {}, h('h2', {}, title), list.map(function (x) { return h('a', { href: x[0] }, x[1]); })); }
    return h('footer', { class: 'site-foot' }, h('div', { class: 'wrap foot-grid' }, h('div', {}, logo(true), h('p', {}, 'Reach that performs.'), h('p', { class: 'small' }, 'AI agent and CRM for local businesses.'), A.contactBox(v)),
      col('Product', [['#/product', 'What it does'], ['#/industries', 'Industries'], ['#/pricing', 'Pricing'], ['#/demo', 'Try Demo']].filter(on)), col('Trust and policies', POLICY_LIST.map(function (k) { return ['#/policies/' + k, POLICIES[k].title]; })), col('Contact', [['#/contact', 'Contact us'], ['#/signin', 'Client sign in'], ['/admin#/signin', 'Admin sign in'], ['#/signup', 'Create account'], ['#/app/settings/language', 'Language']])));
  }
  function page(now, title, nodes) { A.frame(now); A.show(title, nodes, 'site-main'); }
  function section(cls, nodes) { return h('section', { class: 'band ' + (cls || '') }, h('div', { class: 'wrap' }, [].slice.call(arguments, 1))); }
  function head(eyebrow, title, text) { return h('div', { class: 'band-head' }, eyebrow && h('p', { class: 'eyebrow' }, eyebrow), h('h2', {}, title), text && h('p', { class: 'lead' }, text)); }

  // ---------- Try Demo: a real trial account, and the sign-in arrives by email ----------
  function trialForm(title) {
    var box = h('div', { class: 'trial' });
    function start(old) {
      var v = old || {};
      box.replaceChildren(h('h2', { class: 'card-title' }, title || 'Get your sign-in by email'), h('p', { class: 'small' }, 'Fill in the form. We send your email address and a temporary password. 14 days free, no card needed.'),
        A.form([h('div', { class: 'grid2' }, A.field('Your name', 'name', { autocomplete: 'name', maxlength: 100, value: v.name }), A.field('Business name', 'businessName', { autocomplete: 'organization', maxlength: 100, value: v.businessName })),
          A.field('Business type', 'industry', { value: v.industry || '', options: [['', 'Choose one']].concat(A.industryOptions()) }), A.field('Email', 'email', { type: 'email', autocomplete: 'email', value: v.email }),
          A.field('I accept the terms and the privacy policy', 'acceptTerms', { type: 'checkbox' }), trap()], 'Email me my sign-in', function (d) {
          d.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone; return A.raw('POST', '/api/auth/trial', A.clean(d)).then(function (x) { sent(d, x.emailed); });
        }), h('p', { class: 'small' }, 'Read the ', h('a', { href: '#/policies/terms' }, 'terms'), ' and the ', h('a', { href: '#/policies/privacy' }, 'privacy policy'), '.'));
    }
    function sent(d, emailed) {
      var top = h('h2', { class: 'card-title', tabindex: -1 }, emailed ? 'Check your email' : 'Your request has arrived');
      box.replaceChildren.apply(box, [h('span', { class: 'step-icon' }, icon(emailed ? 'mail' : 'check')), top].concat(emailed
        ? [h('p', {}, 'We sent the sign-in to this address:'), h('p', { class: 'trial-mail' }, A.own(d.email)), h('ol', { class: 'plain-steps' }, h('li', {}, 'Open the email. It can take a minute. Look in the spam folder too.'), h('li', {}, 'Sign in with your email and the temporary password.'), h('li', {}, 'Choose your own password. Then your dashboard opens.')), h('div', { class: 'row' }, btn('Go to sign in', '#/signin'), A.mini('Use another email', function () { start(d); }, '', 'back'))]
        : [h('p', {}, 'Our email service is not connected yet, so no email was sent. The team has your request and writes to you at this address:'), h('p', { class: 'trial-mail' }, A.own(d.email)), h('p', {}, 'You can also start at once and choose a password yourself.'), h('div', { class: 'row' }, btn('Create account', '#/signup'))])); top.focus();
    }
    start(); return box;
  }

  // ---------- Shared parts ----------
  var STEPS = [['card', 'Choose plan', 'Starter, Growth or Pro. 14 days free.'], ['book', 'Teach AI', 'Add services, prices and common questions.'], ['plug', 'Connect channels', 'Start with website chat. Add WhatsApp and social later.'], ['chat', 'Test', 'Write as a customer and check every answer.'], ['rocket', 'Go live', 'The agent replies. The team watches and can step in.']];
  function steps(list) { return h('ol', { class: 'steps' }, (list || STEPS).map(function (s) { return h('li', {}, h('span', { class: 'step-icon' }, icon(s[0])), h('b', {}, s[1]), h('p', {}, s[2])); })); }
  function planCard(k) {
    var p = P.PLANS[k], LINES = { starter: ['WhatsApp', 'Simple CRM: contacts, notes, follow-up list', 'Invoices for customers', '2 team seats'], growth: ['WhatsApp, Instagram and Facebook', 'Standard CRM: pipeline, tasks, templates', 'Bookings, orders and invoices', '5 team seats'], pro: ['All channels, with website chat', 'Advanced CRM, campaigns and chatbot flows', 'ERP/CRM sync, fraud checker, white-label chat', '15 team seats'] };
    return h('article', { class: 'plan' + (k === 'growth' ? ' mid' : '') }, h('h3', {}, p.name), h('p', { class: 'plan-for' }, { starter: 'For one shop with one channel', growth: 'For busy social inboxes', pro: 'For teams that sell on every channel' }[k]), h('p', { class: 'price' }, h('b', {}, I.money(p.priceUsdMonthly, 'USD')), ' ', h('span', {}, 'per month')), h('p', { class: 'plan-count' }, I.t('{0} conversations every month', I.number(p.conversationsPerMonth))), h('ul', { class: 'ticks' }, LINES[k].map(function (x) { return h('li', {}, icon('check'), x); })), btn('Choose ' + p.name, '#/signup/' + k, k === 'growth' ? '' : 'quiet'));
  }
  function plans() { return h('div', { class: 'plans' }, ['starter', 'growth', 'pro'].map(function (k) { return planCard(k); })); }
  function rule() {
    function pack(on, text) { return h('div', { class: 'rule-pack' }, h('div', { class: 'dots', 'aria-hidden': 'true' }, Array.from({ length: 10 }, function () { return h('i', { class: 'on' }); })), h('b', {}, on), h('p', {}, text)); }
    return h('div', { class: 'rule' }, h('div', { class: 'rule-text' }, h('h3', {}, 'What is 1 conversation?'), h('p', {}, 'The same customer, on the same channel, within 24 hours, with up to 10 AI replies.'), h('p', {}, 'Replies written by the team are free. Customer messages are free.')), h('div', { class: 'rule-packs' }, pack('1 conversation', 'AI replies 1 to 10'), pack('2 conversations', 'AI replies 11 to 20')));
  }
  function trap() { return h('div', { class: 'trap', 'aria-hidden': 'true' }, h('input', { name: 'website', tabindex: -1, autocomplete: 'off', 'aria-label': 'Leave this empty' })); } // a hidden field that only robots fill in
  function contactForm() {
    var f = A.form([A.field('Name', 'name', { autocomplete: 'name' }), A.field('Email', 'email', { type: 'email', autocomplete: 'email' }), A.field('Business name', 'business', { autocomplete: 'organization' }), A.field('Message', 'message', { area: true, rows: 4 }), trap()], 'Send message', function (d) {
      return A.raw('POST', '/api/contact', A.clean(d)).then(function () { f.replaceWith(A.note('good', 'Thank you. The message has arrived. The Climeam team will answer by email.')); }, function (e) { if (e.status === 0 || e.status === 404 || e.status === 405 || e.status === 501 || e.status === 502) throw { status: 1, message: 'The server did not answer, so the message was not sent. Please try again later.' }; throw e; });
    });
    return f;
  }
  // Small drawings for the industry cards. They are decoration, so screen readers skip them.
  var ART = {
    clinic: '<rect class="paper" x="112" y="26" width="176" height="150" rx="14"/><path class="bl" d="M126 26h148a14 14 0 0 1 14 14v18H112V40a14 14 0 0 1 14-14z"/>' + cells(128, 72, 5, 4, 30, 24, 'ln', { 7: 'sf', 13: 'bl', 9: 'sf' }) + '<path class="stw" d="M223 128l4 4 8-8"/><circle class="li" cx="300" cy="150" r="24"/><path class="st" d="M300 140v20M290 150h20"/>',
    restaurant: '<path class="paper" d="M136 18h128v158l-10.7-8-10.7 8-10.6-8-10.7 8-10.7-8-10.6 8-10.7-8-10.7 8-10.6-8-10.7 8-10.7-8-10.6 8z"/><rect class="dk" x="154" y="38" width="52" height="8" rx="4"/>' + rows(154, 62, [62, 48, 70]) + '<path class="dash" d="M154 126h92"/><rect class="bl" x="154" y="138" width="40" height="10" rx="5"/><rect class="dk" x="222" y="138" width="24" height="10" rx="5"/><circle class="li" cx="284" cy="56" r="25"/><path class="st" d="M274 57l7 7 13-14"/>',
    salon: '<rect class="paper" x="66" y="40" width="268" height="122" rx="16"/>' + [0, 1, 2, 3].map(function (i) { return '<rect class="ln" x="82" y="' + (60 + i * 24) + '" width="24" height="6" rx="3"/><path class="dash" d="M118 ' + (63 + i * 24) + 'h200"/>'; }).join('') + '<rect class="sf" x="122" y="54" width="84" height="38" rx="9"/><rect class="bl" x="216" y="54" width="98" height="20" rx="9"/><rect class="li" x="122" y="100" width="108" height="44" rx="9"/><rect class="dk" x="134" y="112" width="46" height="7" rx="3.5"/><rect class="sf" x="240" y="84" width="74" height="60" rx="9"/><rect class="bl" x="252" y="96" width="32" height="7" rx="3.5"/>',
    automobile: '<rect class="paper" x="96" y="34" width="208" height="128" rx="16"/><path class="bl" d="M126 112c0-10 6-15 16-17l18-22c4-5 9-7 15-7h42c7 0 12 2 17 7l18 21 20 4c8 2 12 7 12 15v9h-22a17 17 0 0 0-34 0h-52a17 17 0 0 0-34 0h-16z"/><path class="wh" d="M172 92l11-13c2-2 4-3 7-3h7v16zM205 76h11c4 0 7 1 9 4l10 12h-30z"/><circle class="dk" cx="159" cy="122" r="12"/><circle class="dk" cx="245" cy="122" r="12"/><circle class="wh" cx="159" cy="122" r="4.5"/><circle class="wh" cx="245" cy="122" r="4.5"/><path class="dash" d="M112 142h176"/><circle class="li" cx="306" cy="48" r="23"/><path class="st" d="M306 36v12l8 6"/>',
    ecommerce: '<rect class="paper" x="92" y="30" width="216" height="140" rx="14"/><rect class="dk" x="110" y="48" width="64" height="9" rx="4.5"/>' + rows(110, 70, [92, 76]) + '<path class="dash" d="M92 112h216"/>' + [0, 7, 11, 18, 22, 27, 35, 39, 47, 51, 56, 64, 70, 74].map(function (x, i) { return '<rect class="dk" x="' + (110 + x) + '" y="124" width="' + (i % 3 ? 2 : 4) + '" height="32"/>'; }).join('') + '<path class="bl" d="M236 52l28-13 28 13v32l-28 13-28-13z"/><path class="stw" d="M236 52l28 13 28-13M264 65v32"/><rect class="li" x="216" y="128" width="76" height="24" rx="12"/><path class="st" d="M246 140l6 6 11-12"/>'
  };
  function cells(x, y, cols, lines, dx, dy, base, marked) { var out = ''; for (var i = 0; i < cols * lines; i++) out += '<rect class="' + (marked[i] || base) + '" x="' + (x + i % cols * dx) + '" y="' + (y + Math.floor(i / cols) * dy) + '" width="22" height="16" rx="5"/>'; return out; }
  function rows(x, y, widths) { return widths.map(function (w, i) { return '<rect class="ln" x="' + x + '" y="' + (y + i * 18) + '" width="' + w + '" height="7" rx="3.5"/>'; }).join(''); }
  function art(k) { var t = doc.createElement('template'); t.innerHTML = '<svg class="art" viewBox="0 0 400 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect class="bg" x="-400" width="1200" height="200"/><circle class="glow" cx="330" cy="30" r="130"/><circle class="glow" cx="60" cy="200" r="90"/>' + ART[k] + '</svg>'; return t.content.firstChild; }
  function industryCards() { return h('div', { class: 'ind-list' }, Object.keys(IND).map(function (k) { var x = IND[k]; return h('a', { class: 'ind', href: '#/industries/' + k }, art(k), h('span', { class: 'tile' }, icon(x.icon)), h('div', {}, h('p', { class: 'ind-name' }, x.label), h('h3', {}, x.outcome), h('p', {}, x.problem)), h('span', { class: 'ind-go' }, 'See how it works', icon('arrow'))); })); }
  var TRUST = [['spark', 'It says it is an AI', 'The chat always shows that an AI assistant answers. It never pretends to be a person or a customer.', 'ai-disclosure'], ['users', 'A person can step in', 'Complaints, refunds and unsure answers go to the team, with the full chat.', 'handover'], ['heart', 'No medical advice', 'Health questions in a clinic chat always go to a person.', 'medical'], ['shield', 'Each client is separate', 'The database itself keeps every workspace apart, and important changes are logged.', 'data']];

  // ---------- Pages ----------
  // The sections of the home page. Staff choose the order. Every second one has the soft background.
  var HOME = {
      steps: function (c) { return section('' + c, head('Set up', 'Five steps to go live'), steps(), h('p', { class: 'center' }, btn('Create account', '#/signup', 'quiet'))); },
      industries: function (c) { return section('' + c, head('Industries', 'What each business gains'), industryCards()); },
      path: function (c) { return section('wide-only ' + c, head('From chat to money', 'One message, one clear path'), h('ol', { class: 'path' }, [['chat', 'A customer asks', 'On website chat or a connected social channel.'], ['spark', 'The agent answers', 'Only from the services, prices and rules of the business.'], ['calendar', 'It books or takes the order', 'Free times only. Prices only from the price list.'], ['receipt', 'The invoice is ready', 'Every order can make its own invoice.'], ['link', 'The records stay in one place', 'CRM, and the ERP or CRM the business already uses.']].map(function (x) { return h('li', {}, icon(x[0]), h('div', {}, h('b', {}, x[1]), h('p', {}, x[2]))); }))); },
      pricing: function (c) { return section('short-plans ' + c, head('Pricing', 'Three plans, one counting rule'), plans(), rule(), h('p', { class: 'center' }, btn('Compare all plans', '#/pricing', 'quiet'))); },
      trust: function (c) { return section('wide-only ' + c, head('Trust', 'Safe by design'), h('div', { class: 'trust' }, TRUST.map(function (x) { return h('a', { href: '#/policies/' + x[3] }, icon(x[0]), h('b', {}, x[1]), h('p', {}, x[2])); }))); },
      contact: function (c) { return section('contact-band ' + c, h('div', { class: 'two' }, h('div', {}, head('Contact', 'Questions before starting?', 'Write to the team. Answers come by email.'), h('p', { class: 'narrow-only' }, btn('Contact us', '#/contact', 'quiet'))), h('div', { class: 'card wide-only' }, contactForm()))); }
  };
  A.route(/^\/$/, function () {
    page('#/', '', [
      h('section', { class: 'hero' }, h('div', { class: 'ribbon', 'aria-hidden': 'true' }), h('div', { class: 'wrap' }, h('div', { class: 'hero-text' }, h('p', { class: 'eyebrow' }, 'AI agent and CRM for local businesses'), h('h1', {}, 'Every customer message gets an answer.'), h('p', { class: 'lead' }, 'Climeam replies day and night, books appointments, takes orders, makes invoices and saves every lead in one dashboard.'),
        h('div', { class: 'row' }, btn('Try Demo', '#/demo', 'narrow-only'), btn('See what it does', '#/product', 'quiet wide-only'), btn('See pricing', '#/pricing', 'quiet')), h('p', { class: 'small' }, 'Website chat works now. WhatsApp, Facebook and Instagram start after the business connects its own Meta account.')), h('div', { class: 'card hero-form wide-only' }, trialForm())))
    ].concat(C.shown(C.SITE_SECTIONS, A.siteNow().sections).map(function (x, i) { return HOME[x[0]](i % 2 ? 'tint' : ''); })));
  });

  var STATE = { works: ['Works now', 'good'], account: ['Needs your account', 'warn'], planned: ['Planned', ''] };
  var FEATURES = [['Replies', 'chat', [['Website chat with AI replies', 'works', 'One line of code on any website, or a ready chat page to share.'], ['WhatsApp, Facebook and Instagram', 'account', 'Built for the official Meta API. Goes live after the business adds its own Meta account and a test call passes.'], ['Claude AI answers', 'account', 'Starts when an AI key is saved. Until then the built-in agent answers with fixed rules.'], ['Human takeover', 'works', 'When a person writes, the agent stops in that chat.'], ['Telegram, TikTok and email channel', 'planned', '']]],
    ['Sales', 'bag', [['Bookings without double booking', 'works', ''], ['Orders with cash on delivery confirmation', 'works', ''], ['Invoices with PDF, print and payment status', 'works', ''], ['Fraud check on past orders', 'works', 'Looks only at the order history of the same business.'], ['Online shop sync', 'planned', 'Product lists can be added from a CSV file today.']]],
    ['CRM', 'users', [['Contacts, tags, notes and pipeline', 'works', ''], ['Tasks and follow-up automations', 'works', ''], ['Campaign drafts with opt-in rules', 'account', 'Sending needs a live WhatsApp account and a template approved by Meta.'], ['Reports', 'works', '']]],
    ['Connections', 'link', [['HubSpot, Salesforce, Zoho, GoHighLevel, Odoo, ERPNext, SAP', 'account', 'Built and tested against stand-in servers. Each one starts with a key from the business.'], ['Custom API or webhook', 'account', ''], ['CSV import', 'works', ''], ['Lead finder and own API keys', 'planned', '']]],
    ['Billing', 'wallet', [['Credits, warnings and credit packs', 'works', ''], ['Billing emails', 'account', 'Needs an email service.'], ['Cards, PayPal and Payoneer', 'account', 'Needs a Stripe, PayPal or Payoneer account. Until then staff confirm payments by hand.']]]];
  A.route(/^\/product$/, function () {
    page('#/product', 'Product', [section('page-top', h('p', { class: 'eyebrow' }, 'Product'), h('h1', {}, 'One agent, one inbox, one customer record'), h('p', { class: 'lead' }, 'The agent answers and books. The team sees every chat, every lead and every order in the Client Dashboard.'), h('div', { class: 'row' }, btn('Try Demo', '#/demo'), btn('See the industries', '#/industries', 'quiet'))),
      section('tint', head('Status', 'What works now, and what needs an account'), h('p', { class: 'legend' }, Object.keys(STATE).map(function (k) { return A.badge(STATE[k][0], STATE[k][1]); })), h('div', { class: 'features' }, FEATURES.map(function (g) { return h('section', { class: 'card' }, h('h3', { class: 'feature-head' }, icon(g[1]), g[0]), h('ul', { class: 'feature-list' }, g[2].map(function (x) { return h('li', {}, h('div', {}, h('b', {}, x[0]), x[2] && h('p', {}, x[2])), A.badge(STATE[x[1]][0], STATE[x[1]][1])); }))); }))),
      section('', head('Set up', 'Five steps to go live'), steps())]);
  });
  A.route(/^\/industries(?:\/(\w+))?$/, function (k) {
    if (!IND[k]) return page('#/industries', 'Industries', [section('page-top', h('p', { class: 'eyebrow' }, 'Industries'), h('h1', {}, 'Made for the way your business works'), h('p', { class: 'lead' }, 'The agent knows only what you teach it: your prices, your hours and your rules.')), section('tint', industryCards())]);
    var x = IND[k];
    page('#/industries', x.label, [section('page-top', h('p', { class: 'eyebrow' }, x.label), h('h1', {}, x.outcome), h('p', { class: 'lead' }, x.problem)),
      section('tint', h('div', { class: 'flow3' }, [['chat', 'Customers ask', x.asks], ['spark', 'The agent does', x.does], ['inbox', 'Your team gets', x.gets]].map(function (c) { return h('div', { class: 'card' }, h('span', { class: 'step-icon' }, icon(c[0])), h('h2', { class: 'card-title' }, c[1]), h('ul', { class: 'ticks' }, c[2].map(function (t) { return h('li', {}, icon(c[0] === 'chat' ? 'arrow' : 'check'), t); }))); })),
        A.note('info', k === 'clinic' ? 'A clinic agent never gives medical advice. Health questions always go to a person.' : 'The agent answers only from the facts that you save. When it is not sure, it calls a person.'), h('div', { class: 'row center' }, btn('Try Demo', '#/demo'), btn('See pricing', '#/pricing', 'quiet')))]);
  });
  A.route(/^\/pricing$/, function () {
    var yes = function () { return h('span', { class: 'yes' }, icon('check'), h('span', { class: 'sr' }, 'Yes')); }, no = function () { return h('span', { class: 'no' }, h('span', { 'aria-hidden': 'true' }, '-'), h('span', { class: 'sr' }, 'No')); }, keys = ['starter', 'growth', 'pro'], planned = P.PLANNED_SERVICES;
    var rows = [['Price per month', keys.map(function (k) { return I.money(P.PLANS[k].priceUsdMonthly, 'USD'); })], ['Conversations per month', keys.map(function (k) { return I.number(P.PLANS[k].conversationsPerMonth); })], ['Team seats', keys.map(function (k) { return I.number(P.PLANS[k].teamSeats); })], ['CRM level', keys.map(function (k) { return { simple: 'Simple', standard: 'Standard', advanced: 'Advanced' }[P.PLANS[k].crmLevel]; })]]
      .concat(P.ADMIN_SERVICES.map(function (s) { return [s[1], keys.map(function (k) { return P.PLANS[k].services.indexOf(s[0]) > -1 ? planned.indexOf(s[0]) > -1 ? 'Planned' : yes() : no(); })]; })).concat([['Extra location', ['-', '-', 'On request']], ['Voice calls', ['-', '-', 'Planned']]]);
    page('#/pricing', 'Pricing', [section('page-top', h('p', { class: 'eyebrow' }, 'Pricing'), h('h1', {}, 'Clear plans. No surprise in the count.'), h('p', { class: 'lead' }, 'Every plan starts with 14 free days. Website chat, booking and orders are open during the trial. Nothing is charged automatically.'), plans()),
      section('tint', rule(), h('div', { class: 'credits' }, [['bell', 'Warning at 80% and 100%', 'An email and a note in the dashboard come before the credits end.'], ['plus', I.t('Extra pack: {0} conversations for {1}', P.CREDIT_PACK.conversations, I.money(P.CREDIT_PACK.priceUsd, 'USD')), 'Packs last until the end of the current period.'], ['refresh', 'Auto top-up, if wanted', 'Off at the start. The business sets the largest number of packs per period.'], ['wallet', 'The WhatsApp wallet is separate', 'Meta charges some WhatsApp messages. That money sits in its own wallet and is never mixed with conversations.']].map(function (x) { return h('div', {}, icon(x[0]), h('b', {}, x[1]), h('p', {}, x[2])); })),
        h('p', { class: 'small' }, 'Meta sets the WhatsApp prices by country and message type. Current prices: ', h('a', { href: 'https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing', target: '_blank', rel: 'noopener' }, 'WhatsApp pricing by Meta'), '.')),
      section('', head('Compare', 'All plans side by side'), h('table', { class: 'compare' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, h('span', { class: 'sr' }, 'Feature')), keys.map(function (k) { return h('th', { scope: 'col' }, P.PLANS[k].name); }))), h('tbody', {}, rows.map(function (r) { return h('tr', {}, h('th', { scope: 'row' }, r[0]), r[1].map(function (c) { return h('td', {}, c); })); }))), h('p', { class: 'center' }, btn('Create account', '#/signup'), ' ', btn('Contact us', '#/contact', 'quiet')))]);
  });
  A.route(/^\/workspace$/, function () {
    page('#/workspace', 'Workspace', [section('page-top', h('p', { class: 'eyebrow' }, 'Workspace'), h('h1', {}, 'The Client Dashboard'), h('p', { class: 'lead' }, 'One private workspace for each business. It shows only the data of that business.'), h('div', { class: 'row' }, btn('Try Demo', '#/demo'), btn('Sign in', '#/signin', 'quiet'))),
      section('tint', h('div', { class: 'rooms' }, [['inbox', 'Work', 'Inbox and live social replies, contacts, bookings, orders and invoices.'], ['spark', 'Set up', 'AI setup, channels, ERP and CRM connection, message tools.'], ['wallet', 'Plan and credits', 'Credits used, credit end date, WhatsApp wallet, invoices and plan.'], ['users', 'Team', 'Roles for owner, admin, agent and viewer. Two-step sign-in. Activity log.']].map(function (x) { return h('div', { class: 'card' }, icon(x[0]), h('h2', { class: 'card-title' }, x[1]), h('p', {}, x[2])); }))),
      section('', h('div', { class: 'two' }, h('div', {}, h('h2', {}, 'Who sees what?'), h('p', { class: 'lead' }, 'There are two dashboards. They never share one sign-in screen.')), h('div', {}, A.facts([['Client Dashboard', 'For each business. It opens from this site, after sign-in.'], ['Company Dashboard', 'Only for the Climeam team. It has its own private address and needs two-step sign-in.']]))))]);
  });
  A.route(/^\/contact$/, function () { page('', 'Contact us', [section('page-top', h('div', { class: 'two' }, h('div', {}, h('h1', {}, 'Contact us'), h('p', { class: 'lead' }, 'Tell the team about the business and the channels it uses.'), A.contactBox(A.siteNow())), h('div', { class: 'card' }, contactForm())))]); });

  // ---------- Policies ----------
  var POLICY_LIST = ['privacy', 'terms', 'refund', 'data', 'ai-disclosure', 'handover', 'medical', 'whatsapp-opt-in'];
  var POLICIES = {
    privacy: { title: 'Privacy Policy', lead: 'What Climeam collects, why, and how to get it deleted.', parts: [['Two kinds of data', ['Account data belongs to the business that signs up: name, email, business name, billing address.', 'Customer data belongs to the customers of that business: chats, names, phone numbers, bookings, orders and invoices. The business decides about it. Climeam only stores and handles it for the business.']], ['Why it is used', ['To answer customers, save leads, take bookings and orders, and make invoices.', 'To run the account, count credits, send bills and keep the service safe.', 'Climeam does not sell data and does not use it for advertising.']], ['Who else handles it', ['The AI provider receives the chat text and the business facts that are needed for an answer.', 'Meta receives messages on WhatsApp, Facebook and Instagram when a business connects them.', 'Email and payment providers receive what they need, once they are connected.']], ['Cookies', ['One sign-in cookie. No advertising cookies and no tracking.']], ['Rights', ['Anyone can ask to see, correct or delete their data. Customers ask the business they wrote to. Businesses ask Climeam through the contact page.']]] },
    terms: { title: 'Terms of Service', lead: 'The rules for using Climeam.', parts: [['The service', ['Climeam gives a business an AI agent, an inbox and a CRM. The features depend on the plan.', 'AI answers can be wrong. The business checks its facts, prices and rules, and stays responsible for its offers.']], ['The account', ['The owner keeps passwords safe and decides who joins the team.', 'Climeam can pause an account that sends spam, breaks the law or puts others at risk.']], ['Not allowed', ['Spam, false claims, illegal goods, and messages to people who did not agree.', 'Using the agent for medical, legal or financial advice.']], ['Payment', ['Plans are paid monthly. An invoice arrives 3 days before renewal.', 'If it is not paid, the service continues for 7 days and is then paused. Data is not deleted at that moment.']], ['Ending', ['A plan can be cancelled in Billing at any time. The service works until the end of the paid period.']]] },
    refund: { title: 'Refund Policy', lead: 'When money goes back.', parts: [['Free trial', ['The first 14 days are free. Nothing is charged automatically at the end.']], ['Monthly plan', ['The first paid month can be refunded within 7 days if fewer than 50 conversations were used.', 'Later months are not refunded, but the plan can be cancelled before the next one.']], ['Credit packs', ['An unused pack can be refunded within 7 days.']], ['WhatsApp wallet', ['Money that is still in the wallet is returned when the account closes. Fees that Meta has already charged are not.']], ['Our mistake', ['If Climeam charged a wrong amount, the full difference goes back.']], ['How to ask', ['Write through Support in the dashboard with the invoice number. A person checks every request.']]] },
    data: { title: 'Data Policy', lead: 'Where data is stored, how it is kept apart and how long it stays.', parts: [['Separation', ['Every record carries the id of its workspace. The database checks that id on every read and write, so one client cannot open the data of another.']], ['Protection', ['Passwords are stored as one-way hashes. API keys are encrypted, never shown again, and can be removed at any time.', 'Important changes are written to an activity log.', 'No system is fully safe. Climeam reports a serious data incident to the affected businesses without delay.']], ['How long', ['Data stays while the account is active. After a cancelled plan ends, it stays available for 30 days and is then deleted, except bills that the law says must be kept.']], ['Copies', ['The database is backed up every day on servers where backups are set up. Old backups are deleted after 30 days.']], ['Staff access', ['Climeam staff open a workspace only to help or to keep the service safe. Every such visit is logged.']]] },
    'ai-disclosure': { title: 'AI Disclosure', lead: 'People must know when they talk to an AI.', parts: [['In every chat', ['The chat window says "AI assistant". The first message says it too.', 'The agent never says that it is a person. If someone asks, it says that it is an AI.', 'AI is never used to pretend to be a customer or to write false reviews.']], ['What the agent uses', ['It answers from the facts, prices and rules that the business saved. It does not invent prices.', 'With an AI provider connected, answers are written by a Claude model from Anthropic. Without one, a rules agent answers.']], ['Limits', ['AI can misunderstand. Bookings and orders are read back to the customer before they are saved.', 'When the agent is not sure, it asks a person to join.']]] },
    handover: { title: 'Human Handover Policy', lead: 'When a person takes over from the agent.', parts: [['The agent calls a person when', ['the customer asks for one,', 'the customer complains, asks for a refund or is upset,', 'the question is about health in a clinic chat,', 'the agent could not answer twice.']], ['What happens then', ['The chat is marked "Needs a person" at the top of the inbox, with the reason.', 'The customer is told that the team was asked.', 'When a team member replies, the agent stops in that chat until the team turns it on again.']], ['The duty of the business', ['Someone must watch the inbox during opening hours. The agent cannot promise a time for a human answer.']]] },
    medical: { title: 'Clinic Rule: No Medical Advice', lead: 'A clinic agent helps with visits, never with health questions.', parts: [['The agent may', ['share opening hours, address, prices and the list of treatments,', 'book, move or explain an appointment.']], ['The agent must not', ['name an illness, judge a symptom or read a test result,', 'recommend a medicine, a dose or a treatment,', 'say that something is safe or not urgent.']], ['When someone writes about health', ['The agent says that it cannot give medical advice, calls a member of the team and names the local emergency number for emergencies.', 'This rule is on for every clinic workspace. It is checked by fixed code before any AI model sees the message.']], ['Private details', ['Patients should not send medical records in the chat.']]] },
    'whatsapp-opt-in': { title: 'WhatsApp Opt-in Rules', lead: 'Only people who agreed may receive offers.', parts: [['Before a campaign', ['The person agreed clearly to get messages from this business. The date is saved in the contact.', 'A bought list is never allowed.', 'The message uses a template that Meta approved.']], ['Inside 24 hours', ['After a customer writes, the business can answer freely for 24 hours. After that only approved templates may be sent.']], ['Stopping', ['Anyone can write STOP. The contact is marked at once and no campaign reaches this person again.']], ['What Climeam does', ['Contacts without an opt-in date are left out of every campaign.', 'Meta can block a number that people report. The business is responsible for its list.']]] }
  };
  A.route(/^\/policies(?:\/([\w-]+))?$/, function (k) {
    var p = POLICIES[k];
    if (!p) return page('', 'Trust and policies', [section('page-top', h('p', { class: 'eyebrow' }, 'Trust'), h('h1', {}, 'Trust and policies'), h('p', { class: 'lead' }, 'Short pages in plain words.'), h('div', { class: 'policy-list' }, POLICY_LIST.map(function (x) { return h('a', { href: '#/policies/' + x }, h('b', {}, POLICIES[x].title), h('span', {}, POLICIES[x].lead), icon('arrow')); })))]);
    page('', p.title, [section('page-top', h('div', { class: 'policy' }, h('a', { class: 'back', href: '#/policies' }, icon('back'), 'All policies'), h('h1', {}, p.title), h('p', { class: 'lead' }, p.lead), h('p', { class: 'small' }, 'Last changed on 30 December 2026.'), p.parts.map(function (x) { return [h('h2', {}, x[0]), x[1].length > 1 ? h('ul', {}, x[1].map(function (y) { return h('li', {}, y); })) : h('p', {}, x[1][0])]; })))]);
  });

  // ---------- Try Demo ----------
  var TRY = [['edit', 'Fill in the form', 'Your name, your business and your email.'], ['mail', 'Open the email', 'It has your email address and a temporary password.'], ['key', 'Sign in', 'Choose your own password. Then the dashboard is yours for 14 days.']];
  A.route(/^\/demo$/, function () {
    page('#/demo', 'Try Demo', [section('page-top', h('div', { class: 'two try' }, h('div', {}, h('p', { class: 'eyebrow' }, 'Try Demo'), h('h1', {}, 'Your own dashboard, in a few minutes'), h('p', { class: 'lead' }, 'You get a real workspace for your business. Teach the agent your prices, test it, and put the chat on your website.'), h('div', { class: 'try-steps wide-only' }, steps(TRY))), h('div', { class: 'card' }, trialForm())))]);
  });
  A.notFound = function () { page('', 'Page not found', [section('page-top', h('h1', {}, 'This page does not exist'), h('p', { class: 'lead' }, 'The link may be old.'), btn('Go to the home page', '#/'))]); };
  A.logo = logo; A.sitePage = page; A.section = section;
})(window);

;
/* assets/js/account.js */
/* Real accounts: sign-in, account creation, one-time links and the settings screens. */
(function (win) {
  var A = win.App, h = A.h, own = A.own, field = A.field, form = A.form, card = A.card, mini = A.mini, btn = A.btn, I = win.I18N, doc = document, linkToken = null, mode = 'in';
  var PASSWORD_HINT = 'At least 12 characters. A few random words work well.';
  var ROLE = { owner: 'Owner', admin: 'Admin', agent: 'Agent', viewer: 'Viewer' };
  A.can = function (roles) { return roles.indexOf(A.me.role) > -1; };

  // ---------- Who is signed in ----------
  A.authReady = false;
  A.refresh = function (retry) {
    var gen = win.__authGen || 0, sent = '';
    try { sent = win.localStorage.getItem('climeam.session') || ''; } catch (e) {}
    var first = win.__homePromise ? win.__homePromise.then(function (h) { if (h && h.me && h.me.signedIn) { A.__home = h; return h.me; } return A.raw('GET', '/api/auth/me'); }).catch(function () { return A.raw('GET', '/api/auth/me'); }) : A.raw('GET', '/api/auth/me');
    // Never hang the first screen on auth: 4s max. A slow check that started
    // before login/reset is stale: ignore it instead of clearing the new
    // session (the blank-dashboard / lost-login race).
    var timed = Promise.race([first, new Promise(function (_, rej) { setTimeout(function () { rej({ status: 0, message: 'auth_timeout' }); }, 4000); })]);
    return timed.then(function (d) {
      if ((win.__authGen || 0) !== gen) return retry ? null : A.refresh(true);
      if (typeof d.signedIn !== 'boolean') throw 0;
      A.me = d; A.online = true; if (!d.signedIn) A.clearSession(sent);
    }).catch(function () {
      if ((win.__authGen || 0) !== gen) return retry ? null : A.refresh(true);
      A.online = false; /* timeout/network must not delete a just-reset session */ if(!retry && sent) return A.refresh(true);
    }).then(function () { A.authReady = true;
      if (A.me.signedIn && A.me.preferences) { var p = A.me.preferences; win.ClimeamTheme.set({ palette: p.palette, mode: p.colorMode }); if (I.get() !== p.language) return I.set(p.language); }
    });
  };
  function savePrefs(change) {
    if (!A.me.signedIn) return Promise.resolve(false);
    return A.raw('PATCH', '/api/account/preferences', change).then(function (d) { Object.assign(A.me.preferences = A.me.preferences || {}, d.preferences); return true; });
  }
  function saved(ok) { A.toast(ok ? 'Saved to your account.' : 'Saved on this device only.'); }
  function enter(r) {
    // Login/recovery now return the signed-in user in the same response.
    // Go straight to the dashboard: a second slow auth/me check must never
    // strand a correct password on the sign-in page (v0.8.4 bug).
    if (r && r.signedIn && r.user) { A.me = r; A.authReady = true; A.online = true; }
    var ready = (r && r.signedIn && r.user) ? Promise.resolve() : A.refresh().then(function () {
      if (!A.me.signedIn) return new Promise(function (res) { setTimeout(res, 350); }).then(function () { return A.refresh(true); });
    });
    return ready.then(function () { if (win.ADMIN_PAGE) { if (!A.me.signedIn || !A.me.user || !A.me.user.isCompanyAdmin) throw { status: 401, message: 'Admin did not open. Tap Open admin again, or reload this page.', fields: {} }; A.toast('Opening admin dashboard...'); return A.go(/^#\/company\/(customers|customer|billing|requests|customize|log|settings|overview)/.test(win.location.hash||'') && win.location.hash !== '#/company/overview' ? win.location.hash : '#/company/customers'); } if (A.me.user && A.me.user.isCompanyAdmin && !(A.me.workspaces && A.me.workspaces.length)) { win.location.href = '/admin#/company/customers'; return; } A.go(A.me.workspaces && A.me.workspaces.length ? '#/app/home' : '#/app/settings'); });
  }
  A.signOut = function () { return A.raw('POST', '/api/auth/logout', {}).then(function () { win.location.hash = '#/'; win.location.reload(); }); };
  // Owner direction: no password work in admin. /admin opens directly.
  var adminOpening = null;
  A.openAdmin = function () {
    // Single flight: start.js and the sign-in screen both asked to open
    // admin, creating two sessions racing each other (dashboard 401 loop).
    if (adminOpening) return adminOpening;
    adminOpening = A.raw('POST', '/api/admin/open', {}).then(enter).catch(function (e) { adminOpening = null; win.__adminOpening = false; throw e; });
    return adminOpening;
  };

  // ---------- Sign in, create account, links ----------
  function authPage(title, nodes) { var box = h('div', { class: 'auth-card', id: 'authBox' }, nodes); if (win.ADMIN_PAGE) { doc.body.className = 'site'; doc.getElementById('top').replaceChildren(h('header', { class: 'site-head' }, h('div', { class: 'wrap head-row' }, h('span', { class: 'brand' }, A.logo(), A.logo(true)), h('span', { class: 'staff-tag' }, 'Company Admin - All clients')))); doc.getElementById('bottom').replaceChildren(); A.show(title, [h('div', { class: 'auth-wrap' }, box)], 'site-main'); } else A.sitePage('#/signin', title, [h('div', { class: 'auth-wrap' }, box)]); }
  function signIn(up, plan) {
    var me = A.me, staff = win.ADMIN_PAGE;
    if (staff) {
      if (me.signedIn && A.authReady && me.user && me.user.isCompanyAdmin) return A.go('#/company/customers');
      authPage('Company Admin', [h('h1', {}, 'Company Admin - All clients'), h('p', {}, 'Opening your customers panel. No password needed for admin.'), A.note('warn', 'Admin password is off. Anyone with this link can open admin and see every customer. Do not share this link.'), btn('Open customers panel', function () { return A.openAdmin(); }), h('p', { class: 'hint' }, 'Are you a client? ', h('a', { href: '/#/signin' }, 'Client sign in'), ' is separate and needs your password.')]);
      if (!win.__adminOpening) { win.__adminOpening = true; A.openAdmin().catch(function () { win.__adminOpening = false; }); }
      return;
    }
    /* client sign-in fields always show (live fix) */
    if (staff && me.signedIn && !me.user.isCompanyAdmin) return authPage('No access', [h('h1', {}, 'No staff access'), h('p', {}, own(me.user.email)), A.note('warn', 'This page is only for the Climeam team.'), btn('Sign out', A.signOut, 'quiet')]);
    if (me.signedIn && A.authReady) return A.go(staff ? '#/company/customers' : '#/app/home');
    // Signed in with the temporary password from the email. The server opens nothing until an own password is saved.
    if (me.firstPassword) return authPage('Choose your password', [h('h1', {}, 'Choose your own password'), h('p', {}, own(me.firstPassword.email)), h('p', {}, 'The temporary password stops working after this step.'),
      form([field('New password', 'password', { type: 'password', autocomplete: 'new-password', hint: PASSWORD_HINT })], 'Save and open my dashboard', function (d) { return A.raw('POST', '/api/auth/first-password', d).then(enter); }),
      mini('Sign in with another account', function () { return A.raw('POST', '/api/auth/logout', {}).then(A.refresh).then(A.render); })]);
    if (me.mfaPending || mode === 'code') return authPage('Enter your code', [h('h1', {}, 'Enter your code'), h('p', {}, 'Open your authenticator app and type the 6 digits. You can also use a recovery code.'),
      form([field('Code', 'code', { autocomplete: 'one-time-code' })], 'Continue', function (d) { return A.raw('POST', '/api/auth/mfa/verify', { code: d.code.replace(/\s/g, '') }).then(function () { mode = 'in'; return enter(); }); }),
      mini('Start again', function () { return A.raw('POST', '/api/auth/logout', {}).then(function () { mode = 'in'; return A.refresh(); }).then(A.render); })]);
    if (up && !staff && me.signupOpen !== false) {
      if (plan) try { win.sessionStorage.setItem('climeam.plan', plan); } catch (e) { /* private window */ }
      return authPage('Create account', [h('h1', {}, 'Create your account'), h('p', {}, '14 days free. No card needed.'),
        form([field('Your name', 'name', { autocomplete: 'name' }), field('Business name', 'businessName', { autocomplete: 'organization' }), field('Business type', 'industry', { options: A.industryOptions() }), field('Email', 'email', { type: 'email', autocomplete: 'email' }), field('Password', 'password', { type: 'password', autocomplete: 'new-password', hint: PASSWORD_HINT }), field('I accept the terms and the privacy policy', 'acceptTerms', { type: 'checkbox' })],
          'Create account', function (d) { d.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone; return A.raw('POST', '/api/auth/register', d).then(function () { var s = win.ClimeamTheme.get(); return A.raw('PATCH', '/api/account/preferences', { language: I.get(), palette: s.palette, colorMode: s.mode, timezone: d.timezone }).catch(function () {}); }).then(enter); }),
        h('p', { class: 'small' }, 'Read the ', h('a', { href: '#/policies/terms' }, 'terms'), ' and the ', h('a', { href: '#/policies/privacy' }, 'privacy policy'), '.'), h('p', {}, 'Already have an account? ', h('a', { href: '#/signin' }, 'Sign in'))]);
    }
    authPage('Client sign in', [h('h1', {}, 'Client sign in'), h('p', {}, 'For client businesses only. This opens your own Client Dashboard. Company admin is separate at /admin.'),
      form([field('Email', 'email', { type: 'email', autocomplete: 'username' }), field('Password', 'password', { type: 'password', autocomplete: 'current-password' })], 'Sign in', function (d) { return A.raw('POST', '/api/auth/login', d).then(function (r) { if (r.mfaRequired) { mode = 'code'; signIn(); return; } if (r.passwordRequired) return A.refresh().then(A.render); return enter(r); }); }),
      h('p', { class: 'small' }, staff ? 'Forgot your password? Ask Muse to reset it for you. No setup token needed from you.' : 'Forgot your password? Ask Climeam support for a one-time reset link.'), !staff && me.signupOpen !== false && h('p', {}, 'New here? ', h('a', { href: '#/demo' }, 'Try Demo'), ' ', h('a', { href: '#/signup' }, 'Create account')),
      staff && h('div', { id: 'adminBootstrap' }, h('p', { class: 'small' }, 'Checking first-time admin setup...'))]);
    if (staff) A.raw('GET', '/api/admin/bootstrap/status').then(function (st) {
      var box = doc.getElementById('adminBootstrap'); if (!box) return;
      if (st.recoveryEnabled) {
        box.replaceChildren(h('hr', {}), h('h2', {}, 'Owner password reset'), h('p', { class: 'small' }, 'Recovery is turned on for saad@climeam.com. Save the new password in your password vault, then recovery is turned off again.'),
          form([field('Admin email', 'email', { type: 'email', value: 'saad@climeam.com', autocomplete: 'username' }), field('Recovery code', 'recoveryCode', { type: 'password', autocomplete: 'off' }), field('New admin password', 'password', { type: 'password', autocomplete: 'new-password', hint: PASSWORD_HINT })], 'Reset password and open dashboard', function (d) { return A.raw('POST', '/api/admin/recover', d).then(enter); }));
        return;
      }
      if (st.adminExists) { box.replaceChildren(h('p', { class: 'small' }, 'Admin account ready for saad@climeam.com. Sign in above with the password saved in your vault.')); return; }
      box.replaceChildren(h('hr', {}), h('h2', {}, 'First time? Create company admin'), h('p', { class: 'small' }, 'No setup token needed. Only saad@climeam.com can become the first admin, and this form closes forever once an admin exists. It creates the admin, signs in and seeds Meat & Co. + Pilot Test Clinic.'),
        form([field('Admin email', 'email', { type: 'email', value: 'saad@climeam.com', autocomplete: 'username' }), field('Your name', 'name', { value: 'Abdullah Al Muttaki Saad', autocomplete: 'name' }), field('New admin password', 'password', { type: 'password', autocomplete: 'new-password', hint: PASSWORD_HINT })], 'Create admin and open dashboard', function (d) { return A.raw('POST', '/api/admin/bootstrap', d).then(enter); }));
    }).catch(function () { var box = doc.getElementById('adminBootstrap'); if (box) box.replaceChildren(); });
  }
  A.industryOptions = function () { return Object.keys(win.Climeam.industries).map(function (k) { return [k, win.Climeam.industries[k].label]; }).concat([['other', 'Other']]); };
  A.signIn = signIn;
  A.route(/^\/(?:signin|login)$/, function () { signIn(false); });
  A.route(/^\/admin(?:\/(?:login|signin))?$/, function () { win.location.href = '/admin#/company/customers'; });
  if (!win.ADMIN_PAGE) A.route(/^\/company(?:\/.*)?$/, function () { win.location.href = '/admin' + win.location.hash; });
  A.route(/^\/signup(?:\/(\w+))?$/, function (plan) { signIn(true, plan); });
  A.useLink = function (token) { linkToken = token; authPage('Open link', [A.later(A.raw('POST', '/api/auth/link/check', { token: token }), drawLink)]); };
  function drawLink(l) {
    var reset = l.kind === 'password_reset';
    function use(d) { return A.raw('POST', '/api/auth/link/use', Object.assign({ token: linkToken }, d)).then(function (r) { linkToken = null; if (r.next === 'sign_in') { A.toast('Password changed. Please sign in.'); return A.refresh().then(function () { A.go('#/signin'); }); } return enter(); }); }
    if (reset) return [h('h1', {}, 'Choose a new password'), h('p', {}, own(l.email)), form([field('New password', 'password', { type: 'password', autocomplete: 'new-password', hint: PASSWORD_HINT })], 'Save password', use)];
    var top = [h('h1', {}, 'Join a team'), h('p', {}, own(l.workspace), ' · ', own(l.email))];
    if (!l.hasAccount) return top.concat(form([field('Your name', 'name', { autocomplete: 'name' }), field('Password', 'password', { type: 'password', autocomplete: 'new-password', hint: PASSWORD_HINT })], 'Join', use));
    if (A.me.signedIn && A.me.user.email.toLowerCase() === l.email.toLowerCase()) return top.concat(form([], 'Join', function () { return use({}); }));
    return top.concat(h('p', {}, 'Sign in with this email first, then open the link again.'), btn('Go to sign in', '#/signin'));
  }
  A.showLink = function (link, text) { return h('div', {}, A.note('good', text), A.copyBox(link, 'Link')); };

  // ---------- Settings ----------
  // A cell that starts like a formula gets a ' in front, so a spreadsheet never runs text that a customer wrote.
  function csv(name, d) {
    var cell = function (v) { v = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(v) && !/^[+-]?[\d\s().-]+$/.test(v)) v = "'" + v; return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var url = URL.createObjectURL(new Blob(['\ufeff' + [d.columns].concat(d.rows).map(function (r) { return r.map(cell).join(','); }).join('\r\n')], { type: 'text/csv' }));
    h('a', { href: url, download: 'climeam-' + name + '.csv' }).click(); setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
  }
  var TABS = [['profile', 'Profile', true], ['appearance', 'Appearance'], ['language', 'Language'], ['notifications', 'Notifications', true], ['security', 'Security', true], ['activity', 'Activity and data', 'app']];
  A.settings = function (tab) {
    var signed = A.me.signedIn, list = TABS.filter(function (x) { return !x[2] || (x[2] === 'app' ? (signed && A.can(['owner', 'admin'])) : signed); });
    if (!list.some(function (x) { return x[0] === tab; })) tab = list[0][0];
    return [h('h1', {}, 'Settings'), A.tabs('Settings sections', list.map(function (x) { return x.slice(0, 2); }), tab, function (t) { A.go('#/app/settings/' + t); }), h('div', { class: 'stack' }, PANELS[tab]())];
  };
  function again() { A.render(true); }
  var PANELS = {
    profile: function () {
      var me = A.me; return [
        card('Your profile', null, form([field('Your name', 'name', { value: me.user.name || '', autocomplete: 'name' })], 'Save', function (d) { return A.raw('PATCH', '/api/account/profile', d).then(A.refresh).then(function () { saved(true); again(); }); })),
        me.workspaceId && A.can(['owner', 'admin']) && card('Business name', null, form([field('Business name', 'businessName', { value: (me.workspaces.filter(function (w) { return w.id === me.workspaceId; })[0] || {}).name || '', autocomplete: 'organization' })], 'Save', function (d) { return A.raw('PATCH', '/api/workspace', d).then(A.refresh).then(function () { saved(true); again(); }); })),
        me.workspaces.length > 1 && card('Workspace', 'You belong to more than one business. Choose which one to open.', form([field('Workspace', 'workspaceId', { value: me.workspaceId, options: me.workspaces.map(function (w) { return [w.id, w.name]; }) })], 'Open', function (d) { return A.raw('POST', '/api/auth/workspace', d).then(enter); })),
        card('Time zone', 'Dates in your own account are shown in this time zone.', form([field('Time zone', 'timezone', { value: (me.preferences && me.preferences.timezone) || Intl.DateTimeFormat().resolvedOptions().timeZone, translate: 'no', options: A.zones().map(function (z) { return [z, z.replace(/_/g, ' ')]; }) })], 'Save', function (d) { return savePrefs(d).then(saved); })),
        h('p', {}, btn('Sign out', A.signOut, 'quiet', 'out'))];
    },
    appearance: function () {
      var T = win.ClimeamTheme, s = T.get(), always = T.PALETTES[s.palette].always;
      function pick(next) { T.set(next); var n = T.get(); savePrefs({ palette: n.palette, colorMode: n.mode }).then(saved, function (e) { A.toast(e.message); }); again(); }
      return [
        card('Light or dark', always ? 'This palette is always dark, so the choice below starts to work when you pick another palette.' : null, A.tabs('Light or dark', [['light', 'Light'], ['dark', 'Dark'], ['system', 'Same as my device']], s.mode, function (m) { pick({ mode: m }); })),
        card('Colour palette', 'The first one is the Climeam brand. A choice changes colours only.', h('div', { class: 'palette-grid', role: 'group', 'aria-label': 'Colour palette' }, Object.keys(T.PALETTES).map(function (id) {
          var p = T.PALETTES[id], c = T.tokensFor(id, p.always === 'dark' || doc.documentElement.dataset.mode === 'dark' && !always), on = s.palette === id, st = function (x) { return 'background:' + x; };
          return h('button', { type: 'button', class: 'palette-choice' + (on ? ' on' : ''), 'aria-pressed': String(on), onclick: function () { pick({ palette: id }); } }, h('span', { class: 'swatch', style: st(c['surface-2']), 'aria-hidden': 'true' }, h('i', { style: st(c.strong) }), h('i', { style: st(c.primary) }), h('i', { style: st(c.accent) })), h('b', {}, p.name), h('small', {}, p.note));
        })), h('p', {}, mini('Back to the default colours', function () { pick(T.DEFAULTS); })))];
    },
    language: function () {
      var list = h('div', { class: 'language-list', role: 'group', 'aria-label': 'Languages' }), now = I.get(), data = { full: {}, extra: {}, off: {} };
      var search = h('input', { type: 'search', placeholder: 'Search a language', 'aria-label': 'Search a language', oninput: fill });
      function choose(code) { I.set(code).then(function () { return savePrefs({ language: code }); }).then(saved, function (e) { A.toast(e.message); }).then(again); }
      function fill() {
        var q = search.value.trim().toLowerCase(), codes = q ? I.list() : ['en'].concat(Object.keys(data.full));
        Object.keys(data.extra).concat(now).forEach(function (c) { if (codes.indexOf(c) < 0) codes.push(c); });
        var rows = codes.filter(function (c, i) { return !data.off[c] && codes.indexOf(c) === i; }).map(function (c) { var n = I.names(c); n.full = c === 'en' || data.full[c]; return n; }).filter(function (n) { return !q || (n.own + ' ' + n.english + ' ' + n.code).toLowerCase().indexOf(q) > -1; });
        rows.sort(function (a, b) { return (b.code === 'en') - (a.code === 'en') || !!b.full - !!a.full || a.english.localeCompare(b.english); });
        list.replaceChildren.apply(list, rows.length ? rows.map(function (n) { return h('button', { type: 'button', class: 'language-row' + (n.code === now ? ' on' : ''), 'aria-pressed': String(n.code === now), onclick: function () { choose(n.code); } }, h('span', {}, h('b', { translate: 'no', lang: n.code }, n.own), h('small', { translate: 'no' }, n.english)), n.code === 'en' ? A.badge('Main language', 'good') : n.full ? A.badge('Translation review needed by a native speaker', 'warn') : A.badge('Text stays in English')); }) : [A.empty('globe', 'No language found', 'Try the English name, or a language code such as fr.')]);
      }
      Promise.all([I.index(), A.online ? A.raw('GET', '/api/languages').catch(function () { return { languages: [] }; }) : { languages: [] }]).then(function (r) { Object.keys(r[0]).forEach(function (k) { if (k !== 'en') data.full[k] = 1; }); r[1].languages.forEach(function (l) { data.extra[l.code] = 1; if (!l.enabled) data.off[l.code] = 1; }); fill(); }); fill();
      return [card('Language', 'English is the main language. Bangla and Arabic cover the main pages. A native speaker must still review them.', search, list)];
    },
    notifications: function () {
      var n = (A.me.preferences && A.me.preferences.notifications) || {};
      return [card('Notifications', 'Your choices are saved now. Emails start when an email service is connected.', h('div', { class: 'switch-list' }, [['newLead', 'New customer'], ['needsHuman', 'A chat needs a person'], ['usageWarning', '80% of conversations used'], ['weeklySummary', 'Weekly summary']].map(function (x) { return h('div', {}, h('span', {}, x[1]), A.toggle(x[1], x[0] === 'weeklySummary' ? n[x[0]] === true : n[x[0]] !== false, function (v) { var c = {}; c[x[0]] = v; return savePrefs({ notifications: c }).then(saved); })); })))];
    },
    security: function () {
      var me = A.me, box = h('div', {});
      function start() {
        box.replaceChildren(form([field('Current password', 'currentPassword', { type: 'password', autocomplete: 'current-password' })], 'Continue', function (d) {
          return A.raw('POST', '/api/account/mfa/start', d).then(function (r) { return loadQr().then(function () {
            var q = win.qrcode(0, 'M'); q.addData(r.uri); q.make(); var size = q.getModuleCount(), c = h('canvas', { width: (size + 8) * 5, height: (size + 8) * 5, class: 'qr', role: 'img', 'aria-label': 'QR code for your authenticator app' }), g = c.getContext('2d');
            g.fillStyle = 'white'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = 'black'; for (var y = 0; y < size; y++) for (var x = 0; x < size; x++) if (q.isDark(y, x)) g.fillRect((x + 4) * 5, (y + 4) * 5, 5, 5);
            box.replaceChildren(h('p', {}, 'Scan this with an authenticator app, then type the 6 digits it shows.'), c, h('p', { class: 'hint' }, 'Or type this key: ', h('code', { translate: 'no' }, r.secret.match(/.{4}/g).join(' '))),
              form([field('Code', 'code', { autocomplete: 'one-time-code', inputmode: 'numeric' })], 'Turn on', function (v) { return A.raw('POST', '/api/account/mfa/enable', { code: v.code.replace(/\s/g, '') }).then(function (k) { box.replaceChildren(A.note('good', 'Two-step sign-in is on.'), h('p', {}, 'Save these recovery codes in a safe place. Each one works once if you lose your phone. They are shown only now.'), h('pre', { class: 'code', translate: 'no' }, k.recoveryCodes.join('\n')), h('div', { class: 'row' }, mini('Copy codes', function () { A.copy(k.recoveryCodes.join('\n'), 'Codes copied.'); }), btn('I saved them', function () { return A.refresh().then(function () { if (win.ADMIN_PAGE) A.go('#/company'); else again(); }); }))); }); }));
          }); });
        }));
      }
      if (me.user.mfaEnabled) box.append(A.note('good', 'Two-step sign-in is on.'), h('details', {}, h('summary', {}, 'Turn off'), form([field('Current password', 'currentPassword', { type: 'password', autocomplete: 'current-password' }), field('Code', 'code', { autocomplete: 'one-time-code' })], 'Turn off', function (d) { return A.raw('POST', '/api/account/mfa/disable', d).then(A.refresh).then(again); })));
      else box.append(btn('Set up two-step sign-in', start, '', 'shield'));
      return [card('Two-step sign-in', 'A code from your phone protects the account, even when someone knows your password.', me.adminNeedsMfa && A.note('warn', 'Staff tools open after you turn this on.'), box),
        card('Password', 'After a change, all your other devices are signed out.', form([field('Current password', 'currentPassword', { type: 'password', autocomplete: 'current-password' }), field('New password', 'password', { type: 'password', autocomplete: 'new-password', hint: PASSWORD_HINT })], 'Change password', function (d) { return A.raw('POST', '/api/account/password', d).then(function () { A.toast('Password changed. Other devices are signed out.'); again(); }); })),
        card('Active sessions', 'Devices that are signed in to your account now.', A.later(A.raw('GET', '/api/account/sessions'), function (d) {
          return [A.table(['Device', 'Address', 'Last active', ''], d.sessions.map(function (s) { return [device(s.userAgent), own(s.ip), A.when(s.lastSeenAt), s.current ? A.badge('This device', 'good') : mini('Sign out', function () { return A.raw('DELETE', '/api/account/sessions/' + s.id).then(again); })]; })), d.sessions.length > 1 && h('p', {}, mini('Sign out all other devices', function () { return A.raw('POST', '/api/account/sessions/end-others', {}).then(again); }))];
        }))];
    },
    activity: function () { return [card('Download your data', 'One CSV file for each list. It opens in Excel or Google Sheets.', h('div', { class: 'row' }, [['contacts', 'Contacts'], ['bookings', 'Bookings'], ['orders', 'Orders'], ['invoices', 'Invoices']].map(function (x) { return A.mini(x[1], function () { A.get('/api/export/' + x[0]).then(function (d) { csv(x[0], d); A.toast('File downloaded.'); }, function (e) { A.toast(e.message); }); }, '', 'download'); }))), card('Activity log', 'Important changes in this workspace. Nobody can edit this list.', A.later(A.get('/api/audit'), function (d) { return d.entries.length ? A.table(['Time', 'Person', 'What happened'], d.entries.map(function (e) { return [A.when(e.at), own(e.actor), A.action(e.action)]; })) : A.empty('clock', 'Nothing yet', 'Changes will appear here.'); }))]; }
  };
  A.panel = function (name) { return PANELS[name](); };
  // The team screen is part of the Client Dashboard.
  A.team = function () {
    var result = h('div', {}), manage = A.can(['owner', 'admin']), owner = A.me.role === 'owner', roles = [['agent', 'Agent: works with customers'], ['viewer', 'Viewer: can only look']]; if (owner) roles.unshift(['admin', 'Admin: also manages the team']);
    return [h('h1', {}, 'Team'), h('div', { class: 'stack' }, card('People', null, A.later(A.get('/api/team'), function (d) {
      return [A.table(['Name', 'Email', 'Role', 'Two-step sign-in', ''], d.members.map(function (m) {
        var locked = !manage || (!owner && (m.role === 'owner' || m.role === 'admin'));
        return [own(m.name), own(m.email), locked ? ROLE[m.role] : select(m), m.mfaEnabled ? A.badge('On', 'good') : 'Off', locked ? '' : mini('Remove', function () { return A.ask('Remove this person?', 'They lose access to this workspace at once.', 'Remove').then(function (y) { return y && A.api('DELETE', '/api/team/members/' + m.id).then(again); }); }, 'bad')];
      })), d.invites.length ? h('div', {}, h('h3', {}, 'Open invites'), A.table(['Email', 'Role', 'Valid until', ''], d.invites.map(function (i) { return [own(i.email), ROLE[i.role], A.when(i.expiresAt), mini('Cancel invite', function () { return A.api('DELETE', '/api/team/invites/' + i.id).then(again); })]; }))) : null];
    })), manage && card('Invite a person', 'You get a private link to send them yourself. It works once, for 7 days.', form([field('Email', 'email', { type: 'email' }), field('Role', 'role', { value: 'agent', options: roles })], 'Create invite link', function (d) { return A.api('POST', '/api/team/invites', d).then(function (r) { result.replaceChildren(A.showLink(r.link, 'Send this link to the person. It is shown only now.')); }); }), result))];
    function select(m) { var s = h('select', { 'aria-label': 'Role', onchange: function () { A.api('PATCH', '/api/team/members/' + m.id, { role: s.value }).then(function () { A.toast('Role changed.'); }, function (e) { A.toast(e.message); }).then(again); } }, Object.keys(ROLE).filter(function (r) { return owner || r === m.role || r === 'agent' || r === 'viewer'; }).map(function (r) { return h('option', { value: r }, ROLE[r]); })); s.value = m.role; return s; }
  };

  var ACTIONS = { payment_connected: 'Payment service connected', payment_disconnected: 'Payment service disconnected', payment_twice: 'An invoice was paid twice', payoneer_reported: 'Payoneer payment reported', payoneer_requested: 'Payoneer payment request asked for', staff_visit_started: 'Climeam staff opened this workspace', staff_visit_ended: 'Climeam staff left this workspace', staff_change: 'Changed by Climeam staff during a visit', customize_published: 'Look or texts changed by Climeam staff', customize_restored: 'Earlier look brought back by Climeam staff', business_details_changed: 'Business details changed by Climeam staff', data_downloaded: 'Data downloaded', account_created: 'Account created', login: 'Signed in', login_failed: 'Wrong password entered', password_changed: 'Password changed', password_reset: 'Password reset with a link', password_reset_link_created: 'Password reset link created', mfa_enabled: 'Two-step sign-in turned on', mfa_disabled: 'Two-step sign-in turned off', invite_accepted: 'Joined the team', team_invited: 'Person invited', team_role_changed: 'Role changed', team_member_removed: 'Person removed from the team', workspace_renamed: 'Business name changed', contact_deleted: 'Contact deleted', contacts_imported: 'Contacts imported', support_access: 'Climeam staff opened this workspace', customer_opened: 'Customer opened', service_access_changed: 'Service access changed', credits_changed: 'Credits added', plan_changed: 'Plan changed', plan_ordered: 'Plan ordered', plan_cancelled: 'Plan cancelled', plan_resumed: 'Plan continued', credit_pack_ordered: 'Credit pack ordered', status_changed: 'Status changed', limits_changed: 'Limits changed', billing_changed: 'Billing options changed', billing_settings_changed: 'Billing settings changed', billing_profile_changed: 'Billing profile changed', language_changed: 'Translation changed', company_admin_grant: 'Staff access given', company_admin_revoke: 'Staff access removed', company_admin_reset: 'Password reset link created', ai_setup_changed: 'AI setup changed', ai_key_saved: 'AI key saved', ai_key_removed: 'AI key removed', platform_ai_key_saved: 'Climeam AI key saved', platform_ai_key_removed: 'Climeam AI key removed', website_chat_changed: 'Website chat changed', channel_connected: 'Channel connected', channel_disconnected: 'Channel disconnected', automation_changed: 'Automation changed', booking_created: 'Booking made', booking_changed: 'Booking changed', order_created: 'Order made', order_changed: 'Order changed', invoice_created: 'Invoice made', invoice_changed: 'Invoice changed', invoice_paid: 'Payment saved', invoice_refunded: 'Refund saved', invoice_refund: 'Invoice refunded', invoice_cancelled: 'Invoice cancelled', invoice_sent: 'Invoice sent', invoice_resend: 'Invoice sent again', invoice_void: 'Invoice cancelled', invoice_settings_changed: 'Invoice settings changed', erp_saved: 'ERP/CRM connection saved', erp_disconnected: 'ERP/CRM disconnected', trial_requested: 'Trial requested', trial_started: 'Trial started', coupon_saved: 'Coupon saved', coupon_changed: 'Coupon changed', test_email: 'Test email', support_closed: 'Support question closed', support_open: 'Support question opened' };
  A.action = function (a) { return ACTIONS[a] || a.replace(/_/g, ' ').replace(/^./, function (x) { return x.toUpperCase(); }); };
  A.zones = function (extra) { var now = extra || (A.me.preferences && A.me.preferences.timezone) || Intl.DateTimeFormat().resolvedOptions().timeZone, all = Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : []; return ['UTC', now].concat(all).filter(function (z, i, l) { return l.indexOf(z) === i; }); };
  function device(ua) { var b = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '?', o = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '?'; return own(b + ', ' + o); }
  var qrReady; function loadQr() { return (qrReady = qrReady || new Promise(function (ok, no) { if (win.qrcode) return ok(); doc.head.append(h('script', { src: '/assets/js/vendor/qrcode.js', onload: ok, onerror: no })); })); }
})(window);

;
/* assets/js/pay.js */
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
    var ways = b.methods, state = (b.started || {})[id], msg = from === 'stopped' ? note('info', 'The payment was stopped. No money was taken.') : from === 'failed' ? note('bad', h('b', {}, 'The payment did not go through'), h('p', {}, 'No money was taken. Try again or choose another way to pay.')) : from === 'sent' ? note('info', h('b', {}, 'We are still waiting for the confirmation'), h('p', {}, 'Some payments take longer. Please do not pay again. Write to Climeam support if nothing changes by tomorrow.')) : null;
    clean(); if (from === 'sent') tries = 0;
    if (ways.indexOf(chosen) < 0) chosen = state && ways.indexOf('payoneer') > -1 ? 'payoneer' : ways[0];
    if (!ways.length) return [h('h1', {}, 'Payment'), h('div', { class: 'pay' }, h('div', { class: 'pay-main' }, msg, note('info', h('b', {}, 'Online payment is not connected yet'), h('p', {}, 'Climeam confirms your payment by hand. Write to support for the bank details.')), btn('Write to support', '#/app/support')), summary(i))];
    var list = h('div', { class: 'pay-ways', role: 'radiogroup', 'aria-label': 'Way to pay' }), foot = h('div', { class: 'pay-foot' });
    function pay(method) {
      return api('POST', '/api/billing/checkout', { invoiceId: id, method: method }).then(function (r) { win.location.href = r.url; return new Promise(function () { /* the page changes now */ }); });
    }
    function payoneer() {
      function send(v) { return api('POST', '/api/billing/payoneer', Object.assign({ invoiceId: id }, v && v.reference ? { reference: v.reference } : {})).then(function () { A.toast('Thank you. The team checks it.'); A.render(true); }); }
      if (state === 'reported') return [note('info', h('b', {}, 'We are checking your Payoneer payment'), h('p', {}, 'The team confirms it by hand. This page changes when it is done.'))];
      if (!b.payoneerLink) return state === 'requested' ? [note('info', h('b', {}, 'Your request has arrived'), h('p', {}, I.t('Payoneer sends a payment request to {0}. Pay it from that email.', b.profile.sendTo)))] : [btn('Ask for a Payoneer payment request', function () { return send(); }, 'big'), h('p', { class: 'hint' }, I.t('It arrives by email at {0}.', b.profile.sendTo))];
      return [h('ol', { class: 'pay-steps' }, h('li', {}, I.t('Open the Payoneer page and pay {0}.', money(i))), h('li', {}, I.t('Write {0} in the note or description.', i.number)), h('li', {}, 'Come back here and press "I have paid".')), h('a', { class: 'btn big', href: b.payoneerLink, target: '_blank', rel: 'noopener' }, 'Open Payoneer'), form([field('Payoneer payment number, if you have it', 'reference', { maxlength: 100 })], 'I have paid', send)];
    }
    function draw() {
      list.replaceChildren.apply(list, ways.map(function (k) { var w = WAYS[k], on = k === chosen; return h('label', { class: 'pay-way' + (on ? ' on' : '') }, h('input', { type: 'radio', name: 'way', value: k, checked: on, onchange: function () { chosen = k; draw(); list.querySelector('input:checked').focus(); } }), k === 'paypal' ? logo('paypal', '') : h('span', { class: 'pay-icon' }, icon(w[0])), h('span', { class: 'pay-text' }, h('b', { translate: k === 'card' ? null : 'no' }, w[1]), h('small', {}, w[2])), w[3].length ? A.payLogos(w[3]) : null); }));
      foot.replaceChildren.apply(foot, (chosen === 'payoneer' ? payoneer() : [btn(chosen === 'card' ? I.t('Pay {0} by card', money(i)) : I.t('Pay {0} with PayPal', money(i)), function () { return pay(chosen); }, 'big')]).concat(WAYS[chosen][4] ? h('p', { class: 'pay-safe' }, icon('shield'), h('span', {}, WAYS[chosen][4])) : null, after(i) ? h('p', { class: 'pay-safe' }, icon('calendar'), h('span', {}, after(i))) : null).filter(Boolean));
    }
    draw();
    return [h('div', { class: 'pay-head' }, mini('Back', '#/app/billing/invoices', '', 'back'), h('h1', {}, 'How do you want to pay?')), b.testMode && note('warn', 'Test mode is on. No real money moves.'), msg, h('div', { class: 'pay' }, h('div', { class: 'pay-main' }, list, foot), summary(i))];
  };
})(window);

;
/* assets/js/client.js */
/* The Client Dashboard. */
(function (win) {
  var A = win.App, h = A.h, own = A.own, icon = A.icon, btn = A.btn, mini = A.mini, card = A.card, field = A.field, form = A.form, table = A.table, badge = A.badge, note = A.note, get = A.get, api = A.api, I = win.I18N, K = win.Climeam, P = K.plans, S = K.slots, C = K.customize, doc = document;
  var NAV = [['Work', [['home', 'Home', 'home'], ['inbox', 'Inbox', 'inbox'], ['contacts', 'Contacts', 'users'], ['bookings', 'Bookings', 'calendar', 'booking'], ['orders', 'Orders', 'bag', 'orders'], ['invoices', 'Invoices', 'receipt', 'invoices']]],
    ['Set up', [['ai', 'AI setup', 'spark'], ['channels', 'Channels', 'chat'], ['ecommerce', 'Online store', 'bag', 'ecommerce_sync'], ['erp', 'ERP and CRM link', 'link', 'erp_sync'], ['tools', 'Message tools', 'megaphone']]],
    ['Account', [['billing', 'Billing and credits', 'wallet'], ['reports', 'Reports', 'chart'], ['team', 'Team', 'shield'], ['planned', 'Planned services', 'rocket'], ['support', 'Support', 'help'], ['settings', 'Settings', 'gear']]]];
  var STAGES = [['new', 'New'], ['contacted', 'Contacted'], ['booked', 'Booked'], ['ordered', 'Ordered'], ['won', 'Won'], ['lost', 'Lost']], STAGE = Object.fromEntries(STAGES);
  var TONE = { new: 'info', contacted: 'info', booked: 'good', ordered: 'good', won: 'good', lost: '', needs_human: 'bad', open: 'info', resolved: '', confirmed: 'good', rescheduled: 'info', cancelled: '', completed: 'good', no_show: 'warn', pending: 'warn', shipped: 'info', delivered: 'good', draft: '', sent: 'info', partially_paid: 'warn', paid: 'good', overdue: 'bad', refunded: '', unpaid: 'warn', void: '', trial: 'info', active: 'good', past_due: 'bad', paused: 'bad' };
  var WORD = { needs_human: 'Needs a person', open: 'Open', resolved: 'Closed', confirmed: 'Confirmed', rescheduled: 'Moved', cancelled: 'Cancelled', completed: 'Done', no_show: 'Did not come', pending: 'Waiting', shipped: 'On the way', delivered: 'Delivered', draft: 'Draft', sent: 'Sent', partially_paid: 'Partially paid', paid: 'Paid', overdue: 'Overdue', refunded: 'Refunded', unpaid: 'Not paid', void: 'Cancelled', trial: 'Trial', active: 'Active', past_due: 'Payment late', paused: 'Paused', not_tested: 'Not tested', connected: 'Connected', error: 'Error', disconnected: 'Disconnected', not_connected: 'Not connected', setup_required: 'Setup needed' };
  function state(s) { return badge(WORD[s] || STAGE[s] || s, TONE[s] || { connected: 'good', error: 'bad', not_tested: 'warn' }[s] || ''); }
  A.state = state; A.WORD = WORD;
  var view = null, poll = null, writer = function () { return A.can(['owner', 'admin', 'agent']); }, boss = function () { return A.can(['owner', 'admin']); };
  function has(k) { return !view || view.services.some(function (s) { return s.service === k && s.allowed; }); }
  function again() { A.render(true); }
  function lock(k, what) { return has(k) ? null : note('warn', h('b', {}, 'Not in the current plan'), h('p', {}, what || 'This service opens with a larger plan. Climeam can also open it for one workspace.'), btn('See plans', '#/app/billing', 'small')); }

  // ---------- Shell ----------
  var openGroups = {};
  // The number beside "Inbox": chats that are unread or need a person. Red when a person is needed.
  function count(n, urgent) { doc.querySelectorAll('.nav-count').forEach(function (x) { x.hidden = !n; x.className = 'nav-count' + (urgent ? ' urgent' : ''); x.replaceChildren(I.number(n || 0), h('span', { class: 'sr' }, ' waiting')); }); }
  function shell(now, title, nodes) {
    var look = A.clientNow(view), menu = NAV.map(function (g) { var keys = C.shown(C.CLIENT_MENU, look.menu).map(function (x) { return x[0]; }); return [g[0], g[1].filter(function (x) { return keys.indexOf(x[0]) > -1; }).sort(function (a, b) { return keys.indexOf(a[0]) - keys.indexOf(b[0]); })]; }).filter(function (g) { return g[1].length; }), inMenu = function (x) { return menu.some(function (g) { return g[1].some(function (y) { return y[0] === x[0]; }); }); };
    A.wear('client', look); doc.body.className = 'app'; clearInterval(poll); poll = null;
    var ws0 = (A.me.workspaces || []).filter(function (w) { return w.id === A.me.workspaceId; })[0] || (A.me.workspaces || [])[0], name = (view && view.workspace.businessName) || (ws0 && ws0.name) || (A.me.user && (A.me.user.name || A.me.user.email)) || 'My workspace', used = view ? view.credits.percentUsed : 0;
    function item(x) { return h('a', { href: '#/app/' + x[0], 'aria-current': x[0] === now ? 'page' : null }, icon(x[2]), h('span', {}, x[1]), x[0] === 'inbox' ? h('i', { class: 'nav-count', hidden: true }) : null, x[3] && !has(x[3]) ? h('span', { class: 'locked', title: 'Not in the current plan' }, icon('key')) : null); }
    doc.getElementById('top').replaceChildren.apply(doc.getElementById('top'), [
      A.me.visit && h('div', { class: 'visit-bar' }, h('span', {}, h('b', {}, 'Staff visit.'), ' ', I.t('It ends at {0}. The business can see each change.', I.date(A.me.visit.until, { hour: 'numeric', minute: '2-digit' }))), mini('End visit', A.endVisit)),
      h('header', { class: 'app-head' }, h('a', { class: 'brand', href: '#/app/home', 'aria-label': 'Climeam' }, A.logo(), A.logo(true)), look.logo && h('img', { class: 'ws-logo', src: look.logo, alt: '' }), h('span', { class: 'ws-name' }, 'Client Dashboard - ', own(name)), view && h('a', { class: 'credit-pill ' + (used >= 100 ? 'full' : used >= 80 ? 'high' : ''), href: '#/app/billing', title: 'Conversations used'}, h('span', {}, '\u2066' + I.number(view.credits.used) + ' / ' + I.number(view.credits.limit) + '\u2069'), A.meter(used, 'Conversations used')), h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Sign out', title: 'Sign out', onclick: function () { A.signOut(); } }, icon('out')))
    ].filter(Boolean));
    var more = function () { var d = A.sheet('Menu', menu.map(function (g) { return h('div', { class: 'menu-group' }, h('h3', {}, g[0]), h('nav', { class: 'menu-list', 'aria-label': g[0], onclick: function (e) { if (e.target.closest('a')) d.close(); } }, g[1].map(item))); }), { cls: 'menu-sheet' }); };
    doc.getElementById('bottom').replaceChildren(h('nav', { class: 'bottom-nav', 'aria-label': 'Quick menu' }, [['home', 'Home', 'home'], ['inbox', 'Inbox', 'inbox'], ['contacts', 'Contacts', 'users'], view && !has('orders') && has('booking') || (view && view.workspace.industry !== 'ecommerce' && view.workspace.industry !== 'restaurant') ? ['bookings', 'Bookings', 'calendar'] : ['orders', 'Orders', 'bag']].filter(inMenu).map(item), h('button', { type: 'button', onclick: more }, icon('menu'), h('span', {}, 'More'))));
    A.show(title, [h('aside', { class: 'side' }, h('nav', { 'aria-label': 'Client Dashboard' }, menu.map(function (g) {
      // Daily work is always open. The other two groups open when they are needed, so the menu stays short.
      if (g[0] === 'Work') return h('div', { class: 'menu-group' }, g[1].map(item));
      return h('details', { class: 'menu-group', open: openGroups[g[0]] || g[1].some(function (x) { return x[0] === now; }), ontoggle: function (e) { openGroups[g[0]] = e.target.open; } }, h('summary', {}, g[0], icon('down')), g[1].map(item));
    }))), h('div', { class: 'screen screen-' + now, id: 'screen' }, nodes)], 'app-main'); if (view) count(view.counts.inboxWaiting, view.counts.needsHuman);
  }
  function heading(title, actions) { return h('div', { class: 'screen-head' }, h('h1', {}, title), actions && h('div', { class: 'row' }, actions)); }

  var SCREENS = {};
  A.route(/^\/app(?:\/([\w-]+))?(?:\/([\w-]+))?$/, function (name, sub) {
    if (!name) return win.location.replace('#/app/home');
    // Appearance and language also work without an account.
    if (!A.me.signedIn) { if (name === 'settings') return A.sitePage('', 'Settings', [A.section('page-top', A.settings(sub || 'appearance'))]); return A.go('#/signin'); }
    if (win.ADMIN_PAGE && !A.me.visit && !(A.editing && A.editing.live)) return A.go('#/company');
    if (!A.me.workspaceId && A.me.user && A.me.user.isCompanyAdmin && !A.me.visit) { win.location.href = '/admin#/company/customers'; return; }
    if (!A.me.workspaceId && name !== 'settings') return A.go('#/app/settings');
    if (!SCREENS[name]) return A.notFound();
    var need = A.__home && A.__home.dashboard && name === 'home' ? Promise.resolve(A.__home.dashboard) : (A.me.workspaceId ? get('/api/client/workspaces/' + A.me.workspaceId + '/dashboard') : Promise.resolve(null)), hash = win.location.hash;
    // Loading shell at once: before this, the previous screen (sign-in/splash)
    // stayed up until the dashboard API answered, so a slow API looked stuck.
    try { shell(name, title(name), [heading(title(name)), h('p', { class: 'loading', role: 'status' }, 'Loading dashboard...')]); } catch (e) {}
    var settled = false;
    var watchdog = setTimeout(function () { if (settled || win.location.hash !== hash) return; try { shell(name, title(name), [heading(title(name)), note('bad', 'Dashboard is slow or offline.'), h('div', { class: 'row' }, btn('Try again', function () { win.__apiCache = {}; A.__home = null; again(); }), mini('Sign in again', function () { A.clearSession(); A.authReady = true; A.go('#/signin'); }))]); } catch (e) {} }, 7000);
    need.then(function (d) { if (win.location.hash !== hash) return; view = d; A.me.workspaceZone = d && d.workspace.timezone; var out = SCREENS[name](sub, d); shell(name, title(name), out); settled = true; clearTimeout(watchdog); }).catch(function (e) { settled = true; clearTimeout(watchdog); if (win.location.hash !== hash) return; e = A.explain(e); if (e.status === 401 || e.status === 403) { A.clearSession(); A.authReady = true; return A.go('#/signin'); } try { shell(name, title(name), [heading(title(name)), note('bad', 'Dashboard is slow or offline. ' + e.message), h('div', { class: 'row' }, btn('Try again', function () { win.__apiCache = {}; A.__home = null; again(); }), mini('Sign in again', function () { A.clearSession(); A.authReady = true; A.go('#/signin'); }))]); } catch (e2) { A.go('#/signin'); } });
  });
  function title(n) { var t = 'Settings'; NAV.forEach(function (g) { g[1].forEach(function (x) { if (x[0] === n) t = x[1]; }); }); return t; }

  // ---------- Home ----------
  var ONBOARD = { business: ['Business information', 'ai/facts'], products: ['Products and prices', 'ai/facts'], faqs: ['Common questions', 'ai/questions'], widget: ['Website chat', 'channels'], channel: ['Connect WhatsApp, Facebook or Instagram', 'channels'], services: ['Services and products', 'ai/facts'], prices: ['Prices', 'ai/facts'], faq: ['Common questions', 'ai/questions'], logo: ['Logo', null], brand_colour: ['Brand colour', 'channels'], team_email: ['Team email addresses', 'team'], channel_access: ['Facebook, Instagram, WhatsApp or website access', 'channels'], payment_courier: ['Payment and courier details, if needed', 'ai/rules'] };
  function creditNote(c) { return c.warning === 'credits_finished' ? note('bad', h('b', {}, 'All conversations are used. The AI agent has stopped.'), h('p', {}, 'New messages still arrive in the inbox. Add a credit pack to start the agent again.'), btn('Add credits', '#/app/billing', 'small')) : c.warning ? note('warn', h('b', {}, I.t('{0}% of the conversations are used', c.percentUsed)), h('p', {}, 'Add a credit pack or turn on auto top-up, so the agent keeps replying.'), btn('Add credits', '#/app/billing', 'small')) : null; }
  function greeting() { var t = Number(S.local(new Date(), view.workspace.timezone).time.slice(0, 2)); return t < 12 ? 'Good morning' : t < 17 ? 'Good afternoon' : 'Good evening'; }
  // One line of waiting work: what it is, why it waits, and the one button that solves it.
  function todo(tone, ic, title, text, action) { return h('li', { class: 'todo ' + tone }, h('span', { class: 'todo-icon' }, icon(ic)), h('div', { class: 'todo-text' }, h('b', {}, title), text && h('p', {}, text)), h('div', { class: 'todo-act' }, action)); }
  function waiting(d, p) {
    var c = d.credits, rows = [], total = 0;
    function add(list) { rows = rows.concat(list); total += list.length; }
    // Shows three of a kind. The rest is one tap away.
    function group(g, draw, all, href) { rows = rows.concat(g.items.slice(0, 3).map(draw)); total += g.total; if (g.total > 3) rows.push(h('li', { class: 'todo-more' }, h('a', { href: href }, I.t(all, I.number(g.total))))); }
    function chatText(x, why) { return [why && h('span', { class: 'why' }, why), x.text && own('"' + x.text + '"')]; }
    if (d.workspace.status === 'paused') add([todo('bad', 'warn', 'The service is paused', 'Open Billing to start it again. No data is deleted.', btn('Open Billing', '#/app/billing', 'small'))]);
    if (d.workspace.status === 'past_due') add([todo('bad', 'wallet', 'The Climeam payment is late', 'Pay the open invoice, so the service does not stop.', btn('Open invoices', '#/app/billing/invoices', 'small'))]);
    if (c.warning === 'credits_finished') add([todo('bad', 'spark', 'The AI agent has stopped', 'All conversations of this period are used. New messages still arrive in the inbox.', btn('Add credits', '#/app/billing', 'small'))]);
    group(p.links, function (x) { return x.kind === 'erp' ? todo('bad', 'link', 'The ERP or CRM link has a problem', 'Records are not being sent.', btn('Check the link', '#/app/erp', 'small')) : todo('bad', 'plug', 'A channel has a problem', h('span', {}, x.id), btn('Check the channel', '#/app/channels', 'small')); }, 'See all {0} connection problems', '#/app/channels');
    group(p.chats, function (x) { return todo('bad', 'chat', [own(x.name), ' ', h('small', {}, I.t('waiting {0}', A.ago(x.at)))], chatText(x, x.reason || 'Needs a person'), btn('Reply', '#/app/inbox/' + x.id, 'small')); }, 'See all {0} chats that need a person', '#/app/inbox');
    group(p.unsent, function (x) { return todo('warn', 'warn', [own(x.name), ' ', h('small', {}, x.channel)], 'The last reply did not reach this customer.', mini('Open chat', '#/app/inbox/' + x.id)); }, 'See all {0} chats with a reply that was not sent', '#/app/inbox');
    group(p.orders, function (x) { return todo('info', 'bag', [I.t('Order {0}', x.reference), ' ', h('small', {}, own(A.money(x.total, x.currency)))], [own(x.name), ' ', 'waits for a confirmation.'], [writer() && btn('Confirm', function () { return api('PATCH', '/api/orders/' + x.id, { status: 'confirmed' }).then(function () { A.toast('Order confirmed.'); again(); }); }, 'small'), mini('Open', '#/app/orders')]); }, 'See all {0} waiting orders', '#/app/orders');
    group(p.tasks, function (x) { return todo('info', 'check', own(x.title), [new Date(x.at) < Date.now() ? 'Late. ' : '', I.t('Due {0}', A.day(x.at))], [writer() && btn('Done', function () { return api('PATCH', '/api/crm/tasks/' + x.id, { done: true }).then(function () { A.toast('Task done.'); again(); }); }, 'small'), mini('Open', '#/app/contacts/tasks')]); }, 'See all {0} tasks for today', '#/app/contacts/tasks');
    group(p.invoices, function (x) { return todo('info', 'receipt', [I.t('Invoice {0} is overdue', x.number), ' ', h('small', {}, own(A.money(x.due, x.currency)))], [own(x.name), ', ', I.t('due {0}', A.day(x.at))], mini('Open', '#/app/invoices/' + x.id)); }, 'See all {0} overdue invoices', '#/app/invoices');
    if (c.warning && c.warning !== 'credits_finished') add([todo('warn', 'wallet', I.t('{0}% of the conversations are used', c.percentUsed), I.t('{0} left until {1}.', I.number(c.remaining), A.day(c.creditEndDate)), mini('Add credits', '#/app/billing'))]);
    return h('section', { class: 'card waiting', 'aria-labelledby': 'waitingTitle' }, h('div', { class: 'card-head' }, h('h2', { class: 'card-title', id: 'waitingTitle' }, 'Waiting for you'), total ? h('span', { class: 'count' }, I.number(total)) : null), rows.length ? h('ul', { class: 'todos' }, rows) : A.empty('check', 'Nothing is waiting', 'The AI agent answers new messages. Anything that needs a person appears here first.'));
  }
  function kpi(ic, label, value, sub, href, tone) { return h('a', { class: 'kpi ' + (tone || ''), href: href }, h('span', { class: 'kpi-icon' }, icon(ic)), h('span', { class: 'kpi-main' }, h('b', {}, value), h('span', {}, label), sub && h('small', {}, sub)), icon('arrow', 'kpi-arrow')); }
  function hero(d) {
    var c = d.credits, bad = d.workspace.status === 'paused' || d.workspace.status === 'past_due' || c.warning === 'credits_finished', human = d.counts.needsHuman > 0;
    var title = bad ? 'Your AI agent needs attention' : human ? I.t('{0} customer(s) need a person', I.number(d.counts.needsHuman)) : 'Your AI agent is live';
    var text = bad ? 'Fix this first. New messages still arrive in your inbox.' : human ? 'Reply to these chats first. The AI keeps answering other customers.' : 'Customers can message you now. Anything urgent appears here first.';
    var act = bad ? btn('Fix now', '#/app/billing', '', 'wallet') : human ? btn('Reply now', '#/app/inbox', '', 'inbox') : btn('Connect a channel', '#/app/channels', '', 'plug');
    return h('section', { class: 'dash-hero ' + (bad ? 'bad' : human ? 'warn' : 'good') }, h('div', { class: 'hero-copy' }, h('span', { class: 'live-dot' }, h('i'), bad ? 'Action needed' : human ? 'Needs you' : 'Live'), h('h2', {}, title), h('p', {}, text), h('div', { class: 'hero-tags' }, badge(d.plan.name + ' plan', 'info'), badge(WORD[d.workspace.status] || d.workspace.status, d.workspace.status === 'active' ? 'good' : 'warn'), badge(I.t('{0} credits left', I.number(c.remaining)), c.remaining ? 'good' : 'bad'))), h('div', { class: 'hero-side' }, h('span', { class: 'hero-orb' }, icon('spark')), act, mini('Test AI reply', '#/app/ai')));
  }
  function quick() {
    var tiles = [['inbox', 'Inbox', 'Reply to customers', '#/app/inbox'], ['plug', 'Connect Meta', 'WhatsApp, Facebook, Instagram', '#/app/channels'], ['spark', 'Train AI', 'Products, prices, answers', '#/app/ai'], ['bag', 'Orders', 'Confirm and deliver', '#/app/orders'], ['calendar', 'Bookings', 'See upcoming visits', '#/app/bookings'], ['wallet', 'Credits', 'Plan and top-up', '#/app/billing']];
    return h('section', { class: 'quick-wrap', 'aria-label': 'Quick actions' }, h('div', { class: 'section-row' }, h('h2', {}, 'What do you want to do?'), h('span', {}, 'Tap one. No confusion.')), h('div', { class: 'quick-grid' }, tiles.map(function (x) { return h('a', { class: 'quick-tile', href: x[3] }, h('span', { class: 'kpi-icon' }, icon(x[0])), h('span', {}, h('b', {}, x[1]), h('small', {}, x[2])), icon('arrow', 'kpi-arrow')); })));
  }
  SCREENS.home = function (sub, d) {
    var c = d.credits, trial = d.workspace.status === 'trial';
    var look = A.clientNow(d), blocks = C.shown(C.HOME, look.home).map(function (x) { return x[0]; }), pick = function (all) { return blocks.filter(function (k) { return all[k]; }).map(function (k) { return all[k](); }); };
    return [A.notice(look.notice), h('div', { class: 'screen-head' }, h('div', {}, h('h1', {}, greeting()), h('p', { class: 'screen-sub' }, I.date(new Date(), { weekday: 'long', day: 'numeric', month: 'long', timeZone: d.workspace.timezone }))), h('div', { class: 'row wide-only' }, btn('Open inbox', '#/app/inbox', 'small', 'inbox'))),
      hero(d), h('div', { class: 'kpi-grid' }, kpi('inbox', 'Inbox waiting', I.number(d.counts.inboxWaiting), d.counts.needsHuman ? I.t('{0} need a person', I.number(d.counts.needsHuman)) : 'No urgent chats', '#/app/inbox', d.counts.needsHuman ? 'bad' : ''), kpi('spark', 'Credits left', I.number(c.remaining), I.t('of {0} conversations', I.number(c.limit)), '#/app/billing', c.warning ? 'warn' : 'good'), kpi('bag', 'Open orders', I.number(d.counts.openOrders), 'Waiting to finish', '#/app/orders'), kpi('calendar', 'Bookings, 7 days', I.number(d.counts.bookingsWeek), 'Upcoming visits', '#/app/bookings')), quick(),
      trial && note('info', I.t('Free trial. Days left: {0}. Nothing is charged automatically.', Math.max(0, d.subscription.trialDaysLeft || 0)), ' ', h('a', { href: '#/app/billing' }, 'Choose a plan')),
      A.later(A.__home && A.__home.pending ? Promise.resolve(A.__home.pending) : get('/api/pending'), function (p) { var side = pick({
        today: function () { return card('Today', null, h('div', { class: 'pair' }, h('p', {}, h('b', {}, I.number(p.today.aiReplies)), h('span', {}, 'replies by the AI')), h('p', {}, h('b', {}, I.number(p.today.teamReplies)), h('span', {}, 'replies by the team'))),
          has('booking') && h('h3', {}, 'Next bookings'), has('booking') && (p.today.bookings.length ? h('ul', { class: 'agenda' }, p.today.bookings.slice(0, 3).map(function (b) { return h('li', {}, h('time', {}, A.when(b.startsAt)), h('span', {}, h('b', {}, own(b.name)), h('small', {}, own(b.service)))); })) : h('p', { class: 'hint' }, 'No bookings are planned.')), has('booking') && h('a', { class: 'more', href: '#/app/bookings' }, 'All bookings')); },
        credits: function () { return card('Credits', null, h('p', { class: 'credit-line' }, h('b', {}, I.number(c.remaining)), ' ', I.t('of {0} conversations left', I.number(c.limit))), A.meter(c.percentUsed, 'Conversations used'), h('p', { class: 'hint' }, I.t('{0} plan. Credits end on {1}.', d.plan.name, A.day(c.creditEndDate))), h('a', { class: 'more', href: '#/app/billing' }, 'Billing and credits')); } });
        return h('div', { class: 'home-grid' + (side.length ? '' : ' one') }, waiting(d, p), side.length ? h('div', { class: 'home-side' }, side) : null); }),
      pick({ stats: function () { return h('div', { class: 'kpi-grid two' }, kpi('users', 'Contacts', I.number(d.counts.contacts), 'Saved customers', '#/app/contacts'), kpi('receipt', 'Unpaid invoices', I.number(d.counts.unpaidInvoices), 'Money still due', '#/app/invoices', d.counts.unpaidInvoices ? 'warn' : '')); },
      started: function () { return A.later(A.__home && A.__home.setup ? Promise.resolve(A.__home.setup) : get('/api/setup'), function (s) {
        var done = s.onboarding.filter(function (x) { return x.done; }).length, all = s.onboarding.length; if (done === all) return null;
        var next = s.onboarding.filter(function (x) { return !x.done; })[0], no = next && ONBOARD[next.item];
        return h('section', { class: 'card setup guide' }, h('div', { class: 'section-row' }, h('div', {}, h('h2', { class: 'card-title' }, 'Guided setup'), h('p', { class: 'hint' }, 'Finish these steps. Then your AI can sell and reply properly.')), h('span', { class: 'setup-score' }, I.t('{0}/{1}', done, all))), A.meter(done / all * 100, 'Getting started'), no && h('div', { class: 'next-step' }, h('span', { class: 'kpi-icon' }, icon('rocket')), h('div', {}, h('small', {}, 'Next step'), h('b', {}, no[0])), no[1] && btn('Do this now', '#/app/' + no[1], 'small', 'arrow')), h('ul', { class: 'checks guide-checks' }, s.onboarding.map(function (x, i) { var o = ONBOARD[x.item]; return h('li', { class: (x.done ? 'done ' : '') + (next && x.item === next.item ? 'next' : '') }, h('span', { class: 'step-no' }, x.done ? icon('check') : String(i + 1)), h('label', {}, h('input', { type: 'checkbox', checked: x.done, disabled: x.auto || !boss(), onchange: function (e) { api('PUT', '/api/setup/onboarding', { item: x.item, done: e.target.checked }).then(again, function (er) { A.toast(er.message); again(); }); } }), h('span', {}, o[0])), o[1] && !x.done && h('a', { href: '#/app/' + o[1] }, 'Open')); })));
      }); },
      chats: function () { return A.later(A.__home && A.__home.inbox ? Promise.resolve(A.__home.inbox) : get('/api/inbox/conversations'), function (r) { var l = r.conversations.filter(function (x) { return x.status !== 'resolved'; }).slice(0, 5); return card('Latest chats', null, l.length ? h('div', { class: 'chat-list' }, l.map(chatRow)) : A.empty('chat', 'No chats yet', 'Turn on website chat, then send a first message from the test page.', btn('Open Channels', '#/app/channels', 'small'))); }); } })];
  };

  // ---------- Inbox ----------
  var CHANNEL_ICON = { WhatsApp: 'whatsapp', Facebook: 'facebook', Instagram: 'instagram', Website: 'globe', Telegram: 'telegram', TikTok: 'tiktok', X: 'x' }, filter = 'all', channel = '', find = '';
  function chanCls(c) { return 'chan-' + String(c && c.channel || 'website').toLowerCase(); }
  // Channel is always icon + text (never icon alone), in list and open chat.
  function channelTag(c) { return h('span', { class: 'chan ' + chanCls(c), title: 'Channel: ' + c.channel }, icon(CHANNEL_ICON[c.channel] || 'chat'), c.channel); }
  function urgent(c) { return c.status === 'needs_human'; }
  function initials(name) { var w = String(name || '?').replace(/[<>"'&]/g, '').trim().split(/\s+/); return ((w[0] || '?').charAt(0) + (w.length > 1 ? w[w.length - 1].charAt(0) : '')).toUpperCase(); }
  function avatar(c) { return h('span', { class: 'avatar', title: c.channel }, h('span', { 'aria-hidden': 'true', translate: 'no' }, initials(c.name)), h('i', { class: chanCls(c) }, icon(CHANNEL_ICON[c.channel] || 'chat')), h('span', { class: 'sr' }, c.channel)); }
  // Who has this chat now? One short answer, the same in the list and in the open chat.
  function holder(c) { return urgent(c) ? ['bad', 'bell', 'Needs a person'] : c.notSent ? ['warn', 'warn', 'Reply not sent'] : c.status === 'resolved' ? ['', 'check', 'Closed'] : c.aiPaused ? ['info', 'users', 'Team answers'] : ['ai', 'spark', 'Auto reply on']; }
  function holderTag(c) { var x = holder(c); return h('span', { class: 'holder ' + x[0] }, icon(x[1]), x[2]); }
  function chatRow(c) {
    var from = c.lastFrom === 'ai' ? 'Auto reply:' : c.lastFrom === 'human' ? 'Team reply:' : c.lastFrom === 'customer' ? 'Customer:' : '';
    return h('a', { class: 'chat-row' + (urgent(c) ? ' urgent' : '') + (c.unread ? ' unread' : ''), href: '#/app/inbox/' + c.id }, avatar(c), h('span', { class: 'chat-main' }, h('span', { class: 'chat-name' }, h('b', {}, own(c.name)), channelTag(c), h('small', {}, A.ago(c.lastMessageAt))),
      h('span', { class: 'chat-last' }, h('span', {}, from && h('em', { class: 'from-' + c.lastFrom }, from), from && ' ', own(c.lastMessage)), c.unread ? h('i', { class: 'dot' }, I.number(c.unread), h('span', { class: 'sr' }, ' unread')) : null), holderTag(c)));
  }
  SCREENS.inbox = function (id) {
    var list = h('div', { class: 'chat-list' }), tabs = h('div', { class: 'filters', role: 'group', 'aria-label': 'Show' }), pane = h('div', { class: 'thread' }), chats = [], old = '';
    var search = h('input', { type: 'search', placeholder: 'Search chats', 'aria-label': 'Search chats', value: find, oninput: function () { find = search.value; draw(); } });
    var pick = h('select', { 'aria-label': 'Channel', onchange: function () { channel = pick.value; draw(); } }, [['', 'All channels'], ['WhatsApp', 'WhatsApp'], ['Facebook', 'Facebook'], ['Instagram', 'Instagram'], ['Website', 'Website'], ['Telegram', 'Telegram'], ['TikTok', 'TikTok'], ['X', 'X']].map(function (x) { return h('option', { value: x[0] }, x[1]); })); pick.value = channel;
    var F = { all: function (c) { return c.status !== 'resolved'; }, unread: function (c) { return c.unread > 0; }, person: urgent, ai: function (c) { return c.aiReplies > 0 && !c.aiPaused && !urgent(c) && c.status !== 'resolved'; }, closed: function (c) { return c.status === 'resolved'; } };
    var NONE = { unread: ['Everything is read', 'New customer messages appear here at once.'], person: ['Nobody is waiting for a person', 'Complaints, refunds and unsure answers appear here.'], ai: ['No auto-reply chats now', 'Chats answered automatically appear here.'], closed: ['No closed chats', 'A closed chat opens again when the customer writes.'] };
    function row(c) { var r = chatRow(c); if (c.id === id) r.setAttribute('aria-current', 'true'); return r; }
    function draw() {
      var q = find.trim().toLowerCase(), base = chats.filter(function (c) { return (!channel || c.channel === channel) && (!q || (c.name + ' ' + (c.phone || '') + ' ' + (c.lastMessage || '')).toLowerCase().indexOf(q) > -1); }), l = base.filter(F[filter]);
      tabs.replaceChildren.apply(tabs, [['all', 'Open'], ['unread', 'Unread'], ['person', 'Needs a person'], ['ai', 'Auto reply'], ['closed', 'Closed']].map(function (x) { var n = base.filter(F[x[0]]).length; return h('button', { type: 'button', class: (x[0] === filter ? 'on' : '') + (x[0] === 'person' && n ? ' alert' : ''), 'aria-pressed': String(x[0] === filter), onclick: function () { filter = x[0]; draw(); } }, x[1], n ? h('i', {}, I.number(n)) : null); }));
      count(chats.filter(function (c) { return urgent(c) || F.all(c) && c.unread; }).length, chats.some(urgent));
      if (!l.length) return list.replaceChildren(q || channel ? A.empty('search', 'No match', 'Try another word or channel.') : NONE[filter] ? A.empty('check', NONE[filter][0], NONE[filter][1]) : A.empty('chat', 'No open chats', 'New chats appear here at once.', btn('Open Channels', '#/app/channels', 'small')));
      var first = filter === 'all' ? l.filter(urgent) : [], rest = first.length ? l.filter(function (c) { return !urgent(c); }) : l;
      list.replaceChildren.apply(list, (first.length ? [h('h2', {}, 'Needs a person')].concat(first.map(row), rest.length ? [h('h2', {}, 'Other chats')] : []) : []).concat(rest.map(row)));
    }
    // The list is drawn again only when something changed, so a tap or the keyboard focus is never lost.
    function load() { return get('/api/inbox/conversations').then(function (r) { var now = JSON.stringify(r.conversations); if (now === old) return; old = now; chats = r.conversations; draw(); }, function (e) { list.replaceChildren(note('bad', A.explain(e).message)); }); }
    load(); if (id) thread(id, pane, load);
    setTimeout(function () { clearInterval(poll); poll = setInterval(function () { if (!list.isConnected) { clearInterval(poll); return; } if (doc.hidden) return; load(); if (pane.refresh) pane.refresh(); }, 5000); }, 0);
    return [heading('Inbox'), h('div', { class: 'inbox' + (id ? ' open' : '') }, h('div', { class: 'inbox-list' }, h('div', { class: 'inbox-tools' }, h('div', { class: 'searchbar' }, icon('search'), search), pick), tabs, list), id ? pane : h('div', { class: 'thread none' }, A.empty('inbox', 'Choose a chat', 'The full chat opens here. Red means that a person is needed.')))];
  };
  function thread(id, pane, changed) {
    var log = h('div', { class: 'chat-log', role: 'log', 'aria-live': 'polite', 'aria-label': 'Chat', tabindex: 0 }), top = h('div', { class: 'thread-top' }), alert = h('div', { class: 'thread-alert' }), last = '', since, text = h('textarea', { rows: 1, name: 'text', maxlength: 4000, 'aria-label': 'Write a reply', placeholder: 'Write a reply' });
    function call(b) { return api('PATCH', '/api/inbox/conversations/' + id, b); }
    function patch(b) { return call(b).then(function () { last = ''; changed(); return pane.refresh(); }); }
    function iconBtn(label, ic, run) { return h('button', { type: 'button', class: 'icon-btn', 'aria-label': label, title: label, onclick: function () { Promise.resolve().then(run).catch(function (e) { A.toast(A.explain(e).message); }); } }, icon(ic)); }
    function clock(v) { return I.date(v, { timeStyle: 'short', timeZone: view.workspace.timezone }); }
    pane.refresh = function () { return get('/api/inbox/conversations/' + id).then(function (r) {
      var c = r.conversation, key = JSON.stringify([c, r.messages.length, r.messages.map(function (m) { return m.delivery; })]);
      // Opening the chat marks it as read for the team. A viewer can look without changing it.
      if (since === undefined) since = c.readAt || ''; if (c.unread && writer() && !doc.hidden) call({ read: true }).then(changed, function () {});
      if (key === last) return; last = key;
      top.replaceChildren(h('a', { class: 'icon-btn back-btn', href: '#/app/inbox', 'aria-label': 'Back to the list' }, icon('back')), avatar(c), h('div', { class: 'thread-who' }, h('b', {}, own(c.name)), h('span', { class: 'thread-tags' }, channelTag(c), holderTag(c))),
        h('div', { class: 'thread-tools' }, writer() && c.status !== 'resolved' && h('span', { class: 'ai-switch' }, h('span', {}, 'AI replies'), A.toggle('AI replies', !c.aiPaused, function (on) { return patch({ aiPaused: !on }); })), c.contactId && iconBtn('Customer details', 'users', function () { person(c.contactId); }), writer() && iconBtn('Mark as unread', 'mail', function () { return call({ read: false }).then(function () { A.go('#/app/inbox'); }); }), writer() && (c.status === 'resolved' ? mini('Open again', function () { return patch({ status: 'open' }); }) : mini('Close chat', function () { return patch({ status: 'resolved' }); }, '', 'check'))));
      alert.replaceChildren.apply(alert, [urgent(c) ? note('bad', h('b', {}, 'This customer needs a person'), h('p', {}, c.humanReason || 'The AI asked for help.'), writer() && h('div', { class: 'row' }, mini('Solved, close the chat', function () { return patch({ status: 'resolved' }); }, '', 'check'), mini('Let the AI handle it', function () { return patch({ aiPaused: false }); }, '', 'spark'))) : c.notSent ? note('warn', h('b', {}, 'The last reply was not sent'), h('p', {}, 'The channel is not connected, or it refused the message.'), h('a', { href: '#/app/channels' }, 'Check the channel')) : null].filter(Boolean));
      var day = '', side = '', fresh = false, out = []; r.messages.forEach(function (m) {
        var d = A.day(m.at), who = m.from === 'customer' ? ['Customer via ' + c.channel, CHANNEL_ICON[c.channel] || 'chat'] : m.from === 'ai' ? [m.by === 'flow' ? 'Auto reply (flow)' : 'Auto reply', 'spark'] : m.from === 'human' ? ['Team reply', 'users'] : ['Note', 'edit'], key2 = m.from + (m.author || '') + (m.by || '');
        if (d !== day) { out.push(h('p', { class: 'day' }, d)); day = d; side = ''; }
        if (!fresh && m.from === 'customer' && since && m.at > since) { out.push(h('p', { class: 'day new' }, 'New messages')); fresh = true; side = ''; }
        if (key2 !== side) out.push(h('p', { class: 'said ' + m.from }, icon(who[1]), who[0], m.from === 'human' && m.author ? h('small', {}, ' - ', own(m.author)) : null, m.from === 'ai' && m.by === 'rules' ? h('small', {}, ' (built-in rules)') : null)); side = key2;
        var bad = m.delivery && m.delivery !== 'sent';
        out.push(h('div', { class: 'bubble ' + (m.from === 'customer' ? 'customer' : m.from === 'system' ? 'sys' : m.from === 'ai' ? 'me by-auto' : 'me by-team') + (bad ? ' failed' : '') }, h('span', { translate: 'no' }, m.text), h('small', {}, clock(m.at), bad ? h('span', { class: 'not-sent' }, ' ', m.delivery === 'failed' ? 'Not delivered' : 'Not sent, channel not connected') : null)));
      });
      var bottom = log.scrollHeight - log.scrollTop - log.clientHeight < 80 || !log.childNodes.length; log.replaceChildren.apply(log, out); if (bottom) log.scrollTop = log.scrollHeight;
    }, function (e) { pane.replaceChildren(h('a', { class: 'back', href: '#/app/inbox' }, icon('back'), 'Back to the list'), note('bad', A.explain(e).message)); }); };
    var quick = h('div', { class: 'chips scroll' }), err = h('p', { class: 'form-message', role: 'alert' });
    if (has('quick_replies') && writer()) get('/api/quick-replies').then(function (r) { quick.replaceChildren.apply(quick, r.items.slice(0, 8).map(function (q) { return h('button', { type: 'button', class: 'chip', onclick: function () { text.value = q.body; grow(); text.focus(); } }, own(q.title)); })); }, function () {});
    function grow() { text.style.height = 'auto'; text.style.height = Math.min(text.scrollHeight + 2, 160) + 'px'; }
    var f = h('form', { class: 'composer', onsubmit: function (e) { e.preventDefault(); var v = text.value.trim(), b = f.querySelector('button'); if (!v || b.disabled) return; b.disabled = true; err.textContent = ''; api('POST', '/api/inbox/conversations/' + id + '/reply', { text: v }).then(function (r) { text.value = ''; grow(); since = new Date().toISOString(); log.scrollTop = log.scrollHeight; if (r.delivery !== 'sent') A.toast(r.delivery === 'failed' ? 'The channel did not accept this message.' : 'Saved in the chat, but not sent. This channel is not connected.'); changed(); return pane.refresh(); }).catch(function (x) { err.textContent = A.explain(x).message; }).then(function () { b.disabled = false; }); } }, text, h('button', { type: 'submit', class: 'icon-btn send', 'aria-label': 'Send' }, icon('send')));
    text.addEventListener('input', grow); text.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); f.requestSubmit(); } });
    pane.append(top, alert, log); if (writer()) pane.append(quick, f, err, h('p', { class: 'hint' }, 'When you reply, the AI stops in this chat. Turn "AI replies" on to start it again.')); pane.refresh();
  }

  // ---------- Contacts ----------
  var search = '';
  SCREENS.contacts = function (sub) {
    var tab = ['board', 'tasks'].indexOf(sub) > -1 ? sub : 'list', body = h('div', {});
    if (tab === 'tasks') tasks(body); else if (tab === 'board') board(body); else list();
    function list() {
      var out = h('div', {}), t, box = h('input', { type: 'search', placeholder: 'Search by name, phone or email', 'aria-label': 'Search contacts', value: search, oninput: function () { search = box.value; clearTimeout(t); t = setTimeout(load, 250); } });
      function load() { get('/api/crm/contacts?limit=200&q=' + encodeURIComponent(search)).then(function (r) { out.replaceChildren(r.contacts.length ? h('div', {}, table(['Name', 'Phone', 'Channel', 'Stage', 'Offers', 'Added', ''], r.contacts.map(function (c) { return [h('b', {}, own(c.name)), own(c.phone || c.email), c.channel || '-', state(c.stage), c.optedOutAt ? badge('Said STOP', 'bad') : c.optInAt ? badge('Agreed', 'good') : 'No', A.day(c.createdAt), mini('Open', function () { person(c.id); })]; })), h('p', { class: 'hint' }, I.t('{0} of {1} contacts shown.', r.contacts.length, r.total))) : search ? A.empty('search', 'No match', 'Try another name or number.') : A.empty('users', 'No contacts yet', 'New customers are saved when they write. You can also add or import them.', writer() && mini('Add contact', add, '', 'plus'))); }, function (e) { out.replaceChildren(note('bad', A.explain(e).message)); }); }
      load(); body.append(h('div', { class: 'searchbar' }, icon('search'), box), out);
    }
    return [heading('Contacts', writer() && [btn('Add contact', add, 'small', 'plus'), mini('Import CSV', function () { importer('contacts'); }, '', 'download')]), A.tabs('View', [['list', 'List'], ['board', 'Pipeline'], ['tasks', 'Follow-ups']], tab, function (x) { A.go('#/app/contacts' + (x === 'list' ? '' : '/' + x)); }), body];
  };
  function add() { var d = A.sheet('Add contact', form([field('Name', 'name'), field('Phone', 'phone', { type: 'tel' }), field('Email', 'email', { type: 'email' }), field('Address', 'address'), field('Tags', 'tags', { hint: 'Separate with a comma.' }), field('This person agreed to receive offers', 'optIn', { type: 'checkbox', hint: 'Never tick this without a clear yes from the person.' })], 'Save contact', function (v) { var b = A.clean(v); b.tags = tags(v.tags); return api('POST', '/api/crm/contacts', Object.assign({ name: '' }, b)).then(function () { d.close(); A.toast('Contact saved.'); again(); }); })); }
  function tags(s) { return String(s || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean); }
  function board(box) { get('/api/crm/contacts?limit=200').then(function (r) { box.replaceChildren(has('pipeline') ? '' : note('info', 'The pipeline board is part of the Standard CRM.'), h('div', { class: 'board' }, STAGES.map(function (s) { var l = r.contacts.filter(function (c) { return c.stage === s[0]; }); return h('section', {}, h('h2', {}, s[1], h('i', {}, String(l.length))), l.slice(0, 30).map(function (c) { var sel = h('select', { 'aria-label': 'Move to stage', disabled: !writer(), onchange: function () { api('PATCH', '/api/crm/contacts/' + c.id, { stage: sel.value }).then(again, function (e) { A.toast(e.message); }); } }, STAGES.map(function (x) { return h('option', { value: x[0] }, x[1]); })); sel.value = c.stage; return h('article', {}, h('button', { type: 'button', class: 'link', onclick: function () { person(c.id); } }, own(c.name)), h('small', {}, c.channel || '-'), sel); }), !l.length && h('p', { class: 'hint' }, 'Empty')); }))); }, function (e) { box.replaceChildren(note('bad', A.explain(e).message)); }); }
  function tasks(box) {
    var f = writer() && form([field('Task', 'title'), field('Due', 'due', { type: 'date' })], 'Add task', function (d) { return api('POST', '/api/crm/tasks', Object.assign({ title: d.title.trim() }, d.due ? { dueAt: S.toUtc(d.due, '09:00', view.workspace.timezone).toISOString() } : {})).then(again); }, 'inline');
    box.append(card('Follow-ups', null, f, A.later(get('/api/crm/tasks'), function (r) { return r.tasks.length ? h('ul', { class: 'checks' }, r.tasks.map(function (t) { return h('li', { class: t.status === 'done' ? 'done' : '' }, h('label', {}, h('input', { type: 'checkbox', checked: t.status === 'done', disabled: !writer(), onchange: function (e) { api('PATCH', '/api/crm/tasks/' + t.id, { done: e.target.checked }).then(again, function (er) { A.toast(er.message); again(); }); } }), h('span', {}, own(t.title))), h('small', { class: t.dueAt && t.status !== 'done' && new Date(t.dueAt) < Date.now() ? 'late' : '' }, t.dueAt ? A.day(t.dueAt) : '')); })) : A.empty('check', 'Nothing to follow up', 'Tasks from automations also appear here.'); })));
  }
  function person(id) {
    var d = A.sheet('Customer', h('p', { class: 'loading' }, 'Loading...'), { closed: function () { if (d.changed) again(); } });
    function load() { return get('/api/crm/contacts/' + id).then(function (r) {
      var c = r.contact, w = writer(); function rows(l, f) { return l.length ? h('ul', { class: 'mini-list' }, l.map(f)) : h('p', { class: 'hint' }, 'None yet'); }
      d.fill([h('div', { class: 'person-top' }, h('h3', {}, own(c.name)), state(c.stage), c.optedOutAt ? badge('Said STOP', 'bad') : c.optInAt ? badge('Agreed to offers', 'good') : badge('No offers')),
        w ? form([h('div', { class: 'grid2' }, field('Name', 'name', { value: c.name }), field('Phone', 'phone', { value: c.phone || '', type: 'tel' }), field('Email', 'email', { value: c.email || '', type: 'email' }), field('Stage', 'stage', { value: c.stage, options: STAGES })), field('Address', 'address', { value: c.address || '' }), field('Tags', 'tags', { value: (c.tags || []).join(', '), hint: 'Separate with a comma.' })], 'Save', function (v) { v.tags = tags(v.tags); if (!v.email) delete v.email; if (!v.phone) delete v.phone; return api('PATCH', '/api/crm/contacts/' + id, v).then(function () { d.changed = true; A.toast('Contact saved.'); return load(); }); }) : A.facts([['Phone', own(c.phone)], ['Email', own(c.email)], ['Address', own(c.address)]]),
        h('h3', {}, 'Chats'), rows(r.chats, function (x) { return h('li', {}, h('a', { href: '#/app/inbox/' + x.id }, x.channel), state(x.status), h('small', {}, A.day(x.at))); }), h('h3', {}, 'Bookings'), rows(r.bookings, function (x) { return h('li', {}, h('span', {}, own(x.reference), ' ', own(x.service)), state(x.status), h('small', {}, A.when(x.at))); }), h('h3', {}, 'Orders'), rows(r.orders, function (x) { return h('li', {}, h('span', {}, own(x.reference), ' ', own(A.money(x.total, x.currency))), state(x.status), h('small', {}, A.day(x.at))); }), h('h3', {}, 'Invoices'), rows(r.invoices, function (x) { return h('li', {}, h('a', { href: '#/app/invoices/' + x.id }, own(x.number)), h('span', {}, own(A.money(x.total, x.currency))), state(K.invoice.status(x))); }),
        h('h3', {}, 'Notes'), w && form([field('New note', 'text', { area: true, rows: 2 })], 'Add note', function (v) { return api('POST', '/api/crm/contacts/' + id + '/notes', v).then(load); }), rows(c.notes, function (x) { return h('li', { class: 'note-row' }, own(x.text), h('small', {}, own(x.by || 'Team'), ' · ', A.when(x.at))); }),
        w && h('div', { class: 'row between' }, c.optInAt ? mini('Remove from offers', function () { return api('PATCH', '/api/crm/contacts/' + id, { optIn: false }).then(load); }) : mini('Person agreed to offers', function () { return A.ask('Did this person clearly agree?', 'Offers may only go to people who said yes. The date is saved.', 'Yes, save it', false).then(function (y) { return y && api('PATCH', '/api/crm/contacts/' + id, { optIn: true }).then(load); }); }), boss() && mini('Delete', function () { return A.ask('Delete this contact?', 'The contact and its notes are deleted for good.', 'Delete').then(function (y) { if (y) return api('DELETE', '/api/crm/contacts/' + id).then(function () { d.changed = true; d.close(); A.toast('Contact deleted.'); }); }); }, 'bad', 'trash'))]);
    }).catch(function (e) { d.fill(note('bad', A.explain(e).message)); }); } load();
  }
  // Reads a CSV file in the browser. Quotes and commas inside quotes are handled.
  function readCsv(t) { var rows = [[]], cell = '', q = false; t = t.replace(/^\uFEFF/, ''); for (var i = 0; i < t.length; i++) { var c = t[i]; if (q) { if (c === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; } else if (c === '"') q = true; else if (c === ',' || c === ';' || c === '\t') { rows[rows.length - 1].push(cell.trim()); cell = ''; } else if (c === '\n') { rows[rows.length - 1].push(cell.trim()); cell = ''; rows.push([]); } else if (c !== '\r') cell += c; } rows[rows.length - 1].push(cell.trim()); return rows.filter(function (r) { return r.some(Boolean); }); }
  function importer(what) {
    var cols = what === 'contacts' ? ['name', 'phone', 'email', 'address'] : ['name', 'price', 'unit', 'description'], items = [], out = h('div', {});
    var file = h('input', { type: 'file', accept: '.csv,text/csv', id: 'csvFile', onchange: function () { var f = file.files[0]; if (!f) return; if (f.size > 1e6) { out.replaceChildren(note('bad', 'This file is larger than 1 MB.')); return; } f.text().then(function (t) { var r = readCsv(t), head = (r.shift() || []).map(function (x) { return x.toLowerCase(); }); if (head.indexOf('name') < 0) { items = []; out.replaceChildren(note('bad', 'The first line must have the column "name".')); return; } items = r.slice(0, 500).map(function (l) { var o = {}; cols.forEach(function (c) { var v = head.indexOf(c) > -1 ? l[head.indexOf(c)] : ''; if (v) o[c] = c === 'price' ? Number(v.replace(/[^\d.]/g, '')) : v; }); return o; }).filter(function (o) { return o.name; }); out.replaceChildren(note('info', I.t('{0} rows are ready.', items.length))); }); } });
    var d = A.sheet(what === 'contacts' ? 'Import contacts' : 'Import a price list', form([h('p', {}, I.t('The first line names the columns: {0}. Up to 500 rows.', cols.join(', '))), h('div', { class: 'field' }, h('label', { for: 'csvFile' }, 'CSV file'), file), out, what === 'contacts' && field('All these people agreed to receive offers', 'optIn', { type: 'checkbox', hint: 'Leave empty if you are not sure.' })], 'Import', function (v) { if (!items.length) throw { status: 1, message: 'Choose a CSV file first.' }; return api('POST', what === 'contacts' ? '/api/crm/contacts/import' : '/api/setup/products/import', what === 'contacts' ? { items: items, optIn: v.optIn } : { items: items }).then(function (r) { d.close(); A.toast(I.t('{0} added, {1} updated.', r.added, r.changed)); again(); }); }));
  }

  // ---------- Bookings ----------
  function times(date, pick) { var box = h('div', { class: 'chips' }); function load() { box.replaceChildren(); if (!date.value) return; get('/api/bookings/slots?date=' + date.value).then(function (r) { box.replaceChildren.apply(box, r.times.length ? r.times.map(function (t) { return h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false', onclick: function (e) { box.querySelectorAll('.chip').forEach(function (x) { x.classList.remove('on'); x.setAttribute('aria-pressed', 'false'); }); e.currentTarget.classList.add('on'); e.currentTarget.setAttribute('aria-pressed', 'true'); pick(t); } }, S.show(t)); }) : [h('p', { class: 'hint' }, 'No free time on this day.')]); pick(''); }); } date.addEventListener('change', load); load(); return box; }
  function when(submit, more, label) { var time = '', df = field('Day', 'date', { type: 'date', value: S.addDays(S.local(new Date(), view.workspace.timezone).date, 1), min: S.local(new Date(), view.workspace.timezone).date }), chips = times(df.querySelector('input'), function (t) { time = t; }); return form([more, df, h('fieldset', { class: 'field' }, h('legend', {}, 'Free times'), chips)], label, function (v) { if (!time) throw { status: 1, message: 'Choose a day and a free time.' }; v.time = time; return submit(v); }); }
  SCREENS.bookings = function () {
    return [heading('Bookings', writer() && has('booking') && btn('New booking', function () { return get('/api/setup').then(function (s) { var list = s.agent.products.filter(function (p) { return p.active && (p.kind === 'service' || s.agent.industry === 'restaurant'); }), rest = s.agent.industry === 'restaurant'; var d = A.sheet('New booking', when(function (v) { var b = A.clean(v, ['partySize']); return api('POST', '/api/bookings', b).then(function (r) { d.close(); A.toast(I.t('Booking {0} saved.', r.booking.reference)); again(); }); }, [h('div', { class: 'grid2' }, field('Customer name', 'name'), field('Phone', 'phone', { type: 'tel' })), rest || !list.length ? field('Service', 'service', { value: rest ? 'Table booking' : 'Appointment' }) : field('Service', 'service', { options: list.map(function (p) { return [p.name, p.name]; }) }), rest && field('People', 'partySize', { type: 'number', min: 1, value: 2 })], 'Save booking')); }); }, 'small', 'plus')), lock('booking'),
      A.later(get('/api/bookings'), function (r) { var now = Date.now() - 72e5, next = r.bookings.filter(function (b) { return Date.parse(b.startsAt) >= now; }).reverse(), past = r.bookings.filter(function (b) { return Date.parse(b.startsAt) < now; }); return r.bookings.length ? [card('Coming up', null, next.length ? rows(next) : h('p', { class: 'hint' }, 'No bookings ahead.')), past.length ? card('Past', null, rows(past)) : null] : A.empty('calendar', 'No bookings yet', 'The agent books free times from the opening hours in AI setup.', btn('Check opening hours', '#/app/ai/rules', 'small')); })];
    function rows(l) { return table(['Time', 'Customer', 'Service', 'Status', 'From', ''], l.map(function (b) { return [A.when(b.startsAt), h('span', {}, own(b.name), h('br'), h('small', {}, own(b.phone))), h('span', {}, own(b.service), b.partySize ? I.t(', {0} people', b.partySize) : ''), state(b.status), b.source, writer() ? h('div', { class: 'row' }, mini('Change', function () { change(b); }), invoiceButton(b, 'bookingId')) : '']; })); }
    function change(b) { var set = function (s) { return function () { return api('PATCH', '/api/bookings/' + b.id, { status: s }).then(function () { d.close(); again(); }); }; }; var d = A.sheet('Change booking', [A.facts([['Reference', own(b.reference)], ['Customer', own(b.name)], ['Time', A.when(b.startsAt)]]), h('div', { class: 'row' }, mini('Done', set('completed'), '', 'check'), mini('Did not come', set('no_show')), mini('Cancel booking', set('cancelled'), 'bad')), h('h3', {}, 'Move to another time'), when(function (v) { return api('PATCH', '/api/bookings/' + b.id, { date: v.date, time: v.time }).then(function () { d.close(); A.toast('Booking moved.'); again(); }); }, null, 'Move booking')]); }
  };
  function invoiceButton(x, key) { return x.invoiceId ? h('a', { class: 'btn small quiet', href: '#/app/invoices/' + x.invoiceId }, icon('receipt'), 'Invoice') : has('invoices') ? mini('Make invoice', function () { var b = {}; b[key] = x.id; return api('POST', '/api/invoices', b).then(function (r) { A.toast(I.t('Invoice {0} made.', r.invoice.number)); A.go('#/app/invoices/' + r.invoice.id); }); }, '', 'receipt') : null; }

  // ---------- Items editor, used by orders and invoices ----------
  function itemsEditor(products, start, currency) {
    var rows = [], box = h('div', { class: 'items' }), sum = h('p', { class: 'items-sum' }), lid = 'l' + Math.random().toString(36).slice(2), list = h('datalist', { id: lid }, products.map(function (p) { return h('option', { value: p.name }); }));
    function total() { sum.textContent = I.t('Items total: {0}', A.money(K.invoice.totals({ items: value() }).subtotal, currency)); }
    function value() { return rows.map(function (r) { return { name: r.n.value.trim(), quantity: Number(r.q.value), unitPrice: Number(r.p.value) }; }).filter(function (x) { return x.name; }); }
    function row(i) { var r = { n: h('input', { list: lid, 'aria-label': 'Item', placeholder: 'Item', value: i ? i.name : '', maxlength: 200 }), q: h('input', { type: 'number', min: 0, step: 'any', 'aria-label': 'Quantity', value: i ? i.quantity : 1 }), p: h('input', { type: 'number', min: 0, step: 'any', 'aria-label': 'Price', placeholder: 'Price', value: i ? i.unitPrice : '' }) }; r.el = h('div', { class: 'item-row' }, r.n, r.q, r.p, h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Remove item', onclick: function () { rows = rows.filter(function (x) { return x !== r; }); r.el.remove(); total(); } }, icon('x'))); r.n.addEventListener('change', function () { var k = products.filter(function (p) { return p.name === r.n.value; })[0]; if (k && k.price !== null && !r.p.value) r.p.value = k.price; total(); }); r.q.addEventListener('input', total); r.p.addEventListener('input', total); rows.push(r); box.append(r.el); }
    (start && start.length ? start : [null]).forEach(row); total();
    return { value: value, check: function () { var v = value(); if (!v.length) throw { status: 1, message: 'Add at least one item.' }; if (v.some(function (x) { return !(x.quantity > 0) || !(x.unitPrice >= 0); })) throw { status: 1, message: 'Check the quantity and price of each item.' }; return v; }, el: h('fieldset', { class: 'field' }, h('legend', {}, 'Items: name, quantity, price'), list, box, h('div', { class: 'row between' }, mini('Add item', function () { row(); }, '', 'plus'), sum)) };
  }

  // ---------- Orders ----------
  SCREENS.orders = function () {
    return [heading('Orders', writer() && has('orders') && [btn('New order', function () { return get('/api/setup').then(function (s) { var e = itemsEditor(s.agent.products.filter(function (p) { return p.active; }), null, s.agent.currency), d = A.sheet('New order', form([h('div', { class: 'grid2' }, field('Customer name', 'name'), field('Phone', 'phone', { type: 'tel' }), field('Email', 'email', { type: 'email' }), field('Payment', 'paymentMethod', { value: 'Cash on delivery' })), field('Delivery address', 'address', { area: true, rows: 2 }), e.el, h('div', { class: 'grid2' }, field('Discount', 'discount', { type: 'number', min: 0, step: 'any' }), field('Delivery charge', 'deliveryCharge', { type: 'number', min: 0, step: 'any' })), field('Notes', 'notes')], 'Save order', function (v) { var b = A.clean(v, ['discount', 'deliveryCharge']); b.items = e.check(); return api('POST', '/api/orders', b).then(function (r) { d.close(); A.toast(I.t('Order {0} saved.', r.order.reference)); again(); }); })); }); }, 'small', 'plus'), mini('Check a phone number', check, '', 'shield')]), lock('orders'),
      A.later(get('/api/orders'), function (r) { return r.orders.length ? table(['Order', 'Customer', 'Items', 'Total', 'Payment', 'Status', ''], r.orders.map(function (o) { var sel = h('select', { 'aria-label': 'Order status', onchange: function () { api('PATCH', '/api/orders/' + o.id, { status: sel.value }).then(function () { A.toast('Order status changed.'); }, function (e) { A.toast(e.message); again(); }); } }, ['pending', 'confirmed', 'shipped', 'delivered', 'cancelled'].map(function (s) { return h('option', { value: s }, WORD[s]); })); sel.value = o.status; return [h('span', {}, h('b', {}, own(o.reference)), h('br'), h('small', {}, A.day(o.createdAt))), h('span', {}, own(o.name), h('br'), h('small', {}, own(o.phone))), own(o.summary), own(A.money(o.total, o.currency)), h('span', {}, state(o.paymentStatus), o.codConfirmedAt && h('small', { class: 'block' }, 'COD confirmed')), writer() ? sel : state(o.status), writer() ? invoiceButton(o, 'orderId') : '']; })) : A.empty('bag', 'No orders yet', 'The agent takes orders for items that are marked as a product in the price list.', btn('Open the price list', '#/app/ai/facts', 'small')); })];
    function check() { var out = h('div', {}); A.sheet('Check a phone number', [h('p', {}, 'Looks only at the past orders of this business.'), lock('fraud_checker'), form([field('Phone', 'phone', { type: 'tel' })], 'Check', function (v) { return get('/api/orders/check?phone=' + encodeURIComponent(v.phone)).then(function (r) { out.replaceChildren(A.facts([['Orders', I.number(r.orders)], ['Delivered', I.number(r.delivered)], ['Cancelled', I.number(r.cancelled)], ['Last order', A.day(r.last)]]), note(r.cancelled > r.delivered || !r.orders ? 'warn' : 'good', r.advice)); }); }), out]); }
  };

  // ---------- Invoices ----------
  function paper(inv, business) { return new DOMParser().parseFromString(K.invoice.html(inv, business), 'text/html').body.firstChild; } // every value is escaped inside html()
  function printPaper(node) { var old = doc.getElementById('printArea'); if (old) old.remove(); doc.body.append(h('div', { id: 'printArea' }, node.cloneNode(true))); win.print(); }
  A.paper = paper; A.printPaper = printPaper;
  SCREENS.invoices = function (sub) {
    if (sub === 'settings') return invoiceSettings();
    if (sub) return invoiceOpen(sub);
    return [heading('Invoices', writer() && has('invoices') && btn('New invoice', function () { invoiceForm(); }, 'small', 'plus')), A.tabs('View', [['list', 'Invoices'], ['settings', 'Invoice settings']], 'list', function (x) { if (x === 'settings') A.go('#/app/invoices/settings'); }), lock('invoices'),
      A.later(get('/api/invoices'), function (r) { var l = r.invoices, due = l.filter(function (i) { return /sent|partially_paid|overdue/.test(i.shownStatus); }), sum = function (x) { return x.reduce(function (s, i) { return s + i.dueAmount; }, 0); }, cur = view.workspace.currency; return l.length ? [A.stats([['Amount due', A.money(sum(due), cur)], ['Overdue', A.money(sum(l.filter(function (i) { return i.shownStatus === 'overdue'; })), cur)], ['Invoices', I.number(l.length)]]), table(['Number', 'Customer', 'For', 'Total', 'Due', 'Due date', 'Status', ''], l.map(function (i) { return [h('b', {}, own(i.number)), own(i.customerName), own(i.orderReference || i.bookingReference || 'By hand'), own(A.money(i.total, i.currency)), own(A.money(i.dueAmount, i.currency)), A.day(i.dueDate), state(i.shownStatus), mini('Open', '#/app/invoices/' + i.id)]; }))] : A.empty('receipt', 'No invoices yet', 'Each new order makes its own invoice. You can also make one by hand.'); })];
  };
  function invoiceForm(old) {
    return get('/api/setup').then(function (s) {
      var i = old || {}, e = itemsEditor(s.agent.products.filter(function (p) { return p.active; }), i.items, s.agent.currency);
      var d = A.sheet(old ? 'Change draft' : 'New invoice', form([h('div', { class: 'grid2' }, field('Customer name', 'customerName', { value: i.customerName || '' }), field('Phone', 'phone', { type: 'tel', value: i.phone || '' }), field('Email', 'email', { type: 'email', value: i.email || '' }), field('Due date', 'dueDate', { type: 'date', value: i.dueDate || '' })), field('Address', 'address', { area: true, rows: 2, value: i.address || '' }), e.el, h('div', { class: 'grid2' }, field('Discount', 'discount', { type: 'number', min: 0, step: 'any', value: i.discount || '' }), field('Delivery charge', 'deliveryCharge', { type: 'number', min: 0, step: 'any', value: i.deliveryCharge || '' }), field('Tax name', 'taxLabel', { value: i.taxLabel || 'VAT', options: [['VAT', 'VAT'], ['GST', 'GST'], ['Tax', 'Tax']] }), field('Tax, percent', 'taxRate', { type: 'number', min: 0, max: 100, step: 'any', value: i.taxRate === undefined ? '' : i.taxRate, hint: old ? null : 'Empty means the rate from Invoice settings.' })), field('Notes', 'notes', { area: true, rows: 2, value: i.notes || '' })], old ? 'Save draft' : 'Make invoice', function (v) {
        var b = A.clean(v, ['discount', 'deliveryCharge', 'taxRate']); b.items = e.check(); if (!b.customerName) A.bad('customerName', 'Enter the customer name.'); if (old) ['discount', 'deliveryCharge'].forEach(function (k) { if (b[k] === undefined) b[k] = 0; });
        return api(old ? 'PATCH' : 'POST', '/api/invoices' + (old ? '/' + old.id : ''), b).then(function (r) { d.close(); A.toast(I.t('Invoice {0} saved.', r.invoice.number)); if (old) again(); else A.go('#/app/invoices/' + r.invoice.id); });
      }));
    });
  }
  function invoiceOpen(id) {
    return [h('a', { class: 'back', href: '#/app/invoices' }, icon('back'), 'All invoices'), A.later(get('/api/invoices/' + id), function (r) {
      var i = r.invoice, p = paper(i, r.business), w = writer(), open = !/cancelled|refunded/.test(i.status), act = function (path, body, text) { return api('POST', '/api/invoices/' + id + path, body).then(function () { A.toast(text); again(); }); };
      function send() { var d = A.sheet('Send invoice', [h('p', {}, 'Choose how the customer gets it.'), h('div', { class: 'choice-list' }, [['email', 'mail', 'By email', i.email || 'No email address saved'], ['chat', 'chat', 'In the open chat', 'Website, WhatsApp, Facebook or Instagram, within 24 hours of the last message'], ['hand', 'download', 'I sent it myself', 'Marks the invoice as sent']].map(function (x) { return h('button', { type: 'button', onclick: function (e) { var b = e.currentTarget; b.disabled = true; act('/send', { by: x[0] }, 'Invoice sent.').then(function () { d.close(); }, function (er) { msg.replaceChildren(note('warn', A.explain(er).message)); b.disabled = false; }); } }, icon(x[1]), h('span', {}, h('b', {}, x[2]), h('small', {}, x[3]))); })), msg]); }
      var msg = h('div', { role: 'alert' });
      function pay(refund) { var d = A.sheet(refund ? 'Save a refund' : 'Save a payment', form([field('Amount', 'amount', { type: 'number', min: 0, step: 'any', value: refund ? i.paidAmount : i.dueAmount }), field('Method', 'method', { options: [['cash', 'Cash'], ['card', 'Card'], ['bank transfer', 'Bank transfer'], ['mobile wallet', 'Mobile wallet'], ['other', 'Other']] }), field('Note', 'note')], 'Save', function (v) { var b = A.clean(v, ['amount']); b.amount = (refund ? -1 : 1) * Math.abs(Number(v.amount) || 0); return act('/payments', b, refund ? 'Refund saved.' : 'Payment saved.').then(function () { d.close(); }); })); }
      return [heading(I.t('Invoice {0}', i.number)), h('div', { class: 'row tools' }, w && open && btn('Send', send, 'small', 'send'), w && open && i.dueAmount > 0 && mini('Save payment', function () { pay(false); }, '', 'card'), h('a', { class: 'btn small quiet', href: '/api/invoices/' + id + '/pdf', download: '' }, icon('download'), 'Download PDF'), mini('Print', function () { printPaper(p); }, '', 'print'), w && i.status === 'draft' && mini('Change', function () { return invoiceForm(i); }, '', 'edit'), w && i.paidAmount > 0 && mini('Refund', function () { pay(true); }), w && open && !i.paidAmount && mini('Cancel invoice', function () { return A.ask('Cancel this invoice?', 'The number stays used. Make a new invoice if you need one.', 'Cancel invoice').then(function (y) { return y && act('/cancel', {}, 'Invoice cancelled.'); }); }, 'bad')),
        p, i.payments.length ? card('Payments', null, table(['Date', 'Amount', 'Method', 'Note'], i.payments.map(function (x) { return [A.when(x.at), own(A.money(x.amount, i.currency)), own(x.method), own(x.note)]; }))) : null, h('p', { class: 'hint' }, i.contactId && h('button', { type: 'button', class: 'link', onclick: function () { person(i.contactId); } }, 'Open the customer'), i.orderReference && I.t(' Order {0}.', i.orderReference), i.bookingReference && I.t(' Booking {0}.', i.bookingReference))];
    })];
  }
  function invoiceSettings() { return [heading('Invoices'), A.tabs('View', [['list', 'Invoices'], ['settings', 'Invoice settings']], 'settings', function (x) { if (x === 'list') A.go('#/app/invoices'); }), A.later(get('/api/invoice-settings'), function (r) { var s = r.settings; return card('Invoice settings', null, !r.emailConnected && note('info', 'No email service is connected, so invoices go out as PDF, print or in an open chat.'), boss() ? form([field('Make an invoice for every new order', 'autoFromOrder', { type: 'checkbox', checked: s.autoFromOrder }), h('div', { class: 'grid2' }, field('Number starts with', 'prefix', { value: s.prefix, maxlength: 6 }), field('Days to pay', 'dueDays', { type: 'number', min: 0, value: s.dueDays }), field('Tax name', 'taxLabel', { value: s.taxLabel, options: [['VAT', 'VAT'], ['GST', 'GST'], ['Tax', 'Tax']] }), field('Tax, percent', 'taxRate', { type: 'number', min: 0, max: 100, step: 'any', value: s.taxRate }), field('Tax number', 'taxId', { value: s.taxId })), field('Business address', 'businessAddress', { area: true, rows: 2, value: s.businessAddress }), field('Text at the bottom', 'footer', { value: s.footer })], 'Save', function (v) { v.taxRate = Number(v.taxRate); v.dueDays = Number(v.dueDays); return api('PUT', '/api/invoice-settings', v).then(function () { A.toast('Invoice settings saved.'); }); }) : note('info', 'Only an owner or admin can change this.')); })]; }

  // ---------- AI setup ----------
  var DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  SCREENS.ai = function (sub) {
    var tab = ['facts', 'questions', 'rules', 'engine', 'test'].indexOf(sub) > -1 ? sub : 'facts', w = boss(), save = function (b, text) { return api('PUT', '/api/setup/agent', b).then(function () { A.toast(text || 'AI setup saved.'); again(); }); };
    return [heading('AI setup'), A.tabs('AI setup', [['facts', 'Services and prices'], ['questions', 'Questions'], ['rules', 'Business rules'], ['engine', 'AI engine'], ['test', 'Test']], tab, function (x) { A.go('#/app/ai/' + x); }), A.later(get('/api/setup'), function (s) {
      var a = s.agent, T = {
        facts: function () {
          function edit(p) { var d = A.sheet(p ? 'Change item' : 'Add item', form([field('Name', 'name', { value: p ? p.name : '' }), field('Type', 'kind', { value: p ? p.kind : a.industry === 'ecommerce' || a.industry === 'restaurant' ? 'product' : 'service', options: [['service', 'Service: customers book it'], ['product', 'Product: customers order it']] }), h('div', { class: 'grid2' }, field(I.t('Price in {0}', a.currency), 'price', { type: 'number', min: 0, step: 'any', value: p && p.price !== null ? p.price : '' }), field('Unit', 'unit', { value: p && p.unit || '', hint: 'For example kg or piece' }), field('Minutes', 'durationMinutes', { type: 'number', min: 5, value: p && p.durationMinutes || '' })), field('Description', 'description', { area: true, rows: 2, value: p && p.description || '' })], 'Save', function (v) { var b = A.clean(v, ['price', 'durationMinutes']); if (!b.name) A.bad('name', 'Enter a name.'); return api(p ? 'PATCH' : 'POST', '/api/setup/products' + (p ? '/' + p.id : ''), b).then(function () { d.close(); again(); }); })); }
          return card('Services, products and prices', 'The agent takes prices only from this list.', writer() && h('div', { class: 'row' }, btn('Add item', function () { edit(); }, 'small', 'plus'), mini('Import CSV', function () { importer('products'); }, '', 'download')), a.products.length ? table(['Name', 'Price', 'Type', 'On', ''], a.products.map(function (p) { return [h('span', {}, own(p.name), p.description && h('small', { class: 'block' }, own(p.description))), p.price === null ? badge('No price', 'warn') : own(K.agent.money(p.price, a.currency) + (p.unit ? ' / ' + p.unit : '')), p.kind === 'product' ? 'Product' : 'Service', A.toggle(I.t('Show {0}', p.name), p.active, function (v) { return api('PATCH', '/api/setup/products/' + p.id, { active: v }); }, !writer()), writer() ? h('div', { class: 'row' }, mini('Change', function () { edit(p); }), mini('Delete', function () { return A.ask('Delete this item?', 'The agent stops offering it at once.', 'Delete').then(function (y) { return y && api('DELETE', '/api/setup/products/' + p.id).then(again); }); }, 'bad')) : '']; })) : A.empty('book', 'The price list is empty', 'Add the first item, or import a CSV file.'));
        },
        questions: function () { return card('Common questions', 'Short questions and exact answers. The agent uses them word for word.', writer() && form([field('Question', 'q', { placeholder: 'Is there parking?' }), field('Answer', 'a', { area: true, rows: 2 })], 'Add question', function (v) { return api('POST', '/api/setup/faqs', v).then(again); }), a.faqs.length ? h('ul', { class: 'faq-list' }, a.faqs.map(function (f) { return h('li', {}, h('div', {}, h('b', {}, own(f.q)), h('p', {}, own(f.a))), writer() && mini('Delete', function () { return api('DELETE', '/api/setup/faqs/' + f.id).then(again); }, 'bad')); })) : A.empty('help', 'No questions yet', 'Add what customers ask most.')); },
        rules: function () {
          var hours = DAYS.map(function (d) { var x = a.hours && a.hours[d], on = h('input', { type: 'checkbox', checked: Boolean(x && x[0]), 'aria-label': S.DAY_NAMES[d] }), from = h('input', { type: 'time', value: x && x[0] || '09:00', 'aria-label': 'Opens' }), to = h('input', { type: 'time', value: x && x[1] || '18:00', 'aria-label': 'Closes' }); return { d: d, on: on, from: from, to: to, el: h('div', { class: 'hour-row' }, h('label', {}, on, S.DAY_NAMES[d]), from, to) }; });
          return form([card('Agent', null, h('div', { class: 'grid2' }, field('Agent name', 'agentName', { value: a.agentName }), field('Tone', 'tone', { value: a.tone, options: [['friendly', 'Friendly'], ['short', 'Short'], ['warm', 'Warm']] })), field('First message', 'greeting', { area: true, rows: 2, value: a.greeting || '', hint: 'Warm human greeting from the team, for example: Assalamu alaikum, welcome. How can we help?' }), field('About the business', 'about', { area: true, rows: 3, value: a.about || '' })),
            card('Business', null, h('div', { class: 'grid2' }, field('Business type', 'industry', { value: a.industry || 'other', options: Object.keys(K.industries).map(function (k) { return [k, K.industries[k].label]; }).concat([['other', 'Other']]) }), field('Currency', 'currency', { value: a.currency, maxlength: 3, hint: 'For example USD, GBP or BDT' }), field('Phone', 'phone', { value: a.phone || '' }), field('Time zone', 'timezone', { value: a.timezone, translate: 'no', options: A.zones(a.timezone).map(function (z) { return [z, z.replace(/_/g, ' ')]; }) })), field('Address', 'address', { value: a.address || '' }), field('Payment', 'payment', { area: true, rows: 2, value: a.payment || '' }), field('Delivery', 'delivery', { area: true, rows: 2, value: a.delivery || '' }), h('div', { class: 'grid2' }, field('Delivery charge', 'deliveryFee', { type: 'number', min: 0, step: 'any', value: a.deliveryFee || 0 }), field('Free delivery over', 'freeDeliveryOver', { type: 'number', min: 0, step: 'any', value: a.freeDeliveryOver === null ? '' : a.freeDeliveryOver }))),
            card('Opening hours and bookings', null, h('div', { class: 'hours' }, hours.map(function (x) { return x.el; })), h('div', { class: 'grid2' }, field('Minutes per booking', 'slotMinutes', { type: 'number', min: 5, max: 480, value: a.slotMinutes }), field('Bookings at the same time', 'slotCapacity', { type: 'number', min: 1, max: 500, value: a.slotCapacity }))),
            card('Limits', null, field('No medical advice. Health questions go to a person.', 'healthRules', { type: 'checkbox', checked: a.healthRules, hint: 'Always on for a clinic.' }), field('A person is called for', 'handoverRule', { value: a.handoverRule, options: [['complaints', 'Complaints, refunds and unsure answers'], ['complaints_price', 'The same, and price discussions']] }), field('Extra rules for the AI', 'extraRules', { area: true, rows: 3, value: a.extraRules || '' }))], 'Save AI setup', function (v) {
            ['deliveryFee', 'slotMinutes', 'slotCapacity'].forEach(function (k) { v[k] = Number(v[k]); }); v.freeDeliveryOver = v.freeDeliveryOver === '' ? null : Number(v.freeDeliveryOver); v.currency = v.currency.trim().toUpperCase(); v.hours = {}; hours.forEach(function (x) { v.hours[x.d] = x.on.checked ? [x.from.value, x.to.value] : null; }); if (v.industry === 'clinic') v.healthRules = true; return save(v); }, 'cards');
        },
        engine: function () { var ai = s.ai, pct = ai.limitUsd ? ai.spentUsd / ai.limitUsd * 100 : 100; return [
          card('Who writes the answers', null, note(ai.connected ? 'good' : 'warn', ai.connected ? ((ai.provider === 'gemini' ? 'Gemini' : 'Cloudflare Workers AI') + ' is connected through Climeam. Replies wait 5-10 seconds and talk like the team, in the customer language (Bangla, Banglish or English).') : 'No AI provider is connected. The built-in agent answers with fixed rules from your facts. It books, takes orders and saves leads.'), h('div', { class: 'switch-list' }, h('div', {}, h('span', {}, 'The agent answers customers'), A.toggle('The agent answers customers', s.workspace.autoReply, function (v) { return api('PUT', '/api/setup/agent', { autoReply: v }).then(function () { A.toast(v ? 'The agent answers.' : 'The agent is off. The team answers all chats.'); }); }, !w)))),
          card('Usage this month', null, A.meter(pct, 'AI spending'), A.facts([['Spent', I.money(Math.round(ai.spentUsd * 1e4) / 1e4, 'USD')], ['Limit', I.money(ai.limitUsd, 'USD')], ['AI calls', I.number(ai.calls)], ['Input tokens', I.number(ai.inputTokens)], ['Output tokens', I.number(ai.outputTokens)]]), h('p', { class: 'hint' }, 'At the limit the AI provider is not called. The built-in agent keeps answering.'), w && form([h('div', { class: 'grid2' }, field('Model', 'model', { value: ai.model, options: ai.models.map(function (m) { return [m.key, m.name]; }) }), field('Monthly limit in USD', 'monthlyLimitUsd', { type: 'number', min: 0, step: 'any', value: ai.limitUsd }))], 'Save', function (v) { v.monthlyLimitUsd = Number(v.monthlyLimitUsd); return save(v); })),
          w && card('Your own AI key', 'Optional. It is encrypted on the server and never shown again.', ai.ownKeyHint ? h('div', {}, A.facts([['Saved key', own(ai.ownKeyHint)]]), mini('Remove the key', function () { return A.ask('Remove the key?', 'The key is deleted from the server.', 'Remove').then(function (y) { return y && api('DELETE', '/api/setup/ai-key').then(again); }); }, 'bad', 'trash')) : form([field('AI API key', 'key', { type: 'password', autocomplete: 'off', hint: 'A small test call checks the key.' })], 'Test and save', function (v) { return api('PUT', '/api/setup/ai-key', v).then(function () { A.toast('The key works and is saved.'); again(); }); }))]; },
        test: function () { return tester(a); }
      };
      return tab === 'rules' && !w ? note('info', 'Only an owner or admin can change the rules.') : T[tab]();
    })];
  };
  function tester(a) {
    var st = {}, past = [], log = h('div', { class: 'chat-log', role: 'log', 'aria-live': 'polite', 'aria-label': 'Test chat', tabindex: 0 }), input = h('input', { type: 'text', maxlength: 1000, 'aria-label': 'Write as a customer', placeholder: 'Write as a customer', autocomplete: 'off' });
    function put(side, text, small) { log.append(h('div', { class: 'bubble ' + side }, h('span', { translate: 'no' }, text), small && h('small', {}, small))); log.scrollTop = log.scrollHeight; }
    function say(t) { t = t.trim(); if (!t || input.disabled) return; put('me', t); input.value = ''; input.disabled = true; api('POST', '/api/ai/test-reply', { message: t, state: st, history: past.slice(-20) }).then(function (r) { r = r.reply; st = r.state || {}; past.push({ from: 'customer', text: t }, { from: 'us', text: r.text }); put('ai', r.text, (r.by === 'ai' ? 'Team reply' : r.by === 'flow' ? 'Chat flow' : 'Built-in agent') + (r.delayMs ? ' - waited ' + Math.round(r.delayMs / 100) / 10 + 's' : '')); if (r.warning) put('sys', r.warning); }, function (e) { put('sys', A.explain(e).message); }).then(function () { input.disabled = false; input.focus(); }); }
    put('ai', a.greeting || 'Hello. How can we help you today?');
    return card('Test the agent', 'Nothing is saved or counted here. Bookings in this test are not real.', h('div', { class: 'chat-window' }, log, K.industries[a.industry] && h('div', { class: 'quick' }, K.industries[a.industry].asks.map(function (q) { return h('button', { type: 'button', translate: 'no', onclick: function () { say(q); } }, q); })), h('form', { class: 'composer', onsubmit: function (e) { e.preventDefault(); say(input.value); } }, input, h('button', { type: 'submit', class: 'icon-btn send', 'aria-label': 'Send' }, icon('send')))));
  }

  // ---------- Channels ----------
  var HELP = { whatsapp: ['Phone number ID', 'Meta app, WhatsApp, API setup'], facebook: ['Page ID', 'Facebook page, About'], instagram: ['Instagram account ID', 'Meta Business settings, Instagram accounts'] };
  SCREENS.channels = function () { return [heading('Channels'), A.later(Promise.all([get('/api/channels'), get('/api/setup'), get('/api/ecommerce').catch(function () { return { systems: [], connections: [] }; })]), function (r) {
    var c = r[0], s = r[1], ec = r[2], w = s.widget, site = c.channels.filter(function (x) { return x.type === 'website'; })[0], url = s.appUrl.replace(/\/$/, ''), code = '<script src="' + url + '/widget.js" data-key="' + w.key + '" async></script>';
    function put(b, t) { return api('PUT', '/api/setup/widget', b).then(function () { A.toast(t || 'Website chat saved.'); again(); }); }
    var connected = c.channels.filter(function (x) { return x.status === 'connected'; }).length;
    return [h('section', { class: 'dash-hero ' + (connected ? 'good' : 'warn') }, h('div', { class: 'hero-copy' }, h('span', { class: 'live-dot' }, h('i'), connected ? connected + ' connected' : 'Not connected yet'), h('h2', {}, 'Connect in 3 easy steps'), h('p', {}, '1. Tap Connect with Meta. 2. Login and select your own account. 3. Tap Allow. Done, AI starts replying.'), h('div', { class: 'hero-tags' }, badge('No API key copy-paste', 'good'), badge('Official Meta login', 'info'), badge('You can disconnect anytime'))), h('div', { class: 'hero-side' }, h('span', { class: 'hero-orb' }, icon('plug')), mini('Test AI first', '#/app/ai'))),
      card('Website chat', 'Works on any website with one line of code.', site.allowed ? h('div', {}, h('div', { class: 'switch-list' }, h('div', {}, h('span', {}, 'Website chat is on'), A.toggle('Website chat is on', w.enabled, function (v) { return api('PUT', '/api/setup/widget', { enabled: v }); }, !boss()))),
        h('p', {}, 'Share this chat page as a link: ', h('a', { href: '#/c/' + w.key, target: '_blank', rel: 'noopener' }, 'open the chat page')), h('h3', {}, '1. Paste this line before the end of the page'), A.copyBox(code, 'Code for the website'),
        h('h3', {}, '2. Name the websites that may use it'), boss() ? form([field('Website addresses', 'allowedOrigins', { area: true, rows: 3, value: (w.allowedOrigins||[]).join('\n'), placeholder: 'https://www.example.com\nhttps://example.com\nhttp://localhost:3004', hint: 'One exact address per line, including www if your site uses it. Add http://localhost:3004 only for local testing. Other websites are refused.' }), h('div', { class: 'grid2' }, field('Chat title', 'title', { value: w.title || 'Chat with us', maxlength: 60 }), field('Brand colour', 'colour', { type: 'color', value: w.colour || '#2860F5' }))], 'Save', function (v) { v.allowedOrigins = v.allowedOrigins.split(/[\s,]+/).filter(Boolean); return put(v); }) : note('info', 'Only an owner or admin can change this.')) : lock('website_chat')),
      card('Selected Facebook Page', 'Facebook and Instagram connect together from this Page.', (function () {
        var sp = c.selectedPage, pend = c.pendingPages || [], chosen = pend.length ? (pend.filter(function (x) { return x.instagram; })[0] || pend[0]).id : '';
        var out = [];
        if (pend.length) out.push(h('p', {}, h('b', {}, 'Choose your Page'), ' Meta gave more than one Page. Pick the Page linked to your Instagram.'),
          h('div', { class: 'channel-list' }, pend.map(function (pg) { return h('label', { class: 'channel' }, h('input', { type: 'radio', name: 'meta-page', value: pg.id, checked: pg.id === chosen, onchange: function () { chosen = pg.id; } }), h('div', {}, h('b', {}, own(pg.name)), h('small', {}, pg.instagram ? ['Instagram: ', own(pg.instagram.username || pg.instagram.id)] : 'No Instagram linked to this Page'))); })),
          boss() && mini('Use this Page', function () { return api('POST', '/api/channels/meta/select-page', { pageId: chosen }).then(function (r) { A.toast(r.message); again(); }); }));
        out.push(sp ? h('div', {}, h('p', {}, h('b', {}, own(sp.name)), ' (Page ID ' + sp.id + ')'), h('p', {}, sp.instagram ? ['Instagram connected: ', own(sp.instagram.username || sp.instagram.id)] : 'Instagram not connected yet. Tap Sync Instagram, or Change Page and select the Page + Instagram in Meta.')) : h('p', {}, 'No Page selected yet. Connect Facebook or Instagram below.'));
        if (boss()) out.push(h('div', { class: 'row' }, sp && mini('Sync Instagram', function () { return api('POST', '/api/channels/meta/sync-instagram', {}).then(function (r) { A.toast(r.message); again(); }); }), mini(sp ? 'Change Page' : 'Connect Page + Instagram', function () { return api('POST', '/api/channels/meta/start', { channel: 'instagram' }).then(function (r) { location.href = r.authUrl; }); })));
        return out;
      })()),
      card('WhatsApp, Facebook and Instagram', 'These use the official Meta API and the Meta account of the business.', !c.server.oauthReady && note('warn', 'Meta app is ready. Server secret setup is pending, so Connect opens Meta login but token saving will wait until Climeam finishes server setup.'), h('div', { class: 'channel-list' }, c.channels.filter(function (x) { return ['whatsapp','facebook','instagram'].indexOf(x.type) > -1; }).map(function (x) { return h('div', { class: 'channel' }, icon(CHANNEL_ICON[x.name]), h('div', {}, h('b', {}, x.name), h('small', {}, x.account ? own(x.account) : x.allowed ? 'Included in the plan' : 'Not in the current plan'), x.error && h('small', { class: 'late' }, own(x.error)), x.tokenWarning && h('small', { class: 'late' }, own(x.tokenWarning)), x.tokenExpiresAt && !x.tokenWarning && h('small', {}, 'Meta token refresh by ' + String(x.tokenExpiresAt).slice(0, 10) + ' (60-day token, Reconnect refreshes)')), state(x.status), !x.allowed ? mini('See plans', '#/app/billing') : !boss() ? null : x.status === 'connected' ? h('span', { class: 'row' }, x.type !== 'whatsapp' && mini('Reconnect', function () { return api('POST', '/api/channels/meta/start', { channel: x.type }).then(function (r) { location.href = r.authUrl; }); }), mini('Disconnect', function () { return A.ask(I.t('Disconnect {0}?', x.name), 'The access token is deleted. New messages stop arriving.', 'Disconnect').then(function (y) { return y && api('DELETE', '/api/channels/' + x.type).then(again); }); }, 'bad')) : mini('Connect with Meta', function () { return api('POST', '/api/channels/meta/start', { channel: x.type }).then(function (r) { location.href = r.authUrl; }); })); })), h('p', { class: 'hint' }, 'Connect opens Meta login. Select your own account and click Allow. Meta charges some WhatsApp messages from the separate WhatsApp wallet.')),
      card('Telegram, TikTok and X', 'Same inbox, same AI. Telegram works now with your own bot. TikTok and X need Climeam app approval first.', h('div', { class: 'channel-list' }, c.channels.filter(function (x) { return ['telegram','tiktok','x'].indexOf(x.type) > -1; }).map(function (x) {
        return h('div', { class: 'channel' }, icon(CHANNEL_ICON[x.name]), h('div', {}, h('b', {}, x.name), h('small', {}, x.account ? own(x.account) : x.allowed ? 'Included in the plan' : 'Not in the current plan'), x.note && h('small', {}, x.note), x.error && h('small', { class: 'late' }, own(x.error))), state(x.status),
          !x.allowed ? mini('See plans', '#/app/billing') : !boss() ? null : x.status === 'connected' ? mini('Disconnect', function () { return A.ask(I.t('Disconnect {0}?', x.name), 'The token is deleted. New messages stop arriving.', 'Disconnect').then(function (y) { return y && api('DELETE', '/api/channels/' + x.type).then(again); }); }, 'bad')
          : x.type === 'telegram' ? mini('Connect bot', function () { telegramSheet(); })
          : mini('Connect ' + x.name, function () { return api('POST', '/api/channels/' + x.type + '/start', {}).then(function (r) { location.href = r.authUrl; }, function (e) { A.toast(A.explain(e).message); }); }));
      }))),
      card('Online store', 'Shopify, WooCommerce or other ecommerce site. Products/prices sync to AI, orders come to Orders.', h('div', { class: 'channel-list' }, (ec.systems || []).map(function (sys) {
        var conn = (ec.connections || []).filter(function (x) { return x.system === sys.key; })[0];
        return h('div', { class: 'channel' }, icon('store'), h('div', {}, h('b', {}, sys.name), h('small', {}, conn ? own(conn.storeUrl) : 'Not connected yet')), state(conn ? conn.status : 'not_connected'),
          mini(conn ? 'Manage' : 'Connect', '#/app/ecommerce'));
      })))];
    function telegramSheet() { var d = A.sheet('Connect Telegram', [h('ol', { class: 'plain-steps' },
      h('li', {}, 'Open Telegram, search @BotFather, tap Start.'),
      h('li', {}, 'Send /newbot, give your business name and a username ending in bot.'),
      h('li', {}, 'BotFather gives a token. Paste it here. Done, customers message your bot and AI replies in this inbox.')),
      form([field('Bot token from BotFather', 'token', { type: 'password', autocomplete: 'off', placeholder: '123456789:AA...', hint: 'Encrypted on the server, never shown again.' })], 'Connect Telegram', function (v) {
        return api('POST', '/api/channels/telegram/connect', v).then(function (r) { d.close(); A.toast(r.message); again(); }); })]); }
    function connect(x) { var q = HELP[x.type], d = A.sheet(I.t('Connect {0}', x.name), [h('ol', { class: 'plain-steps' }, h('li', {}, 'Open the Meta developer page of the business and add the product.'), h('li', {}, I.t('Copy the {0}. Find it here: {1}.', q[0], q[1])), h('li', {}, 'Make a permanent access token for a system user.'), h('li', {}, 'In Meta, set this webhook address:')), A.copyBox(c.server.webhookUrl, 'Webhook address'), form([field(q[0], 'externalId', { inputmode: 'numeric' }), field('Access token', 'token', { type: 'password', autocomplete: 'off', hint: 'Encrypted on the server, never shown again.' })], 'Test and connect', function (v) { return api('PUT', '/api/channels/' + x.type, v).then(function () { d.close(); A.toast(I.t('{0} is connected.', x.name)); again(); }); })]); }
  })]; };


  // ---------- Ecommerce store connect ----------
  SCREENS.ecommerce = function () { return [heading('Online store'), lock('ecommerce_sync', 'Online store sync is part of Pro. Climeam can also open it for one workspace.'), A.later(get('/api/ecommerce'), function (r) {
    var live = r.connections;
    function edit(s, c) {
      var d = A.sheet('Connect ' + s.name, [h('p', { class: 'hint' }, s.help),
        form([field('Store address', 'storeUrl', { value: (c && c.storeUrl) || '', placeholder: s.key === 'shopify' ? 'yourstore.myshopify.com' : 'https://yourstore.com', inputmode: 'url' })]
          .concat(s.secrets.map(function (x) { return field(x[1], x[0], { type: 'password', autocomplete: 'off', placeholder: c && c.keyHint ? 'Saved. Type only to replace it.' : '', hint: 'Encrypted on the server, never shown again.' }); })),
        'Save and test', function (v) {
          var secrets = {}; s.secrets.forEach(function (x) { if (v[x[0]]) secrets[x[0]] = v[x[0]]; });
          return api('PUT', '/api/ecommerce/' + s.key, { storeUrl: v.storeUrl, secrets: secrets })
            .then(function (x) { return api('POST', '/api/ecommerce/' + x.id + '/test'); })
            .then(function (x) { d.close(); A.toast(x.message); again(); });
        })]);
    }
    return [card('Connect your store in 5 minutes', 'Products and prices sync to AI setup, orders come into Orders. New orders also arrive live by webhook.', h('div', { class: 'erp-grid' },
        r.systems.map(function (s) { var c = live.filter(function (x) { return x.system === s.key; })[0];
          return h('button', { type: 'button', disabled: !r.allowed || !boss(), onclick: function () { edit(s, c); } }, icon('bag'), h('b', {}, s.name), h('small', {}, c ? c.status + ' - ' + c.storeUrl : 'Tap to connect')); }))),
      live.map(function (c) { var sys = r.systems.filter(function (s) { return s.key === c.system; })[0];
        return card(null, null, h('div', { class: 'erp-head' }, h('h2', { class: 'card-title' }, c.label), state(c.status)),
          A.facts([['Store', c.storeUrl], ['Key', own(c.keyHint)], ['Last sync', A.when(c.lastSyncAt)], ['Last webhook', A.when(c.lastWebhookAt)],
            ['Synced', c.counts ? (c.counts.productsAdded + c.counts.productsUpdated) + ' products, ' + (c.counts.ordersAdded + c.counts.ordersUpdated) + ' orders' : 'Not yet']]),
          c.lastError && note('bad', own(c.lastError)),
          h('h3', {}, 'Live order webhook'), h('p', { class: 'hint' }, 'In your store, add a webhook for order created + product updated, JSON format, this address. Use the same webhook secret you saved here.'),
          A.copyBox(c.webhookUrl, 'Webhook address'),
          boss() && h('div', { class: 'row' },
            mini('Test connection', function () { return api('POST', '/api/ecommerce/' + c.id + '/test').then(function (x) { A.toast(x.message); again(); }); }, '', 'check'),
            mini('Sync products and orders', function () { return api('POST', '/api/ecommerce/' + c.id + '/sync').then(function (x) { A.toast(x.message); again(); }); }, '', 'refresh'),
            mini('Change', function () { edit(sys, c); }, '', 'edit'),
            mini('Disconnect', function () { return A.ask('Disconnect and delete the key?', 'The saved key is deleted. Synced products and orders stay.', 'Disconnect').then(function (y) { return y && api('POST', '/api/ecommerce/' + c.id + '/disconnect').then(again); }); }, 'bad'))); })];
  })]; };

  // ---------- ERP and CRM ----------
  var DIR = [['to_erp', 'Climeam sends to the system'], ['from_erp', 'The system sends to Climeam'], ['two_way', 'Both ways']], OBJ = { contacts: 'Contacts', leads: 'Leads', orders: 'Orders', bookings: 'Bookings', invoices: 'Invoices', products: 'Products', payments: 'Payments' };
  SCREENS.erp = function () { return [heading('ERP and CRM link'), lock('erp_sync', 'ERP and CRM sync is part of Pro. Climeam can also open it for one workspace.'), A.later(get('/api/erp'), function (r) {
    var live = r.connections.filter(function (c) { return c.status !== 'disconnected'; });
    return [live.map(function (c) { var sys = r.systems.filter(function (s) { return s.key === c.system; })[0], out = h('div', { role: 'status' }); return card(null, null, h('div', { class: 'erp-head' }, h('h2', { class: 'card-title' }, c.label), state(c.status)), A.facts([['Direction', DIR.filter(function (d) { return d[0] === c.direction; })[0][1]], ['Records', c.objects.map(function (o) { return OBJ[o]; }).join(', ')], ['Last sync', A.when(c.lastSyncAt)], ['Key', own(c.keyHint)]]), c.lastError && note('bad', own(c.lastError)), out, boss() && h('div', { class: 'row' }, mini('Test connection', function () { return api('POST', '/api/erp/' + c.id + '/test').then(function (x) { again(); A.toast(x.ok ? 'The connection works.' : x.message); }); }, '', 'check'), mini(c.lastError ? 'Try the sync again' : 'Sync now', function () { return api('POST', '/api/erp/' + c.id + '/sync').then(function (x) { again(); A.toast(x.ok ? 'Sync finished.' : x.message || 'Some records did not sync. Open the log.'); }); }, '', 'refresh'), mini('Change', function () { edit(sys, c); }, '', 'edit'), mini('Log', function () { logs(c); }), mini('Disconnect', function () { return A.ask('Disconnect and delete the key?', 'The saved key is deleted. Synced records stay in both systems.', 'Disconnect').then(function (y) { return y && api('POST', '/api/erp/' + c.id + '/disconnect').then(again); }); }, 'bad'))); }),
      card(live.length ? 'Add another system' : 'Choose a system', 'Each business adds its own system and its own key.', h('div', { class: 'erp-grid' }, r.systems.filter(function (s) { return !live.some(function (c) { return c.system === s.key; }); }).map(function (s) { return h('button', { type: 'button', disabled: !r.allowed || !boss(), onclick: function () { edit(s); } }, icon(s.key === 'custom' ? 'code' : 'link'), h('b', {}, s.name), h('small', {}, s.objects.map(function (o) { return OBJ[o]; }).join(', '))); }), h('button', { type: 'button', onclick: function () { importer('contacts'); } }, icon('download'), h('b', {}, 'CSV import'), h('small', {}, 'Contacts from a file')))), h('p', { class: 'hint' }, 'The adapters are tested against stand-in servers. The first real connection of each system needs a check with a real account.')];
    function edit(s, c) {
      c = c || { direction: 'to_erp', objects: s.objects.slice(0, 1), settings: {}, fieldMap: {} }; var maps = h('div', {}), inputs = {}, boxes = s.objects.map(function (o) { var i = h('input', { type: 'checkbox', checked: c.objects.indexOf(o) > -1, onchange: draw }); return { o: o, i: i, el: h('label', { class: 'pick' }, i, OBJ[o]) }; });
      function picked() { return boxes.filter(function (b) { return b.i.checked; }).map(function (b) { return b.o; }); }
      function draw() { maps.replaceChildren.apply(maps, picked().map(function (o) { return h('details', {}, h('summary', {}, I.t('Match fields: {0}', OBJ[o])), h('div', { class: 'map' }, r.fields[o].map(function (f) { var k = o + '.' + f, i = inputs[k] = inputs[k] || h('input', { value: ((c.fieldMap[o] || {})[f] !== undefined ? c.fieldMap[o][f] : (s.mapping[o] || {})[f]) || '', placeholder: s.key === 'custom' ? f : 'Not sent', 'aria-label': f, maxlength: 80, translate: 'no' }); return h('div', {}, h('span', { translate: 'no' }, f), icon('arrow'), i); }))); })); } draw();
      var d = A.sheet(s.name, form([s.needsUrl && field('Web address', 'baseUrl', { value: c.baseUrl || '', placeholder: s.needsUrl, inputmode: 'url' }), s.settings.map(function (x) { return field(x[1], x[0], { value: c.settings[x[0]] || '' }); }), s.secrets.map(function (x) { return field(x[1], x[0], { type: 'password', autocomplete: 'off', placeholder: c.keyHint ? 'Saved. Type only to replace it.' : '', hint: 'Encrypted on the server, never shown again.' }); }), field('Direction', 'direction', { value: c.direction, options: s.receives.length ? DIR : DIR.slice(0, 1) }), h('fieldset', { class: 'field' }, h('legend', {}, 'Records to sync'), h('div', { class: 'picks' }, boxes.map(function (b) { return b.el; }))), s.receives.length && h('p', { class: 'hint' }, I.t('From this system Climeam can receive: {0}.', s.receives.map(function (o) { return OBJ[o]; }).join(', '))), maps], 'Save and test', function (v) {
        var b = { direction: v.direction, objects: picked(), secrets: {}, settings: {}, fieldMap: {} }; if (s.needsUrl) b.baseUrl = v.baseUrl.trim(); s.secrets.forEach(function (x) { if (v[x[0]]) b.secrets[x[0]] = v[x[0]]; }); s.settings.forEach(function (x) { b.settings[x[0]] = v[x[0]].trim(); }); b.objects.forEach(function (o) { b.fieldMap[o] = {}; r.fields[o].forEach(function (f) { b.fieldMap[o][f] = inputs[o + '.' + f].value.trim(); }); });
        return api('PUT', '/api/erp/' + s.key, b).then(function (x) { return api('POST', '/api/erp/' + x.id + '/test'); }).then(function (x) { d.close(); A.toast(x.message); again(); });
      }));
    }
    function logs(c) { A.sheet(I.t('Sync log: {0}', c.label), A.later(get('/api/erp/' + c.id + '/log'), function (x) { return x.log.length ? h('ul', { class: 'log-list' }, x.log.map(function (l) { return h('li', {}, badge(l.ok ? 'OK' : 'Error', l.ok ? 'good' : 'bad'), h('div', {}, h('b', {}, l.object ? OBJ[l.object] : 'Test'), h('p', {}, own(l.message)), h('small', {}, A.when(l.at)))); })) : A.empty('clock', 'No entries yet', 'Each test and sync writes a line here.'); })); }
  })]; };

  // ---------- Message tools ----------
  SCREENS.tools = function (sub) {
    var tab = ['quick', 'templates', 'flows', 'automations', 'campaigns'].indexOf(sub) > -1 ? sub : 'quick', w = writer();
    function del(path, id) { return w ? mini('Delete', function () { return api('DELETE', path + '/' + id).then(again); }, 'bad') : null; }
    function block(path, titleText, sub2, service, fields, toBody, draw, none) { return [lock(service), card(titleText, sub2, has(service) && w && form(fields, 'Save', function (v) { return api('POST', path, toBody ? toBody(v) : v).then(again); }), A.later(get(path), function (r) { return r.items.length ? h('ul', { class: 'faq-list' }, r.items.map(draw)) : h('p', { class: 'hint' }, none); }))]; }
    var T = {
      quick: function () { return block('/api/quick-replies', 'Quick replies', 'Ready texts for the team in the inbox.', 'quick_replies', [field('Title', 'title', { maxlength: 80 }), field('Text', 'body', { area: true, rows: 2 })], null, function (q) { return h('li', {}, h('div', {}, h('b', {}, own(q.title)), h('p', {}, own(q.body))), del('/api/quick-replies', q.id)); }, 'No quick replies yet.'); },
      templates: function () { return block('/api/templates', 'Message templates', 'WhatsApp needs a template that Meta has approved for messages after 24 hours. Send the text to Meta for approval in the Meta account.', 'templates', [h('div', { class: 'grid2' }, field('Name', 'name', { maxlength: 80 }), field('Channel', 'channel', { options: [['whatsapp', 'WhatsApp'], ['email', 'Email']] })), field('Text', 'body', { area: true, rows: 3 })], null, function (q) { return h('li', {}, h('div', {}, h('b', {}, own(q.name)), ' ', badge(q.status === 'approved' ? 'Approved' : 'Draft'), h('p', {}, own(q.body))), del('/api/templates', q.id)); }, 'No templates yet.'); },
      flows: function () { return block('/api/flows', 'Chatbot flows', 'When a customer uses one of the words, the agent sends this exact answer.', 'chatbot_flows', [field('Name', 'name', { maxlength: 80 }), field('Words', 'keywords', { hint: 'Separate with a comma.' }), field('Answer', 'reply', { area: true, rows: 2 })], function (v) { v.keywords = tags(v.keywords); return v; }, function (f) { return h('li', {}, h('div', {}, h('b', {}, own(f.name)), h('p', {}, own(f.definition.keywords.join(', '))), h('p', {}, own(f.definition.reply))), h('div', { class: 'row' }, A.toggle(I.t('Use {0}', f.name), f.enabled, function (v) { return api('PATCH', '/api/flows/' + f.id, { enabled: v }); }, !w), del('/api/flows', f.id))); }, 'No flows yet.'); },
      automations: function () { return [lock('basic_automations'), card('Automations', 'They run every few minutes on the server.', A.later(get('/api/automations'), function (r) { return [h('div', { class: 'switch-list' }, r.items.map(function (x) { return h('div', {}, h('span', {}, x.name, x.type === 'booking_reminder' && !r.emailConnected && h('small', { class: 'block' }, 'Waits for an email service.')), A.toggle(x.name, x.enabled, function (v) { return api('PUT', '/api/automations', { type: x.type, enabled: v }); }, !w || !has('basic_automations'))); }))]; }))]; },
      campaigns: function () { return [lock('campaigns'), A.later(get('/api/campaigns'), function (r) { var sum = function (k) { return r.audience.reduce(function (s, a) { return s + a[k]; }, 0); }, of = function (st) { return st === 'all' ? sum('allowed') : (r.audience.filter(function (a) { return a.stage === st; })[0] || { allowed: 0 }).allowed; };
        return [A.stats([['Agreed to offers', I.number(sum('allowed'))], ['Said STOP', I.number(sum('optedOut'))], ['All contacts', I.number(sum('total'))]]), card('Campaigns', 'Only people who agreed get a campaign. Anyone who wrote STOP is always left out.', has('campaigns') && w && form([h('div', { class: 'grid2' }, field('Name', 'name', { maxlength: 80 }), field('Who', 'stage', { options: [['all', 'Everyone who agreed']].concat(STAGES) })), field('Text', 'body', { area: true, rows: 3 })], 'Save draft', function (v) { return api('POST', '/api/campaigns', v).then(again); }), r.items.length ? h('ul', { class: 'faq-list' }, r.items.map(function (c) { var msg = h('div', { role: 'alert' }); return h('li', {}, h('div', {}, h('b', {}, own(c.name)), ' ', badge('Draft'), h('p', {}, own(c.body)), h('small', {}, I.t('Allowed people now: {0}', of(c.stage))), msg), w && h('div', { class: 'row' }, mini('Send', function () { return api('POST', '/api/campaigns/' + c.id + '/send').catch(function (e) { msg.replaceChildren(note('warn', A.explain(e).message)); }); }, '', 'send'), del('/api/campaigns', c.id))); })) : h('p', { class: 'hint' }, 'No campaigns yet.'))]; })]; }
    };
    return [heading('Message tools'), A.tabs('Message tools', [['quick', 'Quick replies'], ['templates', 'Templates'], ['flows', 'Chatbot flows'], ['automations', 'Automations'], ['campaigns', 'Campaigns']], tab, function (x) { A.go('#/app/tools/' + x); }), h('div', { class: 'stack' }, T[tab]())];
  };

  // ---------- Reports ----------
  SCREENS.reports = function () { return [heading('Reports'), A.later(get('/api/reports'), function (r) {
    var t = r.totals, max = Math.max.apply(null, r.days.map(function (d) { return d.received; }).concat(1)), all = r.stages.reduce(function (s, x) { return s + x.n; }, 0) || 1;
    return [h('p', { class: 'hint' }, 'Last 30 days'), A.stats([['New leads', I.number(t.leads)], ['Bookings', I.number(t.bookings)], ['Orders', I.number(t.orders)], ['Order value', A.money(t.orderValue, view.workspace.currency)], ['Chats given to a person', I.number(t.toPeople)], ['Repeat customers', I.number(t.repeatCustomers)]]),
      card('Customer messages, last 14 days', null, h('div', { class: 'bars', role: 'img', 'aria-label': r.days.map(function (d) { return A.day(d.day) + ': ' + d.received; }).join(', ') }, r.days.map(function (d) { return h('div', { title: A.day(d.day) + ': ' + d.received }, h('small', {}, d.received ? String(d.received) : ''), h('i', { style: 'height:' + Math.round(d.received / max * 100) + '%' }), h('small', {}, d.day.slice(8))); }))),
      h('div', { class: 'grid2' }, card('Chats by channel', null, r.channels.length ? table(['Channel', 'Chats', 'AI replies'], r.channels.map(function (c) { return [c.channel, I.number(c.chats), I.number(c.aiReplies)]; })) : h('p', { class: 'hint' }, 'No chats yet.')), card('Contacts by stage', null, h('div', { class: 'share' }, STAGES.map(function (s) { var n = (r.stages.filter(function (x) { return x.stage === s[0]; })[0] || { n: 0 }).n; return h('div', {}, h('span', {}, s[1]), h('div', { class: 'share-bar' }, h('i', { style: 'width:' + n / all * 100 + '%' })), h('b', {}, I.number(n))); }))))];
  })]; };

  // ---------- Billing ----------
  SCREENS.billing = function (sub) {
    if (!boss()) return [heading('Billing and credits'), note('info', 'Only an owner or admin can open Billing.')];
    var payId = (/^pay-([\w-]+)$/.exec(sub || '') || [])[1]; if (payId) return [A.later(get('/api/billing'), function (b) { return h('div', { class: 'stack' }, A.payScreen(payId, b, api)); })];
    var tab = ['plans', 'invoices', 'profile'].indexOf(sub) > -1 ? sub : 'credits';
    return [heading('Billing and credits'), A.tabs('Billing', [['credits', 'Credits'], ['plans', 'Plan'], ['invoices', 'Invoices'], ['profile', 'Billing profile']], tab, function (x) { A.go('#/app/billing' + (x === 'credits' ? '' : '/' + x)); }), A.later(get('/api/billing'), function (b) {
      var c = b.credits, open = b.invoices.filter(function (i) { return i.status === 'open'; }), sub_ = b.subscription;
      function ordered(r) { A.go('#/app/billing/pay-' + r.invoice.id); }
      function due() { return open.length ? note('warn', h('b', {}, I.t('Open invoices: {0}', open.length)), h('p', {}, 'The plan or credits start when the payment is confirmed.'), btn('Pay now', open.length === 1 ? '#/app/billing/pay-' + open[0].id : '#/app/billing/invoices', 'small')) : null; }
      var T = {
        credits: function () { return [creditNote(c), due(), h('div', { class: 'grid2' }, card('Conversations', null, h('p', { class: 'big' }, h('b', {}, I.number(c.remaining)), ' ', I.t('of {0} left', I.number(c.limit))), A.meter(c.percentUsed, 'Conversations used'), A.facts([['Used', I.number(c.used)], ['Credits end on', A.day(c.creditEndDate)], ['Average per day', I.number(c.dailyAverage)], ['Likely to finish', c.estimatedFinishDate && c.remaining ? A.day(c.estimatedFinishDate) : '-']]), h('p', { class: 'hint' }, 'You get a warning at 80% and at 100%.')),
          card('WhatsApp wallet', 'Separate from conversations.', h('p', { class: 'big' }, h('b', {}, A.usd(c.walletUsd))), h('p', {}, 'It pays the message fees of Meta. To top it up, write to Climeam support.'), c.walletUsd < 10 && has('whatsapp') && note('warn', 'The wallet is below $10.'), b.wallet.length ? h('ul', { class: 'mini-list' }, b.wallet.slice(0, 5).map(function (x) { return h('li', {}, h('span', {}, own(x.reference || x.type)), h('b', {}, A.usd(x.amount)), h('small', {}, A.day(x.at))); })) : null, mini('Ask for a top-up', '#/app/support'))),
          card(I.t('Extra pack: {0} conversations for {1}', c.pack.conversations, I.money(c.pack.priceUsd, 'USD')), 'The credits start when the payment is confirmed. They last until the end of the current period.', form([field('Packs', 'packs', { type: 'number', min: 1, max: 20, value: 1 })], 'Order pack', function (v) { return api('POST', '/api/billing/pack', { packs: Number(v.packs) }).then(ordered); }, 'inline'), h('div', { class: 'switch-list' }, h('div', {}, h('span', {}, 'Auto top-up', h('small', { class: 'block' }, I.t('Adds a pack when the credits end. At most {0} packs per period.', b.profile.topUpMaxPacks))), A.toggle('Auto top-up', b.profile.autoTopUp, function (v) { return profile({ autoTopUp: v }).then(function () { A.toast(v ? 'Auto top-up is on.' : 'Auto top-up is off.'); }); })))),
          card('How the count works', null, h('p', {}, '1 conversation is the same customer, on the same channel, within 24 hours, with up to 10 AI replies. The next 10 replies count as another conversation.'), h('p', {}, 'Replies by the team are free.'))]; },
        plans: function () { var pick; try { pick = win.sessionStorage.getItem('climeam.plan'); } catch (e) { pick = null; } return [due(), note('info', h('b', {}, I.t('Current plan: {0}', b.plan.name)), ' ', state(b.workspace.status), h('p', {}, sub_.cancelAtPeriodEnd ? I.t('Cancelled. The service works until {0}.', A.day(sub_.periodEnd)) : b.workspace.status === 'trial' ? I.t('The free trial ends on {0}. Nothing is charged automatically.', A.day(sub_.periodEnd)) : I.t('Next billing date: {0}', A.day(c.nextBillingDate)))), h('div', { class: 'plans' }, ['starter', 'growth', 'pro'].map(function (k) { var p = P.PLANS[k], now = b.plan.key === k && b.workspace.status !== 'trial'; return h('article', { class: 'plan' + (pick === k ? ' mid' : '') }, h('h3', {}, p.name), h('p', { class: 'price' }, h('b', {}, I.money(p.priceUsdMonthly, 'USD')), ' ', h('span', {}, 'per month')), h('p', { class: 'plan-count' }, I.t('{0} conversations every month', I.number(p.conversationsPerMonth))), h('p', {}, I.t('{0} team seats', p.teamSeats)), now ? badge('Current plan', 'good') : btn('Choose ' + p.name, function () { return api('POST', '/api/billing/plan', { planKey: k }).then(function (r) { try { win.sessionStorage.removeItem('climeam.plan'); } catch (e) { /* private window */ } ordered(r); }); }, pick === k ? '' : 'quiet')); })), h('p', { class: 'hint' }, 'The plan changes when the invoice is paid.'), h('p', {}, h('a', { href: '#/pricing' }, 'Compare all plans')), sub_.cancelAtPeriodEnd ? btn('Continue the plan', function () { return api('POST', '/api/billing/resume').then(again); }) : /active|past_due|trial/.test(b.workspace.status) ? mini('Cancel plan', function () { return A.ask('Cancel the plan?', 'The service works until the end of the paid period. The data stays available for 30 days after that.', 'Cancel plan').then(function (y) { return y && api('POST', '/api/billing/cancel').then(again); }); }, 'bad') : null]; },
        invoices: function () { return [card('Invoices from Climeam', null, b.invoices.length ? table(['Number', 'For', 'Amount', 'Due date', 'Status', ''], b.invoices.map(function (i) { var full = function () { return { invoice: Object.assign({}, i, { status: { open: 'sent', void: 'cancelled' }[i.status] || i.status, customerName: b.profile.companyName, email: b.profile.sendTo, address: b.profile.address, deliveryCharge: 0, paidAmount: i.status === 'paid' ? i.total : 0, notes: i.note }), business: { name: 'Climeam Billing' } }; }; return [h('b', {}, own(i.number)), own((i.items[0] || {}).name), A.usd(i.total), A.day(i.dueDate), i.status === 'open' ? badge('Open', 'warn') : state(i.status), h('div', { class: 'row' }, i.status === 'open' && btn('Pay', '#/app/billing/pay-' + i.id, 'small'), btn('PDF', function () { var tok=''; try{tok=win.localStorage.getItem('climeam.session')||'';}catch(e){} return fetch('/api/billing/invoices/' + i.id + '/pdf', { credentials:'include', headers: tok ? { Authorization:'Bearer '+tok } : {} }).then(function(r){ if(!r.ok) throw new Error('PDF failed'); return r.blob(); }).then(function(b){ var a=document.createElement('a'); a.href=URL.createObjectURL(b); a.download=i.number+'.html'; a.click(); setTimeout(function(){URL.revokeObjectURL(a.href);},1000); }); }, 'small quiet'))]; })) : A.empty('receipt', 'No invoices yet', 'The first one comes when you choose a plan.')), card('Billing emails', null, !b.emailConnected && note('info', 'No email service is connected yet. The emails wait in the queue.'), b.emails.length ? table(['Date', 'Email', 'To', 'Status'], b.emails.map(function (e) { return [A.when(e.at), K.billing.TITLES[e.kind] || own(e.subject), own(e.to), { sent: 'Sent', queued: 'Waiting', failed: 'Failed' }[e.status] || e.status]; })) : h('p', { class: 'hint' }, 'None yet.'))]; },
        profile: function () { var p = b.profile; return [card('Billing profile', 'Used on every invoice from Climeam.', form([h('div', { class: 'grid2' }, field('Company name', 'companyName', { value: p.companyName || '' }), field('Billing email', 'billingEmail', { type: 'email', value: p.billingEmail || '' }), field('Tax number', 'taxId', { value: p.taxId || '' }), field('Largest number of auto top-up packs', 'topUpMaxPacks', { type: 'number', min: 1, max: 20, value: p.topUpMaxPacks })), field('Address', 'address', { area: true, rows: 2, value: p.address || '' })], 'Save', function (v) { v.topUpMaxPacks = Number(v.topUpMaxPacks); if (!v.billingEmail) delete v.billingEmail; return api('PUT', '/api/billing/profile', v).then(function () { A.toast('Billing profile saved.'); again(); }); })), card('Status', null, A.facts([['Plan', b.plan.name], ['Next billing date', A.day(c.nextBillingDate)], ['Payment method', b.methods.length ? b.methods.map(function (m) { return { card: I.t('Card'), paypal: 'PayPal', payoneer: 'Payoneer' }[m]; }).join(', ') : 'Not connected'], ['Automatic invoices', p.autoBilling ? 'On' : 'Off, set by Climeam'], ['Coupon', p.coupon ? p.coupon.code + ', ' + p.coupon.percentOff + '%' : 'None']]))]; }
      };
      function profile(x) { var p = b.profile, o = { companyName: p.companyName || '', address: p.address || '', taxId: p.taxId || '', topUpMaxPacks: p.topUpMaxPacks }; if (p.billingEmail) o.billingEmail = p.billingEmail; return api('PUT', '/api/billing/profile', Object.assign(o, x)); }
      return T[tab]();
    })];
  };
  SCREENS.planned = function () { return [heading('Planned services'), card(null, null, h('p', { class: 'card-sub' }, 'These services are not built yet and do not run. A request helps the Climeam team to choose the order.'), h('ul', { class: 'faq-list' }, [['Lead finder', 'New business leads from an outside data source.'], ['Own API keys', 'Keys for own programs. The custom link in "ERP and CRM link" already sends and receives records.'], ['Email inbox', 'Email channel in the same inbox.'], ['Media gallery', 'Photos and files for quick replies.'], ['Affiliate programme', 'Rewards for bringing new customers.']].map(function (x) { return h('li', {}, h('div', {}, h('b', {}, x[0]), ' ', badge('Planned'), h('p', {}, x[1])), mini('Ask for it', function () { return api('POST', '/api/support', { subject: 'Request: ' + x[0], body: 'Please tell us when this service is ready.' }).then(function () { A.toast('Your request is saved under Support.'); }); })); })))]; };
  SCREENS.team = function () { return A.team(); };
  SCREENS.support = function () { return [heading('Support'), card('Ask Climeam', 'Questions, wallet top-ups and requests for extra services.', form([field('Subject', 'subject', { maxlength: 150 }), field('Message', 'body', { area: true, rows: 4 })], 'Send', function (v) { return api('POST', '/api/support', v).then(function () { A.toast('Sent. The Climeam team answers by email or phone.'); again(); }); })), card('My questions', null, A.later(get('/api/support'), function (r) { return r.items.length ? h('ul', { class: 'faq-list' }, r.items.map(function (t) { return h('li', {}, h('div', {}, h('b', {}, own(t.subject)), h('p', {}, own(t.body)), h('small', {}, A.when(t.createdAt))), badge(t.status === 'open' ? 'Open' : 'Answered', t.status === 'open' ? 'info' : 'good')); })) : h('p', { class: 'hint' }, 'No questions yet.'); }))]; };
  SCREENS.settings = function (sub) { return A.settings(sub); };
})(window);

;
/* assets/js/customize.js */
/* Customize, for Climeam staff: change the website and the client dashboards without a programmer.
   Changes stay a draft in this tab until "Publish". The server checks the person and every value again. */
(function (win) {
  var A = win.App, h = A.h, own = A.own, icon = A.icon, btn = A.btn, mini = A.mini, card = A.card, field = A.field, form = A.form, note = A.note, I = win.I18N, C = win.Climeam.customize, doc = document, root = doc.documentElement;
  // The draft: { scope, ws, name, version, saved, value, everybody, history, api, back, live, mode }
  A.editing = null;
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function copy(x) { return JSON.parse(JSON.stringify(x)); }
  function dirty() { return A.editing && !same(A.editing.value, A.editing.saved); }
  function now() { var e = A.editing; return C.merge(e.scope, e.everybody, e.value); } // what people will see
  win.addEventListener('beforeunload', function (e) { if (dirty()) e.preventDefault(); });

  function load(scope, ws, name, env) {
    var e = A.editing; if (e && e.scope === scope && e.ws === ws && dirty()) return Promise.resolve(e); // a draft is never thrown away without asking
    return env.api('GET', '/api/admin/customize?scope=' + scope + (ws ? '&workspaceId=' + ws : '')).then(function (r) { return (A.editing = { scope: scope, ws: ws, name: name, version: r.version, saved: r.value, value: copy(r.value), everybody: r.everybody || {}, history: r.history, api: env.api, back: env.back, live: false, mode: 'text' }); });
  }
  function set(part, value) { A.editing.value[part] = value; bar(); }
  function publish() {
    var e = A.editing, body = { scope: e.scope, version: e.version, value: e.value }; if (e.ws) body.workspaceId = e.ws;
    return e.api('PUT', '/api/admin/customize', body).then(function (r) { e.version = r.version; e.saved = copy(e.value); if (e.scope === 'site') A.site = C.merge('site', e.value); A.toast(e.scope === 'site' ? 'Published. Visitors see it now.' : e.ws ? 'Published for this client.' : 'Published for all clients.'); bar(); if (!e.live) { A.editing = null; A.render(true); } });
  }
  function discard() { return A.ask('Throw this draft away?', 'All changes since the last publish are lost.', 'Throw away').then(function (y) { if (!y) return; A.editing.value = copy(A.editing.saved); if (A.editing.live) { A.render(true); bar(); } else { A.editing = null; A.render(true); } }); }

  // ---------- The bar with Preview and Publish ----------
  function buttons() { var e = A.editing, d = dirty(); return [d && mini('Throw away', discard, 'bad only-icon', 'trash'), !e.live && mini('Preview', function () { start('look'); }, '', 'eye'), h('span', { class: 'publish' }, d ? btn('Publish', publish, 'small', 'check') : null)]; }
  var dock;
  function bar() {
    var state = dirty() ? 'Not published yet' : 'Everything is published'; // drawn again only when it changes, so a button never disappears under the finger
    if (dock && dock.isConnected && dock.dataset.state !== state) { dock.dataset.state = state; dock.replaceChildren(h('b', {}, state), h('div', { class: 'row' }, buttons())); dock.classList.toggle('on', dirty()); }
    var e = A.editing, el = doc.getElementById('editBar'); if (!e || !e.live) { if (el) el.remove(); delete root.dataset.editing; return; }
    root.dataset.editing = e.mode; if (!el) { el = h('div', { id: 'editBar', role: 'region', 'aria-label': 'Customize' }); doc.body.prepend(el); }
    var pages = e.scope === 'site' ? [['#/', 'Home'], ['#/product', 'Product'], ['#/industries', 'Industries'], ['#/industries/clinic', 'Industries: one business'], ['#/pricing', 'Pricing'], ['#/workspace', 'Workspace'], ['#/contact', 'Contact us'], ['#/demo', 'Try Demo'], ['#/policies', 'Trust and policies']].concat(['privacy', 'terms', 'refund', 'data', 'ai-disclosure', 'handover', 'medical', 'whatsapp-opt-in'].map(function (k) { return ['#/policies/' + k, I.t('Policy: {0}', k)]; })) : C.CLIENT_MENU.map(function (x) { return ['#/app/' + x[0], x[1]]; });
    var pick = h('select', { 'aria-label': 'Page', onchange: function () { A.go(pick.value); } }, pages.map(function (p) { return h('option', { value: p[0] }, p[1]); })); pick.value = pages.some(function (p) { return p[0] === win.location.hash; }) ? win.location.hash : pages[0][0];
    el.replaceChildren(h('div', { class: 'row' }, mini('Back', stop, '', 'back'), pick), A.tabs('What a click does', [['text', 'Change texts'], ['look', 'Use the page']], e.mode, function (m) { e.mode = m; bar(); }), h('div', { class: 'row' }, mini('List of texts', listTexts, 'only-icon', 'menu'), buttons()));
  }
  // The client dashboard is shown with the workspace of the person who edits. No client data is opened.
  function start(mode, page) { var e = A.editing; if (e.scope === 'client' && !A.me.workspaceId) return A.toast('Your staff account has no workspace to show the dashboard with.'); e.live = true; e.mode = mode; A.go(page || (e.scope === 'client' ? '#/app/home' : '#/')); bar(); if (mode === 'text') A.toast('Click any text to change it.'); }
  function stop() { var e = A.editing; e.live = false; bar(); A.go(e.back); }
  win.addEventListener('hashchange', function () { if (!A.editing || !A.editing.live) return; if (/^#\/(company|account)/.test(win.location.hash)) { A.editing.live = false; } setTimeout(bar, 0); });

  // ---------- Click a text to change it ----------
  var SKIP = 'script,style,code,svg,textarea,[translate=no],.code-box,.notranslate,option';
  function inPage(el) { return el && el.closest('#top,#main,#bottom'); }
  function textsIn(el) { var w = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT), out = [], n; while ((n = w.nextNode())) if (n.nodeValue.trim() && !n.parentElement.closest(SKIP)) out.push(n); return out; }
  function hit(e) {
    var el = e.target, range = doc.caretPositionFromPoint ? doc.caretPositionFromPoint(e.clientX, e.clientY) : null, n = range ? range.offsetNode : null;
    if (!n && doc.caretRangeFromPoint) { range = doc.caretRangeFromPoint(e.clientX, e.clientY); n = range && range.startContainer; }
    if (el.placeholder) return I.source(el, 'placeholder');
    if (n && n.nodeType === 3 && el.contains(n) && n.nodeValue.trim()) return n.parentElement.closest(SKIP) ? null : I.source(n);
    if (el.closest(SKIP) && !el.closest('svg')) return null;
    var box = el.closest('a,button,label,summary') || el, list = textsIn(box); return list.length && list.length < 4 ? I.source(list[0]) : '';
  }
  doc.addEventListener('click', function (e) {
    var x = A.editing; if (!x || !x.live || x.mode !== 'text' || !inPage(e.target)) return; e.preventDefault(); e.stopPropagation();
    var s = hit(e); if (s === '') return; if (s === null) return A.toast('This comes from saved data. It is not a text of the page.'); change(s);
  }, true);
  ['mousedown', 'submit', 'keydown'].forEach(function (t) { doc.addEventListener(t, function (e) { var x = A.editing; if (x && x.live && x.mode === 'text' && inPage(e.target) && (t === 'submit' || (t === 'mousedown' && e.target.closest('select,input')))) { e.preventDefault(); e.stopPropagation(); } }, true); });
  function change(source) {
    var e = A.editing, texts = Object.assign({}, e.value.texts), from = (e.everybody.texts || {})[source] || source;
    if (!C.editable(source)) return A.toast(C.LOCKED.indexOf(source) > -1 ? 'This text is fixed. It tells people the truth about AI.' : 'This number comes from the plan or from saved data. It is not a text.');
    function put(v) { if (!v || v === from) delete texts[source]; else texts[source] = v; if (Object.keys(texts).length) set('texts', texts); else { delete e.value.texts; bar(); } d.close(); A.render(true); }
    var d = A.sheet('Change text', [h('div', {}, h('b', {}, 'Text now'), h('p', { class: 'hint' }, own(texts[source] || from))), form([field('New text', 'text', { area: true, rows: 4, maxlength: 1200, value: texts[source] || from, hint: C.holes(source) ? 'Keep the {0} {1} marks. They stand for numbers and names.' : 'It changes everywhere on these pages where the same words stand.' })], 'Change', function (v) { var t = v.text.replace(/\s+/g, ' ').trim(); if (!t) A.bad('text', 'A text cannot be empty. Hide the section instead.'); if (C.holes(t) !== C.holes(source)) A.bad('text', 'Keep the {0} {1} marks. They stand for numbers and names.'); put(t); }), texts[source] && mini('Use the text from before', function () { put(''); }, '', 'refresh')]);
    var i = d.querySelector('textarea'); i.focus(); i.select();
  }
  function listTexts() {
    var seen = {}, all = []; ['top', 'main', 'bottom'].forEach(function (id) { textsIn(doc.getElementById(id)).forEach(function (n) { var s = I.source(n); if (!seen[s] && C.editable(s)) { seen[s] = 1; all.push(s); } }); });
    var out = h('ul', { class: 'text-list' }), box = h('input', { type: 'search', placeholder: 'Search a text', 'aria-label': 'Search a text', oninput: draw }), t = now().texts, d;
    function draw() { var q = box.value.trim().toLowerCase(); out.replaceChildren.apply(out, all.filter(function (s) { return (s + (t[s] || '')).toLowerCase().indexOf(q) > -1; }).map(function (s) { return h('li', {}, h('button', { type: 'button', translate: 'no', onclick: function () { d.close(); change(s); } }, t[s] || s, t[s] && h('small', {}, s))); })); }
    draw(); d = A.sheet('Texts on this page', [h('div', { class: 'searchbar' }, icon('search'), box), out]);
  }

  // ---------- Parts of the Customize screen ----------
  // One line for each entry: move up, move down, new name, show or hide.
  function rows(all, part, names) {
    var ul = h('ul', { class: 'arrange' });
    function draw(focus) {
      var v = now()[part], list = C.arrange(all, v), order = list.map(function (x) { return x[0]; });
      function move(i, by) { var o = order.slice(); o.splice(i + by, 0, o.splice(i, 1)[0]); set(part, { hidden: v.hidden, order: o }); draw(order[i] + by); }
      ul.replaceChildren.apply(ul, list.map(function (x, i) {
        var on = v.hidden.indexOf(x[0]) < 0, label = now().texts[x[1]] || x[1];
        return h('li', { class: on ? '' : 'off' }, h('div', { class: 'move' }, h('button', { type: 'button', class: 'icon-btn up', disabled: !i, 'data-key': x[0] + -1, 'aria-label': I.t('Move {0} up', x[1]), onclick: function () { move(i, -1); } }, icon('down')), h('button', { type: 'button', class: 'icon-btn', disabled: i === list.length - 1, 'data-key': x[0] + 1, 'aria-label': I.t('Move {0} down', x[1]), onclick: function () { move(i, 1); } }, icon('down'))),
          names ? h('input', { value: label, maxlength: 40, 'aria-label': I.t('Name of {0}', x[1]), onchange: function (e) { rename(x[1], e.target.value.trim()); draw(); } }) : h('span', {}, x[1]),
          x[2] ? h('small', {}, 'Always there') : A.toggle(I.t('Show {0}', x[1]), on, function (y) { var w = now()[part]; set(part, { hidden: y ? w.hidden.filter(function (k) { return k !== x[0]; }) : w.hidden.concat(x[0]), order: w.order }); draw(); }));
      }));
      if (focus) { var b = ul.querySelector('[data-key="' + focus + '"]'); if (b && !b.disabled) b.focus(); else if (b) b.closest('.move').querySelector('button:not(:disabled)').focus(); }
    }
    draw(); return ul;
  }
  function rename(source, text) { var t = Object.assign({}, A.editing.value.texts), from = (A.editing.everybody.texts || {})[source] || source; if (!text || text === from) delete t[source]; else t[source] = text; if (Object.keys(t).length) set('texts', t); else { delete A.editing.value.texts; bar(); } }
  // A part of one client follows the setting for all clients until staff turn on "Own setting".
  function part(key, title, sub, draw) {
    var e = A.editing, box = h('div', { class: 'part-body' }), mine = e.value[key] !== undefined;
    function fill() { box.replaceChildren.apply(box, !e.ws || e.value[key] !== undefined ? [].concat(draw()).flat(2).filter(Boolean) : [h('p', { class: 'hint' }, 'This client uses the setting for all clients.')]); }
    fill(); return card(title, sub, e.ws && h('div', { class: 'switch-list' }, h('div', {}, h('span', {}, 'Own setting for this client'), A.toggle(I.t('Own setting: {0}', title), mine, function (y) { if (y) set(key, copy(now()[key])); else { delete e.value[key]; bar(); } fill(); }))), box);
  }
  // Fields write to the draft while typing, so there is one Publish button for everything.
  function live(key, items) {
    var box = h('div', { class: 'form' }, items);
    box.addEventListener('input', save); box.addEventListener('change', save);
    function save(e) {
      if (!e.target.name) return; var v = copy(now()[key]); box.querySelectorAll('[name]').forEach(function (i) { v[i.name] = i.type === 'checkbox' ? i.checked : i.value.trim(); }); if (key === 'social') Object.keys(v).forEach(function (k) { if (!v[k]) delete v[k]; });
      set(key, v); box.querySelectorAll('.field-error').forEach(function (x) { x.textContent = ''; }); box.querySelectorAll('[aria-invalid]').forEach(function (x) { x.removeAttribute('aria-invalid'); });
      if (e.type !== 'change') return; try { var o = {}; o[key] = v; C.check(A.editing.scope, o); } catch (er) { var name = er.where.replace(/^notice(.)/, function (_, c) { return c.toLowerCase(); }), i = box.querySelector('[name="' + name + '"]'); if (i) { i.setAttribute('aria-invalid', 'true'); box.querySelector('#' + i.id + 'e').textContent = er.message; } }
    }
    return box;
  }
  function textsPart() {
    var e = A.editing, t = e.value.texts || {}, list = Object.keys(t);
    return card('Texts', e.scope === 'site' ? 'Open the website and click any text to change it. Headings, buttons, menus and policies all work this way.' : 'Open your own dashboard and click any text to change it.', h('div', { class: 'row' }, btn(e.scope === 'site' ? 'Change texts on the website' : 'Change texts in the dashboard', function () { start('text'); }, '', 'edit')),
      list.length ? h('details', { class: 'changed' }, h('summary', {}, I.t('Changed texts: {0}', list.length)), h('ul', { class: 'faq-list' }, list.map(function (s) { return h('li', {}, h('div', {}, h('b', {}, own(t[s])), h('p', { class: 'hint' }, own(s))), mini('Undo', function () { rename(s, ''); A.render(true); })); }))) : h('p', { class: 'hint' }, 'No text is changed yet.'),
      h('details', { class: 'changed' }, h('summary', {}, 'Change a text by typing it'), form([field('Text on the page', 'source', { area: true, rows: 2, hint: 'Copy it exactly in English. Use this for pages that you cannot click, such as "Sign in".' }), field('New text', 'target', { area: true, rows: 2 })], 'Add', function (v) { var s = v.source.replace(/\s+/g, ' ').trim(); if (!C.editable(s)) A.bad('source', 'This text is fixed or empty.'); if (!v.target.trim()) A.bad('target', 'Write the new text.'); if (C.holes(s) !== C.holes(v.target)) A.bad('target', 'Keep the {0} {1} marks. They stand for numbers and names.'); rename(s, v.target.replace(/\s+/g, ' ').trim()); A.render(true); })));
  }
  function noticePart() { return part('notice', 'Notice', A.editing.scope === 'site' ? 'One line above the website, for example for a holiday or an offer.' : 'One line at the top of Home, for example for planned work.', function () { var n = now().notice; return live('notice', [field('Show the notice', 'on', { type: 'checkbox', checked: n.on }), field('Text', 'text', { value: n.text, maxlength: 240 }), h('div', { class: 'grid2' }, field('Name of the link', 'linkText', { value: n.linkText, maxlength: 40 }), field('Address of the link', 'link', { value: n.link, placeholder: 'https://', hint: 'Or a page of this site, such as #/pricing' })), field('Colour', 'tone', { value: n.tone, options: [['info', 'Blue, news'], ['good', 'Green, good news'], ['warn', 'Amber, please note']] })]); }); }
  function coloursPart() {
    return part('colours', 'Colours', A.editing.scope === 'site' ? 'Text always stays readable, with any colour.' : 'People who chose another palette in their own Settings keep it.', function () {
      var T = win.ClimeamTheme, grid = h('div', { class: 'palette-grid', role: 'group', 'aria-label': 'Colour palette' }), pick = h('input', { type: 'color', id: 'ownColour' }), off = h('span', {});
      function draw() { var c = now().colours; pick.value = c.primary || T.tokensFor(c.palette, false).primary; off.replaceChildren(c.primary ? mini('Use the palette colour', function () { set('colours', { palette: c.palette, primary: '' }); draw(); }) : '');
        grid.replaceChildren.apply(grid, C.PALETTES.map(function (id) { var on = c.palette === id, t = T.tokensFor(id, false, on ? c.primary : ''), st = function (x) { return 'background:' + x; }; return h('button', { type: 'button', class: 'palette-choice', 'aria-pressed': String(on), onclick: function () { set('colours', { palette: id, primary: '' }); draw(); grid.querySelector('[aria-pressed=true]').focus(); } }, h('span', { class: 'swatch', style: st(t['surface-2']), 'aria-hidden': 'true' }, h('i', { style: st(t.strong) }), h('i', { style: st(t.primary) }), h('i', { style: st(t.accent) })), h('b', {}, T.PALETTES[id].name)); })); }
      pick.addEventListener('change', function () { set('colours', { palette: now().colours.palette, primary: pick.value }); draw(); }); draw();
      return [grid, h('div', { class: 'row own-colour' }, h('label', { for: 'ownColour' }, 'Own main colour'), pick, off)];
    });
  }
  function lookPart() { return card('First screen', 'The style at the top of the home page.', A.tabs('First screen', C.LOOKS, now().look, function (x) { set('look', x); A.render(true); })); }
  function logoPart() {
    var e = A.editing, box = h('div', { class: 'logo-pick' }), msg = h('p', { class: 'field-error', role: 'alert' });
    function draw() { var l = e.value.logo; box.replaceChildren(l ? h('img', { src: l, alt: 'Logo of the client' }) : h('p', { class: 'hint' }, 'No logo yet.')); if (l) box.append(mini('Remove', function () { delete e.value.logo; bar(); draw(); }, 'bad', 'trash')); }
    draw(); var file = h('input', { type: 'file', id: 'logoFile', accept: 'image/png,image/jpeg,image/webp', onchange: function () {
      var f = file.files[0]; msg.textContent = ''; if (!f) return; if (f.size > 8e6) { msg.textContent = 'This file is too large. Use a picture under 8 MB.'; return; }
      win.createImageBitmap(f).then(function (b) { // made small in the browser, so every page stays fast
        var s = Math.min(1, 320 / b.width, 160 / b.height), c = h('canvas', { width: Math.max(1, Math.round(b.width * s)), height: Math.max(1, Math.round(b.height * s)) }); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); var url = c.toDataURL('image/webp', .9); C.check('client', { logo: url }); set('logo', url); draw();
      }).catch(function (er) { msg.textContent = er.where ? er.message : 'This file is not a picture that the browser can read.'; }); file.value = '';
    } });
    return card('Logo of the client', 'It stands at the top of the dashboard, beside the business name.', box, h('div', { class: 'field' }, h('label', { for: 'logoFile' }, 'Choose a picture'), file, msg));
  }
  function detailsPart(w) {
    var e = A.editing, zones = []; try { zones = Intl.supportedValuesOf('timeZone'); } catch (x) { /* older browser */ } if (zones.indexOf(w.timezone) < 0) zones.unshift(w.timezone);
    return card('Business details', 'These are saved at once.', form([h('div', { class: 'grid2' }, field('Business name', 'businessName', { value: w.businessName, maxlength: 100 }), field('Business type', 'industry', { value: w.industry || 'other', options: Object.keys(win.Climeam.industries).map(function (k) { return [k, win.Climeam.industries[k].label]; }).concat([['other', 'Other']]) }), field('Currency', 'currency', { value: w.currency, maxlength: 3 }), field('Time zone', 'timezone', { value: w.timezone, options: zones.map(function (z) { return [z, z]; }) }))], 'Save details', function (v) { v.currency = v.currency.trim().toUpperCase(); return e.api('PATCH', '/api/admin/workspaces/' + e.ws + '/details', v).then(function () { A.toast('Saved.'); if (!dirty()) A.editing = null; A.render(true); }); }));
  }
  function historyPart() {
    var e = A.editing; function back(id) { return A.ask('Bring this version back?', 'It is published at once. The version of today stays in this list.', 'Bring back', false).then(function (y) { if (!y) return; var b = { scope: e.scope, version: id }; if (e.ws) b.workspaceId = e.ws; return e.api('POST', '/api/admin/customize/restore', b).then(function () { if (e.scope === 'site') return A.loadSite(); }).then(function () { A.editing = null; A.toast('This version is back.'); A.render(true); }); }); }
    return card('Earlier versions', 'The last 30 are kept.', h('ul', { class: 'mini-list' }, e.history.map(function (x, i) { return h('li', {}, h('span', {}, A.when(x.at), ' ', own(x.by)), i ? mini('Bring back', function () { return back(x.id); }) : A.badge('In use', 'good')); }), h('li', {}, h('span', {}, e.ws ? 'Without own settings' : 'The original design'), e.history.length ? mini('Bring back', function () { return back('0'); }) : A.badge('In use', 'good'))));
  }

  // ---------- The screen in the Company Dashboard ----------
  // env: { api, base, customers }
  A.customizeScreen = function (sub, env) {
    var bits = /^client-(.+)$/.exec(sub || ''), ws = bits ? bits[1] : null, scope = ws || sub === 'client' ? 'client' : 'site', who = ws && env.customers.filter(function (c) { return c.workspace.id === ws; })[0]; if (ws && !who) return [note('bad', 'This customer was not found.')];
    env.back = env.base + '/customize' + (scope === 'site' ? '' : '/' + (ws ? 'client-' + ws : 'client'));
    if (A.editing && dirty() && (A.editing.scope !== scope || A.editing.ws !== ws)) return [h('h1', {}, 'Customize'), note('warn', h('b', {}, 'Another draft is still open'), h('p', {}, 'Publish it or throw it away first.'), h('div', { class: 'row' }, btn('Open that draft', A.editing.back, 'small'), mini('Throw away', discard, 'bad')))];
    var pick = h('select', { id: 'who', onchange: function () { A.go(env.base + '/customize/client' + (pick.value ? '-' + pick.value : '')); } }, h('option', { value: '' }, 'All clients'), env.customers.map(function (c) { return h('option', { value: c.workspace.id, translate: 'no' }, c.workspace.businessName); })); pick.value = ws || '';
    return [h('div', { class: 'screen-head' }, h('div', {}, h('h1', {}, 'Customize'), h('p', { class: 'screen-sub' }, 'Nothing changes for others until you press Publish.'))),
      A.tabs('Customize', [['site', 'Website'], ['client', 'Client dashboard']], scope, function (x) { A.go(env.base + '/customize' + (x === 'site' ? '' : '/client')); }),
      scope === 'client' && h('div', { class: 'field who' }, h('label', { for: 'who' }, 'Change it for'), pick),
      A.later(load(scope, ws, who && who.workspace.businessName, env), function () {
        dock = h('div', { class: 'publish-dock', role: 'region', 'aria-label': 'Publish' }); setTimeout(bar, 0); var v = now();
        return h('div', { class: 'stack customize' }, scope === 'site' ? [textsPart(), card('Home page sections', 'Move a section up or down, or hide it.', rows(C.SITE_SECTIONS, 'sections')), card('Main menu', 'Give a page a new name, move it or hide it. "Sign in" and "Try Demo" always stay.', rows(C.SITE_MENU, 'menu', true)), noticePart(),
          card('Contact details', 'They appear in the footer and on the contact page. Empty lines stay hidden.', live('contact', [h('div', { class: 'grid2' }, field('Email', 'email', { type: 'email', value: v.contact.email }), field('Phone', 'phone', { type: 'tel', value: v.contact.phone }), field('WhatsApp number', 'whatsapp', { type: 'tel', value: v.contact.whatsapp, placeholder: '+880' }), field('Address', 'address', { value: v.contact.address, maxlength: 200 }))])),
          card('Social media pages', 'Links to the pages of Climeam.', live('social', [h('div', { class: 'grid2' }, C.SOCIAL.map(function (x) { return field(x[1], x[0], { type: 'url', value: v.social[x[0]] || '', placeholder: 'https://' }); }))])), lookPart(), coloursPart()]
          : [ws && detailsPart(who.workspace), textsPart(), part('menu', 'Menu', 'Give a page a new name, move it or hide it. A hidden page still opens from a link. To close a service, use "Services and limits".', function () { return rows(C.CLIENT_MENU, 'menu', true); }), part('home', 'Home page', '"Waiting for you" always stays on top.', function () { return rows(C.HOME, 'home'); }), noticePart(), ws && logoPart(), coloursPart()], historyPart(), dock);
      })];
  };
})(window);

;
/* assets/js/admin.js */
/* The Company Admin Dashboard. Owner direction 2027-01-01: no password.
   /admin opens directly for anyone with the link. Client accounts still
   need a password. Do not share the admin link. */
(function (win) {
  var A = win.App, h = A.h, own = A.own, icon = A.icon, btn = A.btn, mini = A.mini, card = A.card, field = A.field, form = A.form, table = A.table, badge = A.badge, note = A.note, I = win.I18N, K = win.Climeam, P = K.plans, B = K.billing, doc = document;
  var NAV = [['customers', 'Customers', 'users'], ['overview', 'Overview', 'chart'], ['billing', 'Billing', 'wallet'], ['requests', 'Requests', 'inbox'], ['customize', 'Customize', 'palette'], ['log', 'Audit log', 'clock'], ['settings', 'Setup', 'gear']];
  var base = '#/company', data = null, filter = 'all', find = '';
  function api(m, p, b) { return A.raw(m, p, b); }
  function get(p) { return api('GET', p); }
  function again() { A.render(true); }
  function done(text) { return function () { A.toast(text || 'Saved.'); again(); }; }
  function planBadge(c) { return badge(c.plan.name, c.plan.key === 'pro' ? 'good' : c.plan.key === 'growth' ? 'info' : ''); }

  function shell(now, title, nodes) {
    A.wear(); doc.body.className = 'app admin';
    var top = doc.getElementById('top'), item = function (x) { return h('a', { href: base + '/' + x[0], 'aria-current': x[0] === now ? 'page' : null }, icon(x[2]), h('span', {}, x[1])); };
    top.replaceChildren.apply(top, [
      A.me.visit && h('div', { class: 'visit-bar' }, h('b', {}, 'A staff visit is open.'), h('a', { href: '#/app/home' }, 'Go back to it'), mini('End visit', A.endVisit)),
      h('header', { class: 'app-head' }, h('a', { class: 'brand', href: base + '/overview', 'aria-label': 'Climeam' }, A.logo(), A.logo(true)), h('span', { class: 'ws-name' }, 'Company Admin - All clients'), h('a', { class: 'mini-link', href: '/#/app/home', title: 'Separate client dashboard' }, 'Client dashboard'), h('a', { class: 'icon-btn', href: '#/account', 'aria-label': 'My account', title: 'My account' }, icon('shield')), h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Sign out', title: 'Sign out', onclick: function () { A.signOut(); } }, icon('out')))].filter(Boolean));
    var more = function () { var d = A.sheet('Menu', h('nav', { class: 'menu-list', 'aria-label': 'Admin', onclick: function (e) { if (e.target.closest('a')) d.close(); } }, NAV.map(item)), { cls: 'menu-sheet' }); };
    doc.getElementById('bottom').replaceChildren(h('nav', { class: 'bottom-nav', 'aria-label': 'Quick menu' }, NAV.slice(0, 4).map(item), h('button', { type: 'button', onclick: more }, icon('menu'), h('span', {}, 'More'))));
    A.show(title, [h('aside', { class: 'side' }, h('nav', { 'aria-label': 'Company Admin Dashboard' }, NAV.map(item))), h('div', { class: 'screen' }, [note('warn', 'Admin password is off. Anyone with this link can open admin and see every customer. Do not share this link.')].concat(nodes))], 'app-main');
  }
  function heading(t, actions) { return h('div', { class: 'screen-head' }, h('h1', {}, t), actions && h('div', { class: 'row' }, actions)); }

  A.endVisit = function () { return A.raw('POST', '/api/admin/visit/end', {}).then(function (r) { return A.refresh().then(function () { A.toast('The visit has ended.'); var to = r.workspaceId ? '#/company/customer/' + r.workspaceId : '#/company/customers'; if (win.location.hash === to) again(); else A.go(to); }); }); };
  function visit(w) {
    var d = A.sheet('Open this workspace', [note('info', h('b', {}, 'For setup and help only'), h('p', {}, 'You can change the AI setup, channels, products and records. You cannot write to customers, change the team, buy a plan or download data. The visit ends after one hour. The business sees it in its activity log.')), form([field('Reason', 'reason', { maxlength: 200, placeholder: 'For example: help with the price list' })], 'Open workspace', function (v) { return A.raw('POST', '/api/admin/workspaces/' + w.id + '/visit', v).then(A.refresh).then(function () { d.close(); A.go('#/app/home'); }); })]);
  }

  var SCREENS = {};
  function open(name, sub) {
    if (!name) return win.location.replace(base + '/overview');
    if (!SCREENS[name]) return A.notFound();
    var t = (NAV.filter(function (x) { return x[0] === name; })[0] || [0, 'Customer'])[1], hash = win.location.hash;
    shell(name === 'customer' ? 'customers' : name, t, [heading(t), h('p', { class: 'loading', role: 'status' }, 'Loading dashboard...')]);
    var settled=false; var watchdog=setTimeout(function(){ if(settled||win.location.hash!==hash) return; shell(name,t,[heading(t),note('bad','Dashboard is slow or offline.'),h('div',{class:'row'},btn('Try again',function(){win.__apiCache={};again();}),mini('Open admin again',function(){A.clearSession();A.authReady=true;win.__adminOpening=false;A.go('#/signin');}))]); },10000); get('/api/admin/dashboard').then(function (d) { if (win.location.hash !== hash) return; data = d; shell(name === 'customer' ? 'customers' : name, t, SCREENS[name](sub, d)); settled=true; clearTimeout(watchdog); }).catch(function (e) { settled=true; clearTimeout(watchdog); if (win.location.hash !== hash) return; e = A.explain(e); if (e.status === 401 || e.status === 403) { A.clearSession(); A.authReady = true; return A.go('#/signin'); } shell(name, t, [heading(t), note('bad', 'Dashboard is slow or offline. ' + e.message), h('div', { class: 'row' }, btn('Try again', function () { win.__apiCache = {}; again(); }), mini('Open admin again', function () { A.clearSession(); A.authReady = true; win.__adminOpening = false; A.go('#/signin'); }))]); });
  }
  A.route(/^\/company(?:\/([\w-]+))?(?:\/([\w-]+))?$/, function (name, sub) {
    if (!win.ADMIN_PAGE) return A.notFound();
    if (!A.me.signedIn) {
      // Opening shell must never hang: watchdog offers retry after 8s.
      shell('customers', 'Customers', [heading('Customers'), h('p', { class: 'loading', role: 'status' }, 'Opening admin customers panel...'), mini('Open admin now', function () { return A.openAdmin(); })]);
      var h0 = win.location.hash;
      setTimeout(function () { if (!A.me.signedIn && win.location.hash === h0) shell('customers', 'Customers', [heading('Customers'), note('bad', 'Admin is taking too long to open.'), h('div', { class: 'row' }, btn('Try again', function () { return A.openAdmin(); }), mini('Client sign in', '/#/signin'))]); }, 8000);
      if (!win.__adminOpening) { win.__adminOpening = true; A.openAdmin().catch(function () { win.__adminOpening = false; }); }
      return;
    }
    if (!A.me.user.isCompanyAdmin) return A.sitePage('', 'Not allowed', [A.section('page-top', [note('warn', 'This account has no access to this page.'), mini('Sign out', A.signOut)])]);
    if (A.me.adminNeedsMfa) return A.sitePage('', 'Two-step sign-in', [A.section('page-top', [h('h1', {}, 'Turn on two-step sign-in first'), h('p', { class: 'lead' }, 'Staff can open customer data only after this step.'), A.panel('security')])]);
    open(name, sub);
  });
  A.route(/^\/account$/, function () { if (!A.me.signedIn) return A.go('#/signin'); if (!win.ADMIN_PAGE) return A.go('#/app/settings'); shell('', 'My account', [heading('My account'), A.panel('profile'), A.panel('security')]); });

  // ---------- Overview ----------
  var FIX = { payment_failed: 'Open billing', credits_finished: 'Add credits', credits_low: 'Add credits', trial_ending: 'Open customer', wallet_low: 'Top up', erp_error: 'Open customer', support: 'Open customer' };
  function alertList(list) { return list.length ? h('ul', { class: 'alerts' }, list.map(function (a) { return h('li', { class: a.level }, icon({ payment_failed: 'card', payment_check: 'card', payment_twice: 'card', wallet_low: 'wallet', erp_error: 'link', support: 'help', trial_ending: 'clock' }[a.type] || 'warn'), h('div', {}, h('b', {}, own(a.businessName)), h('span', {}, a.text)), mini(FIX[a.type] || 'Open customer', base + '/customer/' + a.workspaceId)); })) : A.empty('check', 'Nothing needs attention', 'Alerts for payments, credits, trials and wallets appear here.'); }
  function kpi(ic, label, value, sub, href, tone) { return h('a', { class: 'kpi ' + (tone || ''), href: href }, h('span', { class: 'kpi-icon' }, icon(ic)), h('span', { class: 'kpi-main' }, h('b', {}, value), h('span', {}, label), sub && h('small', {}, sub)), icon('arrow', 'kpi-arrow')); }
  SCREENS.overview = function (sub, d) {
    var t = d.totals, c = d.connected, ran = c.worker && Date.now() - Date.parse(c.worker) < 30 * 6e4;
    var health = [['AI', c.ai], ['Meta', c.meta], ['Email', c.email], ['Payments', c.payment], ['Worker', ran]], ok = health.filter(function (x) { return x[1]; }).length;
    return [heading('Overview'), h('section', { class: 'dash-hero ' + (d.alerts.length ? 'warn' : 'good') }, h('div', { class: 'hero-copy' }, h('span', { class: 'live-dot' }, h('i'), d.alerts.length ? 'Action needed' : 'All clear'), h('h2', {}, d.alerts.length ? I.t('{0} customer(s) need attention', I.number(d.alerts.length)) : 'Business is running well'), h('p', {}, I.t('{0} customers, {1} free trials, {2} new enquiries. Start with alerts, then revenue.', I.number(t.customers), I.number(t.trials), I.number(d.enquiries))), h('div', { class: 'hero-tags' }, health.map(function (x) { return badge(x[0] + ': ' + (x[1] ? 'Connected' : 'Not connected'), x[1] ? 'good' : 'warn'); }))), h('div', { class: 'hero-side' }, h('span', { class: 'hero-orb' }, icon('chart')), btn(d.alerts.length ? 'Fix alerts' : 'See customers', base + '/customers', '', 'users'), mini('System health ' + ok + '/' + health.length, base + '/settings'))),
      h('div', { class: 'kpi-grid' }, kpi('users', 'Customers', I.number(t.customers), I.t('{0} on free trial', I.number(t.trials)), base + '/customers'), kpi('wallet', 'Monthly revenue', A.usd(t.mrrUsd), 'Money coming in', base + '/billing', 'good'), kpi('chart', 'Profit this month', A.usd(t.profit), I.t('Cost {0}', A.usd(t.cost)), base + '/billing', t.profit < 0 ? 'bad' : 'good'), kpi('bell', 'Needs attention', I.number(d.alerts.length), I.t('{0} unpaid', A.usd(t.openAmount)), base + '/customers', d.alerts.length ? 'warn' : '')),
      h('section', { class: 'quick-wrap', 'aria-label': 'Quick actions' }, h('div', { class: 'section-row' }, h('h2', {}, 'What do you want to do?'), h('span', {}, 'Tap one.')), h('div', { class: 'quick-grid' }, [['users', 'Customers', 'Credits, plans, next need', base + '/customers'], ['wallet', 'Billing', 'Unpaid invoices, payments', base + '/billing'], ['inbox', 'Requests', 'Enquiries and support', base + '/requests'], ['gear', 'Setup', 'AI, email, system health', base + '/settings']].map(function (x) { return h('a', { class: 'quick-tile', href: x[3] }, h('span', { class: 'kpi-icon' }, icon(x[0])), h('span', {}, h('b', {}, x[1]), h('small', {}, x[2])), icon('arrow', 'kpi-arrow')); }))),
      A.stats([['Cost this month', A.usd(t.cost)], ['AI cost', A.usd(t.aiCost)], ['Unpaid invoices', A.usd(t.openAmount), base + '/billing'], ['New enquiries', I.number(d.enquiries), base + '/requests']]),
      card(I.t('Needs attention: {0}', d.alerts.length), null, alertList(d.alerts.slice(0, 12))),
      h('div', { class: 'grid2' }, card('What each customer needs next', null, h('ul', { class: 'mini-list' }, d.customers.slice(0, 8).map(function (x) { return h('li', {}, h('a', { href: base + '/customer/' + x.workspace.id }, own(x.workspace.businessName)), h('span', {}, x.nextNeed)); }))),
        card('Connections of this server', null, h('ul', { class: 'mini-list' }, [['AI provider key', c.ai], ['Email service', c.email], ['Payment methods', c.payment], ['Meta app', c.meta], ['Background worker', ran]].map(function (x) { return h('li', {}, h('span', {}, x[0]), badge(x[1] ? 'Connected' : 'Not connected', x[1] ? 'good' : 'warn')); })), h('p', { class: 'hint' }, 'The README explains how to connect each one.')))];
  };

  // ---------- Customers ----------
  SCREENS.customers = function (sub, d) {
    var F = { all: function () { return true; }, attention: function (c) { return d.alerts.some(function (a) { return a.workspaceId === c.workspace.id && a.level !== 'low'; }); }, trial: function (c) { return c.workspace.status === 'trial'; }, unpaid: function (c) { return c.openInvoices > 0; }, paused: function (c) { return /paused|cancelled/.test(c.workspace.status); } }, out = h('div', {});
    var box = h('input', { type: 'search', placeholder: 'Search customers', 'aria-label': 'Search customers', value: find, oninput: function () { find = box.value; draw(); } });
    function draw() { var l = d.customers.filter(F[filter]).filter(function (c) { return c.workspace.businessName.toLowerCase().indexOf(find.trim().toLowerCase()) > -1; });
      out.replaceChildren(l.length ? table(['Customer', 'Plan', 'Credits', 'Credits end', 'Likely to finish', 'Wallet', 'Profit', 'Needs next', ''], l.map(function (c) { var k = c.credits; return [h('div', {}, h('b', {}, own(c.workspace.businessName)), A.state(c.workspace.status)), planBadge(c), h('div', { class: 'cell-meter' }, h('span', {}, '\u2066' + I.number(k.used) + ' / ' + I.number(k.limit) + '\u2069'), A.meter(k.percentUsed, 'Conversations used'), h('small', {}, I.t('{0} left', I.number(k.remaining)))), A.day(k.creditEndDate), k.remaining ? (k.estimatedFinishDate ? A.day(k.estimatedFinishDate) : '-') : badge('Finished', 'bad'), h('span', { class: k.walletUsd < 10 ? 'late' : '' }, A.usd(k.walletUsd)), h('span', { class: c.money.profit < 0 ? 'late' : '' }, A.usd(c.money.profit)), c.nextNeed, mini('Open', base + '/customer/' + c.workspace.id)]; })) : A.empty('search', 'No customers here', 'Change the filter or the search.')); }
    draw(); return [heading('Customers'), A.tabs('Filter', [['all', 'All', d.customers.length], ['attention', 'Needs attention', d.customers.filter(F.attention).length], ['trial', 'Trial', d.customers.filter(F.trial).length], ['unpaid', 'Unpaid', d.customers.filter(F.unpaid).length], ['paused', 'Paused', d.customers.filter(F.paused).length]], filter, function (x) { filter = x; again(); }), h('div', { class: 'searchbar' }, icon('search'), box), out];
  };
  var tab = 'summary';
  SCREENS.customer = function (id) { return [h('a', { class: 'back', href: base + '/customers' }, icon('back'), 'All customers'), A.later(get('/api/admin/workspaces/' + id), function (c) {
    var w = c.workspace, k = c.credits, m = c.money, url = '/api/admin/workspaces/' + id, crm = c.crmOverride || c.plan.crmLevel;
    function patch(path, body, text) { return api('PATCH', url + path, body).then(done(text)); }
    function allowed(s) { return c.services.some(function (x) { return x.service === s && x.allowed; }); }
    var T = {
      summary: function () { return [c.alerts.length ? card('Needs attention', null, h('ul', { class: 'alerts' }, c.alerts.map(function (a) { return h('li', { class: a.level }, icon('warn'), h('div', {}, h('span', {}, a.text))); }))) : null, note('info', h('b', {}, 'Next step: '), c.nextNeed),
        h('div', { class: 'grid2' }, card('Credits', null, A.facts([['Used', '\u2066' + I.number(k.used) + ' / ' + I.number(k.limit) + '\u2069'], ['Left', I.number(k.remaining)], ['Credits end on', A.day(k.creditEndDate)], ['Likely to finish', k.remaining ? A.day(k.estimatedFinishDate) : 'Finished'], ['WhatsApp wallet', A.usd(k.walletUsd)]]), A.meter(k.percentUsed, 'Conversations used'), form([h('div', { class: 'grid2' }, field('Add conversations', 'addConversations', { type: 'number', min: 1 }), field('Add to wallet, USD', 'walletTopUpUsd', { type: 'number', min: 0, step: 'any' }))], 'Add', function (v) { return api('POST', url + '/credits', A.clean(v, ['addConversations', 'walletTopUpUsd'])).then(done('Credits added.')); })),
          card('Money this month', null, A.facts([['Revenue', A.usd(m.revenue)], ['AI cost', A.usd(m.aiCost)], ['All costs', A.usd(m.cost)], ['Profit', h('b', { class: m.profit < 0 ? 'late' : '' }, A.usd(m.profit))], ['AI limit', A.usd(c.aiLimitUsd)], ['Unpaid to Climeam', A.usd(c.openAmount)]]), h('p', { class: 'hint' }, 'All costs = AI cost + fixed cost + payment fee. Change the last two in Billing.'))),
        card('ERP and CRM link', null, c.erp.length ? h('ul', { class: 'mini-list' }, c.erp.map(function (e) { return h('li', {}, h('b', {}, own(e.system)), A.state(e.status), h('small', {}, e.error ? own(e.error) : A.when(e.lastSyncAt))); })) : h('p', { class: 'hint' }, 'No system is connected.'), A.facts([['Invoices to own customers', I.number(c.ownInvoices)], ['Due from own customers', A.money(c.ownInvoicesDue, w.currency)]])),
        card('People', null, table(['Name', 'Email', 'Role', 'Two-step'], c.people.map(function (p) { return [own(p.name), own(p.email), p.role, p.mfaEnabled ? badge('On', 'good') : badge('Off')]; })))]; },
      access: function () { return [card('Services', 'A change works at once. It overrides the plan for this customer.', h('div', { class: 'switch-list two-col' }, P.ADMIN_SERVICES.map(function (s) { return h('div', {}, h('span', {}, s[1], h('small', { class: 'block' }, P.PLANNED_SERVICES.indexOf(s[0]) > -1 ? 'Planned, not built yet' : { plan: 'From the plan', trial: 'From the trial', override: 'Set by staff' }[(c.services.filter(function (x) { return x.service === s[0]; })[0] || {}).source] || 'From the plan')), A.toggle(s[1], allowed(s[0]), function (v) { var b = {}; b[s[0]] = v; return api('PATCH', url + '/service-access', { services: b }).then(function () { A.toast('Service access saved.'); }); })); }))),
        card('Limits', null, form([h('div', { class: 'grid2' }, field('CRM level', 'crmLevel', { value: c.crmOverride || '', options: [['', I.t('From the plan: {0}', P.CRM_LEVELS[c.plan.crmLevel] ? P.CRM_LEVELS[c.plan.crmLevel].name : crm)], ['simple', 'Simple CRM'], ['standard', 'Standard CRM'], ['advanced', 'Advanced CRM']] }), field('Team seats', 'teamSeats', { type: 'number', min: 1, value: c.seatsOverride || '', hint: 'Empty means the number from the plan.' }), field('Conversation limit, this period', 'conversationLimit', { type: 'number', min: 0, value: k.limit }), field('AI limit per month, USD', 'aiLimitUsd', { type: 'number', min: 0, step: 'any', value: c.aiLimitUsd })), field('Note for staff', 'note', { area: true, rows: 2, value: c.note || '' })], 'Save limits', function (v) { return patch('/limits', { crmLevel: v.crmLevel || null, teamSeats: v.teamSeats ? Number(v.teamSeats) : null, conversationLimit: Number(v.conversationLimit), aiLimitUsd: Number(v.aiLimitUsd), note: v.note }, 'Limits saved.'); })),
        h('div', { class: 'grid2' }, card('Plan', null, form([field('Plan', 'planKey', { value: c.plan.key, options: ['starter', 'growth', 'pro'].map(function (x) { return [x, P.PLANS[x].name + ', $' + P.PLANS[x].priceUsdMonthly]; }) })], 'Change plan', function (v) { return patch('/plan', v, 'Plan changed.'); })), card('Status', null, form([field('Status', 'status', { value: w.status, options: ['trial', 'active', 'past_due', 'paused', 'cancelled'].map(function (x) { return [x, A.WORD[x]]; }), hint: 'Paused stops the agent. No data is deleted.' })], 'Change status', function (v) { return (/paused|cancelled/.test(v.status) ? A.ask('Stop this service?', 'The AI agent stops for this customer at once.', 'Stop service') : Promise.resolve(true)).then(function (y) { return y && patch('/status', v, 'Status changed.'); }); })))]; },
      billing: function () { return [card('Automatic billing', null, h('div', { class: 'switch-list' }, h('div', {}, h('span', {}, 'Send invoices and reminders automatically'), A.toggle('Automatic billing', c.autoBilling, function (v) { return api('PATCH', url + '/billing', { autoBilling: v }).then(function () { A.toast(v ? 'Automatic billing is on.' : 'Automatic billing is off.'); }); }))), A.facts([['Next billing date', A.day(k.nextBillingDate)], ['Payment method', { ok: 'Card used before', failed: 'Card failed', none: 'None yet' }[c.paymentMethodStatus] || c.paymentMethodStatus], ['Coupon', c.couponCode]]), form([field('Coupon code', 'couponCode', { value: c.couponCode || '', hint: 'Leave empty to remove the coupon.' })], 'Save coupon', function (v) { return patch('/billing', { couponCode: v.couponCode.trim().toUpperCase() || null }, 'Coupon saved.'); }, 'inline')),
        card('Invoices', null, invoices(c.invoices)), card('New invoice', 'For setup work or another extra.', form([h('div', { class: 'grid2' }, field('Title', 'title'), field('Amount, USD', 'amount', { type: 'number', min: 0, step: 'any' }))], 'Make invoice', function (v) { return api('POST', url + '/invoices', A.clean(v, ['amount'])).then(done('Invoice made.')); })),
        card('Billing emails', null, c.emails.length ? table(['Date', 'Email', 'To', 'Status'], c.emails.map(function (e) { return [A.when(e.at), B.TITLES[e.kind] || e.kind, own(e.to), { sent: badge('Sent', 'good'), queued: badge('Waiting', 'warn'), failed: badge('Failed', 'bad') }[e.status] || e.status]; })) : h('p', { class: 'hint' }, 'None yet.'))]; },
      support: function () { return card('Support', null, tickets(c.support)); }
    };
    return [h('div', { class: 'screen-head' }, h('h1', {}, own(w.businessName)), h('div', { class: 'row' }, planBadge(c), A.state(w.status), mini('Customize', base + '/customize/client-' + w.id, '', 'palette'), btn('Open workspace', function () { visit(w); }, 'small', 'eye'))), A.tabs('Customer', [['summary', 'Summary'], ['access', 'Services and limits'], ['billing', 'Billing'], ['support', 'Support', c.support.filter(function (x) { return x.status === 'open'; }).length]], tab, function (x) { tab = x; again(); }), T[tab]()];
  })]; };
  function invoices(list, who) {
    if (!list.length) return h('p', { class: 'hint' }, 'No invoices yet.');
    function act(i, a, body) { return api('POST', '/api/admin/invoices/' + i.id + '/' + a, body || {}).then(done({ paid: 'Marked as paid.', resend: 'The invoice email is in the queue.', void: 'Invoice cancelled.', refund: 'Refund saved.' }[a])); }
    return table([who ? 'Customer' : 'Number', 'For', 'Amount', 'Due date', 'Status', ''], list.map(function (i) { return [who ? h('span', {}, h('b', {}, own(i.business)), h('br'), h('small', {}, own(i.number))) : h('b', {}, own(i.number)), own((i.items && i.items[0] || {}).name), A.usd(i.total), A.day(i.dueDate), i.status === 'open' ? badge('Open', new Date(i.dueDate) < Date.now() ? 'bad' : 'warn') : A.state(i.status), h('div', { class: 'row' }, i.status === 'open' && [mini('Mark paid', function () { return A.ask('Mark this invoice as paid?', 'Do this only when the money has arrived. The plan or credits start at once.', 'Mark paid', false).then(function (y) { return y && act(i, 'paid'); }); }, '', 'check'), mini('Send again', function () { return act(i, 'resend'); }, '', 'mail'), mini('Cancel', function () { return A.ask('Cancel this invoice?', 'The customer cannot pay it any more.', 'Cancel invoice').then(function (y) { return y && act(i, 'void'); }); }, 'bad')], i.status === 'paid' && mini('Refund', function () { var d = A.sheet('Refund ' + i.number, form([note('info', 'This saves the refund in the records. Send the money back in the payment service or by bank.'), field('Reason', 'note', { area: true, rows: 2 })], 'Save refund', function (v) { return act(i, 'refund', A.clean(v)).then(function () { d.close(); }); })); }))]; }));
  }
  function tickets(list, who) { return list.length ? h('ul', { class: 'faq-list' }, list.map(function (t) { return h('li', {}, h('div', {}, h('b', {}, own(t.subject)), who && h('small', { class: 'block' }, own(t.business)), h('p', {}, own(t.body)), h('small', {}, A.when(t.at))), h('div', { class: 'row' }, badge(t.status === 'open' ? 'Open' : 'Answered', t.status === 'open' ? 'warn' : 'good'), mini(t.status === 'open' ? 'Mark answered' : 'Open again', function () { return api('PATCH', '/api/admin/support/' + t.id, { status: t.status === 'open' ? 'closed' : 'open' }).then(done()); }))); })) : h('p', { class: 'hint' }, 'No questions.'); }

  // ---------- Ways to pay ----------
  function payMethods(p) {
    var P_ = '/api/admin/payments/', key = function (label, name, more) { return field(label, name, Object.assign({ type: 'password', autocomplete: 'off' }, more)); };
    function head(name, text, on, live, logos) { return h('div', { class: 'pay-admin' }, h('div', {}, h('h2', { translate: 'no' }, name), h('p', { class: 'card-sub' }, text), logos ? A.payLogos(logos) : null), on ? badge(live ? 'Connected' : 'Connected, test mode', live ? 'good' : 'warn') : badge('Not connected', '')); }
    function off(id, name) { return mini('Disconnect', function () { return A.ask(I.t('Disconnect {0}?', name), 'Clients cannot pay this way until you connect it again. The saved keys are removed.', 'Disconnect').then(function (y) { return y && api('DELETE', P_ + id).then(done('Disconnected.')); }); }, 'bad', 'trash'); }
    function copy(label, v) { return h('div', { class: 'field' }, h('label', {}, label, h('input', { class: 'code', readonly: true, value: v, onfocus: function (e) { e.target.select(); } }))); }
    var manual = function (id, more) { return h('details', { class: 'changed' }, h('summary', {}, 'Set up the webhook by hand'), copy('Webhook address', p.webhooks[id]), copy('Events', p.webhooks.events[id].join(', ')), more); };
    var S_ = p.stripe, Y = p.paypal, O = p.payoneer;
    return h('div', { class: 'stack' }, note('info', 'Clients see only the ways that are connected. Start with test keys, make one payment, then save the live keys.'),
      card(null, null, head('Stripe', 'Visa, Mastercard and other cards.', S_, S_ && S_.live, ['visa', 'mastercard', 'amex']), S_ ? [A.facts([['Secret key', own('**** ' + S_.hint)]]), S_.server ? h('p', { class: 'hint' }, 'This key is in the server settings. Save a key here to use another one.') : off('stripe', 'Stripe')] : null,
        !S_ || S_.server ? form([key('Secret key', 'secretKey', { hint: 'In Stripe: Developers, API keys.' }), manual('stripe', key('Signing secret of the webhook', 'webhookSecret', { hint: 'Leave it empty. Climeam makes the webhook for you when the site is online.' }))], 'Test and connect', function (v) { if (!v.webhookSecret) delete v.webhookSecret; return api('PUT', P_ + 'stripe', v).then(done('Stripe is connected.')); }) : null),
      card(null, null, head('PayPal', 'PayPal accounts, and cards in many countries.', Y, Y && Y.live, ['paypal']), Y ? [A.facts([['Secret', own('**** ' + Y.hint)], ['Webhook', Y.webhook ? 'Ready' : 'Missing']]), !Y.webhook && note('warn', 'Without the webhook, a payment can be missed when the client closes the page too early. Disconnect, then connect again with the webhook number.'), off('paypal', 'PayPal')]
        : form([h('div', { class: 'grid2' }, field('Client ID', 'clientId', { autocomplete: 'off', hint: 'In the PayPal developer dashboard: Apps and credentials.' }), key('Secret', 'secret')), field('Type of keys', 'live', { value: 'no', options: [['no', 'Test keys (sandbox)'], ['yes', 'Live keys']] }), manual('paypal', field('Webhook number', 'webhookId', { hint: 'Leave it empty. Climeam makes the webhook for you when the site is online.' }))], 'Test and connect', function (v) { v.live = v.live === 'yes'; if (!v.webhookId) delete v.webhookId; return api('PUT', P_ + 'paypal', v).then(done('PayPal is connected.')); })),
      card(null, null, head('Payoneer', 'For business clients. Staff confirm each payment by hand.', O.on, true), form([field('Offer Payoneer to clients', 'on', { type: 'checkbox', checked: O.on }), field('Payoneer payment link', 'link', { value: O.link, placeholder: 'https://', hint: 'Without a link, the client asks for a payment request, and staff send it from the Payoneer account.' })], 'Save', function (v) { return api('PUT', P_ + 'payoneer', { on: Boolean(v.on), link: v.link.trim() }).then(done('Saved.')); })));
  }

  // ---------- Billing ----------
  var EXAMPLE = { business: 'Example business', name: 'Alex', email: 'alex@example.com', password: 'only-an-example', days: 7, link: 'https://example.com', plan: 'Growth', number: 'CLM-1000', amount: 99, currency: 'USD', used: 800, limit: 1000, day: 1, payUrl: 'https://example.com/pay', lines: [['Growth plan, 1 month', '$99.00'], ['Total', '$99.00']] };
  SCREENS.billing = function (sub, d) {
    var t = ['emails', 'coupons', 'setup', 'payments'].indexOf(sub) > -1 ? sub : 'invoices';
    return [heading('Billing'), A.tabs('Billing', [['invoices', 'Unpaid'], ['payments', 'Payment methods'], ['setup', 'Sender and tax'], ['emails', 'Emails and schedule'], ['coupons', 'Coupons']], t, function (x) { A.go(base + '/billing' + (x === 'invoices' ? '' : '/' + x)); }), A.later(get('/api/admin/settings'), function (s) { return ({
      invoices: function () { var l = d.customers.filter(function (c) { return c.openInvoices; }); return h('div', { class: 'stack' }, s.reported.length ? card('Payoneer payments to check', 'Look in the Payoneer account first. Then mark the invoice as paid.', h('ul', { class: 'faq-list' }, s.reported.map(function (r) { return h('li', {}, h('div', {}, h('b', {}, own(r.business)), h('p', {}, own(r.number), ', ', own(I.money(r.amount, r.currency))), h('p', { class: 'hint' }, r.status === 'reported' ? r.reference ? I.t('The client says it is paid. Payment number: {0}', r.reference) : 'The client says it is paid.' : I.t('Send a Payoneer payment request to {0}.', r.email))), mini('Mark as paid', function () { return A.ask('Mark as paid?', 'Do this only after the money is in the Payoneer account.', 'Mark as paid', false).then(function (y) { return y && api('POST', '/api/admin/invoices/' + r.invoiceId + '/paid', {}).then(done('Marked as paid.')); }); }, '', 'check')); }))) : null, card('Customers with unpaid invoices', null, l.length ? table(['Customer', 'Status', 'Unpaid', 'Late', 'Auto billing', ''], l.map(function (c) { return [h('b', {}, own(c.workspace.businessName)), A.state(c.workspace.status), A.usd(c.openAmount), c.overdueInvoices ? badge(I.t('{0} late', c.overdueInvoices), 'bad') : 'No', c.autoBilling ? 'On' : 'Off', mini('Open', function () { tab = 'billing'; A.go(base + '/customer/' + c.workspace.id); })]; })) : A.empty('check', 'All invoices are paid', 'Unpaid invoices appear here.'))); },
      payments: function () { return payMethods(s.payments); },
      setup: function () { var b = s.billing; return card('Billing sender', 'Used in every billing email and invoice.', !s.connected.email && note('warn', 'No email service is connected. Emails wait in the queue until the SMTP values are set on the server.'), form([h('div', { class: 'grid2' }, field('Sender name', 'fromName', { value: b.fromName }), field('Billing email', 'billingEmail', { type: 'email', value: b.billingEmail }), field('Reply-to email', 'replyTo', { type: 'email', value: b.replyTo }), field('Payment link', 'paymentLink', { value: b.paymentLink, placeholder: 'https://', hint: 'Used in the invoice emails. {invoice} becomes the invoice number.' }), field('Currency', 'currency', { value: b.currency, maxlength: 3 }), field('Tax name', 'taxLabel', { value: b.taxLabel, options: [['VAT', 'VAT'], ['GST', 'GST'], ['Tax', 'Tax']] }), field('Tax, percent', 'taxRate', { type: 'number', min: 0, max: 100, step: 'any', value: b.taxRate }), field('Climeam tax number', 'companyTaxId', { value: b.companyTaxId }), field('Fixed cost per customer, USD', 'fixedCostUsd', { type: 'number', min: 0, step: 'any', value: b.fixedCostUsd, hint: 'An estimate for servers and support.' }), field('Payment fee, percent', 'paymentFeePercent', { type: 'number', min: 0, step: 'any', value: b.paymentFeePercent })), field('Climeam address', 'companyAddress', { area: true, rows: 2, value: b.companyAddress }), field('Text at the bottom', 'footer', { value: b.footer })], 'Save', function (v) { ['taxRate', 'fixedCostUsd', 'paymentFeePercent'].forEach(function (x) { v[x] = Number(v[x]); }); v.currency = v.currency.trim().toUpperCase(); return api('PUT', '/api/admin/settings/billing', v).then(done('Billing settings saved.')); }), h('p', { class: 'hint' }, 'For good delivery the domain also needs SPF, DKIM and DMARC records. The README has the steps.')); },
      emails: function () {
        var x = s.schedule, soon = new Date(Date.now() + 3 * 864e5).toISOString(), box = h('div', {}), pick = h('select', { id: 'mailKind', onchange: draw }, s.kinds.map(function (k) { return h('option', { value: k }, B.TITLES[k]); }));
        function draw() { var m = B.render(pick.value, Object.assign({ dueDate: soon, periodEnd: soon }, EXAMPLE), s.billing); box.replaceChildren(A.facts([['From', own(s.billing.fromName + ' <' + s.billing.billingEmail + '>')], ['Subject', own(m.subject)]]), h('iframe', { class: 'mail', title: 'Email preview', sandbox: '', srcdoc: m.html })); } draw();
        return [card('Schedule', null, h('ol', { class: 'timeline' }, [[I.t('{0} days before renewal', x.invoiceDaysBefore), 'Invoice email'], [I.t('{0} day before renewal', x.reminderDaysBefore), 'Payment reminder'], ['Renewal day', 'Card payment or receipt'], [I.t('Day {0} after', x.retryDays.join(', ')), 'Payment is tried again, with a notice'], [I.t('Day {0} after', x.graceDays), 'Grace period ends. The service is paused.'], ['After payment', 'The service starts again, with a receipt']].map(function (r) { return h('li', {}, h('b', {}, r[0]), h('span', {}, r[1])); }))),
          card('Email preview', null, h('div', { class: 'field' }, h('label', { for: 'mailKind' }, 'Email'), pick), box, mini('Send a test to my address', function () { return api('POST', '/api/admin/test-email', { kind: pick.value }).then(function (r) { A.toast(I.t('The test email to {0} is in the queue.', r.to)); }); }, '', 'mail'))];
      },
      coupons: function () { return card('Coupons', 'A coupon lowers every plan invoice of the customer who has it.', form([h('div', { class: 'grid2' }, field('Code', 'code', { hint: 'Capital letters and numbers' }), field('Percent off', 'percentOff', { type: 'number', min: 1, max: 100 }))], 'Save coupon', function (v) { return api('POST', '/api/admin/coupons', { code: v.code.trim().toUpperCase(), percentOff: Number(v.percentOff) }).then(done('Coupon saved.')); }), s.coupons.length ? h('div', { class: 'switch-list' }, s.coupons.map(function (c) { return h('div', {}, h('span', {}, h('b', {}, own(c.code)), ' ', I.number(c.percentOff) + '%'), A.toggle(I.t('Coupon {0}', c.code), c.active, function (v) { return api('PUT', '/api/admin/coupons/' + encodeURIComponent(c.code), { active: v }); })); })) : h('p', { class: 'hint' }, 'No coupons yet.')); }
    })[t](); })];
  };
  SCREENS.customize = function (sub, d) { return A.customizeScreen(sub, { api: api, base: base, customers: d.customers }); };
  SCREENS.requests = function () { return [heading('Requests'), A.later(get('/api/admin/settings'), function (s) { return [card('Enquiries from the website', null, s.enquiries.length ? h('ul', { class: 'faq-list' }, s.enquiries.map(function (e) { return h('li', {}, h('div', {}, h('b', {}, own(e.name)), h('small', { class: 'block' }, own(e.email), e.business && h('span', {}, ' · ', own(e.business))), h('p', {}, own(e.message)), h('small', {}, A.when(e.at))), h('div', { class: 'row' }, badge(e.handled ? 'Answered' : 'New', e.handled ? 'good' : 'warn'), mini(e.handled ? 'Open again' : 'Mark answered', function () { return api('PATCH', '/api/admin/enquiries/' + e.id, { handled: !e.handled }).then(done()); }))); })) : h('p', { class: 'hint' }, 'No enquiries yet.')), card('Support questions', null, tickets(s.support, true))]; })]; };
  SCREENS.log = function (sub, d) { return [heading('Audit log'), card(null, null, h('p', { class: 'card-sub' }, 'The last 100 changes. Entries cannot be changed or deleted here.'), h('ul', { class: 'log-list' }, d.auditLogs.map(function (l) { return h('li', {}, icon('clock'), h('div', {}, h('b', {}, A.action(l.action)), h('p', {}, own(l.actor || 'System'), l.business && h('span', {}, ' · ', own(l.business))), l.detail && Object.keys(l.detail).length ? h('p', { class: 'hint' }, own(Object.keys(l.detail).map(function (k) { var v = l.detail[k]; return k + ': ' + (v && typeof v === 'object' ? JSON.stringify(v) : v); }).join(', ').slice(0, 200))) : null, h('small', {}, A.when(l.at)))); })))]; };
  SCREENS.settings = function () { return [heading('Setup'), A.later(get('/api/admin/settings'), function (s) { return [
    card('Climeam AI key', 'One Claude key for all customers. It is encrypted on the server and never shown again. Each customer has a monthly limit.', s.ai.hint ? h('div', {}, A.facts([['Saved key', own(s.ai.hint)]]), mini('Remove the key', function () { return A.ask('Remove the key?', 'All customers without their own key go back to the built-in agent.', 'Remove').then(function (y) { return y && api('DELETE', '/api/admin/ai-key').then(done()); }); }, 'bad', 'trash')) : form([field('Claude API key', 'key', { type: 'password', autocomplete: 'off', hint: 'A small test call checks the key.' })], 'Test and save', function (v) { return api('PUT', '/api/admin/ai-key', v).then(done('The key works and is saved.')); })),
    card('Password reset link', 'Check who the person is first. Then send them this link. It works once, for 30 minutes.', form([field('Email of the account', 'email', { type: 'email' })], 'Make link', function (v) { return api('POST', '/api/admin/password-reset-link', v).then(function (r) { A.sheet('Password reset link', A.showLink(r.link, 'It works once, for 30 minutes.')); }); })),
    card('Translations', null, note('warn', 'Bangla and Arabic need a review by a native speaker.'), translations())]; })]; };
  function translations() {
    var pick = h('select', { id: 'trLang', onchange: load }, [['bn', 'Bangla'], ['ar', 'Arabic']].map(function (x) { return h('option', { value: x[0] }, x[1]); })), out = h('div', {});
    function load() { get('/api/admin/languages/' + pick.value).then(function (r) { out.replaceChildren(form([field('English text', 'source', { area: true, rows: 2, hint: 'Copy it exactly from the page.' }), field('Translation', 'target', { area: true, rows: 2, hint: 'Leave empty to remove a correction.' })], 'Save translation', function (v) { return api('PUT', '/api/admin/languages/' + pick.value, { source: v.source.trim(), target: v.target.trim() }).then(function () { A.toast('Translation saved.'); load(); }); }), r.translations.length ? h('ul', { class: 'mini-list' }, r.translations.slice(0, 50).map(function (t) { return h('li', {}, own(t.source), own(t.target)); })) : h('p', { class: 'hint' }, 'No corrections yet. The page uses the built-in texts.')); }, function (e) { out.replaceChildren(note('bad', A.explain(e).message)); }); } load();
    return [h('div', { class: 'field' }, h('label', { for: 'trLang' }, 'Language'), pick), out];
  }
})(window);

;
/* assets/js/start.js */
/* The last file: decides which page opens first. */
(function (win) {
  var A = win.App, path = win.location.pathname.replace(/\/$/, '');
  // One canonical home for the session. Cookies/localStorage are per-host, so
  // signing in on the production pages.dev alias looked signed out on the
  // custom domain (and the other way round). Unique preview deployments
  // (<hash>.climeam-ai-agent.pages.dev) are left alone for testing.
  if (win.location.hostname === 'climeam-ai-agent.pages.dev' && !/[?&]preview=1(?:&|$)/.test(win.location.search)) {
    win.location.replace('https://climeamai.meatnco.com' + win.location.pathname + win.location.search + win.location.hash);
    return;
  }
  win.ADMIN_PAGE = path === '/admin' || path === '/admin.html';
  document.getElementById('skip').addEventListener('click', function (e) { e.preventDefault(); document.getElementById('main').focus(); });

  // The chat page of one business. It is also what the button on a customer's website opens.
  A.route(/^\/c\/([\w-]{8,64})$/, function (key) {
    document.body.className = 'chat-page'; document.getElementById('top').replaceChildren(); document.getElementById('bottom').replaceChildren();
    var box = A.h('div', { id: 'chatBox' }); A.show('Chat', [A.h('h1', { class: 'sr' }, 'Chat'), box]);
    if (win.ClimeamChat) return win.ClimeamChat(box, key, '');
    var s = document.createElement('script'); s.src = '/widget.js'; s.onload = function () { win.ClimeamChat(box, key, ''); }; s.onerror = function () { box.replaceChildren(A.note('bad', 'The chat could not open. Please try again.')); }; document.body.append(s);
  });

  var link = /^#link=([\w-]{20,200})$/.exec(win.location.hash);
  if (link) history.replaceState(null, '', win.location.pathname); // the one-time token leaves the address bar and the history
  if (/^#\/c\//.test(win.location.hash)) return A.render();
  try { if (win.localStorage.getItem('climeam.session') && /^#\/app(\/|$)/.test(win.location.hash || '#/app/home')) win.__homePromise = A.raw('GET', '/api/client/home').catch(function () { return null; }); } catch (e) {}

  // Only real typing blocks the auto-redirect. Vault/password-manager
  // autofill also fills the fields, and treating that as typing stranded
  // signed-in admins on the sign-in page forever (v0.8.4 bug).
  document.addEventListener('input', function (e) { if (e.target && e.target.closest && e.target.closest('#authBox')) win.__authTyped = true; });
  function typing() { return Boolean(win.__authTyped); }

  if (win.ADMIN_PAGE && !link) {
    // No password work in admin (owner direction 2027-01-01): open the
    // dashboard directly. If a valid admin session already exists use it,
    // otherwise POST /api/admin/open creates the owner session at once.
    // WARNING: anyone with the admin link can open it. Clients still
    // sign in with a password on the normal site.
    var hash = win.location.hash || '';
    // Admin home is the Customers panel: owner wants to see clients first.
    if (!/^#\/(company|account)/.test(hash)) {
      history.replaceState(null, '', win.location.pathname + '#/company/customers');
    }
    A.render(); // opening shell with watchdog while admin session opens
    // No password and no auth/me wait first: one open call returns the
    // signed-in admin. Waiting on refresh() then open() then dashboard
    // stacked three slow calls and looked stuck on Overview (v0.8.7).
    A.openAdmin().catch(function () { A.go('#/signin'); });
    A.loadSite();
    return;
  }

  var ready = Promise.all([A.refresh(), A.loadSite()]), shown = false;
  function show() { if (shown) return; shown = true; if (link) return A.useLink(link[1]); A.render(); }
  ready.then(function () { if (!shown) show(); else if (!link) A.render(true); });
  setTimeout(show, 900); // never leave a fresh visit on Loading while the API wakes up
})(window);
