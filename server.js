'use strict';
// Dutch Party: a board game on the TV, phones as controllers.
// One Node process holds every room in memory; player levels are saved to DATA_DIR/players.json.
//
// This file serves the pages and starts everything. The game is in lib/:
//   game.js       rounds, turns, minigames, results      questions.js  questions, levels, progress
//   sockets.js    what the TV and phones can send        rooms.js      rooms, game clock, sending
//   players.js    saved files and players                rules.js      the game's rules and settings

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const QR = require('qrcode');

const PORT = +process.env.PORT || 3000;
// A fingerprint of the game's code. Pages compare it when they (re)connect and reload themselves when
// it has changed, so a phone never keeps running an old version after an update.
const BUILD = (() => {
  const h = crypto.createHash('sha1');
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).forEach(e => {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f); else h.update(e.name).update(fs.readFileSync(f));
  });
  ['public', 'minigames', 'lib'].forEach(d => walk(path.join(__dirname, d)));
  h.update(fs.readFileSync(__filename));
  return h.digest('hex').slice(0, 10);
})();

require('./lib/players'); // sets up the data folder first, and converts old files
const { LEARNABLE } = require('./lib/rules');
const { setIo, rooms } = require('./lib/rooms');
const connect = require('./lib/sockets');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { connectionStateRecovery: { maxDisconnectionDuration: 2 * 60 * 1000 } });

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'phone.html')));
app.get('/tv', (req, res) => res.sendFile(path.join(__dirname, 'public', 'tv.html')));
app.get('/qr.svg', async (req, res) => {
  try {
    const svg = await QR.toString(String(req.query.t || '').slice(0, 300), { type: 'svg', margin: 1, color: { dark: '#0b1a3a', light: '#ffffff' } });
    res.type('image/svg+xml').send(svg);
  } catch (e) { res.status(400).end(); }
});
app.get('/config.json', (req, res) => res.json({ publicUrl: process.env.PUBLIC_URL || '', learning: LEARNABLE }));
app.get('/health', (req, res) => res.json({ ok: true, rooms: rooms.size }));
// Every game screen (public/games/*.js) in one script, so adding a game needs no new <script> tag.
const GAMES_DIR = path.join(__dirname, 'public', 'games');
app.get('/games.js', (req, res) => {
  const files = fs.readdirSync(GAMES_DIR).filter(f => f.endsWith('.js')).sort();
  res.type('js').set('Cache-Control', 'no-cache').send(files.map(f => `// ----- games/${f} -----\n` + fs.readFileSync(path.join(GAMES_DIR, f), 'utf8')).join('\n'));
});
app.use(express.static(path.join(__dirname, 'public')));

setIo(io);
connect(io, BUILD);

server.listen(PORT, () => {
  console.log('Dutch Party is running on port ' + PORT);
  console.log('Open http://<this-machine>:' + PORT + '/tv on the TV; phones join by scanning the QR code.');
});
