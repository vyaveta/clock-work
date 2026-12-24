/**
 * The languages that can be learned: those with a dictionary and example sentences that are free to use. How many words
 * and sentences each has was counted in December 2026.
 */

/** Where the order of the words comes from: a graded list, or how often they are used. Empty: counted from examples. */
type Order = "hsk" | "jlpt" | (string & {})

export type Language = {
  /** What it is known by here, and in the address of its page. */
  id: string
  name: string
  /** What its speakers call it. */
  own: string
  /** For voices, and for listening. */
  speech: string
  /** Its code in the dictionary. */
  dictionary: string
  /** Its code at Tatoeba, where the examples come from. */
  sentences: string
  order: Order
  /** 3: plenty of words and examples. 2: fewer examples. 1: only a few of either. */
  depth: 1 | 2 | 3
  /** Written from right to left. */
  rtl: boolean
}

type Row = [
  id: string,
  name: string,
  own: string,
  speech: string,
  dictionary: string,
  sentences: string,
  order: Order,
  depth: 1 | 2 | 3,
  rtl?: boolean,
]

// prettier-ignore
const ROWS: Row[] = [
  ["af", "Afrikaans", "Afrikaans", "af-ZA", "af", "afr", "af_full", 3],
  ["sq", "Albanian", "shqip", "sq-AL", "sq", "sqi", "sq", 3],
  ["am", "Amharic", "አማርኛ", "am-ET", "am", "amh", "", 1],
  ["grc", "Ancient Greek", "Ἑλληνική", "el-GR", "grc", "grc", "", 2],
  ["ar", "Arabic", "العربية", "ar-SA", "ar", "ara", "ar", 3, true],
  ["arz", "Arabic (Egypt)", "مصرى", "ar-EG", "arz", "arz", "", 2, true],
  ["ajp", "Arabic (Levant)", "شامي", "ar-LB", "ajp", "apc", "", 1, true],
  ["ary", "Arabic (Morocco)", "الدارجة", "ar-MA", "ary", "ary", "", 1, true],
  ["hy", "Armenian", "հայերեն", "hy-AM", "hy", "hye", "hy_full", 3],
  ["as", "Assamese", "অসমীয়া", "as-IN", "as", "asm", "", 3],
  ["ast", "Asturian", "asturianu", "ast-ES", "ast", "ast", "", 1],
  ["az", "Azerbaijani", "azərbaycanca", "az-AZ", "az", "aze", "", 3],
  ["eu", "Basque", "euskara", "eu-ES", "eu", "eus", "eu", 3],
  ["be", "Belarusian", "беларуская", "be-BY", "be", "bel", "", 3],
  ["bn", "Bengali", "বাংলা", "bn-BD", "bn", "ben", "bn", 3],
  ["bs", "Bosnian", "bosanski", "bs-BA", "sh", "bos", "bs", 2],
  ["br", "Breton", "brezhoneg", "br-FR", "br", "bre", "br_full", 2],
  ["bg", "Bulgarian", "български", "bg-BG", "bg", "bul", "bg", 3],
  ["my", "Burmese", "မြန်မာ", "my-MM", "my", "mya", "", 2],
  ["yue", "Cantonese", "粵語", "zh-HK", "zh", "yue", "", 2],
  ["ca", "Catalan", "català", "ca-ES", "ca", "cat", "ca", 3],
  ["ceb", "Cebuano", "Cebuano", "ceb-PH", "ceb", "ceb", "", 2],
  ["kw", "Cornish", "Kernewek", "kw-GB", "kw", "cor", "", 2],
  ["hr", "Croatian", "hrvatski", "hr-HR", "sh", "hrv", "hr", 3],
  ["cs", "Czech", "čeština", "cs-CZ", "cs", "ces", "cs", 3],
  ["da", "Danish", "dansk", "da-DK", "da", "dan", "da", 3],
  ["nl", "Dutch", "Nederlands", "nl-NL", "nl", "nld", "nl", 3],
  ["en", "English", "English", "en-US", "en", "eng", "en", 3],
  ["eo", "Esperanto", "Esperanto", "eo", "eo", "epo", "eo_full", 3],
  ["et", "Estonian", "eesti", "et-EE", "et", "est", "et", 3],
  ["fo", "Faroese", "føroyskt", "fo-FO", "fo", "fao", "", 2],
  ["fi", "Finnish", "suomi", "fi-FI", "fi", "fin", "fi", 3],
  ["fr", "French", "français", "fr-FR", "fr", "fra", "fr", 3],
  ["gl", "Galician", "galego", "gl-ES", "gl", "glg", "gl", 3],
  ["ka", "Georgian", "ქართული", "ka-GE", "ka", "kat", "ka", 3],
  ["de", "German", "Deutsch", "de-DE", "de", "deu", "de", 3],
  ["el", "Greek", "Ελληνικά", "el-GR", "el", "ell", "el", 3],
  ["gu", "Gujarati", "ગુજરાતી", "gu-IN", "gu", "guj", "", 1],
  ["ht", "Haitian Creole", "Kreyòl ayisyen", "ht-HT", "ht", "hat", "", 1],
  ["ha", "Hausa", "Hausa", "ha-NG", "ha", "hau", "", 2],
  ["haw", "Hawaiian", "ʻŌlelo Hawaiʻi", "haw-US", "haw", "haw", "", 1],
  ["he", "Hebrew", "עברית", "he-IL", "he", "heb", "he", 3, true],
  ["hil", "Hiligaynon", "Hiligaynon", "hil-PH", "hil", "hil", "", 1],
  ["hi", "Hindi", "हिन्दी", "hi-IN", "hi", "hin", "hi_full", 3],
  ["hu", "Hungarian", "magyar", "hu-HU", "hu", "hun", "hu", 3],
  ["is", "Icelandic", "íslenska", "is-IS", "is", "isl", "is", 3],
  ["io", "Ido", "Ido", "io", "io", "ido", "", 3],
  ["ilo", "Ilocano", "Ilokano", "ilo-PH", "ilo", "ilo", "", 2],
  ["id", "Indonesian", "Bahasa Indonesia", "id-ID", "id", "ind", "id", 3],
  ["ia", "Interlingua", "interlingua", "ia", "ia", "ina", "", 3],
  ["ga", "Irish", "Gaeilge", "ga-IE", "ga", "gle", "", 2],
  ["it", "Italian", "italiano", "it-IT", "it", "ita", "it", 3],
  ["ja", "Japanese", "日本語", "ja-JP", "ja", "jpn", "jlpt", 3],
  ["jv", "Javanese", "basa Jawa", "jv-ID", "jv", "jav", "", 2],
  ["kn", "Kannada", "ಕನ್ನಡ", "kn-IN", "kn", "kan", "", 1],
  ["kk", "Kazakh", "қазақ тілі", "kk-KZ", "kk", "kaz", "kk_full", 2],
  ["km", "Khmer", "ខ្មែរ", "km-KH", "km", "khm", "", 2],
  ["ko", "Korean", "한국어", "ko-KR", "ko", "kor", "ko", 3],
  ["kmr", "Kurdish (Kurmanji)", "kurmancî", "ku-TR", "kmr", "kmr", "", 2],
  ["ky", "Kyrgyz", "кыргызча", "ky-KG", "ky", "kir", "", 1],
  ["lo", "Lao", "ລາວ", "lo-LA", "lo", "lao", "", 1],
  ["la", "Latin", "Latina", "la", "la", "lat", "", 3],
  ["lv", "Latvian", "latviešu", "lv-LV", "lv", "lvs", "lv", 3],
  ["lt", "Lithuanian", "lietuvių", "lt-LT", "lt", "lit", "lt", 3],
  ["nds", "Low German", "Plattdüütsch", "nds-DE", "nds", "nds", "", 2],
  ["dsb", "Lower Sorbian", "dolnoserbšćina", "dsb-DE", "dsb", "dsb", "", 2],
  ["lb", "Luxembourgish", "Lëtzebuergesch", "lb-LU", "lb", "ltz", "", 2],
  ["mk", "Macedonian", "македонски", "mk-MK", "mk", "mkd", "mk", 3],
  ["mg", "Malagasy", "Malagasy", "mg-MG", "mg", "mlg", "", 1],
  ["ms", "Malay", "Bahasa Melayu", "ms-MY", "ms", "zsm", "ms", 3],
  ["ml", "Malayalam", "മലയാളം", "ml-IN", "ml", "mal", "ml", 2],
  ["mt", "Maltese", "Malti", "mt-MT", "mt", "mlt", "", 2],
  ["zh", "Mandarin Chinese", "中文", "zh-CN", "zh", "cmn", "hsk", 3],
  ["zh-Hant", "Mandarin Chinese (traditional)", "國語", "zh-TW", "zh", "cmn", "hsk", 3],
  ["gv", "Manx", "Gaelg", "gv-IM", "gv", "glv", "", 1],
  ["mi", "Māori", "te reo Māori", "mi-NZ", "mi", "mri", "", 2],
  ["mr", "Marathi", "मराठी", "mr-IN", "mr", "mar", "", 3],
  ["mn", "Mongolian", "монгол", "mn-MN", "mn", "mon", "", 2],
  ["nah", "Nahuatl", "Nāhuatl", "nah", "nhn", "nah", "", 1],
  ["nv", "Navajo", "Diné bizaad", "nv-US", "nv", "nav", "", 1],
  ["nap", "Neapolitan", "napulitano", "nap-IT", "nap", "nap", "", 1],
  ["ne", "Nepali", "नेपाली", "ne-NP", "ne", "npi", "", 2],
  ["se", "Northern Sami", "davvisámegiella", "se-NO", "se", "sme", "", 1],
  ["nb", "Norwegian", "norsk bokmål", "nb-NO", "nb", "nob", "no", 3],
  ["nn", "Norwegian Nynorsk", "norsk nynorsk", "nn-NO", "nn", "nno", "", 3],
  ["oc", "Occitan", "occitan", "oc-FR", "oc", "oci", "", 2],
  ["or", "Odia", "ଓଡ଼ିଆ", "or-IN", "or", "ori", "", 1],
  ["ang", "Old English", "Englisc", "ang", "ang", "ang", "", 2],
  ["ps", "Pashto", "پښتو", "ps-AF", "ps", "pus", "", 1, true],
  ["fa", "Persian", "فارسی", "fa-IR", "fa", "pes", "fa", 3, true],
  ["pl", "Polish", "polski", "pl-PL", "pl", "pol", "pl", 3],
  ["pt-BR", "Portuguese (Brazil)", "português do Brasil", "pt-BR", "pt", "por", "pt_br", 3],
  ["pt", "Portuguese (Portugal)", "português", "pt-PT", "pt", "por", "pt", 3],
  ["pa", "Punjabi", "ਪੰਜਾਬੀ", "pa-IN", "pa", "pan", "", 1],
  ["qu", "Quechua", "Runa Simi", "qu-PE", "qu", "que", "", 2],
  ["ro", "Romanian", "română", "ro-RO", "ro", "ron", "ro", 3],
  ["rm", "Romansh", "rumantsch", "rm-CH", "rm", "roh", "", 1],
  ["ru", "Russian", "русский", "ru-RU", "ru", "rus", "ru", 3],
  ["sa", "Sanskrit", "संस्कृतम्", "sa-IN", "sa", "san", "", 1],
  ["sc", "Sardinian", "sardu", "sc-IT", "sc", "srd", "", 1],
  ["sco", "Scots", "Scots", "sco-GB", "sco", "sco", "", 1],
  ["gd", "Scottish Gaelic", "Gàidhlig", "gd-GB", "gd", "gla", "", 2],
  ["sr", "Serbian", "српски", "sr-RS", "sh", "srp", "sr", 3],
  ["scn", "Sicilian", "sicilianu", "scn-IT", "scn", "scn", "", 1],
  ["si", "Sinhala", "සිංහල", "si-LK", "si", "sin", "si_full", 1],
  ["sk", "Slovak", "slovenčina", "sk-SK", "sk", "slk", "sk", 3],
  ["sl", "Slovenian", "slovenščina", "sl-SI", "sl", "slv", "sl", 3],
  ["so", "Somali", "Soomaali", "so-SO", "so", "som", "", 1],
  ["es", "Spanish", "español", "es-ES", "es", "spa", "es", 3],
  ["su", "Sundanese", "basa Sunda", "su-ID", "su", "sun", "", 2],
  ["sw", "Swahili", "Kiswahili", "sw-KE", "sw", "swh", "", 2],
  ["sv", "Swedish", "svenska", "sv-SE", "sv", "swe", "sv", 3],
  ["gsw", "Swiss German", "Schwiizerdütsch", "de-CH", "gsw", "gsw", "", 2],
  ["tl", "Tagalog (Filipino)", "Tagalog", "fil-PH", "tl", "tgl", "tl_full", 3],
  ["tg", "Tajik", "тоҷикӣ", "tg-TJ", "tg", "tgk", "", 2],
  ["ta", "Tamil", "தமிழ்", "ta-IN", "ta", "tam", "ta_full", 2],
  ["tt", "Tatar", "татарча", "tt-RU", "tt", "tat", "", 2],
  ["te", "Telugu", "తెలుగు", "te-IN", "te", "tel", "te_full", 2],
  ["th", "Thai", "ไทย", "th-TH", "th", "tha", "th", 2],
  ["bo", "Tibetan", "བོད་སྐད་", "bo-CN", "bo", "bod", "", 1],
  ["tpi", "Tok Pisin", "Tok Pisin", "tpi-PG", "tpi", "tpi", "", 1],
  ["tr", "Turkish", "Türkçe", "tr-TR", "tr", "tur", "tr", 3],
  ["tk", "Turkmen", "türkmençe", "tk-TM", "tk", "tuk", "", 2],
  ["uk", "Ukrainian", "українська", "uk-UA", "uk", "ukr", "uk", 3],
  ["hsb", "Upper Sorbian", "hornjoserbšćina", "hsb-DE", "hsb", "hsb", "", 2],
  ["ur", "Urdu", "اردو", "ur-PK", "ur", "urd", "ur_full", 3, true],
  ["ug", "Uyghur", "ئۇيغۇرچە", "ug-CN", "ug", "uig", "", 2, true],
  ["uz", "Uzbek", "oʻzbekcha", "uz-UZ", "uz", "uzb", "", 2],
  ["vi", "Vietnamese", "Tiếng Việt", "vi-VN", "vi", "vie", "vi", 3],
  ["vo", "Volapük", "Volapük", "vo", "vo", "vol", "", 3],
  ["cy", "Welsh", "Cymraeg", "cy-GB", "cy", "cym", "", 2],
  ["fy", "West Frisian", "Frysk", "fy-NL", "fy", "fry", "", 2],
  ["xh", "Xhosa", "isiXhosa", "xh-ZA", "xh", "xho", "", 1],
  ["yi", "Yiddish", "ייִדיש", "yi", "yi", "yid", "", 3, true],
  ["yo", "Yoruba", "Yorùbá", "yo-NG", "yo", "yor", "", 1],
  ["zu", "Zulu", "isiZulu", "zu-ZA", "zu", "zul", "", 1],
]

