# Dutch Party

A Mario Party-style word game for learning Dutch together. The board runs on the TV, and everyone plays on their own phone. No accounts and no app to install: phones join by scanning a QR code.

## Run it

You need Docker on the home lab machine.

```sh
docker compose up -d --build
```

Then:

1. On the laptop that's plugged into the TV, open `http://<home-lab-address>:3000/tv` and press **Start**. Use Edge or Chrome, so you get a good Dutch voice.
2. Everyone scans the QR code on the TV with their phone, or goes to `http://<home-lab-address>:3000` and types the room code.
3. Each player picks a character and a starting level, then the TV presses **Start game**.

Someone arriving late can still join: press **Join** on the TV (or J) to show the QR code full screen. New players start with 5 coins and play from the next turn.

Open the TV page with the home lab's network address (like `192.168.1.20`), not `localhost`. The QR code is built from that address, and phones can't reach `localhost`.

Without Docker, with Node 18 or newer:

```sh
npm install
npm start
```

## How a game goes

- **Turns:** players roll the dice on their phone and their character moves on the TV.
  - **Blue (+3):** gain 3 coins.
  - **Red (−3):** lose 3 coins.
  - **Orange (?):** answer a question at your level for 5 coins.
  - **Purple (⚔), a duel:** you against another player, picked at random. The TV says a Dutch word and you both pick its meaning on your phone, each at your own level. The fastest right answer takes 3 coins from the other. The TV calls it in Dutch (*Duel! Anna tegen Bram!*, *Anna wint!*), with the meaning underneath.
- **Star:** one space has a glowing star. Pass or land on it with 10 coins and you can buy it, and the star then moves somewhere else.
- **Boards:** choose one in the lobby.
  - **Classic:** a ring of 24 tiles.
  - **De grachten (the canals):** a loop along the Amsterdam quays with two forks, where you choose a way on your phone: *langs de gracht* (the long way, more spaces) or *over de brug* (shorter, but with a red space), and later *langs de grachtenpanden* (questions) or *over de bloemenmarkt* (coins). The bridge is a drawbridge: some rounds it opens for the boats (*De brug is open!*), and then nobody can take the short way until it closes again. Landmarks along the way have their Dutch names (*de brug*, *het grachtenpand*, *de bloemenmarkt*…), and landing next to one makes the TV say it.
  - **Random:** a different board each game.
