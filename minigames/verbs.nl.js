'use strict';
// Dutch verbs in the present tense, for Vervoeg! (minigames/conj.js). Written out by hand and checked,
// so every form is right; the game uses these forms, and the rules below only explain them.
//
//   inf     the infinitive (the whole verb)
//   en      its meaning
//   lvl     1: regular, no spelling change   2: a spelling change in the stem   3: dt, short or irregular
//   forms   [ik, jij, hij, wij, jullie, zij]
//   stem    the stem (ik-form) of a regular verb
//   why     how the stem is spelled, for the explanation:
//             double  a long vowel is written double once the syllable closes (lopen → loop)
//             single  a double consonant becomes single at the end (zitten → zit)
//             vf      v becomes f at the end (leven → leef)
//             zs      z becomes s at the end (lezen → lees)
//             short   a short verb: the stem is the infinitive without -n (gaan → ga)
//   endsT   the stem already ends in t, so jij/hij add nothing (zit, eet)
//   dt      the stem ends in d, so jij/hij get d + t (wordt)
//   irregular  learn by heart; no rule explains it. note: what to remember (a locale key, conj.note.<inf>),
//              traps: the mistakes people make with it, as wrong options

const VERBS = [
  // Level 1: stem = infinitive without -en, jij/hij + t.
  { inf: 'werken', en: 'to work', lvl: 1, forms: ['werk', 'werkt', 'werkt', 'werken', 'werken', 'werken'], stem: 'werk' },
  { inf: 'drinken', en: 'to drink', lvl: 1, forms: ['drink', 'drinkt', 'drinkt', 'drinken', 'drinken', 'drinken'], stem: 'drink' },
  { inf: 'helpen', en: 'to help', lvl: 1, forms: ['help', 'helpt', 'helpt', 'helpen', 'helpen', 'helpen'], stem: 'help' },
  { inf: 'kijken', en: 'to look, to watch', lvl: 1, forms: ['kijk', 'kijkt', 'kijkt', 'kijken', 'kijken', 'kijken'], stem: 'kijk' },
  { inf: 'denken', en: 'to think', lvl: 1, forms: ['denk', 'denkt', 'denkt', 'denken', 'denken', 'denken'], stem: 'denk' },
  { inf: 'zingen', en: 'to sing', lvl: 1, forms: ['zing', 'zingt', 'zingt', 'zingen', 'zingen', 'zingen'], stem: 'zing' },
  { inf: 'springen', en: 'to jump', lvl: 1, forms: ['spring', 'springt', 'springt', 'springen', 'springen', 'springen'], stem: 'spring' },
  { inf: 'fietsen', en: 'to cycle', lvl: 1, forms: ['fiets', 'fietst', 'fietst', 'fietsen', 'fietsen', 'fietsen'], stem: 'fiets' },
  { inf: 'luisteren', en: 'to listen', lvl: 1, forms: ['luister', 'luistert', 'luistert', 'luisteren', 'luisteren', 'luisteren'], stem: 'luister' },
  { inf: 'drukken', en: 'to press', lvl: 1, forms: ['druk', 'drukt', 'drukt', 'drukken', 'drukken', 'drukken'], stem: 'druk', why: ['single'] },
  // Level 2: the stem's spelling changes.
  { inf: 'lopen', en: 'to walk', lvl: 2, forms: ['loop', 'loopt', 'loopt', 'lopen', 'lopen', 'lopen'], stem: 'loop', why: ['double'] },
  { inf: 'spelen', en: 'to play', lvl: 2, forms: ['speel', 'speelt', 'speelt', 'spelen', 'spelen', 'spelen'], stem: 'speel', why: ['double'] },
  { inf: 'maken', en: 'to make', lvl: 2, forms: ['maak', 'maakt', 'maakt', 'maken', 'maken', 'maken'], stem: 'maak', why: ['double'] },
  { inf: 'slapen', en: 'to sleep', lvl: 2, forms: ['slaap', 'slaapt', 'slaapt', 'slapen', 'slapen', 'slapen'], stem: 'slaap', why: ['double'] },
  { inf: 'wonen', en: 'to live (somewhere)', lvl: 2, forms: ['woon', 'woont', 'woont', 'wonen', 'wonen', 'wonen'], stem: 'woon', why: ['double'] },
  { inf: 'koken', en: 'to cook', lvl: 2, forms: ['kook', 'kookt', 'kookt', 'koken', 'koken', 'koken'], stem: 'kook', why: ['double'] },
  { inf: 'zitten', en: 'to sit', lvl: 2, forms: ['zit', 'zit', 'zit', 'zitten', 'zitten', 'zitten'], stem: 'zit', why: ['single'], endsT: true },
  { inf: 'eten', en: 'to eat', lvl: 2, forms: ['eet', 'eet', 'eet', 'eten', 'eten', 'eten'], stem: 'eet', why: ['double'], endsT: true },
  { inf: 'praten', en: 'to talk', lvl: 2, forms: ['praat', 'praat', 'praat', 'praten', 'praten', 'praten'], stem: 'praat', why: ['double'], endsT: true },
  { inf: 'wachten', en: 'to wait', lvl: 2, forms: ['wacht', 'wacht', 'wacht', 'wachten', 'wachten', 'wachten'], stem: 'wacht', endsT: true },
  { inf: 'zetten', en: 'to put', lvl: 2, forms: ['zet', 'zet', 'zet', 'zetten', 'zetten', 'zetten'], stem: 'zet', why: ['single'], endsT: true },
  { inf: 'leggen', en: 'to lay, to put', lvl: 2, forms: ['leg', 'legt', 'legt', 'leggen', 'leggen', 'leggen'], stem: 'leg', why: ['single'] },
  { inf: 'zeggen', en: 'to say', lvl: 2, forms: ['zeg', 'zegt', 'zegt', 'zeggen', 'zeggen', 'zeggen'], stem: 'zeg', why: ['single'] },
  { inf: 'leven', en: 'to live', lvl: 2, forms: ['leef', 'leeft', 'leeft', 'leven', 'leven', 'leven'], stem: 'leef', why: ['vf', 'double'] },
  { inf: 'geven', en: 'to give', lvl: 2, forms: ['geef', 'geeft', 'geeft', 'geven', 'geven', 'geven'], stem: 'geef', why: ['vf', 'double'] },
  { inf: 'schrijven', en: 'to write', lvl: 2, forms: ['schrijf', 'schrijft', 'schrijft', 'schrijven', 'schrijven', 'schrijven'], stem: 'schrijf', why: ['vf'] },
  { inf: 'lezen', en: 'to read', lvl: 2, forms: ['lees', 'leest', 'leest', 'lezen', 'lezen', 'lezen'], stem: 'lees', why: ['zs', 'double'] },
  { inf: 'reizen', en: 'to travel', lvl: 2, forms: ['reis', 'reist', 'reist', 'reizen', 'reizen', 'reizen'], stem: 'reis', why: ['zs'] },
  // Level 3: dt, short verbs, and verbs to learn by heart.
  { inf: 'worden', en: 'to become', lvl: 3, forms: ['word', 'wordt', 'wordt', 'worden', 'worden', 'worden'], stem: 'word', dt: true },
  { inf: 'vinden', en: 'to find', lvl: 3, forms: ['vind', 'vindt', 'vindt', 'vinden', 'vinden', 'vinden'], stem: 'vind', dt: true },
  { inf: 'antwoorden', en: 'to answer', lvl: 3, forms: ['antwoord', 'antwoordt', 'antwoordt', 'antwoorden', 'antwoorden', 'antwoorden'], stem: 'antwoord', dt: true },
  { inf: 'rijden', en: 'to ride, to drive', lvl: 3, forms: ['rijd', 'rijdt', 'rijdt', 'rijden', 'rijden', 'rijden'], stem: 'rijd', dt: true },
  { inf: 'gaan', en: 'to go', lvl: 3, forms: ['ga', 'gaat', 'gaat', 'gaan', 'gaan', 'gaan'], stem: 'ga', why: ['short'] },
  { inf: 'doen', en: 'to do', lvl: 3, forms: ['doe', 'doet', 'doet', 'doen', 'doen', 'doen'], stem: 'doe', why: ['short'] },
  { inf: 'staan', en: 'to stand', lvl: 3, forms: ['sta', 'staat', 'staat', 'staan', 'staan', 'staan'], stem: 'sta', why: ['short'] },
  { inf: 'zijn', en: 'to be', lvl: 3, forms: ['ben', 'bent', 'is', 'zijn', 'zijn', 'zijn'], irregular: true, note: true, traps: ['bennen'] },
  { inf: 'hebben', en: 'to have', lvl: 3, forms: ['heb', 'hebt', 'heeft', 'hebben', 'hebben', 'hebben'], irregular: true, note: true },
  { inf: 'mogen', en: 'to be allowed to', lvl: 3, forms: ['mag', 'mag', 'mag', 'mogen', 'mogen', 'mogen'], irregular: true, note: true, traps: ['magt', 'mogt'] },
];

// The pronouns, in table order. Third person: hij (zij/het go the same way); plural zij = they.
const PRONOUNS = ['ik', 'jij', 'hij', 'wij', 'jullie', 'zij'];

module.exports = { VERBS, PRONOUNS };
