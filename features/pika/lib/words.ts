/** The words Pika knows, and how a request is tidied before it is matched. */
import {
  CREDENTIAL_CHOICES,
  NODE_CHOICES,
  PAGES,
  STATION_CHOICES,
} from "./names"
import { fixTypos, rawOf, readWords, trimWords, type Word } from "./text"

export const FRONT = [
  "hey pika",
  "hi pika",
  "hello pika",
  "ok pika",
  "okay pika",
  "yo pika",
  "pika",
  "please",
  "kindly",
  "can you",
  "could you",
  "would you",
  "will you",
  "can we",
  "can i",
  "could i",
  "may i",
  "i want you to",
  "i need you to",
  "i want to",
  "i want",
  "i need to",
  "i need",
  "id like you to",
  "id like to",
  "id like",
  "i would like you to",
  "i would like to",
  "i would like",
  "im trying to",
  "i am trying to",
  "im going to",
  "i am going to",
  "want to",
  "going to",
  "lets",
  "let us",
  "let me",
  "help me to",
  "help me",
  "go ahead and",
  "just",
  "now",
  "quickly",
  "so",
  "and",
  "then",
  "also",
  "um",
  "uh",
  "hmm",
  "well",
  "ok",
  "okay",
  "alright",
  "right",
  "actually",
  "maybe",
  "try to",
  "go and",
]
export const BACK = [
  "please",
  "for me",
  "right now",
  "now",
  "thanks",
  "thank you",
  "pika",
  "will you",
  "would you",
  "can you",
  "ok",
  "okay",
  "real quick",
  "quickly",
  "immediately",
  "if you can",
  "if possible",
  "as well",
  "too",
]

/** Words that start a request, so "…and open credentials" is seen as a second one. */
export const VERBS =
  "open show go take add insert create make build connect link save run execute play pause resume search find start learn study switch turn set rename skip check"

/** The same for what is done on a page. Not to tell an answer from a new request: someone may want to learn "Press releases". */
export const PAGE_VERBS =
  "press click tap type fill scroll choose select tick untick enable disable close"

/** What else can start the next thing to do on a page: "press What's new and send a message". */
export const MORE_VERBS =
  "send push post publish write update save submit put enter paste clear empty pick change edit sort tell notify call name"

const COMMON =
  "button field title message window settings subject workflow workflows node nodes step steps music song track station volume louder quieter theme mode dark light learning campaign campaigns plan plans roadmap course credential credentials key keys token search templates template page approval approvals notifications executions runs history previous next back delete remove rename called named after before between trigger triggers beginner intermediate advanced overview hours minutes seconds week weekly daily every morning evening monday tuesday wednesday thursday friday saturday sunday january february march april june july august september october november december template canvas file files pdf pdfs document documents docx upload database databases vector"

/** Real words that are a letter from one Pika knows, and must stay what they are. */
const REAL: ReadonlySet<string> = new Set(
  "chose clock clone closed closer enabled disabled pressed pressing selected selection selecting tile typed typing abort about after again alter always another anybody anyone anything approved around assert based basic basis because before biased black blank block book browse browsing build built called caller care case cause child clean clear code coding collected collections collects coming conditional conditionally connecting conventional conventions converted converter converting converts cook cooking core corrected correctly course created database date deleted derive derived discard dive documented drawing driven driver each every everyone everything exception exceptions executed executing expected expecting failed falls field filed filled fills fires fixes fraction french from functional game games gaming german guitar inbox invert invoking involved involves involving item items java late learn link list loaded loader look made mail main making marking match math maths maybe median modal mode month more most move movie name names never none noted notes nothing online other others paper parse parser passed past paused paying phone piano place placed placing plain planet planning plant planting playing pointing prepare previously price print printing python rather read ready real receive received receiver receives referred reloading remote removed renamed renaming repeating replacing requested reserve reserved reserves resolved resort responded responds response responsible responsive resumed reversed rust said same says scales school scrape scrapes scripting shape share shared shift smart somebody someone something spanish spent stack stage stale starring stars stat stats status stay stays stock stone stop stops store stores story strip stripping strips study stuff swift table taken taking talking task tasks teach team teams tech terms test tests text than thank thanks that them then there these they thing things think this thorough thoroughly those though three through tick ties time timed times title titled tone tones trace tree trick triggered type unreal upgraded user users uses valuable vice waiting were where while white whole width will with word words work works world would write writer writing wrong wrote year years".split(
    " "
  )
)

const KNOWN: ReadonlySet<string> = new Set(
  [
    VERBS,
    PAGE_VERBS,
    COMMON,
    ...[
      ...PAGES,
      ...NODE_CHOICES,
      ...CREDENTIAL_CHOICES,
      ...STATION_CHOICES,
    ].flatMap((item) => item.names),
  ]
    .join(" ")
    .split(" ")
)

/** The words of a sentence, with the typos in the ones Pika knows put right. */
export const correct = (sentence: string) =>
  fixTypos(readWords(sentence), KNOWN, REAL)

const ARTICLES = [
  "the",
  "a",
  "an",
  "my",
  "our",
  "your",
  "this",
  "that",
  "some",
  "another",
  "new",
  "one",
  "all",
]
export const bare = (words: Word[] | undefined, ...back: string[]) =>
  trimWords(words ?? [], ARTICLES, back)

/** A name as the person wrote it, with a capital if they used none: "daily digest" is "Daily digest". */
export function title(words: Word[] | undefined) {
  const text = rawOf(words ?? []).trim()
  return text === text.toLowerCase()
    ? text.charAt(0).toUpperCase() + text.slice(1)
    : text
}
