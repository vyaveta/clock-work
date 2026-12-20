"use client"

import Image from "next/image"
import { FileTextIcon, ImageIcon, VideoIcon } from "lucide-react"
import { clip } from "@/features/chat/failure"
import { previewableUrl } from "@/features/executions/components/shared/fields"
import { cn } from "@/lib/utils"

const TOKEN = /(\{\{[^}]+\}\})/g

/** Text with {{variables}} marked, the way it looks before a run fills them in. */
function Filled({ text, chip }: { text: string; chip: string }) {
    return (
        <p className="mt-0.5 whitespace-pre-wrap break-words">
            {clip(text, 700).split(TOKEN).map((part, index) => index % 2
                ? <span key={index} className={cn("rounded px-1 font-mono text-[0.85em]", chip)}>{part.slice(2, -2).trim()}</span>
                : part)}
        </p>
    )
}

/** What stands where a picture, file or video goes: a grey block with its kind written on it. */
function MediaBlock({ kind, tone }: { kind: string; tone: string }) {
    const Icon = kind === "picture" ? ImageIcon : kind === "video" ? VideoIcon : FileTextIcon
    return (
        <div className={cn("mb-1.5 flex h-24 items-center justify-center gap-1.5 rounded-lg text-xs font-medium capitalize", tone)}>
            <Icon className="size-4" />{kind}
        </div>
    )
}

/** A message as it will look in the chat app: the sender, then the text with its variables marked. */
export function ChatPreview({ service, name, avatar, text, media }: {
    service: "discord" | "slack" | "telegram" | "whatsapp" | "sms"
    /** The sender's name, if it is changed here. */
    name?: string
    /** A link to the sender's picture, if it is changed here. */
    avatar?: string
    text: string
    /** Telegram and WhatsApp: the message carries a "picture", "video" or "file". */
    media?: string
}) {
    const picture = previewableUrl(avatar?.trim() ?? "")
    const shown = text.trim() || (media ? "" : "Your message will show here.")

    if (service === "telegram") {
        return (
            <div className="rounded-lg bg-[#a8c9e6]/40 p-3 text-[13px] leading-snug text-[#0f1419]">
                <div className="max-w-[85%] rounded-2xl rounded-bl-sm bg-white px-3 py-2 shadow-sm">
                    <p className="text-xs font-semibold text-[#3390ec]">{name?.trim() || "Your bot"}</p>
                    {media && <MediaBlock kind={media} tone="mt-1 bg-[#e8f1fa] text-[#3390ec]" />}
                    {shown && <Filled text={shown} chip="bg-[#3390ec]/15 text-[#2a74bd]" />}
                    <p className="mt-0.5 text-right text-[10px] text-[#8a99a6]">9:41 AM</p>
                </div>
            </div>
        )
    }

    if (service === "whatsapp") {
        return (
            <div className="rounded-lg bg-[#efeae2] p-3 text-[13px] leading-snug text-[#111b21]">
                <div className="max-w-[85%] rounded-lg rounded-tl-none bg-white px-2.5 py-1.5 shadow-sm">
                    {media && <MediaBlock kind={media} tone="bg-[#f0f2f5] text-[#667781]" />}
                    {shown && <Filled text={shown} chip="bg-[#25d366]/20 text-[#0b6b38]" />}
                    <p className="mt-0.5 text-right text-[10px] text-[#667781]">9:41 AM</p>
                </div>
            </div>
        )
    }

    if (service === "sms") {
        return (
            <div className="rounded-lg bg-[#f2f2f7] p-3 text-[13px] leading-snug text-[#1c1c1e]">
                <p className="mb-1.5 text-center text-[10px] text-[#8e8e93]">Text message · Today 9:41 AM</p>
                <div className="max-w-[85%] rounded-2xl rounded-bl-sm bg-[#e5e5ea] px-3 py-2">
                    <Filled text={shown} chip="bg-[#007aff]/15 text-[#0a5fc4]" />
                </div>
            </div>
        )
    }

    if (service === "discord") {
        return (
            <div className="rounded-lg bg-[#313338] p-3.5 text-[13px] leading-snug text-[#dbdee1]">
                <div className="flex gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#5865f2]">
                        {picture
                            // eslint-disable-next-line @next/next/no-img-element
                            ? <img src={picture} alt="" referrerPolicy="no-referrer" className="size-full object-cover" />
                            : <Image src="/logos/discord.svg" alt="" width={20} height={16} className="h-4 w-5 brightness-0 invert" />}
                    </span>
                    <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-x-1.5">
                            <span className="font-semibold text-white">{name?.trim() || "Webhook name"}</span>
                            <span className="rounded-[3px] bg-[#5865f2] px-1 text-[10px] leading-4 font-medium text-white">APP</span>
                            <span className="text-[11px] text-[#949ba4]">Today at 9:41 AM</span>
                        </p>
                        <Filled text={shown} chip="bg-[#5865f2]/30 text-[#c9cdfb]" />
                    </div>
                </div>
            </div>
        )
    }

    return (
        <div className="rounded-lg border bg-white p-3.5 text-[13px] leading-snug text-[#1d1c1d]">
            <div className="flex gap-2.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-md border border-[#e8e8e8] bg-white">
                    <Image src="/logos/slack.svg" alt="" width={20} height={20} className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-1.5">
                        <span className="font-bold">Your Slack app</span>
                        <span className="rounded-[3px] bg-[#ebebeb] px-1 text-[10px] leading-4 font-medium text-[#616061]">APP</span>
                        <span className="text-[11px] text-[#616061]">9:41 AM</span>
                    </p>
                    <Filled text={shown} chip="bg-[#1264a3]/10 text-[#1264a3]" />
                </div>
            </div>
        </div>
    )
}
