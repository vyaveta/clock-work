import type { MediaFile } from "../facebook-post/types"

export type LinkedInPostData = {
    variableName: string
    /** The user's LinkedIn app (a credential) the profile was connected through. */
    credentialId: string
    /** LinkedIn's id for the profile, and the person's name for the node card. */
    accountId: string
    accountName: string
    postType: "text" | "link" | "image"
    text: string
    link: string
    imageSource: "url" | "upload"
    imageUrl: string
    image: MediaFile | null
    visibility: "PUBLIC" | "CONNECTIONS"
}

/** LinkedIn's limit for a post's text. */
export const LINKEDIN_MAX_CHARS = 3000
export const LINKEDIN_MAX_IMAGE_BYTES = 10 * 1024 * 1024

export const LINKEDIN_POST_TYPES = { text: "Text", link: "Link", image: "Image" } as const
