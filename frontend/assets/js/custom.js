/* Puts what staff changed in Customize onto the page: wording, colours, notice bar and contact details.
   Every visitor loads this file. The screens that make the changes are in customize.js. */
(function (win) {
  var A = win.App, h = A.h, icon = A.icon, C = win.Climeam.customize, doc = document, root = doc.documentElement;
  A.site = {};          // published settings of the website, from GET /api/site
  A.sampleClient = {};  // published in the sample admin dashboard, for the demo of this browser tab only

  function editing(scope) { var e = A.editing; return e && e.live && e.scope === scope ? e : null; }
  A.siteNow = function () { var e = editing('site'); return C.merge('site', e ? e.value : A.site); };
  A.clientNow = function (d) { var e = editing('client'); return e ? C.merge('client', e.everybody, e.value) : (d && d.custom) || C.merge('client', A.sampleClient); };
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
