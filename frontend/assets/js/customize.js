/* Customize, for Climeam staff: change the website and the client dashboards without a programmer.
   Changes stay a draft in this tab until "Publish". The server checks the person and every value again. */
(function (win) {
  var A = win.App, h = A.h, own = A.own, icon = A.icon, btn = A.btn, mini = A.mini, card = A.card, field = A.field, form = A.form, note = A.note, I = win.I18N, C = win.Climeam.customize, doc = document, root = doc.documentElement;
  // The draft: { scope, ws, name, version, saved, value, everybody, history, api, sample, back, live, mode }
  A.editing = null;
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function copy(x) { return JSON.parse(JSON.stringify(x)); }
  function dirty() { return A.editing && !same(A.editing.value, A.editing.saved); }
  function now() { var e = A.editing; return C.merge(e.scope, e.everybody, e.value); } // what people will see
  win.addEventListener('beforeunload', function (e) { if (dirty()) e.preventDefault(); });

  function load(scope, ws, name, env) {
    var e = A.editing; if (e && e.scope === scope && e.ws === ws && e.sample === env.sample && dirty()) return Promise.resolve(e); // a draft is never thrown away without asking
    return env.api('GET', '/api/admin/customize?scope=' + scope + (ws ? '&workspaceId=' + ws : '')).then(function (r) { return (A.editing = { scope: scope, ws: ws, name: name, version: r.version, saved: r.value, value: copy(r.value), everybody: r.everybody || {}, history: r.history, api: env.api, sample: env.sample, back: env.back, live: false, mode: 'text' }); });
  }
  function set(part, value) { A.editing.value[part] = value; bar(); }
  function publish() {
    var e = A.editing, body = { scope: e.scope, version: e.version, value: e.value }; if (e.ws) body.workspaceId = e.ws;
    return e.api('PUT', '/api/admin/customize', body).then(function (r) { e.version = r.version; e.saved = copy(e.value); if (e.scope === 'site') A.site = C.merge('site', e.value); if (e.sample && !e.ws && e.scope === 'client') A.sampleClient = copy(e.value); A.toast(e.sample ? 'Published in this sample only.' : e.scope === 'site' ? 'Published. Visitors see it now.' : e.ws ? 'Published for this client.' : 'Published for all clients.'); bar(); if (!e.live) { A.editing = null; A.render(true); } });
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
    var pages = e.scope === 'site' ? [['#/', 'Home'], ['#/product', 'Product'], ['#/industries', 'Industries'], ['#/industries/clinic', 'Industries: one business'], ['#/pricing', 'Pricing'], ['#/workspace', 'Workspace'], ['#/contact', 'Contact us'], ['#/case-study', 'Case study'], ['#/start', 'Demo purchase'], ['#/policies', 'Trust and policies']].concat(['privacy', 'terms', 'refund', 'data', 'ai-disclosure', 'handover', 'medical', 'whatsapp-opt-in'].map(function (k) { return ['#/policies/' + k, I.t('Policy: {0}', k)]; })) : C.CLIENT_MENU.map(function (x) { return ['#/app/' + x[0], x[1]]; });
    var pick = h('select', { 'aria-label': 'Page', onchange: function () { A.go(pick.value); } }, pages.map(function (p) { return h('option', { value: p[0] }, p[1]); })); pick.value = pages.some(function (p) { return p[0] === win.location.hash; }) ? win.location.hash : pages[0][0];
    el.replaceChildren(h('div', { class: 'row' }, mini('Back', stop, '', 'back'), pick), A.tabs('What a click does', [['text', 'Change texts'], ['look', 'Use the page']], e.mode, function (m) { e.mode = m; bar(); }), h('div', { class: 'row' }, mini('List of texts', listTexts, 'only-icon', 'menu'), buttons()));
  }
  function start(mode, page) { var e = A.editing; e.live = true; e.mode = mode; A.demo = e.scope === 'client'; if (A.demo) win.DemoApi.start('clinic'); A.go(page || (A.demo ? '#/app/home' : '#/')); bar(); if (mode === 'text') A.toast('Click any text to change it.'); }
  function stop() { var e = A.editing; e.live = false; A.demo = false; bar(); A.go(e.back); }
  win.addEventListener('hashchange', function () { if (!A.editing || !A.editing.live) return; if (/^#\/(company|account)/.test(win.location.hash)) { A.editing.live = false; A.demo = false; } setTimeout(bar, 0); });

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
    var s = hit(e); if (s === '') return; if (s === null) return A.toast('This is sample data, not a text of the page.'); change(s);
  }, true);
  ['mousedown', 'submit', 'keydown'].forEach(function (t) { doc.addEventListener(t, function (e) { var x = A.editing; if (x && x.live && x.mode === 'text' && inPage(e.target) && (t === 'submit' || (t === 'mousedown' && e.target.closest('select,input')))) { e.preventDefault(); e.stopPropagation(); } }, true); });
  function change(source) {
    var e = A.editing, texts = Object.assign({}, e.value.texts), from = (e.everybody.texts || {})[source] || source;
    if (!C.editable(source)) return A.toast(C.LOCKED.indexOf(source) > -1 ? 'This text is fixed. It tells people the truth about AI and sample data.' : 'This number comes from the plan or from saved data. It is not a text.');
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
    return card('Texts', e.scope === 'site' ? 'Open the website and click any text to change it. Headings, buttons, menus and policies all work this way.' : 'Open the dashboard with sample data and click any text to change it.', h('div', { class: 'row' }, btn(e.scope === 'site' ? 'Change texts on the website' : 'Change texts in the dashboard', function () { start('text'); }, '', 'edit')),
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
    return card('Business details', 'These are saved at once.', form([h('div', { class: 'grid2' }, field('Business name', 'businessName', { value: w.businessName, maxlength: 100 }), field('Business type', 'industry', { value: w.industry || 'other', options: Object.keys(win.Climeam.industries).map(function (k) { return [k, win.Climeam.industries[k].label]; }).concat([['other', 'Other']]) }), field('Currency', 'currency', { value: w.currency, maxlength: 3 }), field('Time zone', 'timezone', { value: w.timezone, options: zones.map(function (z) { return [z, z]; }) }))], 'Save details', function (v) { v.currency = v.currency.trim().toUpperCase(); return e.api('PATCH', '/api/admin/workspaces/' + e.ws + '/details', v).then(function () { A.toast(e.sample ? 'Changed in this sample only.' : 'Saved.'); if (!dirty()) A.editing = null; A.render(true); }); }));
  }
  function historyPart() {
    var e = A.editing; function back(id) { return A.ask('Bring this version back?', 'It is published at once. The version of today stays in this list.', 'Bring back', false).then(function (y) { if (!y) return; var b = { scope: e.scope, version: id }; if (e.ws) b.workspaceId = e.ws; return e.api('POST', '/api/admin/customize/restore', b).then(function () { if (!e.sample && e.scope === 'site') return A.loadSite(); }).then(function () { A.editing = null; A.toast(e.sample ? 'Changed in this sample only.' : 'This version is back.'); A.render(true); }); }); }
    return card('Earlier versions', 'The last 30 are kept.', h('ul', { class: 'mini-list' }, e.history.map(function (x, i) { return h('li', {}, h('span', {}, A.when(x.at), ' ', own(x.by)), i ? mini('Bring back', function () { return back(x.id); }) : A.badge('In use', 'good')); }), h('li', {}, h('span', {}, e.ws ? 'Without own settings' : 'The original design'), e.history.length ? mini('Bring back', function () { return back('0'); }) : A.badge('In use', 'good'))));
  }

  // ---------- The screen in the Company Dashboard ----------
  // env: { api, sample, base, customers }
  A.customizeScreen = function (sub, env) {
    var bits = /^client-(.+)$/.exec(sub || ''), ws = bits ? bits[1] : null, scope = ws || sub === 'client' ? 'client' : 'site', who = ws && env.customers.filter(function (c) { return c.workspace.id === ws; })[0]; if (ws && !who) return [note('bad', 'This customer was not found.')];
    env.back = env.base + '/customize' + (scope === 'site' ? '' : '/' + (ws ? 'client-' + ws : 'client'));
    if (A.editing && dirty() && (A.editing.scope !== scope || A.editing.ws !== ws || A.editing.sample !== env.sample)) return [h('h1', {}, 'Customize'), note('warn', h('b', {}, 'Another draft is still open'), h('p', {}, 'Publish it or throw it away first.'), h('div', { class: 'row' }, btn('Open that draft', A.editing.back, 'small'), mini('Throw away', discard, 'bad')))];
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
  // Sample answers for the sample admin dashboard. They live in this browser tab only.
  var S = {};
  A.customizeSample = function (method, path, b) {
    var q = new URL(path, 'http://x').searchParams, scope = b ? b.scope : q.get('scope'), ws = (b ? b.workspaceId : q.get('workspaceId')) || '', k = scope + ws, list = S[k] = S[k] || [], top = list[0] || { id: '0', value: {} };
    if (method === 'GET') return { version: top.id, value: copy(top.value), everybody: ws ? copy(((S[scope] || [])[0] || { value: {} }).value) : null, history: list.map(function (x) { return { id: x.id, at: x.at, by: 'Sample Staff' }; }) };
    var value; try { value = C.check(scope, /restore$/.test(path) ? ((list.filter(function (x) { return x.id === b.version; })[0] || { value: {} }).value) : b.value); } catch (e) { var f = {}; f[e.where] = e.message; throw { status: 400, message: e.message, fields: f }; }
    list.unshift({ id: String(list.length + 1), at: new Date().toISOString(), value: copy(value) }); if (scope === 'site') A.site = C.merge('site', value); else if (!ws) A.sampleClient = copy(value); return { ok: true, version: list[0].id };
  };
})(window);
