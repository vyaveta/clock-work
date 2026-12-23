"use client"

import { useMemo, useState, type FormEvent, type ReactNode } from "react"
import { HeadingIcon, ImageIcon, ListOrderedIcon, PaletteIcon, PercentIcon, QuoteIcon, type LucideIcon } from "lucide-react"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { CardPreview, useCardPreview } from "@/features/cards/components/card-preview"
import { CARD_SHAPES, FIELDS, LAYOUTS, LAYOUT_LABELS, SHAPES, isColor, letterCount, type CardColors, type CardField, type CardLayout, type FieldInfo, type PhotoFit } from "@/features/cards/lib/card"
import { contrast } from "@/features/cards/lib/colors"
import { THEMES, themeOf, type Theme, type ThemeId } from "@/features/cards/lib/themes"
import { cn } from "@/lib/utils"
import type { VariableInfo } from "@/lib/workflow-variables"
import { CharCount, Note, ResultVariable, Section, Segmented, ToggleRow, VariableChips, insertAtCursor, radioKeys, useLastTextField } from "../shared/fields"
import { AsideTitle, NodeDialog } from "../shared/node-dialog"
import { DEFAULT_VARIABLE, HAS_VARIABLE, IMAGE_CARD_FIELDS, imageCardProblem, previewCard, type ImageCardData, type ImageCardField } from "./config"

type Errors = Partial<Record<ImageCardField, string>>
type TextField = CardField | "photo"

const LAYOUT_ICONS: Record<CardLayout, LucideIcon> = { headline: HeadingIcon, quote: QuoteIcon, number: PercentIcon, list: ListOrderedIcon, photo: ImageIcon }

/** The looks' own fonts are only on the server, so a tile shows the kind of lettering. */
const LETTERING: Partial<Record<ThemeId, string>> = {
    paper: "Georgia, serif",
    forest: "Georgia, serif",
    poster: "Impact, 'Arial Narrow', sans-serif",
    terminal: "ui-monospace, Consolas, monospace",
}

const FITS: { value: PhotoFit; label: string }[] = [{ value: "fill", label: "Fill the card" }, { value: "whole", label: "Show all of it" }]

const COLORS: { name: keyof CardColors; label: string }[] = [{ name: "background", label: "Background" }, { name: "text", label: "Text" }, { name: "accent", label: "Accent" }]

/** Variables that are likely to hold a picture's link. */
const PICTURE_VARIABLE = /(?:url|link|image|photo|picture|thumbnail|enclosure)$/i

/** Small choices that are shown more than told. */
function Tiles<T extends string>({ label, value, onChange, options, className }: {
    label: string
    value: T
    onChange: (value: T) => void
    options: { value: T; label: string; hint?: string; art: ReactNode }[]
    className?: string
}) {
    return (
        <div role="radiogroup" aria-label={label} onKeyDown={radioKeys} className={cn("grid gap-2", className)}>
            {options.map((option) => {
                const active = option.value === value
                return (
                    <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        tabIndex={active ? 0 : -1}
                        onClick={() => onChange(option.value)}
                        className={cn(
                            "flex min-w-0 flex-col items-center gap-1.5 rounded-xl border bg-background p-2 text-center transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                            active ? "border-primary/60 bg-primary/5 ring-1 ring-primary/20" : "hover:border-foreground/20 hover:bg-muted/40",
                        )}
                    >
                        {option.art}
                        <span className={cn("text-xs", active ? "font-semibold" : "font-medium")}>{option.label}</span>
                        {option.hint && <span className="-mt-1 text-[11px] leading-tight text-muted-foreground">{option.hint}</span>}
                    </button>
                )
            })}
        </div>
    )
}

