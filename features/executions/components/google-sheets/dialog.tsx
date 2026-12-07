"use client";

import { useEffect, useState } from "react";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertTriangleIcon, EraserIcon, FilePenLineIcon, ListPlusIcon, PlusIcon, RowsIcon, SheetIcon, Trash2Icon, WandSparklesIcon } from "lucide-react";
import z from "zod";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { VariableInfo } from "@/lib/workflow-variables";
import { GoogleAccountPanel } from "@/features/google/components/google-account-panel";
import { SheetPicker } from "@/features/google/components/sheet-picker";
import { ChoiceCards, Note, ResultVariable, Section, VARIABLE_NAME_HINT, VariableChips, insertAtCursor, isVariableName, useLastTextField, type Choice } from "../shared/fields";
import { NodeDialog } from "../shared/node-dialog";

export const OPERATIONS = {
    read: "Read rows",
    append: "Add a row",
    update: "Update a row",
    append_or_update: "Add or update a row",
    clear: "Clear rows",
} as const;

type Operation = keyof typeof OPERATIONS;

const CHOICES: Choice<Operation>[] = [
    { value: "read", label: OPERATIONS.read, description: "Get rows to use in later steps", icon: RowsIcon },
    { value: "append", label: OPERATIONS.append, description: "Write a new row at the bottom", icon: ListPlusIcon },
    { value: "update", label: OPERATIONS.update, description: "Change the row that matches a value", icon: FilePenLineIcon },
    { value: "append_or_update", label: "Add or update", description: "Update the matching row, or add one", icon: WandSparklesIcon },
    { value: "clear", label: OPERATIONS.clear, description: "Delete every value below row 1", icon: EraserIcon, destructive: true },
];

const OUTPUTS: Record<Operation, [string, string][]> = {
    read: [["rows", "Rows as objects keyed by column name"], ["count", "Number of rows returned"]],
    append: [["appended", "Whether a row was added"], ["updatedRange", "Cells that were written"]],
    update: [["updated", "Whether a matching row was updated"], ["row_number", "Matched row number"]],
    append_or_update: [["updated", "Whether an existing row was updated"], ["appended", "Whether a row was added"]],
    clear: [["cleared", "Whether the rows were cleared"]],
};

const writes = (operation: string) => operation === "append" || operation === "update" || operation === "append_or_update";
const matches = (operation: string) => operation === "update" || operation === "append_or_update";

const schema = z.object({
    variableName: z.string().refine(isVariableName, VARIABLE_NAME_HINT),
    operation: z.enum(["read", "append", "update", "append_or_update", "clear"]),
    spreadsheet: z.string().trim().min(1, "Paste the spreadsheet's link"),
    sheetName: z.string().trim().min(1, "Enter the tab name"),
    columns: z.array(z.object({ column: z.string(), value: z.string() })),
    matchColumn: z.string(),
    limit: z.number("Enter a number").int("Use a whole number").min(1, "At least 1").max(1000, "At most 1,000"),
    parseValues: z.boolean(),
}).superRefine((values, context) => {
    const issue = (path: string, message: string) => context.addIssue({ code: "custom", path: [path], message });
    if (!writes(values.operation)) return;
    if (!values.columns.length) issue("columns", "Add at least one column to write.");
    else if (values.columns.some(({ column }) => !column.trim())) issue("columns", "Name the column for every value.");
    if (matches(values.operation) && !values.columns.some(({ column }) => column.trim() && column.trim() === values.matchColumn)) {
        issue("matchColumn", "Choose one of the columns you write.");
    }
});

export type GoogleSheetsForm = z.infer<typeof schema>;

const toValues = (data?: Partial<GoogleSheetsForm>): GoogleSheetsForm => ({
    variableName: data?.variableName ?? "sheets",
    operation: data?.operation ?? "read",
    spreadsheet: data?.spreadsheet ?? "",
    sheetName: data?.sheetName ?? "Sheet1",
    columns: data?.columns ?? [],
    matchColumn: data?.matchColumn ?? "",
    limit: data?.limit ?? 100,
    parseValues: data?.parseValues ?? false,
});

