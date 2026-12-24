/** Japanese in our letters, for anyone without a Japanese keyboard: たべる is "taberu". */

/** Only the signs that stand for sounds. */
export const KANA = /^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u

const SOUNDS: Record<string, string> = Object.fromEntries(
  `あa いi うu えe おo かka きki くku けke こko さsa しshi すsu せse そso たta ちchi つtsu てte とto なna にni ぬnu ねne のno
  はha ひhi ふfu へhe ほho まma みmi むmu めme もmo やya ゆyu よyo らra りri るru れre ろro わwa をo んn がga ぎgi ぐgu げge
  ごgo ざza じji ずzu ぜze ぞzo だda ぢji づzu でde どdo ばba びbi ぶbu べbe ぼbo ぱpa ぴpi ぷpu ぺpe ぽpo ゔvu ぁa ぃi ぅu ぇe
  ぉo ゃya ゅyu ょyo ゎwa`
    .split(/\s+/)
    .map((pair) => [pair[0], pair.slice(1)])
)

/** カ is か, a little further on in Unicode. */
const hiragana = (text: string) =>
  text.replace(/[\u30a1-\u30f4]/g, (letter) =>
    String.fromCharCode(letter.charCodeAt(0) - 0x60)
  )

/** How kana sound. Anything else stays as it is. */
export function romaji(kana: string): string {
  let said = ""
  let doubled = false
  for (const letter of hiragana(kana)) {
    if (letter === "っ") {
      doubled = true
      continue
    }
    // A long vowel: コーヒー is "koohii".
    if (letter === "ー") {
      said += said.at(-1) ?? ""
      continue
    }
    let sound = SOUNDS[letter] ?? letter
    if (/[ゃゅょ]/.test(letter) && /i$/.test(said)) {
      // き and ゃ are "kya", but し and ゃ are "sha".
      said = said.slice(0, -1)
      if (/(sh|ch|j)$/.test(said)) sound = sound.slice(1)
    } else if (/[ぁぃぅぇぉ]/.test(letter) && /[^aiueo][aiueo]$/.test(said))
      said = said.slice(0, -1)
    // "matte", but "matcha".
    if (doubled) said += sound.startsWith("ch") ? "t" : sound[0]
    doubled = false
    said += sound
  }
  return said
}

/** What someone typed, in one of the ways to write it: "si" is "shi", and "tōkyō" is "toukyou". */
const plain = (typed: string) =>
  typed
    .toLowerCase()
    .normalize("NFC")
    .replace(/ō/g, "ou")
    .replace(/[âā]/g, "aa")
    .replace(/[îī]/g, "ii")
    .replace(/[ûū]/g, "uu")
    .replace(/[êē]/g, "ee")
    .replace(/ô/g, "ou")
    .replace(/[^a-z]/g, "")
    .replace(/sy(?=[auo])/g, "sh")
    .replace(/(ty|cy)(?=[auo])/g, "ch")
    .replace(/(zy|jy)(?=[auo])/g, "j")
    .replace(/(?<!t)si/g, "shi")
    .replace(/ti/g, "chi")
    .replace(/zi/g, "ji")
    .replace(/(?<![ts])tu/g, "tsu")
    .replace(/hu/g, (found, at: number, text: string) =>
      /[sc]/.test(text[at - 1] ?? "") ? found : "fu"
    )
    // "konnnichiha", as it is typed on a keyboard.
    .replace(/nn+(?![aiueoy])/g, "n")
    .replace(/m(?=[bp])/g, "n")

const short = (sound: string) =>
  sound
    .replace(/ou|oo/g, "o")
    .replace(/uu/g, "u")
    .replace(/aa/g, "a")
    .replace(/ii/g, "i")
    .replace(/ee/g, "e")

/** Whether letters say the same as kana. "short": all but the length of a vowel. */
export function sameSound(typed: string, kana: string): boolean | "short" {
  const given = plain(typed)
  const wanted = plain(romaji(kana))
  if (!given || !/^[a-zâāîīûūêēôō\s'-]+$/i.test(typed)) return false
  // は, へ and を are said "wa", "e" and "o" when they stand for a part of the sentence.
  const said = wanted.replace(/ha$/, "wa")
  if ([wanted, said].includes(given)) return true
  return [wanted, said].map(short).includes(short(given)) ? "short" : false
}
