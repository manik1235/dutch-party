# Dutch Party: notes for working on this repo

A Mario Party-style language-learning game for a family. The board runs on a TV (a browser on a laptop), and every player uses their own phone as a controller. Plans and ideas live in [ROADMAP.md](ROADMAP.md); this file is how to work on the code.

## Running it

- **Start:** `npm install`, then `npm start`. The TV opens `http://<lan-ip>:3000/tv` and phones scan the QR code.
- **Fast testing:** `GAME_SPEED=4 npm start` makes every wait four times shorter.
- **Restarting:** after any change, restart the server. Open pages compare `BUILD` (a fingerprint of the code, sent as `build` on connect) and reload themselves when it changed.
- **Current host:** Andrew's Windows laptop (Node on Windows, not WSL). Later the home lab, with `docker compose up -d --build`.
- **Identity:** a phone's player id is kept in `sessionStorage` (per tab), and its settings in `localStorage`. If the id is lost, joining with the same name reclaims a disconnected player.

## Testing

- **After pulling a change to `package.json`:** `npm install`, or the checks won't start (the game itself only needs its three dependencies).
- **`npm run quick`** (under a minute) runs the fast checks:
  - `npm run lint` (ESLint): misspelt or missing names, unused code.
  - `scripts/check-locales.js`: every text key the code uses exists, in every language, with the same placeholders.
  - `scripts/check-styles.js`: no two game screens use the same class or animation name.
  - `scripts/test-progress.js`: spaced repetition, with a simulated learner.
  - `scripts/test-verbs.js`: every verb in `minigames/verbs.nl.js` against its explanation, and the answer options.
  - `scripts/test-server.js`: a damaged `players.json`, odd player names, and removing a player the game is waiting for.
- **`npm test`** (about 8 minutes) runs those, and then:
  - `scripts/bots.js`: starts its own server (spare port, temp data folder) and plays a 15-round game with bots on De grachten. Every minigame runs, plus duels, the drawbridge, pause from phones, a late joiner, a removed player, the practice round, saved progress, back to the lobby, and minigame mode. If there are ever more than 15 minigames, raise `ROUNDS`.
  - `npm run screens` (`scripts/test-screens.js`): plays every minigame and a short board game in Edge or Chrome, with real TV and phone pages. It finds page errors, screens that spill over, animations that replay on every redraw, and trouble with a phone whose clock is wrong. It's skipped, with a message, if there's no browser (`BROWSER_PATH` sets another one).
- **One minigame, quickly:** `node scripts/bots.js --only hide` and `node scripts/test-screens.js --only hide` (or `--only hide,lingo`; `board` for the board game). Bots also take `--players`, `--rounds`, `--board` and `--speed`.
- **Looking at a screen:** `node scripts/test-screens.js --only hide --shots shots` saves a picture of every phase on the TV and phones. The checks can't tell whether something looks good, so look at them after any visual change (and don't commit them).
- **Sound problems:** `/soundcheck.html` tests the TV's audio and voice. Check the TV's mute (the M key) first: last time, that was it.
- **Before committing:** `npm run quick`, and `npm test` for anything that touches the game. Commit with a message that says what changed and why.

## How the code is laid out

- **The server decides everything:** dice, questions, answers, scores and levels. Phones and the TV only display state and send taps. Never trust a value from a phone.
- **`server.js`:** serves the pages and starts everything; the game itself is in `lib/`.
  - `lib/game.js`: rounds of turns, forks, the star, minigames (`minigame()`, `gameContext()`, `g.taps()`), the results, back to the lobby.
  - `lib/sockets.js`: every message the TV (`host:…`) and the phones (`p:…`) can send, checked and handled.
  - `lib/rooms.js`: rooms and their public state, the game clock, sending (`push`, `fx`, `tv`, `send`) and waiting for input (`wait`, `resolve`).
  - `lib/questions.js`: questions at a player's level, grading and levels, learning progress.
  - `lib/players.js`: the saved files (words, sentences, players) and player settings.
  - `lib/rules.js`: the rules and settings (levels, costs, languages, round choices).
  - `lib/util.js`: `rnd`, `pick`, `shuffle`, `id`.
  - Which file requires which: `sockets` → `game` → `questions` → `rooms` → `players` → `rules`. A file never requires one to its left, so there are no require loops.