- **On any board:** the TV zooms in on whoever is moving, characters hop from space to space, and the sky goes from day to night over the rounds (with windows lighting up along the canals). With "less movement" in the system settings, the TV doesn't zoom.
- **Minigames:** after every round there's a minigame. There are twelve:
  - **Luister goed!** The TV says a Dutch word and everyone picks its meaning. A right answer is a point, and the fastest right answer gets a bonus point.
  - **Snel, snel!** 30 seconds of questions, each at your own level.
  - **De tegelvloer** (team game): cross a river from island to island. For each stretch, the TV shows a clue like "tree", and the team spells the Dutch word (*boom*) one letter at a time, left to right. "ij" is one letter.
  - **De zinnenbrug** (team game): the same crossing, but each stretch is a sentence like "We eat bread.", built word by word (*Wij eten brood*).
  - **Echo:** the TV says a Dutch word, and everyone spells it by tapping letters on their phone. Each right word scores 2 points, plus a bonus for the first two to finish. Your letters depend on your level: at level 1 only the word's own letters with its meaning as a hint, at level 2 a couple of extra letters, and from level 3 extra letters that sound alike (*ei* for *ij*, *f* for *v*) and no hint. A wrong word can be fixed until time runs out.
  - **Woordregen** (word rain): Dutch words fall down the TV. Each player gets a topic on their phone (Food, Animals, Colours, Time…), chosen for their level and different from everyone else's where possible, so one player's words are the others' decoys. Tap the big button while a word of your topic is falling: +1 for each catch, −1 for a tap with nothing of your topic in the sky. Topics come from the word list's `"tags"`.
  - **Fietsrace** (teams, 2 or more players, so one against one works too): the players are split into two teams, balanced by level, and each team's bike races along a canal. Every phone keeps showing a question at that player's level: a right answer pedals the bike forward, a wrong one makes you wobble for a moment. First across the finish wins; the winning team shares first place. A smaller team gets more per answer, so 1 against 2 is fair. Team names depend on the learning language (`lib/teams.js`).
  - **Lingo** (teams, 2 or more players): like the Dutch TV quiz. Guess a 5-letter Dutch word with a clue (its meaning in your own language) and the first letter given. The teams take turns; one player types on their phone each turn (taking turns within the team) while the others help, and the TV shows the letters live. Green: right place; yellow: in the word, elsewhere; *IJ* is one letter. Solved on the first row is 6 points, down to 1 on the sixth. Three words a game.
  - **Teken het** (teams, 2 or more players): one player gets a Dutch word (with its meaning and a picture to go by) and draws it on their phone; the drawing appears live on the TV. Everyone else picks the word from four options on their phone, one guess each. A right guess scores for your team (the first a bit more), and the drawer's team scores for every right guess too. The drawer alternates between the teams; up to four drawings a game.
  - **Verstoppertje** (one against the rest, 2 or more players): one player secretly hides in a room or a garden with four things (*het bed, de bank, de boom, de doos*…), for example *onder het bed* or *achter de boom*. The others take turns guessing where, with four tries. After a miss the TV gives a Dutch hint: *Goed voorwerp* (right thing, wrong place word), *Goed woordje* (right place word, wrong thing) or *Koud!*. The TV shows the latest guess over the thing that was guessed (the seeker's face and the place word, orange when warm), so everyone sees what was tried; each phone keeps the full warm/cold list. The sooner they find the hider, the more they score; the hider scores for every miss. Everyone hides once (up to three rounds). Practises *onder, op, in, achter, naast, voor*. Beginners also see what each phrase means. Only in rooms learning Dutch for now.
  - **Vervoeg!** (conjugate): one verb at a time, four per game. The TV shows the verb and an empty table (*ik, jij, hij, wij, jullie, zij*); each player gets a different person on their phone, like *jij ___ (lopen)*, and picks the right form. Right after answering, the phone says whether it was right and **why**: the rule for that person (*with jij, add -t to the stem: loop + t = loopt*) and how the stem is spelled (*lopen without -en is lop; the o should still sound long, so it's written double: loop*). Then the TV fills in the whole table with the rule beside each row and reads it out. The verbs get harder with the group's level: regular ones, then spelling changes (*zit, leef, lees*), then *dt*, short and irregular verbs (*wordt, gaat, ben, heeft, mag*). The forms come from a hand-checked list (`minigames/verbs.nl.js`), and `npm test` checks that every explanation matches its forms. Only in rooms learning Dutch for now.
  - **Koken** (team game): cook as many dishes as you can. The TV shows a recipe in Dutch and reads it out (*twee eieren, melk, boter*). The ingredients are spread over the phones as pictures, with a few that aren't in the recipe. Whoever has an ingredient taps it into the pot, as many times as the recipe says. Three wrong ones and the dish burns, and a new recipe comes up. Phones at levels 1 and 2 also show each ingredient's name in your own language; higher levels see only the picture. Everyone gets 3 coins per dish, up to 12.

  Choose which minigames to play with the **Minigames** field in the lobby, which opens a checklist. In **Random order** (the default) they're dealt like a shuffled deck: each one comes up once before any repeats, and never twice in a row. **In order** takes turns. The TV remembers these choices. You can also untick them all, for just the board.

  **Minigame mode:** the ▶ next to each minigame in that list plays just that one, straight away, with everyone in the lobby, and then comes back to the lobby. It's handy for trying a game out (or testing one). Everyone starts with 5 coins, nothing carries over, and learning progress counts as usual.

  Before each minigame, its instructions stay on the TV until every player taps **I'm ready!** on their phone. The TV can also press **Start now**, and there's a time limit in case someone's away.

  How the team games work:

  - **Choosing together:** at each step a few pieces float down the river on the TV: the right next letter or word, and decoys. Every phone shows all of them, with the faces of whoever picked each one. Everyone taps the piece they think comes next (tap again to change your mind), so the family has to talk it over.
  - **Agreeing:** once everyone has picked the same piece, it floats down and drops into the bridge. Right or wrong, the whole team is right or wrong together.
  - **Mistakes:**
    - A wrong piece crashes into the bridge and sinks, and the bridge wobbles. The TV shows "Careful! 2 chances left", and phones buzz.
    - A right one steadies it again.
    - After 3 mistakes the bridge breaks and the team falls back to the last island with a new word.
  - **Islands** are checkpoints.
  - **Rewards:** coins for each island reached, plus a bonus for reaching the far side before time runs out. If time runs out first, you keep what you earned.
- **Prizes:** 10 coins for 1st place, 5 for 2nd and 3 for 3rd. In team games, everyone gets 2 coins per island (3 in the sentence bridge), plus 4 for making it across, up to 12.
- **Winning:** most stars wins, and coins break a tie.
- **Pausing:** anyone can pause: the pause button on the TV (or P / the space bar), or the one at the top of any phone. Anyone can carry on too. Right after a change, another tap is ignored for a moment, so two people pressing at once don't flip it back and forth. Dice, questions and minigame timers all freeze, and the phones show a pause screen until you resume.

## Levels

Levels belong to each player, not to an age. They adjust as you play:

| Level | Choices | Time | Words |
|---|---|---|---|
| 1 Beginner | 2 | 20 s | first words |
| 2 Basic | 3 | 18 s | everyday words |
| 3 Intermediate | 4 | 15 s | verbs and describing words |
| 4 Advanced | 4 | 12 s | time words and phrases |
| 5 Expert | 6 | 10 s | tricky words |

- **Moving up and down:** three right answers in a row moves you up a level, and two wrong in a row moves you down.
- **Listening help:** in the listening game, levels 1 and 2 also see the word written down.
- **Saved progress:** levels are saved by name in `data/players.json`, so you start where you left off next time. You can also change your level on your phone before a game starts.

Everyone answers questions at their own level, so a mixed group can compete fairly.

## Learning progress

The game remembers how each player does on every word, and uses that to choose the next question. It works like a box of flashcards (spaced repetition):

- **Missed words come back soon,** a few questions later in the same game, until you get them right.
- **Words you know come back less often:** after a day, then a few days, then weeks. A word only moves up when you get it right after that wait, so "known" means you still remembered it on another day.
- **New words are mixed in slowly.** When you're missing a lot of words, the game practises those before adding new ones.
- **Core words** are the basics (numbers, family, *zijn*, *hebben*, *ja*, *nee*…). They come first among new words, and keep coming back even at higher levels until you know them well.
- **Minigames use it too.** The word everyone shares (in the listening game, Echo, Lingo, Teken het and the tile floor) is more often one the players present are learning, and less often one everyone already knows. Spelling a word right in Echo, or guessing a drawing right in Teken het, counts as practising that word.
- **My words:** the book button at the top of your phone shows how many words you know, are practising and haven't met yet, your core words, your tricky words and your streak (days played in a row).
- **Practise my tricky words:** a button in My words starts a short round of up to 8 of your tricky words, on your own phone, without a timer. It works any time, even during someone else's turn; it counts for learning but not for coins or levels, and it closes when the game needs you.
- **End of the game:** your phone shows how many you got right, any words you now know, and the words to practise. The TV shows each player's score too.

Progress is saved per player and per learning language in `data/players.json`. Levels still move with "3 right in a row" for now.

The game keeps a copy of that file (`players.backup.json`) every time it starts. If `players.json` is ever damaged, for example by a power cut, the game says so, keeps the damaged file and carries on from the copy.

## Sounds

- **Phones** make your own sounds: your turn, coins, right and wrong answers, stars and level-ups.
  - On Android they also vibrate. iPhones don't let web pages vibrate, so there it's sound only.
  - Browsers only allow sound after a tap, so a phone may show **Tap to turn on sound** after it reconnects.
  - The settings button turns sound, vibration and "say Dutch words on my phone" on and off.
- **The TV** plays the shared sounds (dice, steps, minigames, results) and speaks every Dutch word.
  - Choose the TV voice in the lobby. Edge's "Natural" Dutch voices sound best.

## Music

The TV plays background music that's made in the browser, with no audio files:

- **Lobby:** a calm track while people join.
- **Board:** a cheerful one while players take turns.
- **Minigames:** a faster one for the intro and the speed round.

There's no music during the listening game, so the spoken word stays clear, or over the results and the end, which have their own fanfare. The music dips whenever the TV speaks and stops while the game is paused. Set its volume in **TV settings → Music**, or turn everything off with **Mute**.

The tracks are in `public/music.js`. Each one is a short loop of chords, bass, arpeggio, melody and drums, so they're easy to change.

## Accessibility

Each player sets these on their own phone (⚙ → Accessibility), and the phone remembers them:

- **More time to answer:** +50% or +100% on every question, separate from your level.
- **Show words in listening games:** the word appears on screen as well as being spoken.
- **Large text**, **High contrast** and **Less movement**. Less movement is also switched on automatically when the phone's own "reduce motion" setting is on.

The game also works without relying on colour or sound alone:

- Board spaces have patterns and labels.
- Right and wrong answers get ✓ and ✗ marks.
- Every sound a phone makes also shows a message.
- Screen readers (VoiceOver, TalkBack) announce your turn, each question and each result.

On the TV, **TV settings** (in the lobby and during a game) has the voice, the screen language and volume sliders for **Music**, **Effects** and **Voice**. The game also has a **Mute** button (or press M). Opening TV settings or Join during a game pauses it until you close them.

## Screen languages

The game's own text (buttons, messages, instructions) comes from translation files in `public/locales/`. English and Dutch are included.

- **On the TV:** choose **Screen language** in the lobby.
- **On a phone:** choose **Language** on the join screen or in the settings. Each phone remembers its own choice, so players can each use their own language in the same game.

These change the interface only. The words you're learning stay Dutch, and their meanings stay English for now.

The Dutch translation is a first draft. If anything reads oddly, fix it in `public/locales/nl.json`.

**Adding a language:**

1. Copy `public/locales/en.json` to a new file named with the language's code, like `de.json`, and translate the values. Leave the keys and the `{placeholders}` as they are.
2. Add the language to `public/locales/index.json`, written in that language, for example `"de": "Deutsch"`.
3. Run `npm test`. It lists any missing keys, or placeholders that don't match English.

A value can be a plain string, or a set of plural forms chosen by the number `{n}`, like `{ "one": "{n} coin", "other": "{n} coins" }`. Use the plural forms your language needs, such as `"few"` and `"many"` for Polish.

## Changing the words

The word list is `data/words.json`, created on first start. Edit it and the next game uses it, with no restart needed. Each line is one word:

```json
{"id": "cosy", "lvl": 5, "nl": "gezellig", "en": "cosy"}
```

- **`id`:** a permanent name for the word. It lets the game track progress per word, so don't change it once it's in use. New words can leave it out, and the game gives them one.
- **`lvl`:** a level from 1 to 5.
- **Language forms:** the word in each language, keyed by language code. A word can have more than two (for example `"de": "gemütlich"`).
- **Optional extras:** `"core": true` for foundational words (`"core": false` to say a word isn't one), `"img": "🐶"` for a picture (an emoji for now), `"tags": ["food"]` for topics and `"note": "de hond"`. Woordregen uses these topics: `colours`, `animals`, `numbers`, `family`, `food`, `body`, `clothes`, `home`, `transport`, `nature`, `places`, `time`, `questions`, `actions` and `describing` (a topic needs at least 6 words); others such as `greetings` are fine too.

Keep each meaning unique within a language, or two right-looking answers can appear in one question. The game needs at least 20 valid words, and falls back to the built-in list if the file is broken.

When a new version of the game comes with new words, sentences or core words, bring your lists up to date with `npm run update-words`. It adds words and sentences from the built-in lists that yours don't have, marks core words and adds pictures and topics, without changing anything you've edited. Your old file is kept as a backup. Words you deleted come back, so check the list it prints.

Word lists in the old format (`{"nl": …, "en": …, "lvl": …}` with no `id`) are converted automatically when the game starts. The original is kept as `words.before-<date>.json`. The same happens to `players.json`, whose single level became a level per learning language.

## Changing the sentences

The sentence bridge uses `data/sentences.json`, created on first start from `sentences.default.json`. It has the same format as the words, one sentence per line:

```json
{"id": "i-have-a-dog", "lvl": 1, "nl": "Ik heb een hond.", "en": "I have a dog."}
```

Keep sentences between 3 and 9 words. Punctuation is shown, not tapped.

## Languages: learning, own and common

Every question uses three language roles:

- **Learning:** what the player is practising. Each phone sets this with **I'm learning**.
- **Own:** the language the player reads comfortably, set on their phone with **I speak**. Answer choices and meanings appear in it, as long as the word list has it. Otherwise they use the common language.
- **Common:** the TV's screen language. It's used for anything shared on the TV.

The **Questions** setting in the lobby picks the direction: learning → own language, own → learning, or mixed. Levels are saved per learning language. Only Dutch can be learned for now, but the word list and the game already allow more.

## Playing with family who aren't at home

Don't open a port on your router. Use one of these instead:

- **Tailscale:** everyone installs Tailscale and joins your tailnet, then uses your home lab's Tailscale address. Set `PUBLIC_URL` in `docker-compose.yml` to that address, so the QR code points there.
- **Cloudflare Tunnel:** gives you a public https address for the game without opening ports. Set `PUBLIC_URL` to it. Anyone with the address and a room code can join, so close the tunnel when you're not playing.

Over https, phones can also keep their screen awake during the game.

## Settings

| Variable | Default | What it does |
|---|---|---|
| `PORT` | `3000` | Port the server listens on |
| `DATA_DIR` | `./data` (`/data` in Docker) | Where `players.json` and `words.json` live |
| `PUBLIC_URL` | empty | Address used in the QR code, if phones should use a different address from the TV |
| `GAME_SPEED` | `1` | For testing only: `4` makes every pause four times shorter |

## Updating

After you update the game's code and restart the server, open TV and phone pages notice the change and reload themselves, so nobody keeps playing an old version.

Each browser tab is its own player, so for testing you can open the phone page twice in one browser. Each tab keeps its own player through reloads.

## Testing

```sh
npm install
npm test
```

To try one minigame, press its ▶ in the lobby's **Minigames** list (minigame mode). (`DP_MINIGAMES=floor,bridge` sets which minigames new rooms start with, for testing.)

`npm test` takes about 8 minutes and never touches `data/` or a game that's running. It does this:

1. **Quick checks** (under a minute, also on their own with `npm run quick`): mistakes in the code, missing translations, clashing styles, the spaced repetition, the verbs, and the safety of saved progress.
2. **A whole game with bots:** every minigame runs, pausing freezes the game, a late player can join, progress is saved, and the game returns to the lobby.
3. **The screens** (also on their own with `npm run screens`): every minigame and a short board game in Edge or Chrome, looking for errors, text that doesn't fit and animations that misbehave. Skipped if neither browser is installed.

To test one minigame quickly: `node scripts/bots.js --only hide` (or several: `--only hide,lingo`). Other options: `--players 5 --rounds 8 --board classic`.

## How it's built

- `server.js` starts the game: Express serves the pages, and Socket.IO keeps the TV and phones in sync. The game itself is in `lib/` (`game.js` for the rounds and turns, `sockets.js` for what the screens can send, plus `questions.js`, `rooms.js`, `players.js` and `rules.js`). The server decides everything (dice, questions, scores), so a phone can't cheat by editing the page.
- `public/tv.html` and `tv.js` are the board, standings, TV sounds and speech.
- `public/phone.html` and `phone.js` are the controller.
- `minigames/` has one file per minigame (its rules, on the server), and `public/games/` one file per minigame screen (what the TV and the phones show).
- `public/common.js` holds the characters, sound effects and Dutch voice, shared by both pages.

I used Socket.IO, not a game framework like Colyseus, because a turn-based party game doesn't need one. Socket.IO keeps everything in plain JavaScript with no build step, and it reconnects phones automatically when a screen locks.

Ideas for later:
- More minigames and boards
- Your flashcard decks as extra word lists
- Sound effects recorded by the family

The full list is in [ROADMAP.md](ROADMAP.md).
