# Dutch Party roadmap

Ideas, grouped by theme, followed by the order to build them in. Tick items off here as they land.

## Done

- [x] First playable version: board, questions per level, adaptive levels, two minigames, stars, phone and TV sounds.
- [x] Pause and resume from the TV.
- [x] The TV can remove a player whose phone disconnected, even mid-game (tap × twice), and the Join screen pauses the game while it's open.
- [x] Team games v2: a river crossing on its own TV board, left to right, island by island. Stones are mirrored on the phones, wrong stones make the team shaky, 3 chances, fall back to the last island, and a bonus for making it across.
- [x] Minigame chooser in the lobby, and random order dealt like a shuffled deck (no repeats until every chosen game has been played).
- [x] Step 6: minigames in their own files (`minigames/`), and two team games, De tegelvloer (spell a word with letter tiles spread over the phones) and De zinnenbrug (build a sentence from word tiles), plus a first sentence list.
- [x] Step 5: words are concepts with permanent ids, levels are saved per learning language, questions use the three language roles (learning, own, common), the TV's language is the room's common language, and minigames declare their language roles. Old data files convert automatically, with backups.
- [x] Step 4: background music on the TV (lobby, board and minigame tracks made with Web Audio), silent during listening, dips under speech, stops on pause, Music slider.
- [x] Step 3: accessibility. Phone settings (more time, show words in listening games, large text, high contrast, less movement), screen-reader announcements, ✓/✗ and patterned board spaces, TV volume sliders and Mute.
- [x] Step 2: interface text in locale files (English and a Dutch draft), the server sends message keys, the TV and each phone pick their own language, `npm test` checks the translations.
- [x] Step 1: bigger QR code and an in-game Join screen (players can now join mid-game), readable voice picker, bot test script (`npm test`).

## Ideas by theme

### 1. TV and lobby polish

- [x] **Bigger QR code, readable from the couch.**
  - Make the code about half the screen height in the lobby, with the room code beside it in large type.
  - Add a "Join" button during the game that shows the QR code full screen, for latecomers and phones that reconnect.
- [x] **Readable TV voice picker.** The dropdown is narrow and the voice names are long ("Microsoft Fenna Online (Natural) - Dutch (Netherlands)"). Options:
  - Show a short label like "Fenna · natural".
  - Widen the control.
  - Or replace the dropdown with a list of voice cards, each with a "Test" button.

### 2. Accessibility

- [x] **Never use colour alone.** Board spaces already have labels (+3, −3, ?), but also give each type a distinct shape or icon, and check the reds and blues work for colour-blind players.
- [x] **Captions.** Every word the TV speaks also appears on screen. In the listening game, text is hidden on purpose from level 3 up, so add a per-player "show words in listening games" setting for anyone hard of hearing.
- [x] **More time.** A per-player setting that adds 50% or 100% to every timer, separate from level, so a player doesn't need an easier level just to get more time.
- [x] **Phone settings:** large text, high contrast, and turning off animations even when the system setting is off.
- [x] **Screen readers.** Add labels and live regions on the phone so VoiceOver and TalkBack announce your turn, the question, the options and the result.
- [ ] **Distance readability on the TV.** Check minimum text sizes from about 3 metres away. *(Small TV text raised to 16px; still worth checking from the couch.)*
- [x] **Not relying on hearing or vibration alone.** Every player sound also shows something on screen. "Your turn" already shows a toast; check the others.

### 3. Audio

- [x] **Background music on the TV:**
  - A calm loop on the board.
  - A faster one for minigames.
  - A short sting for results.
- [x] **Volume controls on the TV:** separate settings for music, effects and voice, with a mute option. The music quietly dips while the TV speaks a word.
- **Music source:** generate it in the browser with Web Audio, like the sound effects (no files, no licensing). Alternatively use royalty-free tracks with a clear licence, stored in `public/audio/`.

- [x] **Rework the music.** *(Second version: warmer instruments, ~40-second loops with sections, softer drums; no held pad in the lobby.)*
- [ ] **Better music from free sources.** Replace or add to the generated tracks with real recorded music that's free to use: public domain or Creative Commons (for example CC0 or CC BY, with credits in the README), from libraries such as the Free Music Archive, OpenGameArt or Incompetech. Store the files in `public/audio/`, keep the same three moods (lobby, board, minigame), loop them cleanly, and keep the generated music as a fallback. Check each licence allows use in a home game and note it next to the file.

