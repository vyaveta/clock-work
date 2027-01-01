"use client"

import type { MouseEvent } from "react"
import { Loader2Icon } from "lucide-react"
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import type { CredentialType } from "@/lib/generated/prisma/enums"
import { CREDENTIAL_TYPES, isAppCredential, isWebhookCredential, nounOf, secretWord } from "../credential-types"
import { useRemoveCredential } from "../hooks/use-credentials"

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`

/** What stops working, in a sentence that reads right for one step or many. */
function usage(steps: number, workflows: number, type: CredentialType) {
    const replacement = isAppCredential(type) ? CREDENTIAL_TYPES[type].label : `${CREDENTIAL_TYPES[type].label} ${isWebhookCredential(type) ? nounOf(CREDENTIAL_TYPES[type].kind) : secretWord(type)}`
    const where = `${plural(steps, "step")} in ${plural(workflows, "workflow")}`
    return steps === 1
        ? `${where} uses it. That step will fail until you choose another ${replacement} in it.`
        : `${where} use it. They will fail until you choose another ${replacement} in them.`
}

/** Asks before deleting, says what stops working, and stays open until the credential is gone. */
export function DeleteCredentialDialog({ credential, steps, pika = false, files = 0, quests = false, codebases = false, keeper = false, money = false, workflows, pages, profiles, open, onOpenChange, onDeleted }: {
    credential: { id: string; name: string; type: CredentialType }
    steps: number
    /** Pika uses it. */
    pika?: boolean
    /** Files Pika reads that are kept in this database. */
    files?: number
    /** Their life quests are kept in this database. */
    quests?: boolean
    /** Their codebases are kept in this database. */
    codebases?: boolean
    /** Their Secret Keeper vault is in this database. */
    keeper?: boolean
    /** Their payments are kept in this database. */
    money?: boolean
    workflows: number
    /** Pages connected through a Meta app. */
    pages: number
    /** Profiles connected through a LinkedIn app. */
    profiles: number
    open: boolean
    onOpenChange: (open: boolean) => void
    onDeleted?: () => void
}) {
    const remove = useRemoveCredential()

    const confirm = (event: MouseEvent) => {
        // Keep the dialog open, showing progress, until the delete has finished.
        event.preventDefault()
        remove.mutate({ id: credential.id }, {
            onSuccess: () => {
                onOpenChange(false)
                onDeleted?.()
            },
        })
    }

    return (
        <AlertDialog open={open} onOpenChange={(next) => { if (!remove.isPending) onOpenChange(next) }}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Delete {credential.name}?</AlertDialogTitle>
                    <AlertDialogDescription asChild>
                        <div className="space-y-2">
                            {credential.type === "VECTOR_DB"
                                ? <>
                                    {quests && <p>Your life quests are in it. You can&apos;t open them any more, and they don&apos;t remind you.</p>}
                                    {files > 0 && <p>Pika can&apos;t read the {plural(files, "file")} in it any more.</p>}
                                    {codebases && <p>Your codebases are in it. You can&apos;t open them any more.</p>}
                                    {money && <p>Your payments are in it, with their screenshots and your chats with Pika. You can&apos;t open them any more.</p>}
                                    {keeper && <p>Your Secret Keeper vault is in it. You can&apos;t open it any more.</p>}
                                    <p>{quests || files || codebases || keeper || money ? "Everything stays in your database, and is back when you save its connection URL again." : "Nothing of Clock Work is kept in it."}</p>
                                </>
                                : <p>{steps > 0 ? usage(steps, workflows, credential.type) : "No step uses it."}</p>}
                            {pika && <p>Pika uses it too, and moves on to the next service in your list.</p>}
                            {pages > 0 && <p>{pages === 1 ? "The Page connected through this app is" : `The ${pages} Pages connected through this app are`} disconnected too.</p>}
                            {profiles > 0 && <p>{profiles === 1 ? "The profile connected through this app is" : `The ${profiles} profiles connected through this app are`} disconnected too.</p>}
                            <p>The saved secret is erased. This cannot be undone.</p>
                        </div>
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel disabled={remove.isPending}>Cancel</AlertDialogCancel>
                    <AlertDialogAction variant="destructive" onClick={confirm} disabled={remove.isPending}>
                        {remove.isPending ? <><Loader2Icon className="animate-spin" />Deleting…</> : "Delete credential"}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    )
}