export function GoogleSheetsDialog({ open, onOpenChange, onSubmit, defaultValues, availableVariables = [] }: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSubmit: (values: GoogleSheetsForm) => void;
    defaultValues?: Partial<GoogleSheetsForm>;
    availableVariables?: VariableInfo[];
}) {
    const form = useForm<GoogleSheetsForm>({ resolver: zodResolver(schema), defaultValues: toValues(defaultValues) });
    const columns = useFieldArray({ control: form.control, name: "columns" });
    const values = useWatch({ control: form.control }) as GoogleSheetsForm;
    const operation = values.operation;
    const [headers, setHeaders] = useState<string[]>([]);
    const [reloadKey, setReloadKey] = useState(0);
    const lastField = useLastTextField();

    useEffect(() => {
        if (!open) return;
        form.reset(toValues(defaultValues));
    }, [open, defaultValues, form]);

    // Columns already written, and row 1 columns not used yet.
    const used = new Set(values.columns?.map(({ column }) => column.trim()).filter(Boolean));
    const unused = headers.filter((header) => !used.has(header));
    const writtenColumns = [...used];
    const errors = form.formState.errors;

    // Blank rows make way for the sheet's columns.
    const addSheetColumns = () => {
        const kept = form.getValues("columns").filter(({ column, value }) => column.trim() || value);
        columns.replace([...kept, ...unused.map((column) => ({ column, value: "" }))]);
    };

    const insertVariable = (token: string) => {
        const element = lastField.current();
        const name = element?.name as `columns.${number}.value` | undefined;
        if (!element || !name?.startsWith("columns.")) {
            // No value field used yet: fill the first empty value.
            const index = form.getValues("columns").findIndex(({ value }) => !value);
            if (index >= 0) form.setValue(`columns.${index}.value`, token, { shouldDirty: true });
            return;
        }
        form.setValue(name, insertAtCursor(element, form.getValues(name) ?? "", token), { shouldDirty: true });
    };

    const save = form.handleSubmit((submitted) => {
        onSubmit({
            ...submitted,
            spreadsheet: submitted.spreadsheet.trim(),
            sheetName: submitted.sheetName.trim(),
            columns: submitted.columns.map(({ column, value }) => ({ column: column.trim(), value })),
        });
        onOpenChange(false);
    });

    return (
        <NodeDialog
            open={open}
            onOpenChange={onOpenChange}
            icon="/logos/googlesheets.webp"
            title="Google Sheets"
            description="Read rows from a sheet, or write rows from earlier steps. Row 1 of the tab holds the column names."
            onSubmit={save}
            onFocusCapture={lastField.onFocusCapture}
        >
            <GoogleAccountPanel need="sheets" onAccess={() => setReloadKey((current) => current + 1)} />

            <Section title="What should it do?">
                <Controller name="operation" control={form.control} render={({ field }) => (
                    <ChoiceCards label="Operation" value={field.value} onChange={field.onChange} options={CHOICES} />
                )} />
            </Section>

            <Section title="Which sheet?">
                <SheetPicker
                    id="sheets"
                    value={{ spreadsheet: values.spreadsheet ?? "", sheetName: values.sheetName ?? "" }}
                    onChange={(next) => {
                        form.setValue("spreadsheet", next.spreadsheet, { shouldValidate: form.formState.isSubmitted });
                        form.setValue("sheetName", next.sheetName, { shouldValidate: form.formState.isSubmitted });
                    }}
                    onColumns={setHeaders}
                    pickLoneTab
                    reloadKey={reloadKey}
                    error={errors.spreadsheet?.message ?? errors.sheetName?.message}
                />
            </Section>

            {operation === "read" && (
                <Section title="How many rows?" description="Rows are read from the top, starting below the column names.">
                    <Controller name="limit" control={form.control} render={({ field, fieldState }) => (
                        <Field data-invalid={fieldState.invalid} className="gap-1.5">
                            <div className="flex items-center gap-2 text-sm">
                                <span>Read up to</span>
                                <Input
                                    type="number"
                                    min={1}
                                    max={1000}
                                    aria-label="Maximum rows"
                                    className="h-8 w-24"
                                    value={Number.isNaN(field.value) ? "" : field.value}
                                    onChange={(event) => field.onChange(event.target.valueAsNumber)}
                                />
                                <span>rows</span>
                            </div>
                            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                        </Field>
                    )} />
                </Section>
            )}

            {operation === "clear" && (
                <Note icon={AlertTriangleIcon} tone="danger">
                    Every time this step runs, all values below row 1 of <strong>{values.sheetName || "the tab"}</strong> are deleted. The column names stay. Google Sheets keeps a version history if you need to undo.
                </Note>
            )}

            {writes(operation) && (
                <Section
                    title="Values to write"
                    description="One value per column. Type text, or insert values from earlier steps."
                    action={unused.length > 0 && (
                        <Button type="button" variant="outline" size="sm" onClick={addSheetColumns}>
                            <SheetIcon className="size-3.5" />Add {used.size ? "the other" : "all"} {unused.length} column{unused.length === 1 ? "" : "s"}
                        </Button>
                    )}
                >
                    <datalist id="sheets-columns">{headers.map((header) => <option key={header} value={header} />)}</datalist>
                    <div className="space-y-2">
                        {columns.fields.length > 0 && (
                            <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_2rem] gap-2 px-0.5 text-xs text-muted-foreground">
                                <span>Column</span><span>Value</span>
                            </div>
                        )}
                        {columns.fields.map((item, index) => {
                            const column = values.columns?.[index]?.column?.trim() ?? "";
                            const unknown = headers.length > 0 && column !== "" && !headers.includes(column);
                            return (
                                <div key={item.id} className="space-y-1">
                                    <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_2rem] items-center gap-2">
                                        <Input {...form.register(`columns.${index}.column`)} list="sheets-columns" placeholder="Column name" aria-label={`Column ${index + 1}`} />
                                        <Input {...form.register(`columns.${index}.value`)} data-variables placeholder="Value or {{variable}}" aria-label={`Value for ${column || `column ${index + 1}`}`} />
                                        <Button type="button" variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-destructive" aria-label={`Remove ${column || "this column"}`} onClick={() => columns.remove(index)}>
                                            <Trash2Icon className="size-4" />
                                        </Button>
                                    </div>
                                    {unknown && <p className="text-xs text-amber-700 dark:text-amber-400">Row 1 has no &ldquo;{column}&rdquo; column. Check the spelling, or add it to the sheet.</p>}
                                </div>
                            );
                        })}
                        <Button type="button" variant="ghost" size="sm" className="text-primary" onClick={() => columns.append({ column: "", value: "" })}>
                            <PlusIcon className="size-3.5" />Add a column
                        </Button>
                        {errors.columns && <FieldError>{errors.columns.message ?? errors.columns.root?.message}</FieldError>}
                    </div>
                    {columns.fields.length > 0 && (
                        <VariableChips variables={availableVariables} onInsert={insertVariable} empty="Connect a trigger or another step before this one to write its values, like the email from a form." />
                    )}

                    {matches(operation) && (
                        <Controller name="matchColumn" control={form.control} render={({ field, fieldState }) => (
                            <Field data-invalid={fieldState.invalid}>
                                <FieldLabel>Find the row by</FieldLabel>
                                <Select value={writtenColumns.includes(field.value) ? field.value : ""} onValueChange={(next) => next && field.onChange(next)} disabled={!writtenColumns.length}>
                                    <SelectTrigger className="w-full sm:w-72" aria-invalid={fieldState.invalid}>
                                        <SelectValue placeholder={writtenColumns.length ? "Choose a column" : "Name a column above first"} />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {writtenColumns.map((column) => <SelectItem key={column} value={column}>{column}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                                <FieldDescription>
                                    {operation === "update"
                                        ? "The first row with the same value in this column is updated. Nothing changes when no row matches."
                                        : "The first row with the same value in this column is updated. When none matches, a new row is added."}
                                    {" "}An email address or order number works well.
                                </FieldDescription>
                                {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                            </Field>
                        )} />
                    )}

                    <Controller name="parseValues" control={form.control} render={({ field }) => (
                        <label className="flex items-center justify-between gap-4 rounded-lg border px-3 py-2.5 text-sm">
                            <span>
                                Let Sheets read numbers, dates and formulas
                                <span className="block text-xs text-muted-foreground">
                                    {field.value ? "Values are treated as if you typed them, so =SUM(…) becomes a formula." : "Values are stored exactly as text. Safer for data from forms and other people."}
                                </span>
                            </span>
                            <Switch checked={field.value} onCheckedChange={field.onChange} />
                        </label>
                    )} />
                </Section>
            )}

            <Controller name="variableName" control={form.control} render={({ field, fieldState }) => (
                <ResultVariable id="sheets-variable" value={field.value} onChange={field.onChange} error={fieldState.error?.message} outputs={OUTPUTS[operation]} fallback="sheets" />
            )} />
        </NodeDialog>
    );
}