### 4. Languages

- [x] **Locale files for the interface.** Move every string players see into `public/locales/<lang>.json` (start with `en` and `nl`).
  - The server sends message keys with parameters, like `{ key: 'rolled', name, n }`, instead of finished English sentences, so each screen can show them in its own language.
- [x] **Each phone picks its own interface language.** Two players with different native languages can play in the same room, each reading their phone in their own language. The TV has its own language setting.
- [x] **Each phone says which language the player speaks and which they're learning** ("I speak" / "I'm learning", only Dutch to learn for now). The server stores both on the player as `speaks` and `learning`, ready for step 5.
- [x] **Answers in each player's own language.** A Dutch prompt is answered in English on one phone and in German on another.
- [ ] **Learning languages other than Dutch.** Turn the word list into word packs per language pair: *(The data and the game support it now; to switch on a language, add its words, a TV voice for it, and add it to `LEARNABLE` in `lib/rules.js`.)*
  - Each word has an id, a level, the word in the learning language and its translations.
  - The room picks the language being learned, and the TV voice follows it.
- [ ] **Locale-aware sorting, capitalisation and quotation marks.** For example, Dutch „…” versus English “…”.

### 5. Game modes and minigames

- [x] **Minigame structure.** Give each minigame its own file with intro text, how it runs and how it scores, so adding one doesn't mean editing the main game loop.
- [x] **Collaborative minigames:** *(Built as tiles spread over the phones, so the team has to talk. The idea of one player hearing the clue while another taps is still open.)*
  - **Tile floor ("De tegelvloer"):** two players cross a grid of letter tiles together by spelling a word. One hears or sees the clue, the other steps on the tiles, so they have to talk to each other.
  - **Sentence bridge:** the words of a sentence are split across players' phones, and the team builds the sentence in order to cross.
  - Rewards go to the whole team, so mixed levels help each other.
- [x] **Team games, second version** (feedback after the first try; needs play-testing with the family):
  - **A crossing on the TV:** each team game gets its own board, a gap or river crossed from left to right.
    - **Moving forward:** the gap is a row of steps. At each step there are a few stones side by side, one tile each: the right next letter or word, plus decoys. Choosing the right one moves the team's characters forward onto it.
    - **Direction:** spelling runs left to right (for left-to-right languages), never around the board like Boggle.
  - **Phones mirror the TV:** each stone has a place on the TV, and each phone shows its own tiles in the same places. When the right tile rises on the TV, it's in the same spot on the phone that has it.
  - **Mistakes:**
    - A wrong tile makes the stones the team is standing on shaky: they're in danger.
    - The team gets a couple of chances. Another mistake after that sends them back to the last island with a new word or sentence.
    - Right answers make the stones solid again.
    - "Shaky" always comes with accessible alternatives as well as the wobble: a text label like "Careful: 1 chance left", an icon, a sound and a vibration.
  - **Islands are checkpoints:** finishing a word or sentence reaches an island, and the team never falls back further than the last island they reached.
  - **Gaps of different lengths:** a long gap is crossed with several short items (letters or short sentences), a short gap with one longer one.
  - **Variants as minigames of their own:** for example letters across a river, or short sentences across a canyon.
  - **Decided:**
    - Phones show their own stones, with teammates' places as empty outlines. Revisit after play-testing.
    - 3 chances, with a right answer after a mistake giving one back.
    - Reaching the far side before time gives a bonus; if time runs out, the team keeps what it earned.
  - **Choosing together (third version):** every phone shows every piece, and the team has to agree. Pieces float down the river on the TV; once everyone has picked the same one, it drops into the bridge, right or wrong for everyone. A wrong piece damages the bridge (same 3 chances). Replaces the mirrored stones spread over the phones.
  - **Play-test the collaboration:** check whether choosing together leads to talking, or to one person deciding, at different player counts.
