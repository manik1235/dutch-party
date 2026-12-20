# Dutch Party: notes for working on this repo

A Mario Party-style language-learning game for a family. The board runs on a TV (a browser on a laptop), and every player uses their own phone as a controller. Plans and ideas live in [ROADMAP.md](ROADMAP.md); this file is how to work on the code.

## Running it

- **Start:** `npm install`, then `npm start`. The TV opens `http://<lan-ip>:3000/tv` and phones scan the QR code.
- **Fast testing:** `GAME_SPEED=4 npm start` makes every pause four times shorter.
- **Automated check:** `npm test` (`scripts/bots.js`) starts its own server on a spare port with a temp data folder and plays a whole game with bots: every phase, pause during a minigame, a late joiner, back to the lobby. Run it after every change.
- **Current host:** Andrew's Windows laptop (Node on Windows, not WSL). Later it moves to the home lab with `docker compose up -d --build`.
- **Restarting:** after any change to `server.js`, restart the server. Reload the TV and phones after changes in `public/`.

## How the code is laid out

- **`server.js`:** runs the game and holds all of its state and rules.
  - **The server decides everything:** dice, questions, answers, scores and levels. Phones and the TV only display state and send taps. Never trust a value from a phone.
  - **Each room has a game clock**, `clock(r)`, which stops while the game is paused. Always use `sleep(r, ms)`, `wait(r, key, ms)` and `clock(r)` for game timing, never `setTimeout` or `Date.now()`, or that timer won't freeze when the game is paused.
  - **`r.gen` changes when a game ends or returns to the lobby.** Long-running game code checks `alive()` after every `await`.
- **`public/tv.html` and `tv.js`:** the board, standings, shared (community) sounds and the Dutch voice.
- **`public/phone.html` and `phone.js`:** the controller. Each player's own sounds and vibration play here.
- **`public/common.js`:** shared characters (SVG faces), level names, sound effects (Web Audio, no files) and the `Voice` helper.
- **Messages:** the server sends `state` (the whole public state, to everyone in a room), `q`/`res` (a question and its result, to one phone), `fx` (a sound, vibration and toast, to one phone) and `tv` (a sound or word to speak, to the TV).
- **Saved data in `data/`** (not in git):
  - `players.json`: each player's level, saved by name.
  - `words.json`: the editable word list, copied from `words.default.json` on first start.

## Rules of thumb

- **Sound has two places:** a player's own events (coins, their turn, right and wrong answers) play on that player's phone, and shared moments (dice, minigames, results, spoken words) play on the TV.
- **Difficulty is per player and based on skill, never age.** Each player's level sets the number of choices, the time limit and the word pool. A shared prompt (like the TV speaking a word) can't vary by player, so vary the options and time limit instead.
- **Accessibility is part of every feature:**
  - Never use colour as the only signal.
  - Every spoken word also appears as text somewhere.
  - Tap targets are at least 44px.
  - Honour `prefers-reduced-motion`.
  - Anything with a timer needs to respect a future "more time" setting.
- **Text the players see should be ready to translate:** strings go into locale files (see the roadmap). Until that exists, keep new strings in one place per file rather than scattered through templates.
- **No build step:** plain JavaScript in the browser, and CommonJS on the server. Keep dependencies few.
- **Escape on output:** any text that came from a player (names) or from `words.json` goes through `esc()` before it goes into HTML.
- **Check before committing:**
  - Run `node --check` on every changed `.js` file.
  - Run `npm test`.
  - For anything visual, also play a round with `GAME_SPEED=4`, two phones and the TV.
  - Commit with a message that says what changed and why.
