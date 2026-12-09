"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useParams } from "next/navigation";
import { CheckIcon, ChevronDownIcon, CopyIcon, FilterIcon, KeyRoundIcon, ListPlusIcon, PencilLineIcon, PlusIcon, TriangleAlertIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { useSignedWebhookUrl } from "@/lib/webhooks/use-signed-webhook-url";
import { GoogleAccountPanel } from "@/features/google/components/google-account-panel";
import { SheetPicker, spreadsheetId } from "@/features/google/components/sheet-picker";
import type { GoogleAccess } from "@/features/google/actions";
import { ChoiceCards, Note, ResultVariable, Section, Segmented, VARIABLE_NAME_HINT, isVariableName } from "@/features/executions/components/shared/fields";
import { AsideTitle, NodeDialog } from "@/features/executions/components/shared/node-dialog";
import { generateGoogleSheetsScript } from "./script";
import type { SheetTriggerConfig } from "./rows";

const pathFor = (column: string) => `row.${/^[A-Za-z_][A-Za-z0-9_]*$/.test(column) ? column : `[${column}]`}`;
const splitValues = (text: string) => text.split(",").map((value) => value.trim()).filter(Boolean);

type Errors = Partial<Record<"spreadsheet" | "watchColumn" | "filter" | "variableName", string>>;

/** Pick a column from row 1, or type one when the columns could not be loaded. */
function ColumnPicker({ id, value, onChange, columns, placeholder, allowNone }: {
    id: string;
    value: string;
    onChange: (value: string) => void;
    columns: string[];
    placeholder: string;
    allowNone?: boolean;
}) {
    if (!columns.length) {
        return <Input id={id} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} />;
    }
    const options = value && !columns.includes(value) ? [value, ...columns] : columns;
    return (
        <Select value={value || (allowNone ? "__none" : "")} onValueChange={(next) => next && onChange(next === "__none" ? "" : next)}>
            <SelectTrigger id={id} className="w-full"><SelectValue placeholder={placeholder} /></SelectTrigger>
            <SelectContent>
                {allowNone && <SelectItem value="__none"><span className="text-muted-foreground">None</span></SelectItem>}
                {options.map((column) => <SelectItem key={column} value={column}>{column}</SelectItem>)}
            </SelectContent>
        </Select>
    );
}

function Check({ done, children }: { done: boolean; children: ReactNode }) {
    return (
        <li className="flex gap-2.5">
            <span className={cn(
                "mt-px flex size-4.5 shrink-0 items-center justify-center rounded-full border",
                done ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/30",
            )}>
                {done && <CheckIcon className="size-3" />}
            </span>
            <span className={cn(done && "text-muted-foreground")}>{children}</span>
        </li>
    );
}

