"use client"

import { useEffect, useRef, useState, type FormEvent } from "react"
import { CloudIcon, FolderOpenIcon, ShuffleIcon, SkipForwardIcon, TargetIcon, Trash2Icon, WandSparklesIcon } from "lucide-react"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import type { VariableInfo } from "@/lib/workflow-variables"
import { AssetThumb } from "@/features/assets/components/asset-thumb"
import { InstagramBadge } from "@/features/assets/components/asset-badges"
import { LinksField } from "@/features/assets/components/links-field"
import { useAssets } from "@/features/assets/hooks/use-assets"
import { describeAsset } from "@/features/assets/lib/format"
import { KIND_TITLES } from "@/features/assets/lib/kinds"
import { isOneLink, parseLinks } from "@/features/assets/lib/links"
import type { PickKind, PickMode } from "@/features/assets/types"
import { ChoiceCards, Note, ResultVariable, Section, Segmented, ToggleRow, VariableChips, insertAtCursor, type Choice } from "../shared/fields"
import { AsideTitle, NodeDialog } from "../shared/node-dialog"
import { assetsFields, assetsProblem, defaultVariableName, kindWords, linkMode, picksFromLinks, type AssetsAction, type AssetsData, type AssetsField, type AssetsSource } from "./config"

type Errors = Partial<Record<AssetsField, string>>

const ANY_FOLDER = "any"

const KIND_OPTIONS: { value: PickKind; label: string }[] = [
    { value: "image", label: "Pictures" },
    { value: "video", label: "Videos" },
    { value: "document", label: "Documents" },
    { value: "any", label: "Any" },
]

const ACTIONS: Choice<AssetsAction>[] = [
    { value: "pick", label: "Pick an asset", icon: WandSparklesIcon, description: "Gives later steps a picture, video or document: its web address, caption and size." },
    { value: "delete", label: "Delete an asset", icon: Trash2Icon, destructive: true, description: "Erases an asset for good, for example the picture a workflow has just posted." },
]

const SOURCES: Choice<AssetsSource>[] = [
    { value: "library", label: "Assets page", icon: FolderOpenIcon, description: "Files you added to Clock Work." },
    { value: "links", label: "My own storage", icon: CloudIcon, description: "Files that stay where you keep them. You only paste their links." },
]

const modes = (kind: PickKind): Choice<PickMode>[] => {
    const { one } = kindWords(kind)
    return [
        { value: "next", label: `Next unused ${one}`, icon: SkipForwardIcon, description: `The first ${one}, in the order you added them, that no run has used yet. Every run moves on to the next.` },
        { value: "random", label: `Random ${one}`, icon: ShuffleIcon, description: `Any ${one}, chosen at random each time.` },
        { value: "specific", label: `One chosen ${one}`, icon: TargetIcon, description: `Always the same ${one}.` },
    ]
}

/** The same choice for links. "One chosen" is left out: a single link is always the one. */
const linkModes = (kind: PickKind): Choice<"next" | "random">[] => {
    const { one } = kindWords(kind)
    return [
        { value: "next", label: `Next unused ${one}`, icon: SkipForwardIcon, description: "The first link in the list that this step has not used yet. Every run moves on to the next." },
        { value: "random", label: `Random ${one}`, icon: ShuffleIcon, description: "Any link in the list, chosen at random each time." },
    ]
}

const link = "font-medium text-foreground underline underline-offset-2"