- **Each room has a game clock**, `clock(r)`, which stops while the game is paused. Use `sleep(r, ms)`, `wait(r, key, ms)` and `clock(r)` for game timing, never `setTimeout` or `Date.now()`, or that timer won't freeze when the game is paused.
- **The server's time and a screen's time are different clocks.** A phone can be minutes off, and the TV will be a different machine from the server in the home lab. Never compare a time in the state with `Date.now()` on a page. To show something for a moment, use `UI.age(key)` (how long ago this screen first saw it, with the server's time as part of the key). For what players can do, send it in the state (like `cook.busy`).
- **A room's game fields** are listed once, in `freshGame()` in `lib/rooms.js`, which resets them at the start of a game and in the lobby. Add new ones there.
- **Waiting for a player:** `wait()` keys end in `:` + the player's id (`roll:…`, `fork:…`), so removing that player ends the wait. After it, check they're still in `r.players`.
- **Errors:** in a message from a page, they're logged and the game goes on (`guarded()` in `lib/sockets.js`). In the game itself, the room goes back to the lobby.
- **`r.gen` changes when a game ends or returns to the lobby.** Long-running game code checks `alive()` after every `await`.
- **Waiting for the TV's voice:** `speak(r, text)` (or `g.speak`) says something on the TV and waits until the TV reports it finished (`host:said`, at most 7 s). Use it before anything that would cut the voice off, such as names before a duel. `tv(r, { say })` just speaks and carries on.
- **Waiting for everyone:** when a minigame waits for each player (Vervoeg!'s Ready), set `r.onSkip` so the TV's Skip/Next button can move on. Clear it when the wait is over.
- **Pausing** works from the TV and from any phone. A change is ignored for `PAUSE_SETTLE` (1.2 s) after the last one, so two people tapping at once don't flip it back and forth.
- **Minigame mode** (`host:play` → `runMinigame()`): one minigame with the players in the lobby, 5 coins each, straight back to the lobby. `r.solo` is the minigame's id. It never shows the board. Learning progress still counts.
- **`minigames/`:** one file per minigame: its rules, on the server. `minigames/index.js` lists them and describes the shape of a minigame. `run(g)` gets the game context, `gameContext()` in `lib/game.js`.
- **`public/games/`:** one file per minigame screen: what the TV and the phones show. `Games` in `public/common.js` describes the shape. The server sends them all as `/games.js`. Screens that aren't minigames live here too (`pass.js`). The tile floor and the sentence bridge share one screen (`crossing.js`) and one engine (`minigames/crossing.js`).
- **`public/tv.html`, `tv.js`:** the TV. Lobby, board, standings, the minigame intro and results, the shared (community) sounds and the Dutch voice.
  - `#stage` is a full-screen layer over the board. It's used for the intro, games whose screen is `full`, minigame mode, and the results (`miniend`, `end`). Everything else is the centre panel `#center` over the board.
  - **`#stage` is redrawn on every state update** (at least once a second while a timer runs). A CSS animation on something in it would replay on every redraw, so `keepMotion()` in `tv.js` carries animations on from where they were. It leaves alone anything with its own `animation-delay` in a `style` attribute. Transitions don't survive a redraw (see `slideBikes()` in `race.js`).
- **`public/phone.html`, `phone.js`:** the controller. Each player's own sounds and vibration play here. Also the pause button and the "Practise my tricky words" round in My words (`p:practice`, handled by `practiceNext()`/`practiceAnswer()` in `lib/questions.js`: no coins or levels).
- **`public/common.js`:** shared by both pages. Characters (SVG faces), sound effects (Web Audio, no files), the `Voice` helper, and the `Games` registry.
- **`public/music.js`:** background music for the TV (a small Web Audio sequencer). `track()` in `tv.js` picks the track: a minigame's own `music`, or `MUSIC` for the board.
- **The rest of `lib/`:**
  - `boards.js`: the boards, their forks and landmarks.
  - `progress.js`: learning progress (spaced repetition).
  - `teams.js`: splitting players into teams, team names per learning language.
  - `data.js`: reading, converting and backing up the saved files. Also `withBuiltIn()`, which fills in pictures and topics an older word list is missing.

### Messages

- **From the server:**
  - `state`: the whole public state, to everyone in a room.
  - `q` and `res`: a question and its result, to one phone.
  - `fx`: a sound, vibration and toast, to one phone.
  - `tv`: a sound or a word to speak, to the TV. Game screens see these too, through `onTv`.
- **From the phones:** most actions have their own event (`p:roll`, `p:answer`, `p:fork`…). Every tap inside a minigame is `p:tile`, with an object the minigame defines. It arrives at `onTap` in `g.taps()` (or `r.tap`), only when the game isn't paused.
- **Secrets:** `state` goes to every phone, so anything in it can be seen with the browser's developer tools. Examples are the hider's spot (`hide.mine`) and the drawer's word (`draw.word`); the screens just don't show them. That's fine for a family game. Question answers stay on the server (`q` goes to one phone). Under `DP_TEST=1` (only the bots set it), some answers are added to the state so the bots can play well.

## Adding a minigame

1. **`minigames/<id>.js`:** the rules. Copy a similar game.
   - Use `g.taps({ until, onTap, onTick })` for the waiting loop. It handles the pause, the countdown on the TV, the last-seconds tick, and clearing up.
   - Use `g.seconds(n)` for every time limit. It respects each player's "more time" setting.
   - For a word everyone shares, use `g.sharedWord(pool, used)`: it favours what the players present are learning. When a player shows they know a word (spelled it, recognised it), call `g.practised(p, word)` so it counts towards their progress. Only count successes, and only a player's own.
   - Put the game's state in `r.mini.<something>` and set `r.phase` to the game's phase.
   - Add `module.exports.test = { play, check, done }` at the end, for the bots.
2. **`minigames/index.js`:** add it to the list. Set `sides`, `minPlayers` and `learning` if they apply.
3. **`public/games/<id>.js`:** `Games.add({ id, phases, tv, phone })`, with the CSS for each page inside. All games' styles are on the page together, so give classes and `@keyframes` names no other game uses. No other file in `public/` needs to change.
4. **`public/locales/en.json` and `nl.json`:** `mini.<id>.title`, `msg.mini<Id>`, `tv.<id>Intro` and `ph.<id>Intro`, plus the game's own texts.
5. **Test it:**
   - `node scripts/bots.js --only <id>`, then `node scripts/test-screens.js --only <id> --shots shots`, and look at the pictures.
   - Then run the full `npm test`.
6. **Docs:** a line in README.md (the game list) and ROADMAP.md (tick it off). Also a line here, if it has a trick worth knowing.

### Minigames with a trick worth knowing

- **Crossings** (`floor`, `bridge`, phase `tiles`): everyone has to pick the same piece, and keep it for `AGREE_MS`, before it lands. The countdown stops while a piece is reeled in.
- **Woordregen** (`rain`): every update carries `rain.now` (the game clock). The TV places each word from its age, so the words keep falling smoothly and stop when paused.
- **Teken het** (`draw`): the drawer's strokes go straight to the TV as `tv({ ink })`, kept out of the state. The TV's `Ink` keeps them, so redrawing the screen doesn't lose the drawing.
- **Vervoeg!** (`conj`): the forms come from `minigames/verbs.nl.js`, written by hand; the rules only *explain* them. `scripts/test-verbs.js` (part of `npm test`) checks that each verb's explanation builds exactly its stem and forms, so add verbs there with their `why`, and run it.
- **Verstoppertje** (`hide`): the scene is written in Dutch, so it has `learning: ['nl']` and `nextMinigame()` (in `lib/game.js`) skips it in other rooms. Each round is a room or a garden (`scene`), and each thing lists the scenes it fits in. The TV shows only the latest guess; the full warm/cold list is on the phones.

### The board

- **Space types and their rules** are in `turn()` in `lib/game.js`; the boards are in `lib/boards.js`. A new space type also needs a label (`spaceLabel()` in `tv.js`) and a colour in `tv.html` (`.sp.<type>`), and should have a pattern or symbol, not only a colour.
- **Duels** (`duel()`) ask both players about the same word at the same time, each at their own level, with `ctx: 'duel'`. The TV's centre panel for them is `public/games/duel.js`.
- **The drawbridge** (`bridgeRound()`, at the start of each round) is on boards with a `bridge`. While it's open, `chooseWay()` sends players the other way without asking.
- **Announcements between turns** use phase `turn` with no `turn` player. The TV's `announcement()` and the phone show `r.msg`.

### Easter egg

`seasonPass()` in `lib/game.js` shows a joke "Gouden Klomp Pass" store screen once, after the first turn of any player whose name contains "Aydan" (he asked whether the game would get a season pass). Nothing can be bought. Either button, or Skip, carries on. It's remembered as `seasonPass: true` in that player's profile in `data/players.json`; delete that to see it again. Keep it out of README.md, so it stays a surprise.

## Housekeeping review

Every so often, check that this file and the code's layout still fit how the game has grown. It's cheap, and it keeps the next session from working from stale notes.

- **When:** at the start of a session, run `git log --oneline <hash>..HEAD | wc -l` with the hash below. At 15 commits or more, do the review before (or alongside) the next task. Also do it after adding three or more minigames in a row, or when any one file passes about 700 lines.
- **What:**
  1. Read this file against the code. Fix anything stale, and add tricks learnt since (a bug that took a while to find is usually one).
  2. Look at file sizes (`wc -l lib/*.js public/*.js minigames/*.js public/games/*.js`) and repeated code across minigames. Suggest a split or a shared helper only where it would make the next change easier.
  3. Check README.md and ROADMAP.md are current.
  4. Present the findings to Andrew before changing code. Updating this file alone needs no approval.
- **Then** update the line below with today's date and the new HEAD.

Last review: 2026-12-21, at commit 790f7ea (findings fixed in the commits right after it).

## Saved data in `data/` (not in git)

- **Saving is careful, and should stay so:** `writeJson()` in `lib/data.js` writes a new file and swaps it in. `players.backup.json` is a copy made at every start. A damaged `players.json` is kept as `players.damaged-<date>.json`, and the backup is used.
- **`players.json`:** players saved by name, with a level per learning language (`{ "levels": { "nl": 3 } }`). Learning progress is in `progress[lang][wordId]`.
- **`words.json`:** the editable word list, copied from `words.default.json` on first start. Each word is a concept with a permanent `id`, a level and its form per language code, for example `{ "id": "dog", "lvl": 1, "nl": "hond", "en": "dog" }`. It can also have `img`, `tags` and `core`. `npm run update-words` adds new built-in words to an existing list.
- **`sentences.json`:** sentences for the sentence bridge, in the same format.
- **Old files:** `lib/data.js` converts old formats and keeps a `.before-<date>` backup. Never break an existing file format without a conversion like this.

## Rules of thumb

- **Languages have roles:** `p.learning`, `p.speaks` (their own) and `r.common` (the TV's language). `makeQuestion` builds questions from these, never from fixed `nl`/`en`. Shared prompts use `roomLearning(r)`.
- **Sound has two places:** a player's own events (coins, their turn, right and wrong) play on their phone. Shared moments (dice, minigames, results, spoken words) play on the TV.
- **Difficulty is per player and based on skill, never age.** A player's level sets the number of choices, the time limit and the word pool. A shared prompt can't vary by player, so vary the options and time limit instead.
- **Accessibility is part of every feature:**
  - Never use colour as the only signal.
  - Every spoken word also appears as text somewhere.
  - Tap targets are at least 44px.
  - Honour `prefers-reduced-motion`.
  - Every time limit for answering respects "more time" (`g.seconds()` and `makeQuestion` do this). Not yet: the 30 seconds of Snel, snel! as a whole (each question in it does), and the waits for rolling, buying a star and choosing a way.
  - Phone screens announce changes through `UI.announce()` (a screen-reader live region), not by making the whole screen live.
- **Text players see lives in `public/locales/<lang>.json`, never in code:**
  - **In the browser:** use `I18N.t('key', { name, n })`, or `data-i18n="key"` (and `data-i18n-aria`, `-alt`, `-title`, `-placeholder`) in HTML.
  - **On the server:** never build sentences. Send `M('msg.key', params)` for `r.msg`, `fx(p, sound, 'fx.key', params)` for toasts, and `{ err: M('err.key') }` for errors. Each screen renders them in its own language.
  - **Plurals:** use an object of plural forms chosen by `{n}`. For ordinals, use `I18N.ordinal(n)`.
  - **New keys:** add every key to `en.json` and `nl.json`, even as a rough draft. `npm test` fails if one is missing.
  - **Questions:** questions carry `from`, `to` and `learning` codes. Label them with those, never assume Dutch → English.
- **No build step:** plain JavaScript in the browser, and CommonJS on the server. Keep dependencies few.
- **Escape on output:** any text from a player (names) or from `words.json` goes through `esc()` before it goes into HTML.
