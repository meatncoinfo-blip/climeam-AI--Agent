/* What Climeam staff can change without a programmer: texts, menus, sections, notices, contact details and colours.
   The page and the API use this same file, so both know the same list and the same rules.
   Nothing here gives or takes a right. Rights, plans and prices stay in their own places. */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else (root.Climeam = root.Climeam || {}).customize = make(); })(typeof self !== 'undefined' ? self : this, function () {
  // key, name on the page. A menu item with true can be renamed and moved, but not hidden.
  var SITE_MENU = [['home', 'Home', true], ['product', 'Product'], ['industries', 'Industries'], ['pricing', 'Pricing'], ['workspace', 'Workspace']];
  var SITE_SECTIONS = [['steps', 'Five steps to go live'], ['industries', 'What each business gains'], ['path', 'One message, one clear path'], ['pilot', 'Meat & Co. pilot'], ['pricing', 'Three plans, one counting rule'], ['trust', 'Safe by design'], ['contact', 'Questions before starting?']];
  // Billing, Support and Settings always stay, so a client can always pay, ask and leave.
  var CLIENT_MENU = [['home', 'Home', true], ['inbox', 'Inbox', true], ['contacts', 'Contacts'], ['bookings', 'Bookings'], ['orders', 'Orders'], ['invoices', 'Invoices'], ['ai', 'AI setup'], ['channels', 'Channels'], ['erp', 'ERP and CRM link'], ['tools', 'Message tools'], ['billing', 'Billing and credits', true], ['reports', 'Reports'], ['team', 'Team'], ['planned', 'Planned services'], ['support', 'Support', true], ['settings', 'Settings', true]];
  var HOME = [['today', 'Today'], ['credits', 'Credits'], ['stats', 'Four numbers'], ['started', 'Getting started'], ['chats', 'Latest chats']];
  var LOOKS = [['soft', 'Soft colour'], ['grid', 'Clean grid'], ['beam', 'Bold blue']];
  var PALETTES = ['climeam', 'ocean', 'emerald', 'royal', 'sunset', 'slate', 'rose', 'minimal', 'forest', 'navy'];
  var SOCIAL = [['facebook', 'Facebook'], ['instagram', 'Instagram'], ['linkedin', 'LinkedIn'], ['youtube', 'YouTube'], ['tiktok', 'TikTok'], ['x', 'X']];
  // These sentences tell people the truth about AI and sample numbers. Nobody can edit them away.
  var LOCKED = ['AI assistant', 'AI assistant, sample business', 'AI assistant: ', 'AI agent', 'Pilot placeholder. These are demo numbers, not real results.', 'This is a placeholder for the first pilot. The numbers are demo numbers. Real numbers replace them when the pilot ends and Meat & Co. agrees.', 'Demo number', 'Sample agent with sample data. Nothing is sent or stored.', 'Demo workspace.', 'Sample numbers.', 'Demo purchase. No card is asked and nothing is charged.', 'Turn on two-step sign-in first'];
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