- [ ] **Long words and sentences on pieces:** long words may not fit on a floating piece or a bridge plank. For now the text shrinks to fit; find a better solution (wider pieces, wrapping, or fewer pieces at a time for long items).
- [x] **Boards** (`lib/boards.js`): boards are maps of spaces that say where they lead, so a space can be a fork. Classic (the original ring) and De grachten (canals, two forks, Dutch-named landmarks), chosen in the lobby or at random. The TV zooms in on the moving player, characters hop, and it goes from day to night over the rounds.
- [ ] **More boards:** het platteland (windmills, tulip fields, cows), het strand (beach, dunes, lighthouse), winter / Sinterklaas (a frozen canal, snow, pepernoten).
- [ ] **Board events:** *(Done: the drawbridge on De grachten, which opens some rounds and closes the short way.)* Still to do: shortcuts that cost coins (a ferry), a windmill space that spins you somewhere, weather (rain sends everyone back a space).
- [ ] **New kinds of space:** *(Done: the duel, against a random other player; the fastest right answer takes 3 coins.)* Still to do: a team space (everyone answers for a shared bonus), a shop (items like a double dice), a Dutch fun-fact space.
- [ ] **Co-op board mode:** the whole family plays against the game, for example to reach the finish before the timer.
- [ ] **New answer types:** *(Spelling and ordering now exist as team games; not yet as single-player questions on the board.)*
  - Typing or spelling a word (on-screen letter tiles rather than the phone keyboard, so it works for all levels).
  - Ordering words.
  - Matching pairs.

- [ ] **New minigames.** Koken, Echo and Woordregen are built.
  - [x] **Echo**: the TV says a word, and each player taps its letters in order on their phone. Extra letters by level, with sound-alikes from level 3. Ideas: short phrases at higher levels, and counting spelling in learning progress.
  - [x] **Woordregen (word rain)**: words fall on the TV, and you tap when one fits your topic. Topics by level from the word list's tags. Ideas: speed up as the round goes on, and pictures falling instead of words for beginners.
    - **Feedback from play (Andrew):** not a favourite. It feels random, and it's hard to tell if, when and why you were right. Before building on it: make each catch clearly right or wrong at the moment you tap (and why: "*appel* is food"), and make the timing feel less like luck. Future games should avoid the same problem: feedback right away, with the reason.
  - [x] **Koken (cooking)** *(team game)*: the TV shows and reads a recipe in Dutch; the ingredients are pictures spread over the phones, and the team taps the right ones into the pot, with counts (*twee eieren*). 12 recipes in `minigames/koken.js`. Ideas: more recipes, recipes in the word list so families can add their own, and quantities beyond three.
  - **Wie zegt het? (Who says it?):** the TV says a short sentence, and everyone picks the matching picture or translation.
  - **Snap!:** the TV flashes a Dutch word with a picture or translation. Tap fast only when they match; a wrong tap costs points.
  - **Gatenkaas (fill the gaps)** *(team game)*: a sentence with gaps on the TV, and the team agrees on each missing word, like the pond.
  - **Memory:** pairs on the TV, Dutch word and meaning, taking turns from the phones.
  - **Raad het woord (guess the word):** one player sees a word and taps hints from a list (colour, animal, "it's big"), and the others guess in Dutch.
  - **Tricky words duel:** two players each get words from the other's tricky list.
  - **Herhaling (review round):** a short bonus round of only due words, with extra coins for words you used to miss.
