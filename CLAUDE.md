# Dutch Party: notes for working on this repo

A Mario Party-style language-learning game for a family. The board runs on a TV (a browser on a laptop), and every player uses their own phone as a controller. Plans and ideas live in [ROADMAP.md](ROADMAP.md); this file is how to work on the code.

## Running it

- **Start:** `npm install`, then `npm start`. The TV opens `http://<lan-ip>:3000/tv` and phones scan the QR code.
- **Fast testing:** `GAME_SPEED=4 npm start` makes every pause four times shorter.
- **Automated check:** `npm test` runs `scripts/check-locales.js` (translations) and then `scripts/bots.js`, which starts its own server on a spare port with a temp data folder and plays a whole game with bots: every phase, pause during a minigame, a late joiner, back to the lobby. Run it after every change.
- **Current host:** Andrew's Windows laptop (Node on Windows, not WSL). Later it moves to the home lab with `docker compose up -d --build`.
- **Restarting:** after any change, restart the server. Open pages compare `BUILD` (a fingerprint of the code, sent as `build` on connect) and reload themselves when it changed.
- **Identity:** a phone's player id is kept in `sessionStorage` (per tab), and its settings in `localStorage`. If the id is lost, joining with the same name reclaims a disconnected player.

## How the code is laid out

- **`server.js`:** runs the game and holds all of its state and rules.
  - **The server decides everything:** dice, questions, answers, scores and levels. Phones and the TV only display state and send taps. Never trust a value from a phone.
  - **Each room has a game clock**, `clock(r)`, which stops while the game is paused. Always use `sleep(r, ms)`, `wait(r, key, ms)` and `clock(r)` for game timing, never `setTimeout` or `Date.now()`, or that timer won't freeze when the game is paused.
  - **`r.gen` changes when a game ends or returns to the lobby.** Long-running game code checks `alive()` after every `await`.
- **`public/tv.html` and `tv.js`:** the board, standings, shared (community) sounds and the Dutch voice.
- **`public/phone.html` and `phone.js`:** the controller. Each player's own sounds and vibration play here.
- **`minigames/`:** one file per minigame, listed in `minigames/index.js`, which explains the shape: `id`, `msg`, `roles`, `music`, `team` and `run(g)`. `g` is the game context from `gameContext()` in `server.js`. The team games (`floor`, `bridge`) share `minigames/crossing.js`, a river crossed left to right:
  - **Pieces:** each step has `cross.pieces` (the right one plus decoys), shown on the TV and every phone. Players pick with `p:tile {id: stepId, i}`; tapping again undoes. `cross.picks` maps player id to piece.
  - **Agreeing:** when every connected player has picked the same piece for `AGREE_MS`, it lands (`cross.landing`) and is judged. A wrong piece sinks (`sunk`) and picks reset. `r.onLeave` re-checks agreement when someone leaves.
  - **Chances:** 3 chances per stretch. A right answer after a mistake gives one back, and running out falls back to the last island with a new item. Islands are checkpoints.
  - **TV:** the crossing replaces the board with `crossingScreen()` in `tv.js`. A new minigame needs `mini.<id>.title`, `tv.<id>Intro` and `ph.<id>Intro` in the locale files.
