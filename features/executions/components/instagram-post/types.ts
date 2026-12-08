import type { MediaFile } from "../facebook-post/types"

export type InstagramPostData = {
    variableName: string
    /** The user's Meta app (a credential) the account's Page was connected through. */
    credentialId: string
    /** Instagram professional account id, and its @username for the node card. */
    accountId: string
    accountName: string
    mediaType: "image" | "reel"
    mediaSource: "url" | "upload"
    mediaUrl: string
    image: MediaFile | null
    caption: string
    /** Reels only: also show the reel in the profile grid. */
    shareToFeed: boolean
}

/** Instagram's caption rules. */
export const INSTAGRAM_LIMITS = { chars: 2200, hashtags: 30, mentions: 20 }

export const countHashtags = (text: string) => text.match(/(^|\s)#[^\s#]+/g)?.length ?? 0
export const countMentions = (text: string) => text.match(/(^|\s)@[\w.]+/g)?.length ?? 0
