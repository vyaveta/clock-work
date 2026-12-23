/** The languages to pick from. Which ones work depends on the services: this list is what most of them share. */
const TAGS =
  "en-US en-GB en-IN en-AU es-ES es-MX fr-FR de-DE it-IT pt-BR pt-PT nl-NL pl-PL sv-SE da-DK nb-NO fi-FI cs-CZ sk-SK hu-HU ro-RO el-GR bg-BG hr-HR uk-UA ru-RU tr-TR ar-SA he-IL hi-IN ml-IN ta-IN te-IN kn-IN mr-IN bn-IN gu-IN pa-IN ur-PK id-ID ms-MY vi-VN th-TH fil-PH ja-JP ko-KR zh-CN zh-TW".split(
    " "
  )

const names = new Intl.DisplayNames(["en"], {
  type: "language",
  languageDisplay: "standard",
})

/** "Malayalam (India)" */
export function languageName(tag: string) {
  try {
    return names.of(tag) ?? tag
  } catch {
    return tag
  }
}

export const LANGUAGES = TAGS.map((tag) => ({
  tag,
  name: languageName(tag),
})).sort((a, b) => a.name.localeCompare(b.name))