function LookArt({ theme }: { theme: Theme & { id: ThemeId } }) {
    const { background, text, accent } = theme.colors
    return (
        <span className="flex h-12 w-full flex-col justify-center gap-1.5 rounded-lg border px-2.5" style={{ background: theme.background2 ? `linear-gradient(155deg, ${background}, ${theme.background2})` : background, color: text, alignItems: theme.align === "center" ? "center" : "flex-start" }}>
            <span className="text-base leading-none font-bold" style={{ fontFamily: LETTERING[theme.id] }}>{theme.caps ? "AA" : "Aa"}</span>
            <span className="h-1 w-5 rounded-full" style={{ background: accent }} />
        </span>
    )
}

/** A colour, picked by eye or typed as its code. */
function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
    const [typed, setTyped] = useState<string | null>(null)
    const code = (text: string) => (text.startsWith("#") ? text : `#${text}`)
    return (
        <div className="flex items-center gap-2 rounded-xl border bg-background p-2">
            <input type="color" aria-label={`${label} colour`} value={value} onChange={(event) => onChange(event.target.value)} className="size-8 shrink-0 cursor-pointer rounded-md border bg-transparent p-0.5" />
            <label className="min-w-0">
                <span className="block text-xs font-medium">{label}</span>
                <input
                    value={typed ?? value}
                    onChange={(event) => {
                        setTyped(event.target.value)
                        if (isColor(code(event.target.value.trim()))) onChange(code(event.target.value.trim()).toLowerCase())
                    }}
                    // A code that is not finished goes back to the colour in use.
                    onBlur={() => setTyped(null)}
                    aria-label={`${label} colour code`}
                    spellCheck={false}
                    autoComplete="off"
                    className="w-full bg-transparent font-mono text-xs text-muted-foreground outline-none focus-visible:text-foreground"
                />
            </label>
        </div>
    )
}

const code = "font-mono text-foreground"

