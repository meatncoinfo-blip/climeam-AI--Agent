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