- **`minigames/echo.js`:** spelling from sound (phase `echo`, state in `r.mini.echo`: each player's letters, what they've built, who's done). Shown in the board's centre panel on the TV and by `drawEcho()` on the phone. Taps use `p:tile` with `{ id, i }`, `{ undo }` or `{ clear }`.
- **`minigames/rain.js`:** Woordregen (phase `rain`, state in `r.mini.rain`). Drops carry their birth time on the game clock and every update carries `rain.now`, so the TV places each word from its age (a CSS animation with a negative delay) and it stops when paused. Topics come from `tags`, falling back to `words.default.json`'s tags for the same word id.
- **`minigames/koken.js`:** the cooking team game (phase `cook`, state in `r.mini.cook`). Recipes and Dutch plurals are in the file; ingredients are word-list entries with an `img`, falling back to `words.default.json` when a family's list doesn't have them yet. Taps come in through `p:tile` and `r.tap`, like the crossing. The TV screen is `cookScreen()` in `tv.js`, the phone's is `drawKitchen()` in `phone.js`. A team game can return `unit` (a locale key such as `tv.dishes`) for what its score counts.
- **`lib/teams.js`** and **`minigames/race.js`:** minigames with `sides: true` and `minPlayers` get teams made before their intro (`r.mini.sides`: name, colour, emblem, members), balanced by level with a snake draft; names are per learning language in `NAMES`. `nextMinigame()` picks only from the chosen games that fit the connected players, and returns null (no minigame that round) when none do; the TV may choose no minigames at all. Fietsrace (phase `race`) asks its own questions with `makeQuestion()` (answers kept server-side) and records them with `g.learnt()`.
- **`minigames/lingo.js`:** Lingo (phase `lingo`, state in `r.mini.lingo`: rows with marks, the live draft, whose turn and who types, `known` letters for the keyboard). Keys come in as `p:tile { id: turnId, key }` (a letter, `ij`, `back` or `enter`), only from the current typist. `mark()` does the green/yellow/grey marking.
- **`minigames/draw.js`:** Teken het (phase `draw`). The drawer's strokes come in as `p:tile { id, ink }` and go straight to the TV as `tv({ ink })` (kept out of the shared state); the TV's `Ink` keeps them so redraws don't lose the drawing. Drawable words are the ones with a picture (`img`, falling back to the built-in list's).
- **Easter egg:** `seasonPass()` in `server.js` shows a joke "Gouden Klomp Pass" store screen once, after the first turn of any player whose name contains "Aydan" (he asked whether the game would get a season pass). Nothing can be bought; either button or Skip carries on. It's remembered as `seasonPass: true` in that player's profile in `data/players.json`; delete that to see it again.
- **`lib/boards.js`:** the boards. Each space has a `type` and `next` (one space, or two at a fork); `forks` names the ways (Dutch and English) and `landmarks` lists Dutch-named things near spaces. `layout: 'grid'` is drawn as the classic ring of tiles, `'free'` places spaces at `x`, `y` (percent). The server moves players along `next` (`chooseWay()` asks at a fork, phase `fork`, `p:fork`); the TV's `buildBoard()`/`renderBoard()` draw both layouts, and `camera()` and `dayNight()` work on either.
- **`lib/progress.js`:** learning progress (spaced repetition). `record()` after each answer (called from `learnt()` in `server.js`), `choose()` picks the next word in `makeQuestion()`, `levelPool()` adds unknown core words from easier levels, `summary()` feeds the phone's "My words" (`p:progress`). Progress lives in `profile.progress[lang][wordId]`; `scripts/test-progress.js` checks it with a simulated learner.
- **`scripts/update-words.js`** (`npm run update-words`): adds new built-in words and core marks to an existing `data/words.json`.
- **`sentences.default.json` → `data/sentences.json`:** sentences for the sentence bridge, in the same format as the words.
- **`public/music.js`:** background music for the TV (a small Web Audio sequencer with lobby, board and minigame tracks). `MUSIC` in `tv.js` picks the track for each phase. Keep it silent during anything that depends on hearing a word.
- **`public/common.js`:** shared characters (SVG faces), level names, sound effects (Web Audio, no files) and the `Voice` helper.
- **Messages:** the server sends `state` (the whole public state, to everyone in a room), `q`/`res` (a question and its result, to one phone), `fx` (a sound, vibration and toast, to one phone) and `tv` (a sound or word to speak, to the TV).
- **Saved data in `data/`** (not in git):
  - `players.json`: players saved by name, with a level per learning language: `{ "levels": { "nl": 3 } }`.
  - `words.json`: the editable word list, copied from `words.default.json` on first start. Each word is a concept with a permanent `id`, a level and its form per language code: `{ "id": "dog", "lvl": 1, "nl": "hond", "en": "dog" }`.
  - `lib/data.js` reads both files and converts old formats, keeping a `.before-<date>` backup. Never break an existing file format without a conversion like this.
- **Language roles:** `p.learning`, `p.speaks` (own) and `r.common` (the TV's language). `makeQuestion` builds questions from these, never from fixed `nl`/`en`. Shared prompts (like the listening game) use `roomLearning(r)`, and `MINIGAMES` declares which language goes where for each minigame.

## Rules of thumb

- **Sound has two places:** a player's own events (coins, their turn, right and wrong answers) play on that player's phone, and shared moments (dice, minigames, results, spoken words) play on the TV.
- **Difficulty is per player and based on skill, never age.** Each player's level sets the number of choices, the time limit and the word pool. A shared prompt (like the TV speaking a word) can't vary by player, so vary the options and time limit instead.
- **Accessibility is part of every feature:**
  - Never use colour as the only signal.
  - Every spoken word also appears as text somewhere.
  - Tap targets are at least 44px.
  - Honour `prefers-reduced-motion`.
  - Anything with a timer respects the player's "more time" setting (`p.more`, 0/50/100%). Question times already come from `makeQuestion`; any new timer must scale the same way.
  - Phone screens announce changes through `announce()` (a screen-reader live region), not by making the whole screen live.
- **Text players see lives in `public/locales/<lang>.json`, never in code:**
  - **In the browser:** use `I18N.t('key', { name, n })`, or `data-i18n="key"` (and `data-i18n-aria`, `-alt`, `-title`, `-placeholder`) in HTML.
  - **On the server:** never build sentences. Send `M('msg.key', params)` for `r.msg`, `fx(p, sound, 'fx.key', params)` for toasts, and `{ err: M('err.key') }` for errors, and each screen renders them in its own language.
  - **Plurals:** use an object of plural forms chosen by `{n}`. For ordinals use `I18N.ordinal(n)`.
  - **New keys:** add every new key to `en.json` and `nl.json` (even as a rough draft). `npm test` fails if a key or placeholder is missing.
  - **Questions:** questions carry `from`, `to` and `learning` language codes. Label them with those codes, never assume Dutch → English.
- **No build step:** plain JavaScript in the browser, and CommonJS on the server. Keep dependencies few.
- **Escape on output:** any text that came from a player (names) or from `words.json` goes through `esc()` before it goes into HTML.
- **Check before committing:**
  - Run `node --check` on every changed `.js` file.
  - Run `npm test`.
  - For anything visual, also play a round with `GAME_SPEED=4`, two phones and the TV.
  - Commit with a message that says what changed and why.
