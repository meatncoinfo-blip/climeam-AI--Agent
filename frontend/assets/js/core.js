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
