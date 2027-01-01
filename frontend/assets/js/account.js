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
