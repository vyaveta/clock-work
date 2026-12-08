/**
 * Lets code outside the editor ask before it takes the user away, e.g. signing out from the
 * account menu. Links and the browser's Back button are covered by the editor's own guard
 * (see UnsavedChangesGuard); this is for actions that navigate in code.
 */

/** Returns true when it is asking the user first; it calls `proceed` later if they choose to go on. */
type LeaveGuard = (proceed: () => void) => boolean

let current: LeaveGuard | null = null

/** Installs the guard; returns the function that removes it. */
export function setLeaveGuard(guard: LeaveGuard) {
    current = guard
    return () => {
        if (current === guard) current = null
    }
}

/**
 * Call before leaving the page in code. When it returns true, don't go on: the user is being
 * asked about unsaved changes, and `proceed` runs if they save or discard them.
 */
export function leaveGuarded(proceed: () => void) {
    return current?.(proceed) ?? false
}
