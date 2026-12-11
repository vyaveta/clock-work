"use client"

import { useState, type FormEvent } from "react"
import { FilePlus2Icon, FileTextIcon, FolderInputIcon, FolderPlusIcon, SearchIcon, Share2Icon, Trash2Icon } from "lucide-react"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { GoogleAccountPanel } from "@/features/google/components/google-account-panel"
import type { VariableInfo } from "@/lib/workflow-variables"
import { ChoiceCards, Note, ResultVariable, Section, Segmented, VARIABLE_NAME_HINT, VariableChips, insertAtCursor, isVariableName, useLastTextField, type Choice } from "../shared/fields"
import { NodeDialog } from "../shared/node-dialog"
import { DRIVE_FORMATS, DRIVE_OPERATIONS, DRIVE_OUTPUTS, DRIVE_ROLES, DRIVE_TYPES, MAX_FILES, driveProblem, type DriveFormat, type DriveOperation, type DriveRole, type DriveType, type GoogleDriveData } from "./config"
import { DriveField } from "./drive-field"

const CHOICES: Choice<DriveOperation>[] = [
    { value: "list", label: DRIVE_OPERATIONS.list, description: "Search by name, type or folder", icon: SearchIcon },
    { value: "read", label: DRIVE_OPERATIONS.read, description: "Get the text of a Doc, Sheet or file", icon: FileTextIcon },
    { value: "create", label: DRIVE_OPERATIONS.create, description: "Save text as a Doc or file", icon: FilePlus2Icon },
    { value: "folder", label: DRIVE_OPERATIONS.folder, description: "Make a new folder", icon: FolderPlusIcon },
    { value: "share", label: DRIVE_OPERATIONS.share, description: "Give people access and get a link", icon: Share2Icon },
    { value: "move", label: DRIVE_OPERATIONS.move, description: "Put it in a folder or rename it", icon: FolderInputIcon },
    { value: "trash", label: DRIVE_OPERATIONS.trash, description: "Can be restored for 30 days", icon: Trash2Icon, destructive: true },
]

type Errors = Partial<Record<keyof GoogleDriveData, string>>

