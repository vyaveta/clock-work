import { isMandarin, type Language } from "../lib/catalog"
import { SPEAKERS } from "../lib/recordings"

function Source({ href, children }: { href: string; children: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="underline-offset-2 hover:underline"
    >
      {children}
    </a>
  )
}

const BY_SA = "https://creativecommons.org/licenses/by-sa/4.0/"

/** Who the words, examples and recordings come from. Their licences ask for it, and they earned it. */
export function Credits({ language }: { language: Language }) {
  const jlpt = language.order === "jlpt"
  return (
    <p className="text-xs text-muted-foreground">
      {isMandarin(language) ? (
        <>
          Words from the HSK lists of{" "}
          <Source href="https://github.com/drkameleon/complete-hsk-vocabulary">
            Complete HSK Vocabulary
          </Source>{" "}
          with meanings from{" "}
          <Source href="https://cc-cedict.org/wiki/">CC-CEDICT</Source>
        </>
      ) : jlpt ? (
        <>
          Words from the JLPT lists of{" "}
          <Source href="https://github.com/jamsinclair/open-anki-jlpt-decks">
            open-anki-jlpt-decks
          </Source>
        </>
      ) : (
        <>
          Words from{" "}
          <Source href="https://en.wiktionary.org/">Wiktionary</Source> by{" "}
          <Source href="https://freedictionaryapi.com/">
            FreeDictionaryAPI.com
          </Source>
          {language.order && (
            <>
              , in the order of{" "}
              <Source href="https://github.com/hermitdave/FrequencyWords">
                FrequencyWords
              </Source>
            </>
          )}
        </>
      )}{" "}
      (<Source href={BY_SA}>CC BY-SA 4.0</Source>). Examples from{" "}
      <Source href="https://tatoeba.org/">Tatoeba</Source> (
      <Source href="https://creativecommons.org/licenses/by/2.0/fr/">
        CC BY 2.0 FR
      </Source>
      ). Recordings from{" "}
      {isMandarin(language) && (
        <>
          <Source href="https://github.com/hugolpz/audio-cmn">Audio-CMN</Source>{" "}
          by Yue Tan, Chen Wang, Nicolas Vion and Hugo Pierre Lopez (
          <Source href={BY_SA}>CC BY-SA 4.0</Source>) and from{" "}
        </>
      )}
      <Source href="https://commons.wikimedia.org/">Wikimedia Commons</Source>
      {isMandarin(language)
        ? ` by ${SPEAKERS.join(", ")} (CC BY, CC BY-SA); a word’s own page says by whom.`
        : "; a word’s own page says by whom."}
    </p>
  )
}
