export type MediaFile = { id: string; name: string }

export type FacebookPostData = {
    variableName: string
    /** The user's Meta app (a credential) the Page was connected through. */
    credentialId: string
    /** The Page to post to, and its name for the node card. */
    pageId: string
    pageName: string
    message: string
    link: string
    imageSource: "none" | "url" | "upload"
    imageUrl: string
    image: MediaFile | null
}

/** Character limit Facebook enforces on a Page post. */
export const FACEBOOK_MAX_CHARS = 63_206