export const LANGUAGES: Language[] = ROWS.map(
  ([id, name, own, speech, dictionary, sentences, order, depth, rtl]) => ({
    id,
    name,
    own,
    speech,
    dictionary,
    sentences,
    order,
    depth,
    rtl: rtl ?? false,
  })
)

const BY_ID = new Map(LANGUAGES.map((language) => [language.id, language]))

export const languageOf = (id: string) => BY_ID.get(id)

/** The ones most people come for, shown before anything is typed. */
export const POPULAR = [
  "zh",
  "es",
  "ja",
  "fr",
  "de",
  "ko",
  "it",
  "pt-BR",
  "hi",
  "ar",
  "ru",
  "tr",
].map((id) => BY_ID.get(id)!)

/** Written in Chinese characters and said in Mandarin, so it has pinyin and tones. */
export const isMandarin = ({ order }: Language) => order === "hsk"

/** Which characters Mandarin is written with here. */
export const scriptOf = (language: Language) =>
  !isMandarin(language)
    ? undefined
    : language.speech === "zh-TW"
      ? ("Hant" as const)
      : ("Hans" as const)

/** Written in our own letters. */
export const isLatin = ({ own }: Language) => /\p{Script=Latin}/u.test(own)

/** English is explained in English, so its examples need no translation. */
export const isEnglish = ({ id }: Language) => id === "en"

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f()]/g, "")
    .toLowerCase()
    .trim()

