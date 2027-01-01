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
    // Admin must never sit on a white splash. Show sign-in at once (or the
    // checking shell for a company page), check the session in the
    // background with a 4s cap, then move only if a valid admin session
    // exists. No valid session: sign-in stays. Stale session: cleared.
    var hash = win.location.hash || '';
    if (!/^#\/(company|account|app)/.test(hash)) {
      if (hash !== '#/signin') history.replaceState(null, '', win.location.pathname + '#/signin');
      A.render();
    } else {
      A.render(); // company route shows its checking shell while auth is pending
    }
    A.refresh().then(function () {
      var now = win.location.hash || '';
      if (A.me.signedIn && A.me.user && A.me.user.isCompanyAdmin) {
        if (/^#\/(signin|login|admin)?$/.test(now) && !typing()) A.go('#/company/overview');
        else if (/^#\/(company|account|app)/.test(now)) A.render(true);
      } else if (/^#\/(company|account|app)/.test(now)) {
        A.go('#/signin');
      } else if (A.me.signedIn && !typing()) {
        A.render(true); // signed in but not staff: show the no-access page
      }
      // Signed out on #/signin: the form already shown stays as-is.
    });
    A.loadSite();
    return;
  }

  var ready = Promise.all([A.refresh(), A.loadSite()]), shown = false;
  function show() { if (shown) return; shown = true; if (link) return A.useLink(link[1]); A.render(); }
  ready.then(function () { if (!shown) show(); else if (!link) A.render(true); });
  setTimeout(show, 900); // never leave a fresh visit on Loading while the API wakes up
})(window);
