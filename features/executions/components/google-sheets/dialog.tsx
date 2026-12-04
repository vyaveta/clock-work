"use client";

import { useEffect, useState } from "react";
import { Controller, useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { PlusIcon, TrashIcon } from "lucide-react";
import z from "zod";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { authClient } from "@/lib/auth-client";
import type { VariableInfo } from "@/lib/workflow-variables";
import { getSheetsConnectionStatus } from "./actions";
import { GOOGLE_WORKSPACE_SCOPES } from "./scope";

export const OPERATIONS = {
    read: "Read rows",
    append: "Append row",
    update: "Update row",
    append_or_update: "Append or update row",
    clear: "Clear rows",
} as const;

const writes = (operation: string) => operation === "append" || operation === "update" || operation === "append_or_update";
const matches = (operation: string) => operation === "update" || operation === "append_or_update";

const schema = z.object({
    variableName: z.string().regex(/^[A-Za-z_$][A-Za-z0-9_$]*$/, "Use letters, numbers and underscores; start with a letter."),
    operation: z.enum(["read", "append", "update", "append_or_update", "clear"]),
    spreadsheet: z.string().trim().min(1, "Spreadsheet URL or ID is required"),
    sheetName: z.string().min(1, "Sheet name is required"),
    columns: z.array(z.object({ column: z.string(), value: z.string() })),
    matchColumn: z.string(),
    limit: z.number("Enter a number").int().min(1).max(1000),
    parseValues: z.boolean(),
}).superRefine((values, context) => {
    const issue = (path: string, message: string) => context.addIssue({ code: "custom", path: [path], message });
    if (!writes(values.operation)) return;
    if (!values.columns.length || values.columns.some(({ column }) => !column)) issue("columns", "Add at least one column, and name every column.");
    if (matches(values.operation) && !values.columns.some(({ column }) => column === values.matchColumn)) {
        issue("matchColumn", "The match column must be one of the columns below.");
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
    const [connected, setConnected] = useState<boolean | null>(null);
    const form = useForm<GoogleSheetsForm>({ resolver: zodResolver(schema), defaultValues: toValues(defaultValues) });
    const columns = useFieldArray({ control: form.control, name: "columns" });
    const operation = form.watch("operation");

    useEffect(() => {
        if (!open) return;
        form.reset(toValues(defaultValues));
        getSheetsConnectionStatus().then(setConnected);
    }, [open, defaultValues, form]);

    const connect = () => authClient.linkSocial({ provider: "google", scopes: GOOGLE_WORKSPACE_SCOPES, callbackURL: window.location.href });

    const textField = (name: "spreadsheet" | "sheetName" | "variableName" | "matchColumn", label: string, placeholder: string, hint?: string) => (
        <Controller name={name} control={form.control} render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor={"sheets-" + name}>{label}</FieldLabel>
                <Input {...field} id={"sheets-" + name} placeholder={placeholder} aria-invalid={fieldState.invalid} />
                {hint && <FieldDescription>{hint}</FieldDescription>}
                {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
        )} />
    );
    const columnsError = form.formState.errors.columns;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle>Google Sheets</DialogTitle>
                    <DialogDescription>Read or write rows. Row 1 of the sheet must contain the column names.</DialogDescription>
                </DialogHeader>
                <div className="flex items-center justify-between gap-2 rounded-md border p-3 text-sm">
                    <span>{connected === null ? "Checking Google connection…" : connected ? "Google Sheets connected" : "Google Sheets not connected"}</span>
                    <Button type="button" variant="outline" onClick={connect}>{connected ? "Reconnect Google" : "Connect Google Sheets"}</Button>
                </div>
                <form onSubmit={form.handleSubmit((values) => { onSubmit(values); onOpenChange(false); })} className="space-y-6">
                    <FieldGroup>
                        <Controller name="operation" control={form.control} render={({ field }) => (
                            <Field>
                                <FieldLabel>Operation</FieldLabel>
                                {/* Radix can emit "" while mounting; ignore it. */}
                                <Select value={field.value} onValueChange={(next) => next && field.onChange(next)}>
                                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                        {Object.entries(OPERATIONS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                                {field.value === "clear" && <FieldDescription>Deletes every value below the header row.</FieldDescription>}
                            </Field>
                        )} />
                        {textField("spreadsheet", "Spreadsheet URL or ID", "https://docs.google.com/spreadsheets/d/…")}
                        {textField("sheetName", "Sheet (tab) name", "Sheet1")}
                        {textField("variableName", "Result variable", "sheets")}

                        {operation === "read" && (
                            <Controller name="limit" control={form.control} render={({ field, fieldState }) => (
                                <Field data-invalid={fieldState.invalid}>
                                    <FieldLabel htmlFor="sheets-limit">Maximum rows</FieldLabel>
                                    <Input id="sheets-limit" type="number" min={1} max={1000} value={Number.isNaN(field.value) ? "" : field.value}
                                        onChange={(event) => field.onChange(event.target.valueAsNumber)} />
                                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                                </Field>
                            )} />
                        )}

                        {matches(operation) && textField("matchColumn", "Match on column", "email", "The first row with the same value in this column is updated.")}

                        {writes(operation) && (
                            <Field data-invalid={!!columnsError}>
                                <FieldLabel>Columns to write</FieldLabel>
                                {columns.fields.map((item, index) => (
                                    <div key={item.id} className="flex gap-2">
                                        <Input {...form.register(`columns.${index}.column`)} placeholder="Column name" aria-label="Column name" />
                                        <Input {...form.register(`columns.${index}.value`)} placeholder="Value or {{variable}}" aria-label="Column value" />
                                        <Button type="button" variant="ghost" size="icon" aria-label="Remove column" onClick={() => columns.remove(index)}>
                                            <TrashIcon className="size-4" />
                                        </Button>
                                    </div>
                                ))}
                                <Button type="button" variant="outline" size="sm" onClick={() => columns.append({ column: "", value: "" })}>
                                    <PlusIcon className="size-4" /> Add column
                                </Button>
                                {columnsError && <FieldError>{columnsError.message ?? columnsError.root?.message}</FieldError>}
                                <Controller name="parseValues" control={form.control} render={({ field }) => (
                                    <label className="flex items-start gap-2 text-sm">
                                        <Checkbox checked={field.value} onCheckedChange={(checked) => field.onChange(checked === true)} />
                                        <span>Let Sheets interpret values (numbers, dates, formulas). Leave off for data from forms or other outside sources.</span>
                                    </label>
                                )} />
                            </Field>
                        )}

                        {availableVariables.length > 0 && (
                            <div className="rounded-md border bg-muted/40 p-3">
                                <p className="mb-2 text-xs font-medium text-muted-foreground">Available workflow variables</p>
                                <ul className="space-y-1">
                                    {availableVariables.map((v) => <li key={v.path} className="text-xs"><code>{"{{" + v.path + "}}"}</code> — {v.description}</li>)}
                                </ul>
                            </div>
                        )}
                    </FieldGroup>
                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
                        <Button type="submit">Save</Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}