/** What else people call them. A name that fits several means the first in the list. */
const ALSO: Record<string, string[]> = {
  zh: ["Mandarin", "Chinese", "Simplified Chinese", "Putonghua"],
  "zh-Hant": ["Mandarin", "Chinese", "Traditional Chinese", "Guoyu"],
  ajp: ["Levantine Arabic", "Arabic"],
  ary: ["Moroccan Arabic", "Darija", "Arabic"],
  arz: ["Egyptian Arabic", "Arabic"],
  es: ["Castilian"],
  fa: ["Farsi"],
  gd: ["Gaelic"],
  kmr: ["Kurdish", "Kurmanji"],
  my: ["Myanmar"],
  nb: ["Bokmål"],
  nl: ["Flemish"],
  nn: ["Nynorsk", "Norwegian"],
  or: ["Oriya"],
  "pt-BR": ["Portuguese", "Brazilian Portuguese"],
  pt: ["Portuguese", "European Portuguese"],
  si: ["Sinhalese"],
  tl: ["Filipino", "Tagalog"],
}
const namesOf = ({ id, name, own }: Language) =>
  [name, own, ...(ALSO[id] ?? [])].map(plain)

/** The language that is meant by a name, if it is one: "Mandarin", "the Spanish language", "español". */
export function languageCalled(
  said: string,
  among: readonly Language[] = LANGUAGES
): Language | undefined {
  const wanted = plain(said)
    .replace(/^the /, "")
    .replace(/ language$/, "")
  return among.find((language) => namesOf(language).includes(wanted))
}

