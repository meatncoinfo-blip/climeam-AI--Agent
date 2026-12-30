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
