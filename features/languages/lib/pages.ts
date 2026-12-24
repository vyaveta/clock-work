/** Where languages are in the app. */
export const LANGUAGES_PAGE = "/campaigns/learning/languages"

export const languagePage = (id: string) => `${LANGUAGES_PAGE}/${id}`

/** Where someone talks with Pika in a language. */
export const talkPage = (id: string) => `${languagePage(id)}?tab=talk`