/** Languages by name, in English or in their own, those that start with it first. */
export function findLanguages(query: string): Language[] {
  const wanted = plain(query.trim())
  if (!wanted) return []
  return LANGUAGES.map((language) => {
    const names = [...namesOf(language), language.id.toLowerCase()]
    const starts = names.some((name) =>
      name.split(/\s+/).some((word) => word.startsWith(wanted))
    )
    return {
      language,
      score: names[0].startsWith(wanted)
        ? 0
        : starts
          ? 1
          : names.some((name) => name.includes(wanted))
            ? 2
            : 3,
    }
  })
    .filter(({ score }) => score < 3)
    .sort((a, b) => a.score - b.score)
    .map(({ language }) => language)
}

export type Level = {
  id: string
  name: string
  about: string
  /** Words that are taken as known: a number of lists, or of words by how common they are. */
  skip: number
}

const HSK: [name: string, words: number][] = [
  ["HSK 1", 295],
  ["HSK 2", 197],
  ["HSK 3", 487],
  ["HSK 4", 972],
  ["HSK 5", 1547],
  ["HSK 6", 1684],
  ["HSK 7–9", 4876],
]
const JLPT: [name: string, words: number][] = [
  ["JLPT N5", 670],
  ["JLPT N4", 631],
  ["JLPT N3", 2074],
  ["JLPT N2", 1628],
  ["JLPT N1", 2619],
]