export function GoogleSheetsTriggerDialog({ open, onOpenChange, value, onSave }: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    value: SheetTriggerConfig;
    onSave: (value: SheetTriggerConfig) => void;
}) {
    const [form, setForm] = useState(value);
    const [errors, setErrors] = useState<Errors>({});
    const [access, setAccess] = useState<GoogleAccess | null>(null);
    const [reloadKey, setReloadKey] = useState(0);
    const [loadedColumns, setLoadedColumns] = useState<string[] | null>(null);
    const [copied, setCopied] = useState<"script" | "url" | null>(null);
    const [filtering, setFiltering] = useState(false);
    const workflowId = useParams().workflow_id as string;
    // The server makes the signed address, and only for the owner of the workflow.
    // undefined: still asking. null: none yet, until the workflow is saved.
    const url = useSignedWebhookUrl({ workflowId, feature: "google-sheets", open });
    const webhookUrl = url ?? "";

    // Each opening starts from the saved settings (not on every parent render).
    const [wasOpen, setWasOpen] = useState(open);
    if (open !== wasOpen) {
        setWasOpen(open);
        if (open) {
            setForm(value);
            setErrors({});
            setLoadedColumns(null);
            setCopied(null);
            setFiltering(!!value.filterColumn);
        }
    }

    const set = (changes: Partial<SheetTriggerConfig>) => {
        setForm((current) => ({ ...current, ...changes }));
        setErrors({});
    };

    // Saved columns are hints until the sheet loads; then row 1 is the truth.
    const columns = loadedColumns ?? form.columns;
    const localhost = ["//localhost", "//127.0.0.1"].some((host) => webhookUrl.includes(host));

    const copy = async (kind: "script" | "url") => {
        try {
            await navigator.clipboard.writeText(kind === "script" ? generateGoogleSheetsScript(webhookUrl) : webhookUrl);
            setCopied(kind);
        } catch {
            toast.error("Could not copy. Select the text and copy it yourself.");
        }
    };

    const save = (event: FormEvent) => {
        event.preventDefault();
        const next: Errors = {};
        if (!spreadsheetId(form.spreadsheet) || !form.sheetName.trim()) next.spreadsheet = "Paste the spreadsheet's link and choose a tab.";
        if (form.event === "column_value" && !form.watchColumn.trim()) next.watchColumn = "Choose the column to watch.";
        if (filtering && (!form.filterColumn.trim() || !splitValues(form.filterValues).length)) next.filter = "Choose a column and at least one value, or remove the filter.";
        if (!isVariableName(form.variableName)) next.variableName = VARIABLE_NAME_HINT;
        if (Object.keys(next).length) return setErrors(next);
        onSave({
            ...form,
            spreadsheet: form.spreadsheet.trim(),
            sheetName: form.sheetName.trim(),
            watchColumn: form.event === "column_value" ? form.watchColumn.trim() : form.watchColumn,
            idColumn: form.idColumn.trim(),
            filterColumn: filtering ? form.filterColumn.trim() : "",
            filterValues: filtering ? form.filterValues : "",
            columns,
        });
        onOpenChange(false);
    };

    const sheetChosen = !!spreadsheetId(form.spreadsheet) && !!form.sheetName.trim();
    const filterValues = splitValues(form.filterValues);

    const aside = (
        <div className="space-y-6 text-sm">
            <div>
                <AsideTitle>Setup checklist</AsideTitle>
                <ol className="space-y-2.5">
                    <Check done={!!access?.sheets}>Connect Google</Check>
                    <Check done={sheetChosen}>Choose the sheet and tab</Check>
                    <Check done={form.event === "new_row" || !!form.watchColumn}>Choose what starts the workflow</Check>
                    <Check done={!!copied}>Add the Apps Script to the sheet</Check>
                    <Check done={false}>Save, then save the workflow</Check>
                </ol>
            </div>
            <div>
                <AsideTitle>Good to know</AsideTitle>
                <ul className="list-disc space-y-1.5 pl-4 text-xs text-muted-foreground">
                    <li>Rows already in the sheet when you save the workflow don&apos;t start runs, unless you turn that on under More options.</li>
                    <li>Up to 10 runs start per check. The rest follow on the next checks.</li>
                    <li>A run that fails is not retried for the same row. See Executions.</li>
                    <li>Changing the sheet or these settings starts fresh, so save before adding test rows.</li>
                    <li>Try it on a copy of your sheet first, especially before sending emails.</li>
                </ul>
            </div>
            <div>
                <AsideTitle>Ideas</AsideTitle>
                <ul className="space-y-1.5 text-xs text-muted-foreground">
                    <li><span className="font-medium text-foreground">Welcome sign-ups:</span> a new row is added.</li>
                    <li><span className="font-medium text-foreground">Email each contact once:</span> watch the email column, once per different value.</li>
                    <li><span className="font-medium text-foreground">Act on approval:</span> watch status, only run when it is approved.</li>
                </ul>
            </div>
        </div>
    );

    return (
        <NodeDialog
            open={open}
            onOpenChange={onOpenChange}
            icon="/logos/googlesheets.webp"
            title="Google Sheets trigger"
            description="Starts this workflow when a row is added to a sheet, or when a column is filled in or changes."
            onSubmit={save}
            aside={aside}
        >
            <GoogleAccountPanel
                need="sheets"
                onAccess={(next) => {
                    setAccess(next);
                    setReloadKey((current) => current + 1);
                }}
            />

            <Section step={1} title="Choose the sheet" description="Row 1 of the tab must hold the column names, like name, email, status.">
                <SheetPicker
                    id="sheet-trigger"
                    value={{ spreadsheet: form.spreadsheet, sheetName: form.sheetName }}
                    onChange={(next) => {
                        const changedSheet = next.spreadsheet !== form.spreadsheet || next.sheetName !== form.sheetName;
                        set({ ...next, ...(changedSheet ? { columns: [] } : {}) });
                        if (changedSheet) setLoadedColumns(null);
                    }}
                    onColumns={setLoadedColumns}
                    pickLoneTab
                    reloadKey={reloadKey}
                    error={errors.spreadsheet}
                />
            </Section>

            <Section step={2} title="Start the workflow when">
                <ChoiceCards
                    label="What starts the workflow"
                    value={form.event}
                    onChange={(event) => set({ event })}
                    options={[
                        { value: "new_row", label: "A new row is added", description: "Each new row runs the workflow once", icon: ListPlusIcon },
                        { value: "column_value", label: "A column is filled in or changes", description: "For example, status becomes approved", icon: PencilLineIcon },
                    ]}
                />
                {form.event === "column_value" && (
                    <div className="grid gap-4 rounded-xl border bg-muted/25 p-3.5 sm:grid-cols-2">
                        <Field data-invalid={!!errors.watchColumn}>
                            <FieldLabel htmlFor="sheet-trigger-watch">Column to watch</FieldLabel>
                            <ColumnPicker id="sheet-trigger-watch" value={form.watchColumn} onChange={(watchColumn) => set({ watchColumn })} columns={columns} placeholder="e.g. status" />
                            {errors.watchColumn && <FieldError>{errors.watchColumn}</FieldError>}
                        </Field>
                        <Field>
                            <FieldLabel>Run once for</FieldLabel>
                            <Segmented
                                label="Run once for"
                                className="w-full"
                                value={form.runOnce}
                                onChange={(runOnce) => set({ runOnce })}
                                options={[{ value: "row", label: "Each change" }, { value: "value", label: "Each value" }]}
                            />
                            <FieldDescription>
                                {form.runOnce === "row"
                                    ? "Runs whenever a row's value changes, e.g. each new status."
                                    : "Runs once per different value in the whole sheet, so an address is never emailed twice."}
                            </FieldDescription>
                        </Field>
                    </div>
                )}

                {filtering ? (
                    <div className="space-y-2.5 rounded-xl border p-3.5">
                        <div className="flex items-center justify-between gap-2">
                            <p className="flex items-center gap-1.5 text-sm font-medium"><FilterIcon className="size-3.5 text-muted-foreground" />Only some rows</p>
                            <Button type="button" variant="ghost" size="sm" className="h-7 text-muted-foreground" onClick={() => { setFiltering(false); set({ filterColumn: "", filterValues: "" }); }}>
                                <XIcon className="size-3.5" />Remove filter
                            </Button>
                        </div>
                        <div className="grid gap-2 sm:grid-cols-[auto_minmax(0,1fr)]">
                            <Segmented
                                label="Filter type"
                                value={form.filterMode}
                                onChange={(filterMode) => set({ filterMode })}
                                options={[{ value: "only", label: "Only when" }, { value: "skip", label: "Skip when" }]}
                            />
                            <ColumnPicker id="sheet-trigger-filter" value={form.filterColumn} onChange={(filterColumn) => set({ filterColumn })} columns={columns} placeholder="Column, e.g. status" />
                        </div>
                        <Input aria-label="Values" placeholder="is one of: approved, paid (separate with commas)" value={form.filterValues} onChange={(event) => set({ filterValues: event.target.value })} />
                        {filterValues.length > 0 && form.filterColumn && (
                            <p className="text-xs text-muted-foreground">
                                {form.filterMode === "only" ? "Runs only when" : "Skips rows where"} <span className="font-medium text-foreground">{form.filterColumn}</span> is{" "}
                                {filterValues.map((item, index) => (
                                    <span key={item}>
                                        {index > 0 && (index === filterValues.length - 1 ? " or " : ", ")}
                                        <span className="rounded bg-muted px-1 font-medium text-foreground">{item}</span>
                                    </span>
                                ))}
                                . Capitals don&apos;t matter.
                            </p>
                        )}
                        {errors.filter && <FieldError>{errors.filter}</FieldError>}
                    </div>
                ) : (
                    <Button type="button" variant="ghost" size="sm" className="text-primary" onClick={() => setFiltering(true)}>
                        <PlusIcon className="size-3.5" />Only run for some rows
                    </Button>
                )}
            </Section>

            <Section step={3} title="Let the sheet tell Clock Work about changes" description="A small Apps Script in the sheet sends a signal when it changes. Without it, the workflow never starts.">
                <div className="space-y-3 rounded-xl border p-3.5">
                    {url === null && (
                        <Note icon={KeyRoundIcon} tone="warning">
                            This trigger has no webhook address yet. Save the workflow, and you can copy the script and the address here.
                        </Note>
                    )}
                    <div className="flex flex-wrap gap-2">
                        <Button type="button" size="sm" disabled={!webhookUrl} onClick={() => copy("script")}>
                            {copied === "script" ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
                            {copied === "script" ? "Script copied" : "Copy the script"}
                        </Button>
                        <Button type="button" variant="outline" size="sm" disabled={!webhookUrl} onClick={() => copy("url")}>
                            {copied === "url" ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
                            {copied === "url" ? "Address copied" : "Copy webhook address"}
                        </Button>
                    </div>
                    <ol className="list-decimal space-y-1 pl-4 text-xs text-muted-foreground">
                        <li>In the sheet, open <span className="font-medium text-foreground">Extensions → Apps Script</span>, paste the script and save.</li>
                        <li>Open <span className="font-medium text-foreground">Triggers</span> (the clock icon) and press <span className="font-medium text-foreground">Add Trigger</span>.</li>
                        <li>Choose function <code className="font-mono">notifyClockWork</code>, event source <span className="font-medium text-foreground">From spreadsheet</span>, event type <span className="font-medium text-foreground">On change</span>.</li>
                        <li>Save, and allow the access Google asks for.</li>
                    </ol>
                    {localhost && (
                        <Note icon={TriangleAlertIcon} tone="warning">
                            Google cannot reach localhost. Start a public tunnel, set NEXT_PUBLIC_APP_URL to its address, restart Clock Work, then copy the script again.
                        </Note>
                    )}
                    <p className="text-xs text-muted-foreground">Keep the address private: anyone with it can ask for a check. Rows written by other scripts may only be noticed at the next change.</p>
                </div>
            </Section>

            <Collapsible defaultOpen={!!value.idColumn || value.includeExisting} className="group/more">
                <CollapsibleTrigger className="flex w-full items-center gap-1.5 text-sm font-semibold">
                    <ChevronDownIcon className="size-4 -rotate-90 text-muted-foreground transition-transform group-data-[state=open]/more:rotate-0" />
                    More options
                    {(form.idColumn || form.includeExisting) && <span className="size-1.5 rounded-full bg-primary" />}
                </CollapsibleTrigger>
                <CollapsibleContent className="mt-3 space-y-4">
                    <Field>
                        <FieldLabel htmlFor="sheet-trigger-id">ID column <span className="font-normal text-muted-foreground">· recommended</span></FieldLabel>
                        <ColumnPicker id="sheet-trigger-id" value={form.idColumn} onChange={(idColumn) => set({ idColumn })} columns={columns} placeholder="e.g. order number" allowNone />
                        <FieldDescription>A column that is different on every row, like an order number. Without it, editing a row can look like a new row, and sorting can repeat runs.</FieldDescription>
                    </Field>
                    <label className="flex items-start justify-between gap-4 rounded-lg border px-3 py-2.5 text-sm">
                        <span>
                            Also run for rows already in the sheet
                            <span className="block text-xs text-muted-foreground">Applies when you save the workflow after changing these settings. Later steps act on those rows too, including sending emails.</span>
                        </span>
                        <Switch checked={form.includeExisting} onCheckedChange={(includeExisting) => set({ includeExisting })} className="mt-0.5" />
                    </label>
                    {form.includeExisting && (
                        <Note icon={TriangleAlertIcon} tone="warning">Every row in the sheet will start a run. Check the steps after this one before saving.</Note>
                    )}
                </CollapsibleContent>
            </Collapsible>

            <ResultVariable
                id="sheet-trigger-variable"
                value={form.variableName}
                onChange={(variableName) => set({ variableName })}
                error={errors.variableName}
                fallback="googleSheet"
                outputs={[
                    ...(columns.length ? columns : [form.watchColumn || "email"]).slice(0, 5).map((column): [string, string] => [pathFor(column), `Value of the ${column} column`]),
                    ["rowNumber", "Row number in the sheet"],
                ]}
            />
        </NodeDialog>
    );
}
