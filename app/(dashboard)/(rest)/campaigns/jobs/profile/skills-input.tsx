"use client"

import { useId, useState, type ClipboardEvent, type KeyboardEvent } from "react"
import Link from "next/link"
import { Star, X } from "lucide-react"
import { Input } from "@/components/ui/input"
import { addSkills } from "@/features/career/form"
import { CAREER_LIMITS, splitSkills, type Skill } from "@/features/career/profile"
import { cn } from "@/lib/utils"

/**
 * The skills: type one and press Enter (or paste a list), then star the few that matter most. Starred skills are the
 * only part of the career details other people can see.
 */
export function SkillsInput({ skills, onChange, profilePublic, error, id: sectionId }: {
  skills: Skill[]
  onChange: (skills: Skill[]) => void
  profilePublic: boolean
  error?: string
  id?: string
}) {
  const id = useId()
  const [text, setText] = useState("")
  const [note, setNote] = useState("")
  const starred = skills.filter((skill) => skill.key).length

  const add = (raw: string) => {
    const names = splitSkills(raw)
    if (!names.length) return setText("")
    const result = addSkills(skills, names, { max: CAREER_LIMITS.skills, maxName: CAREER_LIMITS.skillName })
    if (result.added) onChange(result.skills)
    setNote(result.message)
    // Something that was refused stays in the box, so nothing typed is lost without a word.
    setText(result.message ? raw : "")
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault()
      add(text)
    } else if (event.key === "Backspace" && !text && skills.length) {
      // Like a tag box: Backspace on an empty box takes the last one back into it to be edited.
      event.preventDefault()
      setText(skills[skills.length - 1].name)
      onChange(skills.slice(0, -1))
    }
  }

  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData("text")
    // A list pasted in one go (from a resume or a job post) becomes one skill per item.
    if (/[,;\n\r|•·]/.test(pasted)) {
      event.preventDefault()
      add(text + pasted)
    }
  }

  const toggle = (index: number) => {
    if (!skills[index].key && starred >= CAREER_LIMITS.keySkills) {
      return setNote(`You can star at most ${CAREER_LIMITS.keySkills} skills. Unstar one first.`)
    }
    setNote("")
    onChange(skills.map((skill, position) => (position === index ? { ...skill, key: !skill.key } : skill)))
  }

  const remove = (index: number) => {
    setNote("")
    onChange(skills.filter((_, position) => position !== index))
  }

  return (
    <div id={sectionId} className="space-y-3">
      <div className="space-y-1.5">
        <label htmlFor={`${id}-skill`} className="text-sm font-medium">Add a skill</label>
        <Input
          id={`${id}-skill`}
          value={text}
          onChange={(event) => { setText(event.target.value); setNote("") }}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onBlur={() => text.trim() && add(text)}
          placeholder="React, then press Enter. Or paste a whole list."
          autoComplete="off"
          aria-invalid={Boolean(error)}
        />
      </div>

      {skills.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label="Your skills">
          {skills.map((skill, index) => (
            <li
              key={skill.name.toLowerCase()}
              className={cn("inline-flex max-w-full items-center rounded-full border text-sm", skill.key ? "border-amber-500/50 bg-amber-500/10" : "bg-muted/40")}
            >
              <button
                type="button"
                aria-pressed={skill.key}
                aria-label={`${skill.key ? "Stop showing" : "Show"} ${skill.name} on your public profile`}
                title={skill.key ? "Shown on your public profile" : "Star to show on your public profile"}
                onClick={() => toggle(index)}
                className="flex size-7 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <Star className={cn("size-3.5", skill.key ? "fill-amber-500 text-amber-500" : "text-muted-foreground")} />
              </button>
              <span className="min-w-0 truncate py-1">{skill.name}</span>
              <button
                type="button"
                aria-label={`Remove ${skill.name}`}
                onClick={() => remove(index)}
                className="flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No skills yet. Add them above, or let the AI read your resume.</p>
      )}

      {(note || error) && <p role="alert" className="text-xs text-destructive">{error || note}</p>}
      <p className="text-xs text-muted-foreground">
        <span aria-live="polite" className="font-medium tabular-nums">{starred} of {CAREER_LIMITS.keySkills} starred.</span>{" "}
        Starred skills show on your public profile. Everything else on this page stays private to you.
      </p>
      {!profilePublic && starred > 0 && (
        <p className="text-xs text-muted-foreground">
          Your profile is private right now, so nobody sees them.{" "}
          <Link href="/profile#public-profile" className="underline underline-offset-4">Make it public</Link>
        </p>
      )}
    </div>
  )
}