export function ImageCardDialog({ open, onOpenChange, value, variables, onSave }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    value: ImageCardData
    /** What earlier steps give, for the words and the picture. */
    variables: VariableInfo[]
    onSave: (value: ImageCardData) => void
}) {
    const [form, setForm] = useState(value)
    const [errors, setErrors] = useState<Errors>({})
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

    const { card, sampleWords, samplePhoto } = useMemo(() => previewCard(form), [form])
    const preview = useCardPreview(card, samplePhoto, open)
    const samples = [sampleWords && "sample words", samplePhoto && "a sample photo"].filter((sample) => sample !== false).join(" and ")

    const set = (changes: Partial<ImageCardData>) => {
        setForm((current) => ({ ...current, ...changes }))
        setErrors({})
    }

    // A chip goes into the field used last, or into the main words.
    const insertVariable = (token: string) => {
        const element = lastField.current()
        const field = (element?.name || "title") as TextField
        set({ [field]: insertAtCursor(element, form[field], token) })
    }

    const save = (event: FormEvent) => {
        event.preventDefault()
        const problem = imageCardProblem(form)
        if (problem) {
            setErrors({ [problem.field]: problem.message })
            // The settings are longer than the window, so the one to change is brought into view.
            document.getElementById(`card-${problem.field}`)?.focus()
            return
        }
        onSave(form)
        onOpenChange(false)
    }

    const isPhoto = form.layout === "photo"
    const fields = Object.entries(FIELDS[form.layout]) as [CardField, FieldInfo][]
    const name = form.variableName || DEFAULT_VARIABLE
    const hardToRead = form.ownColors && !isPhoto && contrast(form.colors.text, form.colors.background) < 3
    const pictures = variables.filter((variable) => PICTURE_VARIABLE.test(variable.path))
    // Words on a photo are always white: only the lettering of a look can be seen.
    const showLooks = !isPhoto || Boolean(form.title.trim() || form.footer.trim())

    const picture = <CardPreview preview={preview} card={card} saveAs={samples ? undefined : `${LAYOUT_LABELS[form.layout].toLowerCase().replace(" ", "-")}-card.jpg`} />
    const notes = (samples || form.shape === "story") && (
        <div className="mt-2 space-y-1.5 text-xs text-muted-foreground">
            {samples && <p>Shown with {samples}, for what is missing or only known when the workflow runs.</p>}
            {form.shape === "story" && <p>A story is too tall for an Instagram post. Use Portrait for that.</p>}
        </div>
    )

    return (
        <NodeDialog
            open={open}
            onOpenChange={onOpenChange}
            icon={PaletteIcon}
            title="Image card"
            description="Turns text into a picture that is ready to post: a headline, a quote, a number, a list, or a photo in the right shape. Free, with nothing to connect."
            onSubmit={save}
            onFocusCapture={lastField.onFocusCapture}
            footer={`${SHAPES[form.shape].width} × ${SHAPES[form.shape].height} pixels, JPEG`}
            aside={(
                <>
                    <AsideTitle>Preview</AsideTitle>
                    {picture}
                    {notes}

                    <div className="mt-6">
                        <AsideTitle>How it works</AsideTitle>
                        <ul className="list-disc space-y-2 pl-4 text-xs text-muted-foreground">
                            <li>Put <span className={code}>{`{{${name}.url}}`}</span> in the image link of an Instagram, Facebook or LinkedIn step.</li>
                            <li>Put an AI step before this one and use its text here, and every run makes a new picture.</li>
                            <li>Clock Work draws the picture itself. No AI service, account or key is needed, and nothing is stored: the web address holds the card.</li>
                            <li>Instagram and Facebook download the picture, so they need Clock Work to run at a public https address, not on your own computer.</li>
                            <li>Fonts are from Google Fonts, emoji from Twemoji (CC BY 4.0). You can use the pictures for anything.</li>
                        </ul>
                    </div>
                </>
            )}
        >
            {/* The side panel is not there on a small screen. */}
            <div className="mx-auto w-full max-w-60 md:hidden">{picture}{notes}</div>

            <Section title="What to make">
                <Tiles
                    label="What to make"
                    value={form.layout}
                    onChange={(layout) => set({ layout })}
                    className="grid-cols-3 sm:grid-cols-5"
                    options={LAYOUTS.map((layout) => {
                        const Icon = LAYOUT_ICONS[layout]
                        return { value: layout, label: LAYOUT_LABELS[layout], art: <Icon className="mt-1 size-5 text-primary" /> }
                    })}
                />
            </Section>

            {isPhoto && <PictureSection form={form} set={set} error={errors.photo} variables={pictures} />}

            <Section title={isPhoto ? "Words on the picture" : "The words"} description={isPhoto ? "Leave them empty for just the photo." : "Type them, or use what an earlier step wrote. They are made as large as fits."}>
                <div className="grid gap-4 sm:grid-cols-2">
                    {fields.map(([key, info]) => {
                        const props = {
                            id: `card-${key}`,
                            name: key,
                            "data-variables": true,
                            value: form[key],
                            onChange: (event: { target: { value: string } }) => set({ [key]: event.target.value }),
                            placeholder: info.placeholder,
                            "aria-invalid": !!errors[key],
                        }
                        const count = letterCount(form[key].trim())
                        return (
                            <Field key={key} data-invalid={!!errors[key]} className={cn(key !== "label" && key !== "footer" && "sm:col-span-2")}>
                                <div className="flex items-baseline justify-between gap-3">
                                    <FieldLabel htmlFor={props.id}>{info.label}{!info.required && <span className="font-normal text-muted-foreground">(optional)</span>}</FieldLabel>
                                    {!HAS_VARIABLE.test(form[key]) && count > info.max * 0.7 && <span className="text-xs"><CharCount count={count} max={info.max} label="" /></span>}
                                </div>
                                {info.long ? <Textarea {...props} rows={key === "text" && form.layout === "list" ? 5 : 2} className="max-h-60" /> : <Input {...props} autoComplete="off" />}
                                {errors[key] && <FieldError>{errors[key]}</FieldError>}
                            </Field>
                        )
                    })}
                </div>
                <VariableChips variables={variables} onInsert={insertVariable} />
            </Section>

            <Section title="Shape">
                <Tiles
                    label="Shape"
                    value={form.shape}
                    onChange={(shape) => set({ shape })}
                    className="grid-cols-2 sm:grid-cols-4"
                    options={CARD_SHAPES.map((shape) => {
                        const { width, height, label, ratio, use } = SHAPES[shape]
                        const scale = 30 / Math.max(width, height)
                        return {
                            value: shape,
                            label: `${label} ${ratio}`,
                            hint: use,
                            art: <span className="flex h-9 items-center justify-center"><span className="rounded-[3px] border-2 border-primary/60 bg-primary/10" style={{ width: width * scale, height: height * scale }} /></span>,
                        }
                    })}
                />
            </Section>

            {showLooks && (
                <Section title="Look" description={isPhoto ? "Sets the lettering. Words on a photo are always white." : undefined}>
                    <Tiles
                        label="Look"
                        value={form.theme}
                        onChange={(theme) => set({ theme })}
                        className="grid-cols-3 sm:grid-cols-4"
                        options={THEMES.map((theme) => ({ value: theme.id, label: theme.label, art: <LookArt theme={theme} /> }))}
                    />
                    {!isPhoto && (
                        <ToggleRow checked={form.ownColors} onChange={(ownColors) => set({ ownColors, ...(ownColors ? { colors: { ...themeOf(form.theme).colors } } : {}) })} title="Use my own colours">
                            For your brand. The look then only sets the lettering and the decoration.
                        </ToggleRow>
                    )}
                    {!isPhoto && form.ownColors && (
                        <div className="grid gap-2 sm:grid-cols-3">
                            {COLORS.map((color) => <ColorField key={color.name} label={color.label} value={form.colors[color.name]} onChange={(next) => set({ colors: { ...form.colors, [color.name]: next } })} />)}
                        </div>
                    )}
                    {hardToRead && <Note tone="warning">The text is hard to read on this background. Choose colours that are further apart.</Note>}
                </Section>
            )}

            {!isPhoto && <PictureSection form={form} set={set} error={errors.photo} variables={pictures} />}

            <ResultVariable
                id="card-variableName"
                value={form.variableName}
                onChange={(variableName) => set({ variableName })}
                error={errors.variableName}
                fallback={DEFAULT_VARIABLE}
                outputs={IMAGE_CARD_FIELDS}
            />
        </NodeDialog>
    )
}

