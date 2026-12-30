/* Colour themes. Loaded in <head>, before the page draws, so there is no flash of the wrong colours.
   To add a palette, add one line to PALETTES. Every other colour is worked out from it, and text colours
   are adjusted until they reach WCAG AA contrast (4.5 to 1). Themes change colours only, never data or rights. */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(null); else root.ClimeamTheme = make(root); })(typeof self !== 'undefined' ? self : this, function (win) {
  // id: name, primary, accent, neutral (tints greys and dark backgrounds), page background, ink
  var PALETTES = {
    climeam:  { name: 'Climeam', note: 'Default. The Azure colours of the brand guide.', primary: '#2860F5', accent: '#D2FF4D', neutral: '#425E75', page: '#F3F7FB', ink: '#00243D' },
    ocean:    { name: 'Ocean Blue', note: 'Professional blue and white.', primary: '#0B6BCB', accent: '#9ADCF8', neutral: '#53687C', page: '#F3F8FC', ink: '#0C1D2C' },
    emerald:  { name: 'Emerald Green', note: 'Modern green and neutral.', primary: '#047857', accent: '#A7F3D0', neutral: '#5B6B66', page: '#F4F8F6', ink: '#10211B' },
    royal:    { name: 'Royal Purple', note: 'Premium purple and white.', primary: '#6D28D9', accent: '#DDC9FF', neutral: '#665F78', page: '#F8F6FC', ink: '#1C1430' },
    sunset:   { name: 'Sunset Orange', note: 'Warm orange and neutral.', primary: '#C2410C', accent: '#FED7AA', neutral: '#74665C', page: '#FBF7F3', ink: '#2A1A10' },
    midnight: { name: 'Midnight Dark', note: 'Dark background with elegant accents. Always dark.', primary: '#7C9BFF', accent: '#F0C674', neutral: '#5B6890', page: '#EEF1F8', ink: '#0B1022', always: 'dark' },
    slate:    { name: 'Slate Professional', note: 'Grey, charcoal and white.', primary: '#334155', accent: '#CBD5E1', neutral: '#5F6B7A', page: '#F4F5F7', ink: '#17202B' },
    rose:     { name: 'Rose Elegance', note: 'Soft rose and neutral.', primary: '#BE185D', accent: '#FBCFE0', neutral: '#77636B', page: '#FCF6F8', ink: '#2B141D' },
    minimal:  { name: 'Minimal Light', note: 'Clean white and subtle grey.', primary: '#27272A', accent: '#E4E4E7', neutral: '#6B6B73', page: '#FAFAFA', ink: '#18181B' },
    forest:   { name: 'Forest Green', note: 'Deep green and natural tones.', primary: '#2F5D3A', accent: '#DCD9A5', neutral: '#646A58', page: '#F6F6EF', ink: '#1A2417' },
    navy:     { name: 'Corporate Navy', note: 'Navy blue and silver.', primary: '#1E3A6E', accent: '#C9D1DC', neutral: '#5C6779', page: '#F4F6F9', ink: '#0F1B31' }
  };
  var DEFAULTS = { palette: 'climeam', mode: 'light' }, KEY = 'climeam.theme';

  // The brand guide fixes these exactly: Azure Linen for day, Midnight Azure for night.
  var BRAND = {
    day: { background: '#FFFFFF', surface: '#FFFFFF', 'surface-2': '#F3F7FB', border: '#D1E0EE', 'text-primary': '#00243D', 'text-secondary': '#425E75', primary: '#2860F5', 'on-primary': '#FFFFFF', 'primary-text': '#0B4AF0', strong: '#101A22', 'on-strong': '#FFFFFF', footer: '#001426',
      success: '#006B5E', 'success-text': '#006B5E', danger: '#A62100', 'danger-text': '#A62100', 'warning-text': '#7D4F00', 'chart-2': '#006B5E', 'chart-3': '#A62100', 'accent-text': '#3F6100' },
    night: { background: '#001426', surface: '#002A46', 'surface-2': '#003354', border: '#1D5078', 'text-primary': '#F3F7FB', 'text-secondary': '#C7D5E0', primary: '#2860F5', 'on-primary': '#FFFFFF', 'primary-text': '#9FC1FF', 'primary-soft': '#0B3A6B', 'primary-line': '#3E6FB0', footer: '#000D19' }
  };

  function rgb(h) { return [1, 3, 5].map(function (i) { return parseInt(h.slice(i, i + 2), 16); }); }
  function hex(c) { return '#' + c.map(function (v) { return Math.round(v).toString(16).padStart(2, '0'); }).join(''); }
  function mix(a, b, part) { a = rgb(a); b = rgb(b); return hex(a.map(function (v, i) { return v * part + b[i] * (1 - part); })); }
  function light(h) { var c = rgb(h).map(function (v) { v /= 255; return v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; }
  function contrast(a, b) { a = light(a); b = light(b); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); }
  // Moves a colour toward black or white until it is readable on every given background.
  function readable(color, backs, ratio, toward) {
    if (backs.every(function (b) { return contrast(color, b) >= ratio; })) return color;
    for (var p = .98; p >= 0; p -= .02) { var c = mix(color, toward, p); if (backs.every(function (b) { return contrast(c, b) >= ratio; })) return c; }
    return toward;
  }
  function on(back) { return contrast('#ffffff', back) >= 4.5 ? '#ffffff' : '#0d1218'; }

  // main: a colour of its own in place of the palette's main colour. It is adjusted like the others, so text stays readable.
  function tokensFor(id, dark, main) {
    var p = PALETTES[id] || PALETTES.climeam, t = {}, end = dark ? '#ffffff' : '#000000'; if (main) p = Object.assign({}, p, { primary: main });
    var night = mix(p.neutral, '#0a0d12', .13);
    var surface = dark ? mix(p.neutral, '#10141a', .16) : '#ffffff';
    t.background = dark ? night : '#ffffff';
    t.surface = surface;
    t['surface-2'] = dark ? mix(p.neutral, '#10141a', .3) : p.page;
    t.border = dark ? mix(p.neutral, surface, .42) : mix(p.neutral, '#ffffff', .18);
    t['border-strong'] = dark ? mix(p.neutral, surface, .75) : mix(p.neutral, '#ffffff', .42);
    t['text-primary'] = dark ? mix(p.page, '#ffffff', .6) : p.ink;
    var backs = [surface, t['surface-2'], t.background];
    function family(name, base) {
      t[name + '-soft'] = mix(base, surface, dark ? .22 : .13);
      t[name + '-line'] = mix(base, surface, dark ? .5 : .34);
      t[name + '-text'] = readable(base, backs.concat(t[name + '-soft']), 4.5, end);
    }
    t['primary-tint'] = mix(p.primary, surface, dark ? .12 : .04);
    family('primary', p.primary);
    // The main colour is used for buttons and for links on cards. On soft tinted backs the page uses primary-text.
    t.primary = readable(p.primary, backs, 4.5, end);
    t['on-primary'] = on(t.primary);
    t.secondary = p.neutral;
    t['text-secondary'] = readable(p.neutral, backs.concat(t['primary-tint'], t.border), 4.5, end);
    t.accent = p.accent; t['on-accent'] = on(p.accent) === '#ffffff' ? '#ffffff' : p.ink;
    family('accent', p.accent);
    if (!dark) { t['accent-soft'] = mix(p.accent, '#ffffff', .3); t['accent-line'] = mix(p.accent, mix(p.neutral, '#ffffff', .3), .6); t['accent-text'] = readable(mix(p.accent, p.ink, .3), [t['accent-soft'], surface], 4.5, end); }
    [['success', '#12B5A6'], ['warning', '#E8A13A'], ['danger', '#FF6B4A']].forEach(function (s) { family(s[0], s[1]); });
    // White marks sit on these, so they stay deep in both modes.
    t.success = readable('#12B5A6', ['#ffffff'], 4.5, '#000000'); t['on-success'] = '#ffffff';
    t.warning = '#E8A13A'; t.danger = readable('#FF6B4A', ['#ffffff'], 4.5, '#000000');
    var c1 = readable(p.primary, ['#ffffff'], 4.5, '#000000');
    if (dark && contrast(c1, surface) < 1.8) c1 = readable(mix(p.primary, '#ffffff', .7), ['#ffffff'], 4.5, '#000000');
    t['chart-1'] = c1; t['chart-2'] = t.success; t['chart-3'] = t.danger; t['chart-4'] = readable(p.neutral, ['#ffffff'], 4.5, '#000000');
    t['chart-lime'] = readable(p.accent, [surface], 1.6, end); t['on-media'] = '#ffffff';
    t.strong = dark ? t['text-primary'] : p.ink; t['on-strong'] = on(t.strong);
    t.footer = dark ? mix(night, '#000000', .8) : p.ink; t['on-footer'] = '#ffffff'; t['footer-muted'] = readable(mix(p.neutral, '#ffffff', .3), [t.footer], 4.5, '#ffffff');
    if (id === 'climeam' || !PALETTES[id]) Object.keys(BRAND.day).filter(function (k) { return !main || !/primary|chart/.test(k) || /text-primary/.test(k); }).concat(main ? [] : ['primary-soft', 'primary-line']).forEach(function (k) { var v = BRAND[dark ? 'night' : 'day'][k]; if (v) t[k] = v; });
    t.focus = t['primary-text'];
    return t;
  }

  if (!win) return { PALETTES: PALETTES, DEFAULTS: DEFAULTS, tokensFor: tokensFor, contrast: contrast };

  var doc = win.document.documentElement, dark = win.matchMedia('(prefers-color-scheme: dark)'), listeners = [];
  function clean(s) { s = s || {}; return { palette: PALETTES[s.palette] ? s.palette : DEFAULTS.palette, mode: ['light', 'dark', 'system'].indexOf(s.mode) > -1 ? s.mode : DEFAULTS.mode }; }
  function read() { try { return clean(JSON.parse(win.localStorage.getItem(KEY))); } catch (e) { return clean(); } }
  var state = read();
  // What staff chose for this part of the site. It is used by everyone who did not choose another palette in Settings.
  var base = { palette: DEFAULTS.palette, primary: '', force: false };
  function isDark(s) { return PALETTES[s.palette].always === 'dark' || s.mode === 'dark' || (s.mode === 'system' && dark.matches); }
  function apply() {
    var mine = !base.force && state.palette !== DEFAULTS.palette, id = mine ? state.palette : base.palette, d = isDark(state), t = tokensFor(id, d, mine ? '' : base.primary);
    Object.keys(t).forEach(function (k) { doc.style.setProperty('--color-' + k, t[k]); });
    doc.style.colorScheme = d ? 'dark' : 'light';
    doc.dataset.mode = d ? 'dark' : 'light'; doc.dataset.palette = id;
    listeners.forEach(function (f) { f(state); });
  }
  function set(next) {
    state = clean(Object.assign({}, state, next));
    try { win.localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* private window: the choice lasts for this visit */ }
    apply(); return state;
  }
  dark.addEventListener('change', apply); apply();
  return { PALETTES: PALETTES, DEFAULTS: DEFAULTS, tokensFor: tokensFor, get: function () { return Object.assign({}, state); }, set: set, reset: function () { return set(DEFAULTS); }, base: function (b, force) { b = { force: Boolean(force), palette: PALETTES[b.palette] ? b.palette : DEFAULTS.palette, primary: /^#[0-9a-f]{6}$/i.test(b.primary) ? b.primary : '' }; if (b.palette === base.palette && b.primary === base.primary && b.force === base.force) return; base = b; apply(); }, onChange: function (f) { listeners.push(f); } };
});
