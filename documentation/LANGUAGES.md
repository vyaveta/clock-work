# Languages

**Campaigns → Learning → Languages** teaches the most useful words of a language first: flashcards that come back just before you would forget them, practice, and conversations with [Pika](./PIKA.md). Mandarin has the most to it: pinyin and tones everywhere, the HSK levels, and simplified or traditional characters. 134 other languages can be added.

It is free, and there is nothing to set up: no key, no environment variable, no migration. After pulling the code run `npm install` once, as it uses one new package (`pinyin-pro`). Only **Talk** needs an AI, on your own key. Gemini and Groq have a free tier.

---

## Using it

Press **Add a language**, choose where to start and how many new words you want a day.

| Tab | What it does |
| --- | --- |
| **Study** | The words that are due, and your new ones. Each is shown with its sound, meaning and an example, and then asked both ways |
| **Practice** | Rounds of ten questions with words you have learned, new and forgotten ones more often than the rest: listening, speaking, tones (Mandarin), sentences, or a bit of everything |
| **Talk** | Pika plays the other person: a waiter, a doctor, someone on the train. It corrects what you say, and shows what you could say |
| **Words** | Every word you have, with a search that needs no accents or tone marks. Look up any word and add it, or write one of your own |
| **Settings** | Pace, level, voice, whether readings show, and removing the language |

**When a word comes back:** after 1 day, then 3, 7, 16, 35 and 90, as long as you know it. If you forget it, it starts again at 1 day. A word you get wrong in practice comes back tomorrow, but loses nothing else. After four times in a row it counts as **Known**.

**Writing what you hear** takes the word itself, how it sounds, or any one of its meanings in English. For 好 that is `hǎo`, `hao3`, `good` or `well`. After "tā", *he*, *she* and *it* all count, because nobody can hear the difference.

**Putting words in order:** each word has a speaker, so you can hear it before you place it and after. **Listen** says what you have put together so far.

**If you were right and the app didn't see it,** say with a synonym or another good word order, press **I was right**. Then the word doesn't come back early.

**Study time** counts for the same streak as your learning plans.

**By keyboard:** Space shows the answer, 1 and 2 answer, and in practice the number keys pick an option.

**By asking Pika,** on any page: "Teach me Mandarin", "Let's talk in Spanish", "Quiz me on my Mandarin words", "What should I study next?"

### Mandarin