export function AssetsDialog({ nodeId, open, onOpenChange, value, variables, onSave }: {
    /** Links to the person's own storage are counted as used per step. */
    nodeId: string
    open: boolean
    onOpenChange: (open: boolean) => void
    value: AssetsData
    /** What earlier steps give, for links that come from them, and for pointing a delete at the asset one of them picked. */
    variables: VariableInfo[]
    onSave: (value: AssetsData) => void
}) {
    const [form, setForm] = useState(value)
    const [errors, setErrors] = useState<Errors>({})
    const list = useAssets(open)
    const templateField = useRef<HTMLInputElement>(null)

    // The asset list can be long, so a message under it is brought into view when it appears: Save would otherwise seem to do nothing.
    const assetError = useRef<HTMLParagraphElement>(null)
    useEffect(() => {
        if (errors.assetId) assetError.current?.scrollIntoView({ block: "nearest" })
    }, [errors.assetId])

    // Each opening starts from the saved settings.
    const [wasOpen, setWasOpen] = useState(open)
    if (open !== wasOpen) {
        setWasOpen(open)
        if (open) {
            setForm(value)
            setErrors({})
        }
    }

    const stored = list.data?.assets
    const folders = list.data?.folders

    const set = (changes: Partial<AssetsData>) => {
        setForm((current) => {
            const next = { ...current, ...changes }
            // The result's name follows what is picked (image, video…) for as long as it is the suggested one.
            if ((changes.kind !== undefined || changes.action !== undefined) && current.variableName === defaultVariableName(current.action, current.kind)) {
                next.variableName = defaultVariableName(next.action, next.kind)
            }
            // A chosen asset of another kind is not in the list any more, so it is let go.
            const chosen = changes.kind !== undefined && next.kind !== "any" ? stored?.find((asset) => asset.id === next.assetId) : undefined
            if (chosen && chosen.kind !== next.kind) {
                next.assetId = ""
                next.assetName = ""
            }
            return next
        })
        setErrors({})
    }

    const save = (event: FormEvent) => {
        event.preventDefault()
        const problem = assetsProblem(form)
        if (problem) return setErrors({ [problem.field]: problem.message })
        onSave(form)
        onOpenChange(false)
    }

    const deleting = form.action === "delete"
    /** The files are in the person's own storage: the Assets page has no part in it. */
    const byLink = picksFromLinks(form)
    const oneLink = byLink && isOneLink(form.ownLinks)
    const choosing = deleting ? form.deleteTarget === "chosen" : !byLink && form.mode === "specific"
    const picksNext = !deleting && (byLink ? !oneLink && linkMode(form) === "next" : form.mode === "next")
    // The list to choose from: only the kind (and folder) the step is about, so a picture is never offered for a video step.
    const choices = stored?.filter((asset) => (deleting || form.kind === "any" || asset.kind === form.kind) && (deleting || !form.folderId || form.mode === "specific" || asset.folderId === form.folderId))
    const missing = choosing && !!form.assetId && !!stored && !stored.some((asset) => asset.id === form.assetId)
    const chosen = stored?.find((asset) => asset.id === form.assetId)

    const pool = stored?.filter((asset) => (form.kind === "any" || asset.kind === form.kind) && (!form.folderId || asset.folderId === form.folderId))
    const unused = pool?.filter((asset) => !asset.usedCount).length ?? 0
    const words = kindWords(form.kind)
    const folderGone = !!form.folderId && !!folders && !folders.some((folder) => folder.id === form.folderId)

    const earlierIds = variables.filter((variable) => variable.path.endsWith(".id") && variable.description.includes("in your assets"))
    const name = form.variableName || defaultVariableName(form.action, form.kind)
    const linkCount = byLink ? parseLinks(form.ownLinks).length : 0

    return (
        <NodeDialog
            open={open}
            onOpenChange={onOpenChange}
            icon={FolderOpenIcon}
            title="Assets"
            description="Picks a picture, a video or a document for later steps to use, for example to post it to Instagram: from your Assets page, or from your own storage by its link. It can also delete one."
            onSubmit={save}
            footer={byLink ? linkCount ? `${linkCount} ${linkCount === 1 ? "link" : "links"}. The files stay in your storage` : undefined : pool ? <>{deleting ? `${stored?.length ?? 0} assets stored` : <>{pool.length} {pool.length === 1 ? words.one : words.many}{form.folderName ? ` in ${form.folderName}` : ""} · {unused} not used yet</>}</> : undefined}
            aside={(
                <>
                    <AsideTitle>How it works</AsideTitle>
                    <ul className="list-disc space-y-2 pl-4 text-xs text-muted-foreground">
                        {byLink
                            ? <li>Paste a link to each file: from your website, S3, Cloudflare R2, Supabase Storage, Cloudinary, GitHub, or a Google Drive or Dropbox file you shared with anyone who has the link.</li>
                            : <li>Add files on the <a href="/assets" target="_blank" rel="noreferrer" className={link}>Assets</a> page: pictures, videos of up to 60 seconds, and documents such as your resume. Keep them in folders.</li>}
                        {byLink ? (
                            <>
                                <li>Nothing is copied. Clock Work keeps the links, and later steps open the file from your storage, so it doesn&apos;t count towards the space on your Assets page.</li>
                                <li>Put <span className="font-mono text-foreground">{`{{${name}.url}}`}</span> in an Instagram step&apos;s image or video link, and <span className="font-mono text-foreground">{`{{${name}.caption}}`}</span> in its caption.</li>
                                <li>The link can be a variable, such as a column of your own database: <span className="font-mono text-foreground">{"{{supabase.row.image_url}}"}</span>. It may hold one link or a whole list.</li>
                                <li>The file must open for anyone, without signing in. Each one is checked just before it is used. In a list, a link that doesn&apos;t work is passed over and stays unused.</li>
                            </>
                        ) : deleting
                            ? (
                                <>
                                    <li>To remove a picture once it has been posted, add an Assets step after the post and point it at <span className="font-mono text-foreground">{`{{image.id}}`}</span> from the step that picked it.</li>
                                    <li>Deleting is permanent: the file and its details are erased, and nothing can bring them back.</li>
                                    <li>If the asset is already gone, the step carries on and says <span className="font-mono text-foreground">{`{{${name}.deleted}}`}</span> is false, so running it twice is harmless.</li>
                                </>
                            )
                            : (
                                <>
                                    <li>Put <span className="font-mono text-foreground">{`{{${name}.url}}`}</span> in an Instagram step&apos;s image or video link, and <span className="font-mono text-foreground">{`{{${name}.caption}}`}</span> in its caption.</li>
                                    <li>Pick the next one on a schedule, and one new asset goes out every time.</li>
                                    <li>The address works for 8 days. Instagram and Facebook download the file themselves, so it only works when Clock Work runs at a public https address, not on your own computer.</li>
                                    <li>An asset a run picked stays marked as used, even if a later step fails. Mark it as not used on the Assets page to use it again.</li>
                                </>
                            )}
                    </ul>
                </>
            )}
        >
            <Section title="What to do">
                <ChoiceCards label="What to do" columns={2} value={form.action} onChange={(action) => set({ action })} options={ACTIONS} />
            </Section>

            {!deleting && (
                <Section title="Where it is kept">
                    <ChoiceCards label="Where it is kept" columns={2} value={form.source} onChange={(source) => set({ source })} options={SOURCES} />
                </Section>
            )}

            {!deleting && (
                <Section title="What to pick from">
                    <div className="flex flex-wrap items-center gap-3">
                        <Segmented
                            label="What to pick from"
                            value={form.kind}
                            onChange={(kind) => set({ kind })}
                            options={KIND_OPTIONS.map((option) => ({ ...option, label: option.value === "any" ? "Any file" : KIND_TITLES[option.value] }))}
                            className="w-full sm:w-auto [&>button]:px-2 sm:[&>button]:px-3"
                        />
                        {!byLink && form.mode !== "specific" && (
                            <Select value={form.folderId || ANY_FOLDER} onValueChange={(next) => set({ folderId: next === ANY_FOLDER ? "" : next, folderName: next === ANY_FOLDER ? "" : folders?.find((folder) => folder.id === next)?.name ?? "" })}>
                                <SelectTrigger aria-label="Folder" className="w-full sm:w-56"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value={ANY_FOLDER}>Any folder</SelectItem>
                                    {folders?.map((folder) => <SelectItem key={folder.id} value={folder.id}>{folder.name}</SelectItem>)}
                                    {folderGone && <SelectItem value={form.folderId}>{form.folderName || "A deleted folder"} (deleted)</SelectItem>}
                                </SelectContent>
                            </Select>
                        )}
                    </div>
                    {!byLink && folderGone && <Note tone="warning">The folder &ldquo;{form.folderName || "chosen here"}&rdquo; is no longer in your assets. Choose another folder, or the step will fail.</Note>}
                </Section>
            )}

            {byLink && (
                <Section title="Links to your files" description="One per line. To give a file a caption, write it after a | sign.">
                    <LinksField
                        id="assets-links"
                        nodeId={nodeId}
                        value={form.ownLinks}
                        onChange={(ownLinks) => set({ ownLinks })}
                        error={errors.ownLinks}
                        kind={form.kind}
                        counts={picksNext}
                        variables={variables}
                    />
                </Section>
            )}

            {byLink && !oneLink && (
                <Section title="Which one" description="Chosen every time the step runs.">
                    <ChoiceCards label="Which one" columns={1} value={linkMode(form)} onChange={(mode) => set({ mode })} options={linkModes(form.kind)} />
                </Section>
            )}

            {!deleting && !byLink && (
                <Section title="Which one" description="Chosen every time the step runs.">
                    <ChoiceCards label="Which one" columns={1} value={form.mode} onChange={(mode) => set({ mode })} options={modes(form.kind)} />
                </Section>
            )}

            {deleting && (
                <Section title="Which asset to delete">
                    <ChoiceCards
                        label="Which asset to delete"
                        columns={1}
                        value={form.deleteTarget}
                        onChange={(deleteTarget) => set({ deleteTarget })}
                        options={[
                            { value: "earlier", label: "The asset an earlier step picked", icon: WandSparklesIcon, description: "Takes its ID from an Assets step before this one, for example after the post it was used in. Works every time the workflow runs." },
                            { value: "chosen", label: "One chosen asset", icon: TargetIcon, description: "Always the same asset. It is gone after the first run, and later runs find nothing to delete." },
                        ] satisfies Choice<AssetsData["deleteTarget"]>[]}
                    />
                    {form.deleteTarget === "earlier" && (
                        <div className="space-y-2">
                            <Input
                                ref={templateField}
                                value={form.deleteTemplate}
                                onChange={(event) => set({ deleteTemplate: event.target.value })}
                                aria-label="The ID of the asset to delete"
                                aria-invalid={!!errors.deleteTemplate}
                                placeholder="{{image.id}}"
                                spellCheck={false}
                                autoComplete="off"
                                className="font-mono text-sm"
                            />
                            {errors.deleteTemplate && <p role="alert" className="text-xs text-destructive">{errors.deleteTemplate}</p>}
                            <VariableChips
                                variables={earlierIds}
                                onInsert={(token) => set({ deleteTemplate: insertAtCursor(templateField.current, form.deleteTemplate, token) })}
                                empty={<>Put an Assets step that picks the asset before this one, then use its <span className="font-mono">id</span> here.</>}
                            />
                        </div>
                    )}
                </Section>
            )}

            {choosing && (
                <Section title={deleting ? "The asset" : "The asset to use"}>
                    {list.isLoading && <p className="text-sm text-muted-foreground">Loading your assets…</p>}
                    {list.isError && <Note tone="danger">Could not load your assets. Close this window and open it again.</Note>}
                    {stored && stored.length === 0 && (
                        <Note>You have no assets yet. <a href="/assets" target="_blank" rel="noreferrer" className={link}>Add some</a>, then come back.</Note>
                    )}
                    {stored && stored.length > 0 && choices?.length === 0 && <Note>You have no {words.many} yet. <a href="/assets" target="_blank" rel="noreferrer" className={link}>Add some</a>, then come back.</Note>}
                    {missing && <Note tone="warning">&ldquo;{form.assetName || "The chosen asset"}&rdquo; is no longer in your assets. Choose another one.</Note>}
                    {!!choices?.length && (
                        <div role="radiogroup" aria-label="The asset" className="grid max-h-72 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4">
                            {choices.map((asset) => {
                                const active = asset.id === form.assetId
                                return (
                                    <button
                                        key={asset.id}
                                        type="button"
                                        role="radio"
                                        aria-checked={active}
                                        onClick={() => set({ assetId: asset.id, assetName: asset.name })}
                                        title={`${asset.name} · ${describeAsset(asset)}`}
                                        className={cn(
                                            "group flex flex-col gap-1 rounded-xl border bg-background p-1.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                                            active ? (deleting ? "border-destructive/60 ring-2 ring-destructive/25" : "border-primary/60 ring-2 ring-primary/30") : "hover:border-foreground/20",
                                        )}
                                    >
                                        <AssetThumb asset={asset} alt={asset.name} className="aspect-square w-full rounded-lg" />
                                        <span className="truncate px-0.5 text-[11px] font-medium">{asset.name}</span>
                                    </button>
                                )
                            })}
                        </div>
                    )}
                    {errors.assetId && <p ref={assetError} role="alert" className="text-xs text-destructive">{errors.assetId}</p>}
                    {!deleting && chosen && (
                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                            <InstagramBadge asset={chosen} />
                        </div>
                    )}
                </Section>
            )}

            {deleting && <Note tone="warning" icon={Trash2Icon}>Deleting cannot be undone. Put this step after the ones that still need the asset, such as the post that uses its link.</Note>}

            {picksNext && (
                <ToggleRow checked={form.startOver} onChange={(startOver) => set({ startOver })} title={`When every ${words.one} has been used, start over`}>
                    Off: the step stops with a message, so nothing is posted twice without you knowing. On: it goes back to the one used longest ago.
                </ToggleRow>
            )}

            {!deleting && (byLink ? !oneLink : form.mode !== "specific") && form.kind !== "document" && (
                <ToggleRow checked={form.instagramOnly} onChange={(instagramOnly) => set({ instagramOnly })} title="Only assets Instagram accepts">
                    Skips what Instagram would turn down: {byLink ? "a picture that is not a JPEG, or is " : "a picture "}taller than 4:5, wider than 1.91:1, under 320 pixels wide or over 8 MB, or a video that is not MP4 or MOV{byLink ? "" : " or is under 3 seconds"}. Switch it off when the file goes somewhere else, or to an Image card step first, which turns any picture into one Instagram takes.
                </ToggleRow>
            )}

            {!deleting && !byLink && form.mode !== "next" && (
                <ToggleRow checked={form.markUsed} onChange={(markUsed) => set({ markUsed })} title="Count it as used">
                    It shows as used on the Assets page, with how many times and when.
                </ToggleRow>
            )}

            <ResultVariable
                id="assets-variable"
                value={form.variableName}
                onChange={(variableName) => set({ variableName })}
                error={errors.variableName}
                fallback={defaultVariableName(form.action, form.kind)}
                outputs={assetsFields(form)}
            />
        </NodeDialog>
    )
}