/** The photo itself, or one behind the words. */
function PictureSection({ form, set, error, variables }: { form: ImageCardData; set: (changes: Partial<ImageCardData>) => void; error?: string; variables: VariableInfo[] }) {
    const isPhoto = form.layout === "photo"
    return (
        <Section
            title={isPhoto ? "The photo" : "Photo behind the words"}
            description={isPhoto ? "Any JPEG, PNG or WebP. It comes out as a JPEG in the shape you choose, which Instagram accepts." : "Optional. It is tinted with the card's colour so the words can still be read."}
        >
            <Field data-invalid={!!error}>
                <FieldLabel htmlFor="card-photo">Link to the photo</FieldLabel>
                <Input
                    id="card-photo"
                    name="photo"
                    data-variables
                    value={form.photo}
                    onChange={(event) => set({ photo: event.target.value })}
                    placeholder="https://example.com/photo.jpg"
                    aria-invalid={!!error}
                    spellCheck={false}
                    autoComplete="off"
                />
                {error ? <FieldError>{error}</FieldError> : <FieldDescription>From your website or your own storage, or a Google Drive or Dropbox file that anyone with the link can open.</FieldDescription>}
            </Field>
            <VariableChips
                variables={variables}
                onInsert={(photo) => set({ photo })}
                empty={<>Put an Assets step before this one to use your own pictures, then choose <span className="font-mono">{"{{image.url}}"}</span> here.</>}
            />
            {isPhoto && <Segmented label="How the photo fits" value={form.photoFit} onChange={(photoFit) => set({ photoFit })} options={FITS} />}
        </Section>
    )
}
