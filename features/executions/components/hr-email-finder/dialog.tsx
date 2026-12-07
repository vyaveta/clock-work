"use client";

import { useState, type FormEvent } from "react";
import { ArrowRightIcon, BriefcaseBusinessIcon, GlobeIcon, MailCheckIcon, MailSearch, ShieldCheckIcon } from "lucide-react";
import z from "zod";
import { Note, ResultVariable, Section, Segmented, VARIABLE_NAME_HINT, isVariableName } from "../shared/fields";
import { NodeDialog } from "../shared/node-dialog";
import { StorageFields, toStorageSettings, type StorageSettings } from "../job-scraper/storage-fields";

const schema = z.object({
  storage: z.enum(["mongodb", "sheets"]),
  spreadsheet: z.string().trim(),
  sheetName: z.string().trim(),
  maxJobs: z.number().int().min(1).max(50),
  variableName: z.string().trim().refine(isVariableName, VARIABLE_NAME_HINT),
});

export type HrEmailFinderForm = z.infer<typeof schema>;

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: HrEmailFinderForm) => void;
  defaultValues?: Partial<HrEmailFinderForm>;
};

const LIMITS = ["10", "25", "50"] as const;

const STEPS = [
  { icon: BriefcaseBusinessIcon, label: "Takes saved jobs that have no email yet" },
  { icon: GlobeIcon, label: "Visits the job post and the company's website" },
  { icon: MailCheckIcon, label: "Saves the public HR addresses it finds" },
];

export function HrEmailFinderDialog({ open, onOpenChange, onSubmit, defaultValues }: Props) {
  const [maxJobs, setMaxJobs] = useState(25);
  const [variableName, setVariableName] = useState("hrContacts");
  const [variableError, setVariableError] = useState("");
  const [storage, setStorage] = useState<StorageSettings>(toStorageSettings());
  const [storageError, setStorageError] = useState("");

  // Each opening starts from the saved settings.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setMaxJobs(defaultValues?.maxJobs ?? 25);
      setVariableName(defaultValues?.variableName ?? "hrContacts");
      setVariableError("");
      setStorage(toStorageSettings(defaultValues));
      setStorageError("");
    }
  }

  const handleSave = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const missingSheet = storage.storage === "sheets" && (!storage.spreadsheet.trim() || !storage.sheetName.trim());
    if (missingSheet) setStorageError("Paste the spreadsheet's link and choose a tab");
    const result = schema.safeParse({ maxJobs, variableName, ...storage });
    if (!result.success) setVariableError(result.error.flatten().fieldErrors.variableName?.[0] ?? "");
    if (missingSheet || !result.success) return;
    onSubmit(result.data);
    onOpenChange(false);
  };

  return (
    <NodeDialog
      open={open}
      onOpenChange={onOpenChange}
      icon={MailSearch}
      title="Find HR emails"
      description="Looks for public hiring contacts for jobs found by Job search. Many companies publish no address, so expect some gaps."
      onSubmit={handleSave}
    >
      <ol className="grid gap-2 sm:grid-cols-[1fr_auto_1fr_auto_1fr] sm:items-center">
        {STEPS.map((step, index) => (
          <li key={step.label} className="contents">
            {index > 0 && <ArrowRightIcon className="mx-auto hidden size-4 text-muted-foreground/50 sm:block" aria-hidden />}
            <div className="flex items-center gap-2.5 rounded-xl border bg-muted/25 px-3 py-2.5 sm:flex-col sm:text-center">
              <step.icon className="size-4 shrink-0 text-primary" />
              <span className="text-xs text-muted-foreground">{step.label}</span>
            </div>
          </li>
        ))}
      </ol>

      <Section title="Read jobs from" description="Put this step after Job search, and choose the same place it saves to.">
        <StorageFields mode="read" value={storage} onChange={(next) => { setStorage(next); setStorageError(""); }} error={storageError} />
      </Section>

      <Section title="Jobs to check per run" description="Fewer jobs finish sooner. The rest are checked on later runs.">
        <Segmented
          label="Jobs to check per run"
          value={String(maxJobs) as (typeof LIMITS)[number]}
          onChange={(next) => setMaxJobs(Number(next))}
          options={LIMITS.map((limit) => ({ value: limit, label: `${limit} jobs` }))}
        />
      </Section>

      <Note icon={ShieldCheckIcon}>
        Only addresses that companies publish are collected. General inboxes like info@ are kept apart from HR addresses, and jobs that already have an email are left alone.
      </Note>

      <ResultVariable
        id="hr-variable"
        value={variableName}
        onChange={(next) => { setVariableName(next); setVariableError(""); }}
        error={variableError}
        fallback="hrContacts"
        outputs={[["jobs", "Jobs with the company websites and HR emails found"], ["emailsFound", "Number of HR addresses found"], ["found", "Jobs with at least one HR email"], ["scanned", "Jobs checked"], ["errors", "Sites that could not be checked"]]}
      />
    </NodeDialog>
  );
}
