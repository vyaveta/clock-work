# Word lists

These come with the app, so the first words of a language need no service. They are read when somebody learns the language, never in the browser.

| File | What is in it | From |
| --- | --- | --- |
| `hsk-1.json` to `hsk-7.json` | The words of each HSK level (`7` is 7 to 9), by the syllabus of November 2025: simplified, traditional, pinyin, kind of word, meanings, counting words | [complete-hsk-vocabulary](https://github.com/drkameleon/complete-hsk-vocabulary) at `ca50123` (MIT). Its meanings are from [CC-CEDICT](https://cc-cedict.org/wiki/) (CC BY-SA 4.0) |
| `jlpt-n5.json` to `jlpt-n1.json` | The words of each JLPT level, with their readings | [open-anki-jlpt-decks](https://github.com/jamsinclair/open-anki-jlpt-decks) at `1ad6673` (MIT) |
| `first-words.json` | Everyday words of all other languages, in the order they are taught, by the language's id | The translation tables of [English Wiktionary](https://en.wiktionary.org) (CC BY-SA 4.0) |
| `examples-cmn.json` | Examples for the first Mandarin words: Tatoeba's number of the sentence, who wrote it, simplified, traditional (empty when it is the same), English | [Tatoeba](https://tatoeba.org) (CC BY 2.0 FR). Those with a number below zero were written for the app, for words Tatoeba has next to nothing for |
| `audio-cmn.json` | Which words and syllables Audio-CMN has a recording of | [audio-cmn](https://github.com/hugolpz/audio-cmn) at `3b48e38` (CC BY-SA 4.0) |
| `recordings.json` | Which recordings of Mandarin words are on Wikimedia Commons, by pinyin, and who made them | [Wikimedia Commons](https://commons.wikimedia.org), as stated with each |

**What was changed:** meanings were shortened and the first ones put in plain words, pinyin that was wrong for the word was corrected (checked against [hsk30](https://github.com/ivankra/hsk30), MIT), and words were put in an order that is good to learn them in. The lists that are CC BY-SA stay under that licence with these changes.

A line of a word list is `word|traditional|reading|kind|meanings|counting words`, with what doesn't apply left empty. Meanings are separated by ` / `. `lib/word-list.ts` reads it.

**To correct a word,** change its line here. What somebody has learned already keeps the old text, because a card has a copy of its word.
