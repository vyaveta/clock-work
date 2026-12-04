"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import { getSignedWebhookUrl } from "@/lib/webhooks/action";
import { generateGoogleSheetsScript } from "./script";
import { getSheetsConnectionStatus } from "@/features/executions/components/google-sheets/actions";
import { GOOGLE_WORKSPACE_SCOPES } from "@/features/executions/components/google-sheets/scope";
import { getSheetColumns } from "./actions";
import type { SheetTriggerConfig } from "./rows";

const selectClass = "h-9 w-full rounded-md border bg-background px-3 text-sm font-normal";
const variablePath = (variable: string, column: string) =>
    `{{${variable}.row.${/^[A-Za-z_][A-Za-z0-9_]*$/.test(column) ? column : `[${column}]`}}}`;

function Setting({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
    return (
        <label className="block space-y-1 text-sm font-medium">
            {label}
            {children}
            {help && <span className="block text-xs font-normal text-muted-foreground">{help}</span>}
        </label>
    );
}

export function GoogleSheetsTriggerDialog({ open, onOpenChange, value, onSave }: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    value: SheetTriggerConfig;
    onSave: (value: SheetTriggerConfig) => void;
}) {
    const [form, setForm] = useState(value);
    const [error, setError] = useState("");
    const [connected, setConnected] = useState<boolean | null>(null);
    const [loading, setLoading] = useState(false);
    const [columnError, setColumnError] = useState("");
    const workflowId = useParams().workflow_id as string;
    const [webhookUrl, setWebhookUrl] = useState("");

    useEffect(() => {
        if (!open || !workflowId) return;
        getSignedWebhookUrl({ workflowId, feature: "google-sheets" })
            .then(setWebhookUrl)
            .catch(() => toast.error("Failed to generate webhook URL"));
    }, [open, workflowId]);

    const copy = async (text: string, label: string) => {
        try {
            await navigator.clipboard.writeText(text);
            toast.success(`${label} copied`);
        } catch {
            toast.error(`Could not copy the ${label.toLowerCase()}`);
        }
    };

    useEffect(() => {
        if (!open) return;
        setForm(value);
        setError("");
        setColumnError("");
        getSheetsConnectionStatus().then(setConnected);
        // Only reset when the dialog opens, not on every parent render.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    const set = (changes: Partial<SheetTriggerConfig>) => setForm((current) => ({ ...current, ...changes }));

    const loadColumns = async () => {
        setLoading(true);
        const result = await getSheetColumns(form.spreadsheet, form.sheetName);
        set({ columns: result.columns });
        setColumnError(result.error ?? "");
        setLoading(false);
    };

    const save = (event: FormEvent) => {
        event.preventDefault();
        if (!form.spreadsheet.trim() || !form.sheetName.trim()) return setError("Enter the spreadsheet URL and tab name.");
        if (form.event === "column_value" && !form.watchColumn.trim()) return setError("Choose the column to watch.");
        if (!!form.filterColumn.trim() !== !!form.filterValues.trim()) return setError("A filter needs both a column and at least one value.");
        if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(form.variableName)) return setError("Use a valid variable name.");
        onSave({
            ...form,
            spreadsheet: form.spreadsheet.trim(),
            sheetName: form.sheetName.trim(),
            watchColumn: form.watchColumn.trim(),
            idColumn: form.idColumn.trim(),
            filterColumn: form.filterColumn.trim(),
        });
        onOpenChange(false);
    };

    const examples = form.columns.length ? form.columns.slice(0, 4) : [form.watchColumn || "email", "First Name"];

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
                <DialogHeader>
                    <DialogTitle>Google Sheets Trigger</DialogTitle>
                    <DialogDescription>Starts this workflow when something new appears in a sheet: orders, sign-ups, leads, tasks or anything else.</DialogDescription>
                </DialogHeader>

                <details className="rounded-xl border bg-muted/30 p-3 text-sm" open={!value.spreadsheet}>
                    <summary className="cursor-pointer font-medium">How to set it up</summary>
                    <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted-foreground">
                        <li>Put column names in row 1 of your tab, for example name, email, status.</li>
                        <li>Connect Google, paste the sheet link, enter the tab name and press Load columns.</li>
                        <li>Choose what should start the workflow.</li>
                        <li>Connect this node to the next step, such as Send Gmail or an AI node.</li>
                        <li>Add the Apps Script webhook shown below. Without it the workflow will not start.</li>
                        <li>Save the workflow.</li>
                        <li>Test with a copy of your sheet or your own email before using real data.</li>
                    </ol>
                    <p className="mt-3 font-medium">Examples</p>
                    <ul className="mt-1 list-disc space-y-1 pl-5 text-muted-foreground">
                        <li>Welcome new sign-ups: &quot;A new row is added&quot;.</li>
                        <li>Email a contact once: watch the email column, run once for each different value.</li>
                        <li>Act on approval: watch the status column, then filter to only &quot;approved&quot;.</li>
                    </ul>
                    <p className="mt-3 font-medium">Good to know</p>
                    <ul className="mt-1 list-disc space-y-1 pl-5 text-muted-foreground">
                        <li>Up to 10 runs start per check; the rest follow on later checks.</li>
                        <li>A run that fails is not repeated for the same row. Check Executions.</li>
                        <li>Changing the sheet or the trigger settings starts a fresh history.</li>
                    </ul>
                </details>

                <details className="rounded-xl border bg-muted/30 p-3 text-sm">
                    <summary className="cursor-pointer font-medium">Apps Script webhook (required)</summary>
                    <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted-foreground">
                        <li>In your sheet, open Extensions → Apps Script.</li>
                        <li>Paste the copied script and save.</li>
                        <li>Open Triggers (clock icon) → Add Trigger.</li>
                        <li>Function notifyClockWork, source &quot;From spreadsheet&quot;, event type &quot;On change&quot;.</li>
                        <li>Save and allow the access Google asks for.</li>
                        <li>Save this workflow too.</li>
                    </ol>
                    {["//localhost", "//127.0.0.1"].some((host) => webhookUrl.includes(host)) && (
                        <p className="mt-2 text-xs text-destructive">Google cannot reach localhost. Start a public tunnel, set NEXT_PUBLIC_APP_URL to its address, restart the app, then copy the script again.</p>
                    )}
                    <div className="mt-2 flex gap-2">
                        <Button type="button" variant="outline" size="sm" disabled={!webhookUrl} onClick={() => copy(generateGoogleSheetsScript(webhookUrl), "Script")}>Copy script</Button>
                        <Button type="button" variant="outline" size="sm" disabled={!webhookUrl} onClick={() => copy(webhookUrl, "Webhook URL")}>Copy webhook URL</Button>
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">The URL is private: anyone who has it can ask for a check. Changes made by apps or scripts may not fire the webhook; those rows are picked up the next time it fires.</p>
                </details>

                <form onSubmit={save} className="space-y-4">
                    <div className="flex items-center justify-between gap-2 rounded-xl border p-3 text-sm">
                        <span>{connected === null ? "Checking Google connection…" : connected ? "Google Sheets connected" : "Google Sheets not connected"}</span>
                        <Button type="button" variant="outline" size="sm" onClick={() => authClient.linkSocial({ provider: "google", scopes: GOOGLE_WORKSPACE_SCOPES, callbackURL: window.location.href })}>
                            {connected ? "Reconnect" : "Connect"}
                        </Button>
                    </div>
                    <Setting label="Spreadsheet URL or ID" help="Copy the address of the sheet from your browser.">
                        <Input value={form.spreadsheet} onChange={(event) => set({ spreadsheet: event.target.value, columns: [] })} />
                    </Setting>
                    <Setting label="Tab name" help="The name shown at the bottom of the sheet.">
                        <Input value={form.sheetName} onChange={(event) => set({ sheetName: event.target.value, columns: [] })} />
                    </Setting>
                    <div className="space-y-1">
                        <Button type="button" variant="outline" size="sm" onClick={loadColumns} disabled={loading}>{loading ? "Loading…" : "Load columns"}</Button>
                        {form.columns.length > 0 && <p className="text-xs text-muted-foreground">Found: {form.columns.join(", ")}</p>}
                        {columnError && <p className="text-xs text-destructive">{columnError}</p>}
                    </div>
                    <datalist id="sheet-trigger-columns">{form.columns.map((column) => <option key={column} value={column} />)}</datalist>

                    <Setting label="Start the workflow when">
                        <select className={selectClass} value={form.event} onChange={(event) => set({ event: event.target.value as SheetTriggerConfig["event"] })}>
                            <option value="new_row">A new row is added</option>
                            <option value="column_value">A column is filled in or changes</option>
                        </select>
                    </Setting>
                    {form.event === "column_value" && (
                        <>
                            <Setting label="Column to watch">
                                <Input list="sheet-trigger-columns" value={form.watchColumn} onChange={(event) => set({ watchColumn: event.target.value })} />
                            </Setting>
                            <Setting label="Run once for">
                                <select className={selectClass} value={form.runOnce} onChange={(event) => set({ runOnce: event.target.value as SheetTriggerConfig["runOnce"] })}>
                                    <option value="row">Each row and value (status changes, scores)</option>
                                    <option value="value">Each different value (never email an address twice)</option>
                                </select>
                            </Setting>
                        </>
                    )}
                    <Setting label="ID column (optional, recommended)" help="A column unique to each row, such as an order number. Without it, editing a row can count as new (new row), or sorting can repeat runs (changes).">
                        <Input list="sheet-trigger-columns" value={form.idColumn} onChange={(event) => set({ idColumn: event.target.value })} />
                    </Setting>

                    <fieldset className="space-y-2 rounded-xl border p-3">
                        <legend className="px-1 text-sm font-medium">Filter (optional)</legend>
                        <div className="grid grid-cols-2 gap-2">
                            <Input aria-label="Filter column" placeholder="Column, e.g. status" list="sheet-trigger-columns" value={form.filterColumn} onChange={(event) => set({ filterColumn: event.target.value })} />
                            <select aria-label="Filter type" className={selectClass} value={form.filterMode} onChange={(event) => set({ filterMode: event.target.value as SheetTriggerConfig["filterMode"] })}>
                                <option value="only">Only run when it is</option>
                                <option value="skip">Skip when it is</option>
                            </select>
                        </div>
                        <Input aria-label="Filter values" placeholder="Values, separated by commas" value={form.filterValues} onChange={(event) => set({ filterValues: event.target.value })} />
                    </fieldset>

                    <label className="flex items-start gap-2 text-sm">
                        <input type="checkbox" className="mt-1" checked={form.includeExisting} onChange={(event) => set({ includeExisting: event.target.checked })} />
                        <span>Also run for rows already in the sheet<span className="block text-xs text-muted-foreground">Applies to the first check only. Later steps will act on those rows too, including sending emails.</span></span>
                    </label>
                    <Setting label="Save the row as">
                        <Input value={form.variableName} onChange={(event) => set({ variableName: event.target.value })} />
                    </Setting>
                    <div className="rounded-xl bg-muted/40 p-3 text-xs">
                        <p className="mb-1 font-medium">Use the row in later steps</p>
                        {examples.map((column) => <code key={column} className="block">{variablePath(form.variableName, column)}</code>)}
                        <code className="block">{`{{${form.variableName}.rowNumber}}`}</code>
                        <p className="mt-1 text-muted-foreground">Names with spaces need square brackets.</p>
                    </div>
                    {error && <p className="text-xs text-destructive">{error}</p>}
                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
                        <Button type="submit">Save</Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}
