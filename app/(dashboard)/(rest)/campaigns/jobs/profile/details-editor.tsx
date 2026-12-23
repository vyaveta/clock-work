"use client"

import { useEffect, useId, useRef, type Dispatch, type ReactNode, type SetStateAction } from "react"
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { newCardId, type CareerForm } from "@/features/career/form"
import { blankEducation, blankExperience, blankProject, CAREER_LIMITS, type Skill } from "@/features/career/profile"
import { Counter, FormRow } from "./form-row"
import { SkillsInput } from "./skills-input"

type List = "experience" | "education" | "projects"
const BLANKS = { experience: blankExperience, education: blankEducation, projects: blankProject }
/** The field to put the cursor in when a card is added. */
const FIRST_FIELD: Record<List, string> = { experience: "title", education: "degree", projects: "name" }

function Card({ id, title, description, action, children }: { id?: string; title: string; description?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-6 rounded-xl border bg-card">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b px-5 py-4">
        <div className="min-w-0">
          <h2 className="font-medium">{title}</h2>
          {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
        </div>
        {action}
      </header>
      <div className="space-y-4 p-5">{children}</div>
    </section>
  )
}

/** One job, school or project: its number, buttons to move or remove it, and its fields. */
function Entry({ noun, index, count, onMove, onRemove, children }: {
  noun: string
  index: number
  count: number
  onMove: (delta: -1 | 1) => void
  onRemove: () => void
  children: ReactNode
}) {
  const name = `${noun} ${index + 1}`
  return (
    <div role="group" aria-label={name} className="rounded-lg border bg-background p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-sm font-medium capitalize">{name}</p>
        <div className="flex shrink-0 items-center">
          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move ${name} up`} disabled={index === 0} onClick={() => onMove(-1)}><ArrowUp /></Button>
          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move ${name} down`} disabled={index === count - 1} onClick={() => onMove(1)}><ArrowDown /></Button>
          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${name}`} onClick={onRemove}><Trash2 /></Button>
        </div>
      </div>
      <div className="space-y-3">{children}</div>
    </div>
  )
}

/**
 * Everything a person can say about themselves, as a form. It holds no state of its own: the page keeps the form (so the
 * other tab and the save bar see it), and this reads and changes it.
 */
export function DetailsEditor({ form, setForm, errors, onEdit, profilePublic }: {
  form: CareerForm
  setForm: Dispatch<SetStateAction<CareerForm>>
  /** Problems found on Save, by field: "years", "experience.1.title"... */
  errors: Record<string, string>
  /** Called with a field (or a whole list) when it changes, so its problem goes away. */
  onEdit: (field: string) => void
  profilePublic: boolean
}) {
  const ids = useId()
  const err = (field: string) => errors[field] ?? ""
  // Set when a card is added; the field is focused once it is on the page.
  const pendingFocus = useRef<string | null>(null)
  useEffect(() => {
    if (!pendingFocus.current) return
    document.getElementById(pendingFocus.current)?.focus()
    pendingFocus.current = null
  })

  const set = <K extends keyof CareerForm>(key: K, value: CareerForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }))
    onEdit(key)
  }
  const setItem = (list: List, index: number, key: string, value: string) => {
    setForm((current) => ({
      ...current,
      [list]: (current[list] as Record<string, string>[]).map((item, position) => (position === index ? { ...item, [key]: value } : item)),
    }) as CareerForm)
    onEdit(`${list}.${index}.${key}`)
  }
  const add = (list: List) => {
    pendingFocus.current = `${ids}-${list}-${form[list].length}-${FIRST_FIELD[list]}`
    setForm((current) => ({ ...current, [list]: [...(current[list] as object[]), { ...BLANKS[list](), id: newCardId() }] }) as CareerForm)
    onEdit(list)
  }
  const remove = (list: List, index: number) => {
    setForm((current) => ({ ...current, [list]: (current[list] as object[]).filter((_, position) => position !== index) }) as CareerForm)
    onEdit(list)
  }
  const move = (list: List, index: number, delta: -1 | 1) => {
    setForm((current) => {
      const items = [...(current[list] as object[])]
      const target = index + delta
      if (target < 0 || target >= items.length) return current
      ;[items[index], items[target]] = [items[target], items[index]]
      return { ...current, [list]: items } as CareerForm
    })
    onEdit(list)
  }
  const addButton = (list: List, label: string) => (
    <Button type="button" variant="outline" size="sm" onClick={() => add(list)}><Plus />{label}</Button>
  )

  return (
    // Nothing is kept until "Save details" is pressed.
    <div data-pika="free" className="space-y-6">
      <Card title="Basics" description="A few lines the AI can open an answer with.">
        <div className="grid gap-4 sm:grid-cols-2">
          <FormRow id={`${ids}-headline`} label="Headline" optional error={err("headline")} hint="What you do, like “Full-stack developer”.">
            <Input
              id={`${ids}-headline`}
              value={form.headline}
              onChange={(event) => set("headline", event.target.value)}
              maxLength={CAREER_LIMITS.headline}
              placeholder="Full-stack developer"
              autoComplete="off"
              aria-invalid={Boolean(err("headline"))}
            />
          </FormRow>
          <FormRow id={`${ids}-location`} label="Location" optional error={err("location")} hint="Where you live, or are willing to work.">
            <Input
              id={`${ids}-location`}
              value={form.location}
              onChange={(event) => set("location", event.target.value)}
              maxLength={CAREER_LIMITS.location}
              placeholder="Pune, India"
              autoComplete="off"
              aria-invalid={Boolean(err("location"))}
            />
          </FormRow>
        </div>
        <FormRow id={`${ids}-years`} label="Years of experience" optional error={err("years")} className="max-w-48">
          <Input
            id={`${ids}-years`}
            value={form.years}
            onChange={(event) => set("years", event.target.value)}
            inputMode="decimal"
            placeholder="4"
            autoComplete="off"
            aria-invalid={Boolean(err("years"))}
          />
        </FormRow>
        <FormRow
          id={`${ids}-summary`}
          label="About you"
          optional
          error={err("summary")}
          hint="Two or three lines: who you are, what you are good at, what you are looking for."
          aside={<Counter value={form.summary} max={CAREER_LIMITS.summary} />}
        >
          <Textarea
            id={`${ids}-summary`}
            value={form.summary}
            onChange={(event) => set("summary", event.target.value)}
            maxLength={CAREER_LIMITS.summary}
            rows={4}
            className="max-h-64 min-h-24 overflow-y-auto leading-6"
            placeholder="Full-stack developer with four years of experience building web products end to end."
            aria-invalid={Boolean(err("summary"))}
          />
        </FormRow>
      </Card>

      <Card id="skills" title="Skills" description="Every skill the AI may mention. Star up to 12 to show them on your public profile.">
        <SkillsInput
          skills={form.skills}
          onChange={(skills: Skill[]) => set("skills", skills)}
          profilePublic={profilePublic}
          error={err("skills")}
        />
      </Card>

      <Card
        id="experience"
        title="Work experience"
        description="Most recent first. Internships and freelance work count."
        action={addButton("experience", "Add a job")}
      >
        {form.experience.length === 0 && <p className="text-sm text-muted-foreground">No jobs yet. Add one, or let the AI read your resume.</p>}
        {form.experience.map((job, index) => (
          <Entry key={job.id} noun="job" index={index} count={form.experience.length} onMove={(delta) => move("experience", index, delta)} onRemove={() => remove("experience", index)}>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormRow id={`${ids}-experience-${index}-title`} label="Job title" error={err(`experience.${index}.title`)}>
                <Input
                  id={`${ids}-experience-${index}-title`}
                  value={job.title}
                  onChange={(event) => setItem("experience", index, "title", event.target.value)}
                  maxLength={CAREER_LIMITS.title}
                  placeholder="Frontend developer"
                  autoComplete="off"
                  aria-invalid={Boolean(err(`experience.${index}.title`))}
                />
              </FormRow>
              <FormRow id={`${ids}-experience-${index}-company`} label="Company" error={err(`experience.${index}.company`)}>
                <Input
                  id={`${ids}-experience-${index}-company`}
                  value={job.company}
                  onChange={(event) => setItem("experience", index, "company", event.target.value)}
                  maxLength={CAREER_LIMITS.company}
                  placeholder="Acme Pvt Ltd"
                  autoComplete="off"
                  aria-invalid={Boolean(err(`experience.${index}.company`))}
                />
              </FormRow>
              <FormRow id={`${ids}-experience-${index}-from`} label="From" optional error={err(`experience.${index}.from`)}>
                <Input
                  id={`${ids}-experience-${index}-from`}
                  value={job.from}
                  onChange={(event) => setItem("experience", index, "from", event.target.value)}
                  maxLength={CAREER_LIMITS.period}
                  placeholder="Jan 2022"
                  autoComplete="off"
                  aria-invalid={Boolean(err(`experience.${index}.from`))}
                />
              </FormRow>
              <FormRow id={`${ids}-experience-${index}-to`} label="To" optional error={err(`experience.${index}.to`)}>
                <Input
                  id={`${ids}-experience-${index}-to`}
                  value={job.to}
                  onChange={(event) => setItem("experience", index, "to", event.target.value)}
                  maxLength={CAREER_LIMITS.period}
                  placeholder="Present"
                  autoComplete="off"
                  aria-invalid={Boolean(err(`experience.${index}.to`))}
                />
              </FormRow>
            </div>
            <FormRow
              id={`${ids}-experience-${index}-details`}
              label="What you did"
              optional
              error={err(`experience.${index}.details`)}
              hint="One point per line: what you built, and the result."
              aside={<Counter value={job.details} max={CAREER_LIMITS.roleDetails} />}
            >
              <Textarea
                id={`${ids}-experience-${index}-details`}
                value={job.details}
                onChange={(event) => setItem("experience", index, "details", event.target.value)}
                maxLength={CAREER_LIMITS.roleDetails}
                rows={4}
                className="max-h-64 min-h-24 overflow-y-auto leading-6"
                placeholder={"Built the billing page used by 2,000 customers.\nCut the page's load time by 40%."}
                aria-invalid={Boolean(err(`experience.${index}.details`))}
              />
            </FormRow>
          </Entry>
        ))}
        {form.experience.length > 0 && <div>{addButton("experience", "Add another job")}</div>}
        {err("experience") && <p role="alert" className="text-xs text-destructive">{err("experience")}</p>}
      </Card>

      <Card id="education" title="Education" description="Degrees, courses and certificates from a school or university." action={addButton("education", "Add education")}>
        {form.education.length === 0 && <p className="text-sm text-muted-foreground">No education yet. Add it, or let the AI read your resume.</p>}
        {form.education.map((school, index) => (
          <Entry key={school.id} noun="education" index={index} count={form.education.length} onMove={(delta) => move("education", index, delta)} onRemove={() => remove("education", index)}>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormRow id={`${ids}-education-${index}-degree`} label="Degree or course" error={err(`education.${index}.degree`)}>
                <Input
                  id={`${ids}-education-${index}-degree`}
                  value={school.degree}
                  onChange={(event) => setItem("education", index, "degree", event.target.value)}
                  maxLength={CAREER_LIMITS.degree}
                  placeholder="B.Tech in Computer Science"
                  autoComplete="off"
                  aria-invalid={Boolean(err(`education.${index}.degree`))}
                />
              </FormRow>
              <FormRow id={`${ids}-education-${index}-school`} label="School or university" error={err(`education.${index}.school`)}>
                <Input
                  id={`${ids}-education-${index}-school`}
                  value={school.school}
                  onChange={(event) => setItem("education", index, "school", event.target.value)}
                  maxLength={CAREER_LIMITS.school}
                  placeholder="Pune Institute of Computer Technology"
                  autoComplete="off"
                  aria-invalid={Boolean(err(`education.${index}.school`))}
                />
              </FormRow>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <FormRow id={`${ids}-education-${index}-from`} label="From" optional error={err(`education.${index}.from`)}>
                <Input
                  id={`${ids}-education-${index}-from`}
                  value={school.from}
                  onChange={(event) => setItem("education", index, "from", event.target.value)}
                  maxLength={CAREER_LIMITS.period}
                  placeholder="2017"
                  autoComplete="off"
                  aria-invalid={Boolean(err(`education.${index}.from`))}
                />
              </FormRow>
              <FormRow id={`${ids}-education-${index}-to`} label="To" optional error={err(`education.${index}.to`)}>
                <Input
                  id={`${ids}-education-${index}-to`}
                  value={school.to}
                  onChange={(event) => setItem("education", index, "to", event.target.value)}
                  maxLength={CAREER_LIMITS.period}
                  placeholder="2021"
                  autoComplete="off"
                  aria-invalid={Boolean(err(`education.${index}.to`))}
                />
              </FormRow>
              <FormRow id={`${ids}-education-${index}-grade`} label="Grade" optional error={err(`education.${index}.grade`)}>
                <Input
                  id={`${ids}-education-${index}-grade`}
                  value={school.grade}
                  onChange={(event) => setItem("education", index, "grade", event.target.value)}
                  maxLength={CAREER_LIMITS.grade}
                  placeholder="8.2 CGPA"
                  autoComplete="off"
                  aria-invalid={Boolean(err(`education.${index}.grade`))}
                />
              </FormRow>
            </div>
          </Entry>
        ))}
        {form.education.length > 0 && <div>{addButton("education", "Add more education")}</div>}
        {err("education") && <p role="alert" className="text-xs text-destructive">{err("education")}</p>}
      </Card>

      <Card id="projects" title="Projects" description="Things you built that show what you can do." action={addButton("projects", "Add a project")}>
        {form.projects.length === 0 && <p className="text-sm text-muted-foreground">No projects yet. Add one, or let the AI read your resume.</p>}
        {form.projects.map((project, index) => (
          <Entry key={project.id} noun="project" index={index} count={form.projects.length} onMove={(delta) => move("projects", index, delta)} onRemove={() => remove("projects", index)}>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormRow id={`${ids}-projects-${index}-name`} label="Project name" error={err(`projects.${index}.name`)}>
                <Input
                  id={`${ids}-projects-${index}-name`}
                  value={project.name}
                  onChange={(event) => setItem("projects", index, "name", event.target.value)}
                  maxLength={CAREER_LIMITS.projectName}
                  placeholder="Clock Work"
                  autoComplete="off"
                  aria-invalid={Boolean(err(`projects.${index}.name`))}
                />
              </FormRow>
              <FormRow id={`${ids}-projects-${index}-link`} label="Link" optional error={err(`projects.${index}.link`)}>
                <Input
                  id={`${ids}-projects-${index}-link`}
                  value={project.link}
                  onChange={(event) => setItem("projects", index, "link", event.target.value)}
                  maxLength={CAREER_LIMITS.projectLink}
                  placeholder="https://github.com/you/project"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={Boolean(err(`projects.${index}.link`))}
                />
              </FormRow>
            </div>
            <FormRow
              id={`${ids}-projects-${index}-details`}
              label="What it does"
              optional
              error={err(`projects.${index}.details`)}
              aside={<Counter value={project.details} max={CAREER_LIMITS.projectDetails} />}
            >
              <Textarea
                id={`${ids}-projects-${index}-details`}
                value={project.details}
                onChange={(event) => setItem("projects", index, "details", event.target.value)}
                maxLength={CAREER_LIMITS.projectDetails}
                rows={3}
                className="max-h-48 min-h-20 overflow-y-auto leading-6"
                placeholder="A workflow tool that sends emails and texts from a spreadsheet."
                aria-invalid={Boolean(err(`projects.${index}.details`))}
              />
            </FormRow>
          </Entry>
        ))}
        {form.projects.length > 0 && <div>{addButton("projects", "Add another project")}</div>}
        {err("projects") && <p role="alert" className="text-xs text-destructive">{err("projects")}</p>}
      </Card>

      <Card id="extra" title="Extra information" description="Anything else the AI may use in an answer: certificates, languages, achievements, your notice period, the pay you expect.">
        <FormRow
          id={`${ids}-other`}
          label="Anything else"
          optional
          error={err("other")}
          hint="Do not put passwords or ID numbers here."
          aside={<Counter value={form.other} max={CAREER_LIMITS.other} />}
        >
          <Textarea
            id={`${ids}-other`}
            value={form.other}
            onChange={(event) => set("other", event.target.value)}
            maxLength={CAREER_LIMITS.other}
            rows={4}
            className="max-h-64 min-h-24 overflow-y-auto leading-6"
            placeholder={"Notice period: 30 days.\nAWS Certified Developer.\nFluent in English and Hindi."}
            aria-invalid={Boolean(err("other"))}
          />
        </FormRow>
      </Card>
    </div>
  )
}
