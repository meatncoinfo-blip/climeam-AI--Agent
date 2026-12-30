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