- **Levels:** those of the [HSK exam](https://en.wikipedia.org/wiki/Hanyu_Shuiping_Kaoshi), by its syllabus of November 2025. HSK 1 has 295 words here, and all of them together 10,058.
- **Pinyin** stands above every character, in words, examples and conversations. Characters that are read in more than one way (长, 行, 还) are read by what stands around them. Checked against 62,057 characters whose pinyin people had written down, 99.6% were the same.
- **Tones** have a practice of their own, and typed pinyin is understood with marks, with numbers or with neither: `nǐ hǎo`, `ni3 hao3`, `nihao`.
- **Counting words** are shown with each noun (一**本**书).
- **Traditional characters** are a language of their own in the list, with the same words and Taiwan's voices.

### Other languages

- **Japanese** follows the JLPT levels, with the readings of kanji. All others start with their first few hundred everyday words, and go on in the order of how often a word is used in films and series.
- **How much there is differs.** Smaller languages have fewer words, examples and recordings. The page says so when you pick one.

### Sound

A recording of a real person is used where there is one: for 9,956 of the 10,058 HSK words, 3,011 of them put together from syllables. **Everything else is said by a voice of your device,** and so are all sentences. If it has no voice for the language, the page says how to get one. Until then the only sentences you can hear are the Mandarin ones you put in order, from recordings of their words. That works for 97% of them. Microsoft Edge has natural voices for most languages, with nothing to install.

**Speaking needs a browser that can listen** (Chrome, Edge or Safari, but not Firefox), or a [service that listens](./PIKA.md#services-and-what-is-free) in Pika's settings. It tells whether you were understood. It can't judge an accent.

### Talking

The AIs are those in **Pika's settings**, in your order, and the next one takes over when one has used up its free allowance. Pika is told your level, some of the words you know, and what was said so far. An AI makes mistakes, also in its corrections.

---

## Where the words come from

All of it is free to use when credit is given, which the pages do.

| What | From | Licence |
| --- | --- | --- |
| HSK words | [Complete HSK Vocabulary](https://github.com/drkameleon/complete-hsk-vocabulary), meanings from [CC-CEDICT](https://cc-cedict.org/wiki/) | MIT, CC BY-SA 4.0 |
| JLPT words | [open-anki-jlpt-decks](https://github.com/jamsinclair/open-anki-jlpt-decks) | MIT |
| First words, other languages | [Wiktionary](https://en.wiktionary.org) | CC BY-SA 4.0 |
| Order of the words after those | [FrequencyWords](https://github.com/hermitdave/FrequencyWords) | CC BY-SA 4.0 |
| Dictionary | [FreeDictionaryAPI.com](https://freedictionaryapi.com), made from Wiktionary | CC BY-SA 4.0 |
| Examples | [Tatoeba](https://tatoeba.org), with the name of who wrote each. The few without a name were written for this app | CC BY 2.0 FR |
| Mandarin recordings | [Audio-CMN](https://github.com/hugolpz/audio-cmn) by Yue Tan, Chen Wang, Nicolas Vion and Hugo Pierre Lopez, and [Wikimedia Commons](https://commons.wikimedia.org) | CC BY-SA 4.0, and as stated with each word |
| Other recordings | Wikimedia Commons | As stated with each word |

**Only recordings that anyone may use are taken:** CC BY, CC BY-SA, CC0 and public domain. Recordings on Tatoeba are not used, as many of theirs allow no commercial use.

**These services can be slow or away.** What was found about a word is kept in the database for everybody, so it is asked for once. HSK and JLPT words need no service at all, and the examples for HSK 1 to 3 and nearly all Mandarin recordings are already chosen. A session never waits for an example: the card shows without it, and it appears when it arrives. The limits are for the whole server, not for each person: FreeDictionaryAPI.com allows 1,000 requests an hour, and Tatoeba answered one every three seconds when we measured it.

---

## Privacy

- **Words that are looked up** go to those services from the server, with nothing about who asks.
- **Recordings** are played straight from jsDelivr and Wikimedia, which see the visitor's IP address, as with any picture from another site.
- **A conversation** goes to the AI the person connected. It isn't kept: leaving the page forgets it.
- **What someone says aloud** goes to the browser's maker or to the service that listens, as [with Pika](./PIKA.md#privacy).

---

## For developers

| Where | What |
| --- | --- |
| `features/languages/lib/` | Plain functions, tested on their own: when a word comes back (`cards.ts`), the order of a session, pinyin, checking an answer, making questions, choosing sentences and recordings, the prompt for a conversation |
| `features/languages/lib/catalog.ts` | **The languages** and their levels |
| `features/languages/data/` | The word lists. See [its own note](../features/languages/data/README.md) |
| `features/languages/server/` | Asking the services (`web.ts` keeps to their limits), what is kept (`store.ts`), and what the pages ask for (`service.ts`, `talk.ts`) |
| `features/languages/client/` | A session, a round, a conversation and the voice, without React |
| `app/api/campaign/learning/languages/` | Everything that changes something, and `talk`. Quick reads are in the `languages` tRPC router |

MongoDB collections: `learning_languages` (one document for each language someone learns), `learning_language_cards` (one for each of their words), and `learning_language_words` and `learning_language_lists` (what was looked up, shared by everybody).

**To add a language,** add a row to `lib/catalog.ts`: its code in the dictionary and at Tatoeba, a voice such as `es-ES`, and its list at FrequencyWords if it has one. Everything else follows from that.

**When a conversation doesn't come back as it should,** look at `lib/talk.ts`: it has both the prompt and the reading of the answer.

Tests: `npm run test:languages`. They ask no service and need no database.
