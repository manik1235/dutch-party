'use strict';
// Small helpers used all over the server.

const crypto = require('crypto');

const rnd = n => Math.floor(Math.random() * n);
const pick = a => a[rnd(a.length)];
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
// A random id, n bytes as hex: room keys, player ids, question ids.
const id = n => crypto.randomBytes(n).toString('hex');

module.exports = { rnd, pick, shuffle, id };
