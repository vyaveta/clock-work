"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { useAtomValue } from "jotai"
import { Loader2Icon } from "lucide-react"
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { setLeaveGuard } from "@/features/editor/lib/leave-guard"
import { useUpdateWorkflow } from "@/features/workflows/hooks/use-workflows"
import { editorAtom, editorDirtyAtom } from "@/store/atoms"

/**
 * Asks "Save your changes?" before the user leaves a workflow with unsaved changes, whichever
 * way they leave:
 * - a link anywhere on the page (sidebar, breadcrumbs, run history): the click is held until they choose;
 * - the browser's Back button: while there are changes, an extra history entry for this same page
 *   sits on top, so Back lands here first and can ask;
 * - signing out: through `leaveGuarded` (see lib/leave-guard);
 * - closing the tab, reloading, or going to another site: the browser's own "Leave site?" prompt.
 * A jump of several pages back at once, from the Back button's list, can't be held.
 */

/** Marks the extra history entry that holds the Back button. */
const GUARD_KEY = "__clockworkUnsavedGuard"
/** How long `history.back()` gets before we decide there was no page to go back to. */
const BACK_TIMEOUT_MS = 700

type Leave =
    | { kind: "link"; href: string }
    | { kind: "back" }
    | { kind: "action"; proceed: () => void }

const onGuardEntry = () => (window.history.state as Record<string, unknown> | null)?.[GUARD_KEY] === true

export function UnsavedChangesGuard({ workflowId }: { workflowId: string }) {
    const router = useRouter()
    const dirty = useAtomValue(editorDirtyAtom)
    const editor = useAtomValue(editorAtom)
    const save = useUpdateWorkflow()
    const [leave, setLeave] = useState<Leave | null>(null)

    // Read by the listeners below, which are added once.
    const dirtyRef = useRef(dirty)
    /** The browser is on our extra entry, so the next Back lands on this page's own entry. */
    const guarding = useRef(false)
    /** The user chose to go, so nothing holds them on the way out. */
    const leaving = useRef(false)

    useEffect(() => {
        dirtyRef.current = dirty
    }, [dirty])

    // Back here through an entry an earlier visit left (e.g. with Forward): it still holds Back.
    useEffect(() => {
        guarding.current = onGuardEntry()
    }, [])

    useEffect(() => {
        if (!dirty || guarding.current) return
        // No URL, so the address stays the same; Next.js copies its own state into the entry.
        window.history.pushState({ [GUARD_KEY]: true }, "")
        guarding.current = true
    }, [dirty])

    // Back and Forward.
    useEffect(() => {
        const editorPath = window.location.pathname
        const onPopState = () => {
            if (leaving.current) return
            if (onGuardEntry()) {
                // Forward, onto the extra entry.
                guarding.current = true
                setLeave((current) => (current?.kind === "back" ? null : current))
                return
            }
            if (!guarding.current) return
            guarding.current = false
            // Somewhere else: a jump of several pages, which has already happened.
            if (window.location.pathname !== editorPath) return
            if (dirtyRef.current) setLeave({ kind: "back" })
            // Saved since the entry was added: carry on to the page before, as Back should.
            else window.history.back()
        }
        window.addEventListener("popstate", onPopState)
        return () => window.removeEventListener("popstate", onPopState)
    }, [])

    // Links anywhere on the page. Capture runs before any link's own handler; Next.js links
    // don't navigate once the click's default is prevented, but their other handlers still run.
    useEffect(() => {
        const onClick = (event: MouseEvent) => {
            if (leaving.current || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
            const link = event.target instanceof Element ? event.target.closest("a[href]") : null
            if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== "_self") || link.hasAttribute("download")) return
            const url = new URL(link.href)
            // Another site is covered by the browser's own prompt; a link to a spot on this page isn't leaving.
            if (url.origin !== window.location.origin) return
            if (url.pathname === window.location.pathname && url.search === window.location.search) return
            if (!dirtyRef.current && !guarding.current) return

            event.preventDefault()
            const href = url.pathname + url.search + url.hash
            if (dirtyRef.current) setLeave({ kind: "link", href })
            // Nothing to save, but our extra entry is still in the history: replace it, so Back from
            // the next page comes straight here instead of to a copy of this page.
            else router.replace(href)
        }
        window.addEventListener("click", onClick, true)
        return () => window.removeEventListener("click", onClick, true)
    }, [router])

    // Leaving in code, e.g. signing out.
    useEffect(() => setLeaveGuard((proceed) => {
        if (leaving.current || !dirtyRef.current) return false
        setLeave({ kind: "action", proceed })
        return true
    }), [])

    // Closing the tab, reloading, other sites. Browsers show their own wording.
    useEffect(() => {
        if (!dirty) return
        const warn = (event: BeforeUnloadEvent) => {
            if (leaving.current) return
            event.preventDefault()
            // Older browsers only ask when this is set.
            event.returnValue = ""
        }
        window.addEventListener("beforeunload", warn)
        return () => window.removeEventListener("beforeunload", warn)
    }, [dirty])

    const go = (target: Leave) => {
        leaving.current = true
        setLeave(null)
        if (target.kind === "link") {
            if (guarding.current) router.replace(target.href)
            else router.push(target.href)
        } else if (target.kind === "back") {
            const here = window.location.pathname
            window.history.back()
            // Nothing before this page in the tab (it was opened from a bookmark, say): go to the workflow list.
            setTimeout(() => {
                if (window.location.pathname === here) router.replace("/workflows")
            }, BACK_TIMEOUT_MS)
        } else {
            target.proceed()
        }
        // If leaving didn't work out (signing out failed, say), the changes are guarded again.
        setTimeout(() => {
            leaving.current = false
        }, 3000)
    }

    const stay = () => {
        if (leave?.kind === "back" && !guarding.current) {
            window.history.pushState({ [GUARD_KEY]: true }, "")
            guarding.current = true
        }
        setLeave(null)
    }

    const saveAndGo = async () => {
        if (!editor || !leave) return
        const target = leave
        try {
            await save.mutateAsync({ id: workflowId, nodes: editor.getNodes(), edges: editor.getEdges() })
        } catch {
            // The save shows its own error; the dialog stays open to try again or discard.
            return
        }
        go(target)
    }

    return (
        <AlertDialog open={leave !== null} onOpenChange={(open) => { if (!open && !save.isPending) stay() }}>
            <AlertDialogContent className="data-[size=default]:sm:max-w-md">
                <AlertDialogHeader>
                    <AlertDialogTitle>Save your changes?</AlertDialogTitle>
                    <AlertDialogDescription>
                        This workflow has changes you haven&apos;t saved. Save them before you {leave?.kind === "action" ? "go on" : "leave"}, or discard them.
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel disabled={save.isPending}>Keep editing</AlertDialogCancel>
                    <AlertDialogAction
                        variant="destructive"
                        disabled={save.isPending}
                        onClick={(event) => {
                            event.preventDefault()
                            if (leave) go(leave)
                        }}
                    >
                        Discard changes
                    </AlertDialogAction>
                    <AlertDialogAction
                        disabled={save.isPending || !editor}
                        onClick={(event) => {
                            event.preventDefault()
                            void saveAndGo()
                        }}
                    >
                        {save.isPending ? <><Loader2Icon className="animate-spin" />Saving…</> : "Save changes"}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    )
}
