# Dutch Party roadmap

Ideas, grouped by theme, followed by the order to build them in. Tick items off here as they land.

## Done

- [x] First playable version: board, questions per level, adaptive levels, two minigames, stars, phone and TV sounds.
- [x] Pause and resume from the TV.

## Ideas by theme

### 1. TV and lobby polish

- [ ] **Bigger QR code, readable from the couch.**
  - Make the code about half the screen height in the lobby, with the room code beside it in large type.
  - Add a "Join" button during the game that shows the QR code full screen, for latecomers and phones that reconnect.
- [ ] **Readable TV voice picker.** The dropdown is narrow and the voice names are long ("Microsoft Fenna Online (Natural) - Dutch (Netherlands)"). Options:
  - Show a short label like "Fenna · natural".
  - Widen the control.
  - Or replace the dropdown with a list of voice cards, each with a "Test" button.

### 2. Accessibility

- [ ] **Never use colour alone.** Board spaces already have labels (+3, −3, ?), but also give each type a distinct shape or icon, and check the reds and blues work for colour-blind players.
- [ ] **Captions.** Every word the TV speaks also appears on screen. In the listening game, text is hidden on purpose from level 3 up, so add a per-player "show words in listening games" setting for anyone hard of hearing.
- [ ] **More time.** A per-player setting that adds 50% or 100% to every timer, separate from level, so a player doesn't need an easier level just to get more time.
- [ ] **Phone settings:** large text, high contrast, and turning off animations even when the system setting is off.
- [ ] **Screen readers.** Add labels and live regions on the phone so VoiceOver and TalkBack announce your turn, the question, the options and the result.
- [ ] **Distance readability on the TV.** Check minimum text sizes from about 3 metres away.
- [ ] **Not relying on hearing or vibration alone.** Every player sound also shows something on screen. "Your turn" already shows a toast; check the others.

### 3. Audio

- [ ] **Background music on the TV:**
  - A calm loop on the board.
  - A faster one for minigames.
  - A short sting for results.
- [ ] **Volume controls on the TV:** separate settings for music, effects and voice, with a mute option. The music quietly dips while the TV speaks a word.
- **Music source:** generate it in the browser with Web Audio, like the sound effects (no files, no licensing). Alternatively use royalty-free tracks with a clear licence, stored in `public/audio/`.

### 4. Languages

- [ ] **Locale files for the interface.** Move every string players see into `public/locales/<lang>.json` (start with `en` and `nl`).
  - The server sends message keys with parameters, like `{ key: 'rolled', name, n }`, instead of finished English sentences, so each screen can show them in its own language.
- [ ] **Each phone picks its own interface language.** Two players with different native languages can play in the same room, each reading their phone in their own language. The TV has its own language setting.
- [ ] **Answers in each player's own language.** A Dutch prompt is answered in English on one phone and in German on another.
- [ ] **Learning languages other than Dutch.** Turn the word list into word packs per language pair:
  - Each word has an id, a level, the word in the learning language and its translations.
  - The room picks the language being learned, and the TV voice follows it.
- [ ] **Locale-aware sorting, capitalisation and quotation marks.** For example, Dutch „…” versus English “…”.

### 5. Game modes and minigames

- [ ] **Minigame structure.** Give each minigame its own file with intro text, how it runs and how it scores, so adding one doesn't mean editing the main game loop.
- [ ] **Collaborative minigames:**
  - **Tile floor ("De tegelvloer"):** two players cross a grid of letter tiles together by spelling a word. One hears or sees the clue, the other steps on the tiles, so they have to talk to each other.
  - **Sentence bridge:** the words of a sentence are split across players' phones, and the team builds the sentence in order to cross.
  - Rewards go to the whole team, so mixed levels help each other.
- [ ] **Co-op board mode:** the whole family plays against the game, for example to reach the finish before the timer.
- [ ] **New answer types:**
  - Typing or spelling a word (on-screen letter tiles rather than the phone keyboard, so it works for all levels).
  - Ordering words.
  - Matching pairs.

### 6. Content

- [ ] **Sentences and short phrases**, not just single words.
- [ ] **The flashcard decks as extra word lists:** the alphabet, vowels and combinations, plus everyone's own cards.
- [ ] **Word topics** (food, home, family…), so a game can focus on one.

### 7. Infrastructure

- [ ] **Bot test script in the repo** (`scripts/bots.js`): plays a full game against the server for quick checks after changes.
- [ ] **Move to the home lab** with Docker. Tailscale with https also lets phones keep their screens awake.
- [ ] **A remote for the git repo** (GitHub or self-hosted), as a backup.

## Order to build in

Each step makes the next one easier. Steps 1 and 2 are small; the later ones are bigger.

1. **Quick wins and safety net.** Bigger QR code and a "Join" screen, a readable voice picker, and the bot test script. Small, visible improvements, plus a quick way to check that later changes don't break a game.
2. **Locale files.** Do this before adding more features. Every new feature adds text, and moving the strings now, while the game is small, is far cheaper than later. Start with English and Dutch for the interface.
3. **Accessibility baseline.** Step 2 touches every screen anyway, so fix labels, captions and colour cues in the same pass. Add the phone settings (large text, more time, show words in listening games) and the TV volume and mute settings.
4. **Background music.** This uses the TV settings from step 3, and it's a nice visible win between two bigger steps.
5. **Languages for players and content.** Per-phone interface language, answers in each player's own language, and word packs that support other learning languages. This changes the word data format, so it comes after step 2 and before new content.
6. **Minigame structure, then collaborative minigames.** Split the minigames into their own files, then build the tile floor and sentence bridge. These need the new answer types (spelling and ordering), translated text and the per-player languages.
7. **Later, in any order:** co-op board mode, sentences and topics, flashcard decks as word lists, and the home lab move (whenever the hardware is ready, since it doesn't depend on the rest).