- [ ] **Minigames with teams** (players split into sides; each game says how many players it needs, and is skipped while there are fewer). Teams are balanced by level (`lib/teams.js`), never by age, and team names come per learning language (*Team Tulp*, *Team Klomp*…), so other languages can add their own.
  - [x] **Fietsrace (bike race):** each team's bike races along a canal; every right answer at your own level pedals it forward, a wrong one makes you wobble. A smaller team gets more per answer, so 1 against 2 is fair; 1 against 1 works too.
  - [x] **Lingo**: teams take turns guessing a 5-letter Dutch word with a clue and the first letter given; green and yellow letters like the TV quiz, *IJ* as one letter, a keyboard on the typing player's phone. Ideas: words of 6 letters at higher levels, and the TV show's "bonus letter" for the other team after a miss.
  - [x] **Teken het (draw it)**: one player draws a Dutch word on their phone, live on the TV; everyone else picks it from four options; points for right guesses and for the drawer's team. Ideas: typed guesses at higher levels, and a gallery of the game's drawings at the end.
  - [ ] **Touwtrekken (tug of war):** right answers pull a rope toward your team.
  - [ ] **Opruimen (tidy up):** teams sort falling items into bins, *de* or *het*, or by topic.
  - [ ] **Estafette (relay):** a chain of questions passed from phone to phone; first team done wins.
  - [ ] **Bruggenrace (bridge race):** a team version of the sentence bridge. Two teams each build their own bridge at the same time, each from its own sentence but picking from one shared pool of word pieces, and the first team across wins.
  - [x] **Vervoeg! (conjugation):** one verb at a time; each player conjugates it for a different person, and gets the reason straight away; the TV shows the whole table with the rules. Ideas: more verbs (modal verbs like *kunnen* and *willen*, where jij has two right forms), questions with the verb first (*loop jij?*, no -t), and the past tense (*'t kofschip*).
  - [ ] **Possessives (*mijn, jouw, zijn, haar, ons/onze, jullie, hun*):** with the players' own characters: the TV shows Anna's dog and asks *Dit is ___ hond* → *haar*. Explain why, like Vervoeg! does: *ons* or *onze* depends on de/het (*ons huis*, *onze hond*). Asked for by the family: conjugation and possessives are hard for them right now.
  - [x] **Verstoppertje (hide and seek, one against the rest):** the hider picks a spot like *onder het bed*; the others have four tries, with warm/cold hints in Dutch (right thing or right place word). Ideas: more scenes (a kitchen, a park), seekers typing the phrase at higher levels, and scenery for other learning languages (it's Dutch only for now, see `learning` in `minigames/index.js`).
  - [ ] **Kat en muis (cat and mouse, one against the rest):** the mice cross a field of words, stepping only on their topic; the cat secretly picks which words collapse.
  - [ ] **Eén tegen allen (one against all):** the lone player gets fewer but harder questions, the team more but easier ones.
  - Dutch-themed scenery (canals, bikes, team names) is fine for other learning languages too: it's fun, not part of what's being learned. The board's landmark labels could follow the learning language later.
- [ ] **Pictures for words** (for Snap!, Wie zegt het? and younger-feeling screens): an optional `"img"` per word. *(Started: emoji on about 80 words, including 29 food words added for Koken.)* Next: later self-host an open emoji set (such as OpenMoji) so pictures look the same on every TV and phone and work without internet. Abstract words get no picture, and picture games only use words that have one.

### 6. Content

- [x] **A bigger word list:** about 490 words (was 180) with 16 topics, 126 core words and 240 pictures: family, clothes, places, transport, days of the week, numbers to a thousand, question words, greetings and more.
- [ ] **Sentences and short phrases**, not just single words. *(72 sentences in `sentences.default.json`, used by the sentence bridge. Not yet used in board questions.)*
- [ ] **The flashcard decks as extra word lists:** the alphabet, vowels and combinations, plus everyone's own cards.
- [ ] **Word topics** (food, home, family…), so a game can focus on one. *(Topics are in the word list and Woordregen uses them; still to do: a lobby setting to play one topic.)*
- [ ] **Keep growing the lists:** more sentences per level, more words at levels 4-5, and articles (*de*/*het*) as a note or a question type.

### 7. Learning progress

- [x] **Track every answer per player and per word:** right and wrong counts, a box (1-6), when it was last seen and when it's due again, and the answer speed. Saved with the player's profile, per learning language (`lib/progress.js`).
- [x] **Pick words with repetition in mind:**
  - Missed words come back a few questions later; known words after days, then weeks.
  - A word only moves up a box when it's answered right after its wait, so "known" means remembered on another day.
  - New words are mixed in slowly: they pause while a player has 6 or more missed words to practise.
- [x] **Mark core words.** 53 foundational words are flagged in the word list (numbers, family, *zijn*, *hebben*, *ja*, *nee*…). They come first among new words and keep coming back at higher levels until known. `npm run update-words` brings an existing `data/words.json` up to date.
- [x] **A progress screen per player:** "My words" on the phone (known, practising, new, core words, tricky words, streak), and a summary at the end of each game on the phone and TV.
- [ ] **Base levels on known words.** A player's level could follow how many words they really know, instead of only the "3 right in a row" rule.
- [x] **A "practise my tricky words" mode:** a solo round of up to 8 tricky words from My words on the phone, any time the game isn't asking that player something.
- [x] **Use progress in the minigames:** shared words favour what the players present are learning (`chooseShared` in `lib/progress.js`), and a right spelling in Echo or a right guess in Teken het counts as practice. Still open: counting team successes (Lingo, the tile floor) for whoever contributed.
- [ ] **Play-test the pace:** check with the family whether new words come too fast or too slow, and tune the waits in `lib/progress.js`.

### 8. Infrastructure

- [x] **Bot test script in the repo** (`scripts/bots.js`): plays a full game against the server for quick checks after changes.
- [ ] **Move to the home lab** with Docker. Tailscale with https also lets phones keep their screens awake.
- [x] **A remote for the git repo:** on GitHub, as a backup.

## Language design (open questions)

Not decided yet. These are notes to keep the code flexible until we are.

**Three language roles**, never one fixed pair:

- **Learning language:** what a player is practising.
- **Personal language:** what a player reads comfortably. Used on their own phone for the interface, hints and answer options.
- **Common language:** what the whole room shares on the TV, for instructions, clues and shared prompts.

**Each minigame declares which role goes where.** For example, Luister goed: the TV speaks the learning language and the phones show options in each player's personal language. The game then only picks minigames that work for the people in the room.

**Keeping our options open:**

1. **Words are stored as concepts, not pairs.** Each entry is one meaning with its form in each language, plus a level and extras like the Dutch article: `{ id: "dog", nl: "hond", en: "dog", lvl: 1 }`. Any language can then be the prompt, the answer or the common one.
2. **Each screen renders its own language.** The server sends message keys and concept ids, never finished sentences. The TV renders in the common language and each phone in its player's personal language.
3. **Levels are saved per player per learning language** (for example "Anna, Dutch: 3"), not per player.
4. **Nothing assumes one learning language per room.**

**Open questions:**

- **Players without a shared learning language:** minigames with a prompt for each player? Or "both directions" games, like kids practising English while parents practise Dutch, using the same concepts?
- **What the TV shows** when the room has no common language.
- **Where translations come from** for languages beyond Dutch and English, and who checks them.

**Our household now:** everyone is learning Dutch and everyone's personal and common language is English. Build for that first, without closing off the rest.

## Order to build in

Each step makes the next one easier. Steps 1 and 2 are small; the later ones are bigger.

1. **Quick wins and safety net.** Bigger QR code and a "Join" screen, a readable voice picker, and the bot test script. Small, visible improvements, plus a quick way to check that later changes don't break a game.
2. **Locale files.** Each screen renders its own language from message keys (see "Language design"). Do this before adding more features. Every new feature adds text, and moving the strings now, while the game is small, is far cheaper than later. Start with English and Dutch for the interface.
3. **Accessibility baseline.** Step 2 touches every screen anyway, so fix labels, captions and colour cues in the same pass. Add the phone settings (large text, more time, show words in listening games) and the TV volume and mute settings.
4. **Background music.** This uses the TV settings from step 3, and it's a nice visible win between two bigger steps.
5. **Concepts and the three language roles.** See "Language design" above. Change the word data to concepts, save levels per learning language, let each phone have its own interface language, and let minigames declare which language goes where. This comes after step 2 (which already renders per screen) and before new content.
6. **Minigame structure, then collaborative minigames.** Split the minigames into their own files, then build the tile floor and sentence bridge. These need the new answer types (spelling and ordering), translated text and the per-player languages.
7. **Learning progress.** *(Done: per-word history, spaced repetition, core words, My words.)* Next: levels from known words, a tricky-words practice mode, and a much bigger word list.
8. **Later, in any order:** co-op board mode, sentences and topics, flashcard decks as word lists, and the home lab move (whenever the hardware is ready, since it doesn't depend on the rest).