const graded = (levels: [name: string, words: number][]): Level[] =>
  levels.map(([name, words], skip) => ({
    id: String(skip + 1),
    name,
    about: skip
      ? `${words.toLocaleString("en")} words that come after ${levels[skip - 1][0]}`
      : `From the very start: ${words} everyday words`,
    skip,
  }))

/** Only the languages with plenty of words have levels to skip to. */
const COMMON: Level[] = [
  {
    id: "new",
    name: "New to it",
    about: "From the very start, with the most useful words",
    skip: 0,
  },
  {
    id: "basics",
    name: "Know the basics",
    about: "Skips about the first 500 words",
    skip: 500,
  },
  {
    id: "some",
    name: "Get by",
    about: "Skips about the first 1,500 words",
    skip: 1500,
  },
  {
    id: "good",
    name: "Fairly fluent",
    about: "Skips about the first 3,000 words",
    skip: 3000,
  },
]

export const levelsOf = ({ order, depth }: Language): Level[] =>
  order === "hsk"
    ? graded(HSK)
    : order === "jlpt"
      ? graded(JLPT)
      : depth === 3 && order
        ? COMMON
        : COMMON.slice(0, 1)

export const levelOf = (language: Language, id: string): Level => {
  const levels = levelsOf(language)
  return levels.find((level) => level.id === id) ?? levels[0]
}

/** About how many words someone knows already who starts at a level. */
export function wordsBefore(language: Language, level: string) {
  const { skip } = levelOf(language, level)
  const { order } = language
  const lists = order === "hsk" ? HSK : order === "jlpt" ? JLPT : null
  // A graded level skips lists, and any other skips words.
  return lists
    ? lists.slice(0, skip).reduce((sum, [, words]) => sum + words, 0)
    : skip
}
