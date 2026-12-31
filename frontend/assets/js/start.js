/* The last file: decides which page opens first. */
(function (win) {
  var A = win.App, path = win.location.pathname.replace(/\/$/, '');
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
  var ready = Promise.all([A.refresh(), A.loadSite()]), shown = false;
  function show() { if (shown) return; shown = true; if (link) return A.useLink(link[1]); if (win.ADMIN_PAGE && !(A.me.visit ? /^#\/(company|account|signin|login|admin|app)/ : /^#\/(company|account|signin|login|admin)/).test(win.location.hash)) return win.location.replace(A.me.signedIn ? '#/company/overview' : '#/signin'); A.render(); }
  ready.then(function () { if (!shown) show(); else if (!win.ADMIN_PAGE && !link) A.render(true); });
  setTimeout(show, 900); // never leave a fresh visit on Loading while the API wakes up
})(window);
