// Interface text in several languages. Each screen (the TV, every phone) picks its own language.
//
//   I18N.t('msg.rolled', { name: 'Anna', n: 4 })   -> "Anna rolled 4"
//   I18N.msg({ k: 'msg.rolled', p: {...} })        -> the same, for message objects sent by the server
//   <b data-i18n="tv.start"></b>                    -> filled in by I18N.apply()
//   data-i18n-aria / -alt / -title / -placeholder  -> the same for attributes
//
// Text lives in /locales/<lang>.json. A value can be a string with {placeholders}, or an object of
// plural forms ("one", "other", …) chosen with the number in {n}. Missing keys fall back to English.
const I18N = (() => {
  let lang = 'en';
  let dict = {};
  let base = {};
  let langs = { en: 'English' };
  const listeners = [];

  async function load(code) {
    const r = await fetch('/locales/' + code + '.json');
    if (!r.ok) throw new Error('No locale file for ' + code);
    return r.json();
  }
  const fill = (s, p) => String(s).replace(/\{(\w+)\}/g, (m, k) => (p && p[k] != null ? p[k] : m));

  function t(key, p) {
    let v = key in dict ? dict[key] : base[key];
    if (v == null) { console.warn('Missing text:', key); return key; }
    if (typeof v === 'object') {
      const form = new Intl.PluralRules(lang).select(Number(p && p.n) || 0);
      v = v[form] != null ? v[form] : v.other;
    }
    return fill(v, p);
  }
  function ordinal(n) {
    const forms = dict.ordinal || base.ordinal || { other: '{n}' };
    const form = new Intl.PluralRules(lang, { type: 'ordinal' }).select(n);
    return fill(forms[form] != null ? forms[form] : forms.other, { n });
  }
  // A message from the server: { k: key, p: params }.
  function msg(m) {
    if (!m) return '';
    if (typeof m === 'string') return m;
    return t(m.k, m.p);
  }
  function apply(root) {
    root = root || document;
    root.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    for (const attr of ['aria', 'alt', 'title', 'placeholder']) {
      const name = attr === 'aria' ? 'aria-label' : attr;
      root.querySelectorAll('[data-i18n-' + attr + ']').forEach(el => el.setAttribute(name, t(el.getAttribute('data-i18n-' + attr))));
    }
    document.documentElement.lang = lang;
  }
  async function use(code) {
    if (!langs[code]) code = 'en';
    if (!Object.keys(base).length) base = await load('en');
    dict = code === 'en' ? base : await load(code).catch(() => base);
    lang = code;
    apply();
    listeners.forEach(f => f(lang));
  }
  async function init(saved) {
    try { langs = await (await fetch('/locales/index.json')).json(); } catch (e) { /* English only */ }
    await use(saved && langs[saved] ? saved : 'en');
    return lang;
  }
  function options(selected) {
    return Object.entries(langs).map(([c, n]) => `<option value="${c}"${c === selected ? ' selected' : ''}>${n}</option>`).join('');
  }
  return { t, msg, ordinal, apply, use, init, options, onChange: f => listeners.push(f), get lang() { return lang; }, get langs() { return langs; } };
})();
