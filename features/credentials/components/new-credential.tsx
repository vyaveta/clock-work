"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useQueryStates } from "nuqs"
import { ArrowLeftIcon } from "lucide-react"
import type { CredentialType } from "@/lib/generated/prisma/enums"
import { languageOf } from "@/features/languages/lib/catalog"
import { talkPage } from "@/features/languages/lib/pages"
import { CODEBASES_PAGE, FILES_PAGE } from "@/features/pika/lib/guides"
import { SERVICES, readNeed, type Job } from "@/features/pika/services"
import { KEEPER_PAGE } from "@/features/keeper/options"
import { CHAT_PAGE, MONEY_PAGE } from "@/features/money/options"
import { MOVE_QUESTS, QUESTS_PAGE } from "@/features/quests/options"
import { CREDENTIAL_TYPES } from "../credential-types"
import { useOwnedCredentials } from "../hooks/use-credentials"
import { newCredentialParams } from "../params"
import { CredentialForm } from "./credential-form"
import { CredentialGallery } from "./credential-gallery"

const DOES: Record<Job, string> = { think: "think", listen: "listen", speak: "speak", live: "talk with you live" }

/** A conversation in a language someone learns, which needs an AI: `?for=language:zh`. */
function talkNeed(wanted: string | null, type: CredentialType | null) {
    const language = wanted?.startsWith("language:") ? languageOf(wanted.slice("language:".length)) : undefined
    const ai = SERVICES.think.find((service) => service.credential === type)
    if (!language || !ai) return null
    const page = talkPage(language.id)
    return {
        back: { label: language.name, href: page },
        purpose: `Pika starts using it as soon as it is saved, and you go back to talk in ${language.name}.`,
        href: `${page}&use=think:${ai.id}`,
    }
}

/**
 * What is waiting for the new key: something Pika does (`?for=speak:gemini`), someone's files (`?for=files`),
 * codebases (`?for=codebases`), payments (`?for=money`) or quests (`?for=quests`, or `?for=quests:move` to take them to another database), or a
 * conversation in a language.
 */
function needOf(wanted: string | null, type: CredentialType | null) {
    if (wanted === "files" && type) {
        const ai = SERVICES.think.find((service) => service.credential === type)
        return {
            back: { label: "Files", href: FILES_PAGE },
            purpose: ai ? "Pika starts using it as soon as it is saved, and you go back to your files."
                : type === "VECTOR_DB" ? "The text of your files is kept here. Once it is saved, you go back and add your first file."
                    : null,
            href: ai ? `${FILES_PAGE}?use=think:${ai.id}` : FILES_PAGE,
        }
    }
    if (wanted === "codebases" && type) {
        const ai = SERVICES.think.find((service) => service.credential === type)
        return {
            back: { label: "Codebases", href: CODEBASES_PAGE },
            purpose: ai ? "Pika starts using it as soon as it is saved, and you go back to your codebases."
                : type === "VECTOR_DB" ? "Your code, its diagrams and what Pika says about them are kept here. Once it is saved, you go back and add some code."
                    : null,
            href: ai ? `${CODEBASES_PAGE}?use=think:${ai.id}` : CODEBASES_PAGE,
        }
    }
    if (wanted === "quests:move" && type === "VECTOR_DB") {
        return {
            back: { label: "Life Quests", href: `${QUESTS_PAGE}?tab=settings` },
            purpose: "Once it is saved, you go back and can bring your quests along.",
            href: MOVE_QUESTS,
        }
    }
    if (wanted === "keeper" && type === "VECTOR_DB") {
        return {
            back: { label: "Secret Keeper", href: KEEPER_PAGE },
            purpose: "Your vault is kept here, locked. Once it is saved, you go back and choose a master password.",
            href: KEEPER_PAGE,
        }
    }
    if (wanted === "money" && type) {
        const ai = SERVICES.think.find((service) => service.credential === type)
        return {
            back: { label: "Money", href: MONEY_PAGE },
            purpose: ai ? "Pika starts using it as soon as it is saved, and you go back to your chat."
                : type === "VECTOR_DB" ? "Your payments, their screenshots and your chat with Pika are kept here. Once it is saved, you go back and start."
                    : null,
            href: ai ? `${CHAT_PAGE}?use=think:${ai.id}` : MONEY_PAGE,
        }
    }
    if (wanted === "quests" && type) {
        const ai = SERVICES.think.find((service) => service.credential === type)
        return {
            back: { label: "Life Quests", href: QUESTS_PAGE },
            purpose: ai ? "Pika starts using it as soon as it is saved, and you go back to talk about what is going on."
                : type === "VECTOR_DB" ? "Your quests, your points and what you tell Pika are kept here. Once it is saved, you go back and start."
                    : null,
            href: ai ? `${QUESTS_PAGE}?use=think:${ai.id}` : QUESTS_PAGE,
        }
    }
    const talk = talkNeed(wanted, type)
    if (talk) return talk
    const need = readNeed(wanted)
    if (!need || need.service.credential !== type) return null
    return {
        back: { label: "Pika", href: "/pika" },
        purpose: `Pika starts using it to ${DOES[need.job]} as soon as it is saved.`,
        href: `/pika?use=${need.job}:${need.service.id}`,
    }
}

/** Adding a credential, in two steps: pick the service, then paste what it gave you. The address keeps the step, so Back works. */
export function NewCredential() {
    const router = useRouter()
    const [{ type, from, for: wanted }, setParams] = useQueryStates(newCredentialParams, { history: "push", scroll: true })
    // A key pasted into the search box, kept here because it must not get into the address.
    const [pasted, setPasted] = useState("")
    const owned = useOwnedCredentials()
    const need = needOf(wanted, type)

    if (type) {
        return (
            <CredentialForm
                key={type}
                type={type}
                pasted={pasted}
                number={(owned[type] ?? 0) + 1}
                fromStep={from === "step"}
                purpose={need?.purpose}
                back={need?.back
                    ?? { label: "All services", href: "/credentials/new", onClick: () => { setPasted(""); void setParams({ type: null }) } }}
                onSaved={() => router.push(need?.href ?? "/credentials")}
            />
        )
    }

    return (
        <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
            <Link href="/credentials" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground">
                <ArrowLeftIcon className="size-4" />Credentials
            </Link>
            <header>
                <h1 className="text-2xl font-semibold tracking-tight">What do you want to connect?</h1>
                <p className="mt-1 max-w-xl text-sm text-muted-foreground">
                    Pick one of {Object.keys(CREDENTIAL_TYPES).length} services. You use your own account with each, and the next page shows how to get what it needs.
                </p>
            </header>
            <CredentialGallery
                owned={owned}
                hrefFor={(next) => `/credentials/new?type=${next}`}
                onPick={(next, secret = "") => { setPasted(secret); void setParams({ type: next }) }}
            />
        </div>
    )
}