export function GoogleDriveDialog({ open, onOpenChange, value, onSave, variables }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    value: GoogleDriveData
    onSave: (value: GoogleDriveData) => void
    variables: VariableInfo[]
}) {
    const [form, setForm] = useState(value)
    const [errors, setErrors] = useState<Errors>({})
    const [reloadKey, setReloadKey] = useState(0)
    const lastField = useLastTextField()

    // Each opening starts from the saved settings.
    const [wasOpen, setWasOpen] = useState(open)
    if (open !== wasOpen) {
        setWasOpen(open)
        if (open) {
            setForm(value)
            setErrors({})
        }
    }

    const set = (changes: Partial<GoogleDriveData>) => {
        setForm((current) => ({ ...current, ...changes }))
        setErrors({})
    }

    // A chip goes into the field used last, or the one this operation fills in most often.
    const insertVariable = (token: string) => {
        const element = lastField.current()
        const field = (element?.name || (form.operation === "create" ? "content" : form.operation === "list" || form.operation === "folder" ? "name" : "driveFile")) as keyof GoogleDriveData
        const text = form[field]
        if (typeof text === "string") set({ [field]: insertAtCursor(element, text, token) })
    }

    const save = (event: FormEvent) => {
        event.preventDefault()
        const next: Errors = {}
        const problem = driveProblem(form)
        if (problem) next[problem.field] = problem.message
        if (!isVariableName(form.variableName)) next.variableName = VARIABLE_NAME_HINT
        if (Object.keys(next).length) return setErrors(next)
        onSave({ ...form, name: form.name.trim(), driveFile: form.driveFile.trim(), driveFolder: form.driveFolder.trim(), email: form.email.trim() })
        onOpenChange(false)
    }

    const operation = form.operation
    const fileField = (label: string) => (
        <DriveField id="drive-file" name="driveFile" label={label} kind="file" value={form.driveFile} onChange={(driveFile) => set({ driveFile })} error={errors.driveFile} reloadKey={reloadKey} />
    )
    const folderField = (label: string, hint: string) => (
        <DriveField id="drive-folder" name="driveFolder" label={label} kind="folder" value={form.driveFolder} onChange={(driveFolder) => set({ driveFolder })} error={errors.driveFolder} reloadKey={reloadKey} hint={hint} />
    )
    const nameField = (label: string, placeholder: string, description?: string) => (
        <Field data-invalid={!!errors.name}>
            <FieldLabel htmlFor="drive-name">{label}</FieldLabel>
            <Input id="drive-name" name="name" data-variables value={form.name} onChange={(event) => set({ name: event.target.value })} placeholder={placeholder} aria-invalid={!!errors.name} />
            {description && <FieldDescription>{description}</FieldDescription>}
            {errors.name && <FieldError>{errors.name}</FieldError>}
        </Field>
    )

    return (
        <NodeDialog
            open={open}
            onOpenChange={onOpenChange}
            icon="/logos/googledrive.svg"
            title="Google Drive"
            description="Find, read, save and share files in your Google Drive."
            onSubmit={save}
            onFocusCapture={lastField.onFocusCapture}
        >
            <GoogleAccountPanel need="drive" onAccess={() => setReloadKey((current) => current + 1)} />

            <Section title="What should it do?">
                <ChoiceCards label="Operation" value={operation} onChange={(next) => set({ operation: next })} options={CHOICES} />
            </Section>

            <Section title={DRIVE_OPERATIONS[operation]}>
                {operation === "list" && (
                    <div className="space-y-4">
                        {nameField("Words in the name (optional)", "invoice", "Leave empty to get the most recently changed files.")}
                        <div className="grid gap-4 sm:grid-cols-2">
                            <Field className="relative">
                                <FieldLabel htmlFor="drive-type">Kind</FieldLabel>
                                <Select value={form.type} onValueChange={(type) => set({ type: type as DriveType })}>
                                    <SelectTrigger id="drive-type" className="w-full"><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                        {Object.entries(DRIVE_TYPES).map(([key, type]) => <SelectItem key={key} value={key}>{type.label}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                            </Field>
                            <Field>
                                <FieldLabel htmlFor="drive-limit">At most</FieldLabel>
                                <Input id="drive-limit" type="number" min={1} max={MAX_FILES} value={form.limit} onChange={(event) => set({ limit: Math.min(Math.max(Math.round(Number(event.target.value)) || 1, 1), MAX_FILES) })} />
                            </Field>
                        </div>
                        {folderField("Only in this folder (optional)", "Empty searches your whole Drive, including files shared with you.")}
                    </div>
                )}

                {operation === "read" && (
                    <div className="space-y-4">
                        {fileField("File to read")}
                        <Note>Docs, Slides, PDFs and text files come out as plain text. A Sheet comes out as CSV from its first tab; the Google Sheets step reads other tabs. Up to 200,000 characters.</Note>
                    </div>
                )}

                {operation === "create" && (
                    <div className="space-y-4">
                        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_14rem]">
                            {nameField("File name", "Report {{item.name}}")}
                            <Field className="relative">
                                <FieldLabel htmlFor="drive-format">Save as</FieldLabel>
                                <Select value={form.format} onValueChange={(format) => set({ format: format as DriveFormat })}>
                                    <SelectTrigger id="drive-format" className="w-full"><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                        {Object.entries(DRIVE_FORMATS).map(([key, format]) => <SelectItem key={key} value={key}>{format.label}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                            </Field>
                        </div>
                        <Field data-invalid={!!errors.content}>
                            <FieldLabel htmlFor="drive-content">What goes in it</FieldLabel>
                            <Textarea id="drive-content" name="content" data-variables value={form.content} onChange={(event) => set({ content: event.target.value })} rows={7} className="max-h-72 font-mono text-sm" placeholder={form.format === "sheet" || form.format === "csv" ? "name,email\n{{item.name}},{{item.email}}" : "{{gemini}}"} aria-invalid={!!errors.content} />
                            <FieldDescription>{form.format === "doc" ? "Markdown, like AI nodes write, becomes headings, bold and lists." : form.format === "sheet" || form.format === "csv" ? "Comma-separated rows; the first row names the columns." : "Saved exactly as written, with variables filled in."}</FieldDescription>
                            {errors.content && <FieldError>{errors.content}</FieldError>}
                        </Field>
                        {folderField("Folder (optional)", "Empty saves it in My Drive.")}
                    </div>
                )}

                {operation === "folder" && (
                    <div className="space-y-4">
                        {nameField("Folder name", "Applications {{item.company}}")}
                        {folderField("Inside this folder (optional)", "Empty puts it in My Drive.")}
                    </div>
                )}

                {operation === "share" && (
                    <div className="space-y-4">
                        {fileField("File to share")}
                        <div className="flex flex-wrap items-end gap-4">
                            <Field className="w-auto">
                                <FieldLabel>Share with</FieldLabel>
                                <Segmented label="Share with" value={form.shareWith} onChange={(shareWith) => set({ shareWith })} options={[{ value: "anyone", label: "Anyone with the link" }, { value: "person", label: "One person" }]} />
                            </Field>
                            <Field className="w-auto">
                                <FieldLabel>They</FieldLabel>
                                <Segmented<DriveRole> label="What they can do" value={form.role} onChange={(role) => set({ role })} options={Object.entries(DRIVE_ROLES).map(([key, label]) => ({ value: key as DriveRole, label }))} />
                            </Field>
                        </div>
                        {form.shareWith === "anyone" ? (
                            <Note tone="warning">Anyone who has the link can open it, without signing in.</Note>
                        ) : (
                            <>
                                <Field data-invalid={!!errors.email}>
                                    <FieldLabel htmlFor="drive-email">Their email</FieldLabel>
                                    <Input id="drive-email" name="email" data-variables value={form.email} onChange={(event) => set({ email: event.target.value })} placeholder="{{item.email}}" aria-invalid={!!errors.email} />
                                    {errors.email && <FieldError>{errors.email}</FieldError>}
                                </Field>
                                <label className="relative flex items-center gap-2 text-sm">
                                    <Switch checked={form.notify} onCheckedChange={(notify) => set({ notify })} />
                                    Google emails them about it
                                </label>
                            </>
                        )}
                    </div>
                )}

                {operation === "move" && (
                    <div className="space-y-4">
                        {fileField("File to move or rename")}
                        {folderField("Move into this folder (optional)", "Leave empty to keep it where it is.")}
                        {nameField("New name (optional)", "Leave empty to keep the name")}
                    </div>
                )}

                {operation === "trash" && (
                    <div className="space-y-4">
                        {fileField("File to move to trash")}
                        <Note>It goes to Drive&apos;s trash, where you can restore it for 30 days.</Note>
                    </div>
                )}

                <VariableChips variables={variables} onInsert={insertVariable} />
            </Section>

            <ResultVariable
                id="drive-variable"
                value={form.variableName}
                onChange={(variableName) => set({ variableName })}
                error={errors.variableName}
                fallback="drive"
                outputs={DRIVE_OUTPUTS[operation]}
            />
        </NodeDialog>
    )
}
