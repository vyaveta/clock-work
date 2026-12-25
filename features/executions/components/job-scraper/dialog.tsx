"use client";

import { useRef, useState, type FormEvent } from "react";
import { BriefcaseBusiness, CheckIcon, FileTextIcon, Loader2Icon, MapPin, Search, Sparkles } from "lucide-react";
import z from "zod";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { normalizeSmsNumber } from "@/features/chat/sms";
import { ComputerNote } from "@/features/computers/components/computer-note";
import { CredentialSelect } from "@/features/credentials/components/credential-select";
import { ResultVariable, Section, Segmented, ToggleRow, VARIABLE_NAME_HINT, isVariableName } from "../shared/fields";
import { NodeDialog } from "../shared/node-dialog";
import { boardNames, needsBrowser } from "./catalog";
import { StorageFields, toStorageSettings, type StorageSettings } from "./storage-fields";
import type { JobSource } from "./types";

const schema = z.object({
  title: z.string().trim().min(2, "Enter the job title to search for"),
  location: z.string().optional(),
  variableName: z.string().trim().refine(isVariableName, VARIABLE_NAME_HINT),
  sources: z.array(z.enum(["linkedin", "internshala", "shine", "remotive", "remoteok", "jobicy", "indeed", "naukri"])).min(1, "Choose at least one job board"),
  freshness: z.enum(["2days", "week", "all"]),
  descriptions: z.boolean(),
  storage: z.enum(["mongodb", "sheets"]),
  spreadsheet: z.string().trim(),
  sheetName: z.string().trim(),
  waitForComputer: z.boolean(),
  smsAlert: z.boolean(),
  smsCredentialId: z.string(),
  smsTo: z.string().trim(),
}).refine((values) => values.storage !== "sheets" || (values.spreadsheet && values.sheetName), {
  path: ["spreadsheet"], message: "Paste the spreadsheet's link and choose a tab",
}).refine((values) => !asksForText(values) || values.smsCredentialId, {
  path: ["smsCredentialId"], message: "Choose the Twilio account to text through",
}).refine((values) => !asksForText(values) || normalizeSmsNumber(values.smsTo), {
  path: ["smsTo"], message: "Write your number with its country code, like +91 98765 43210",
});

const listNames = new Intl.ListFormat("en-GB", { type: "conjunction" });

/** A text is only asked for when a board that needs the computer is chosen and the switch is on. */
function asksForText(values: { sources: readonly JobSource[]; smsAlert: boolean }) {
  return values.smsAlert && values.sources.some(needsBrowser);
}

export type JobScraperForm = z.infer<typeof schema>;
type Source = JobScraperForm["sources"][number];

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: JobScraperForm) => void;
  defaultValues?: Partial<JobScraperForm>;
};

export const JOB_BOARDS: { id: Source; label: string; color: string; hint?: string; blocked?: boolean }[] = [
  { id: "linkedin", label: "LinkedIn", color: "bg-sky-500" },
  { id: "internshala", label: "Internshala", color: "bg-cyan-500", hint: "India" },
  { id: "shine", label: "Shine", color: "bg-amber-500", hint: "India" },
  { id: "remotive", label: "Remotive", color: "bg-violet-500", hint: "Remote only" },
  { id: "remoteok", label: "Remote OK", color: "bg-rose-500", hint: "Remote only" },
  { id: "jobicy", label: "Jobicy", color: "bg-emerald-500", hint: "Remote only" },
  { id: "indeed", label: "Indeed", color: "bg-blue-700", hint: "Often blocks", blocked: true },
  { id: "naukri", label: "Naukri", color: "bg-orange-500", hint: "Often blocks", blocked: true },
];

// Indeed and Naukri refuse automated requests, so they are opt in.
const defaultSources: Source[] = ["linkedin", "internshala", "shine", "remotive", "remoteok", "jobicy"];

const boardIds = JOB_BOARDS.map((board) => board.id);
const normalizeSources = (sources?: readonly string[]): Source[] => {
  const validSources = (sources ?? []).filter((source): source is Source => boardIds.includes(source as Source));
  return validSources.length ? [...new Set(validSources)] : [...defaultSources];
};

const commonRoles = [
  "Software Engineer", "Frontend Developer", "Backend Developer", "Full Stack Developer",
  "Data Analyst", "Data Scientist", "Machine Learning Engineer", "Product Manager",
  "Product Designer", "UX Designer", "Business Analyst", "Project Manager",
  "DevOps Engineer", "QA Engineer", "Marketing Manager", "Graphic Designer",
  "Accountant", "Sales Representative", "Customer Success Manager", "HR Manager",
];

async function suggestRoleFromPdf(file: File): Promise<string | undefined> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
  const document = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const pages = await Promise.all(Array.from({ length: Math.min(document.numPages, 8) }, async (_, index) => {
    const page = await document.getPage(index + 1);
    const content = await page.getTextContent();
    return content.items.map((item) => "str" in item ? item.str : "").join(" ");
  }));
  const text = pages.join(" ").toLowerCase();
  return commonRoles.find((role) => text.includes(role.toLowerCase()));
}

type Errors = Partial<Record<"title" | "sources" | "spreadsheet" | "variableName" | "smsCredentialId" | "smsTo", string>>;

export function JobScraperDialog({ open, onOpenChange, onSubmit, defaultValues }: Props) {
  const [title, setTitle] = useState("");
  const [location, setLocation] = useState("");
  const [variableName, setVariableName] = useState("jobSearch");
  const [sources, setSources] = useState<Source[]>([...defaultSources]);
  const [freshness, setFreshness] = useState<JobScraperForm["freshness"]>("week");
  const [descriptions, setDescriptions] = useState(true);
  const [storage, setStorage] = useState<StorageSettings>(toStorageSettings());
  const [waitForComputer, setWaitForComputer] = useState(true);
  const [smsAlert, setSmsAlert] = useState(false);
  const [smsCredentialId, setSmsCredentialId] = useState("");
  const [smsTo, setSmsTo] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [resume, setResume] = useState<{ state: "reading" | "done" | "none" | "error"; name: string; role?: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // Each opening starts from the saved settings.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setTitle(defaultValues?.title ?? "");
      setLocation(defaultValues?.location ?? "");
      setVariableName(defaultValues?.variableName ?? "jobSearch");
      // Older saved nodes may still contain the previous paid provider ids.
      setSources(normalizeSources(defaultValues?.sources));
      setFreshness(defaultValues?.freshness ?? "week");
      setDescriptions(defaultValues?.descriptions ?? true);
      setStorage(toStorageSettings(defaultValues));
      setWaitForComputer(defaultValues?.waitForComputer ?? true);
      setSmsAlert(defaultValues?.smsAlert ?? false);
      setSmsCredentialId(defaultValues?.smsCredentialId ?? "");
      setSmsTo(defaultValues?.smsTo ?? "");
      setErrors({});
      setResume(null);
    }
  }

  const clear = (key: keyof Errors) => setErrors((current) => ({ ...current, [key]: undefined }));

  const handleSave = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = schema.safeParse({ title, location: location.trim(), variableName, sources, freshness, descriptions, waitForComputer, smsAlert, smsCredentialId, smsTo, ...storage });
    if (!result.success) {
      const fieldErrors = result.error.flatten().fieldErrors;
      setErrors({
        title: fieldErrors.title?.[0],
        variableName: fieldErrors.variableName?.[0],
        sources: fieldErrors.sources?.[0],
        spreadsheet: fieldErrors.spreadsheet?.[0],
        smsCredentialId: fieldErrors.smsCredentialId?.[0],
        smsTo: fieldErrors.smsTo?.[0],
      });
      return;
    }
    onSubmit(result.data);
    onOpenChange(false);
  };

  const toggleSource = (id: Source) => {
    setSources((current) => current.includes(id) ? current.filter((source) => source !== id) : [...current, id]);
    clear("sources");
  };

  const readResume = async (file: File | undefined) => {
    if (!file) return;
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setResume({ state: "error", name: file.name });
      return;
    }
    setResume({ state: "reading", name: file.name });
    try {
      const role = await suggestRoleFromPdf(file);
      setResume({ state: role ? "done" : "none", name: file.name, role });
      if (role) {
        setTitle(role);
        clear("title");
      }
    } catch {
      setResume({ state: "none", name: file.name });
    }
  };

  // The chosen boards that need a browser, which runs on the person's own computer.
  const computerBoards = sources.filter(needsBrowser).map((source) => boardNames[source]);

  const suggestions = commonRoles.filter((role) => !title.trim() || role.toLowerCase().includes(title.trim().toLowerCase())).slice(0, 6);
  const recommended = sources.length === defaultSources.length && defaultSources.every((source) => sources.includes(source));

  return (
    <NodeDialog
      open={open}
      onOpenChange={onOpenChange}
      icon={BriefcaseBusiness}
      title="Job search"
      description="Collects new listings from free public job boards on every run. Boards change and sometimes block visits, so a run can return fewer jobs."
      onSubmit={handleSave}
      submitLabel="Save search"
      footer={<span className="inline-flex items-center gap-1.5"><Sparkles className="size-3.5" />Free public listings, no API keys</span>}
    >
      <Section title="What job are you looking for?">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <Field data-invalid={!!errors.title}>
            <FieldLabel htmlFor="job-title">Job title</FieldLabel>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input id="job-title" className="pl-9" autoFocus placeholder="e.g. Product Designer" value={title} aria-invalid={!!errors.title} onChange={(event) => { setTitle(event.target.value); clear("title"); }} />
            </div>
          </Field>
          <Field>
            <FieldLabel htmlFor="job-location">Location <span className="font-normal text-muted-foreground">· optional</span></FieldLabel>
            <div className="relative">
              <MapPin className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input id="job-location" className="pl-9" placeholder="City, country or Remote" value={location} onChange={(event) => setLocation(event.target.value)} />
            </div>
          </Field>
        </div>
        {errors.title && <FieldError>{errors.title}</FieldError>}

        {suggestions.length > 0 && !commonRoles.includes(title.trim()) && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-muted-foreground">Try:</span>
            {suggestions.map((role) => (
              <button key={role} type="button" onClick={() => { setTitle(role); clear("title"); }} className="rounded-full border px-2.5 py-0.5 text-xs transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary">
                {role}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            data-pika="theirs"
            onClick={() => fileInput.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-dashed px-2.5 py-1.5 text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
          >
            {resume?.state === "reading" ? <Loader2Icon className="size-3.5 animate-spin" /> : <FileTextIcon className="size-3.5" />}
            Suggest a title from my resume
          </button>
          <input ref={fileInput} className="sr-only" type="file" accept="application/pdf,.pdf" tabIndex={-1} aria-hidden onChange={(event) => { readResume(event.target.files?.[0]); event.target.value = ""; }} />
          <span className={cn("text-muted-foreground", resume?.state === "error" && "text-destructive")}>
            {!resume ? "PDF, read on this device. Only the title is saved."
              : resume.state === "reading" ? `Reading ${resume.name}…`
                : resume.state === "done" ? <span className="inline-flex items-center gap-1"><CheckIcon className="size-3.5 text-primary" />Suggested &ldquo;{resume.role}&rdquo; from {resume.name}</span>
                  : resume.state === "error" ? "Choose a PDF file."
                    : `No common job title found in ${resume.name}. Type one above.`}
          </span>
        </div>
      </Section>

      <Section
        title="Where to look"
        description={`${sources.length} of ${JOB_BOARDS.length} boards`}
        action={!recommended && (
          <button type="button" onClick={() => { setSources([...defaultSources]); clear("sources"); }} className="text-xs font-medium text-primary hover:underline">
            Use the recommended boards
          </button>
        )}
      >
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {JOB_BOARDS.map((board) => {
            const active = sources.includes(board.id);
            return (
              <button
                key={board.id}
                type="button"
                role="checkbox"
                aria-checked={active}
                onClick={() => toggleSource(board.id)}
                className={cn(
                  "flex items-start gap-2 rounded-xl border p-2.5 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  active ? "border-primary/60 bg-primary/5 ring-1 ring-primary/20" : "bg-background hover:border-foreground/20",
                )}
              >
                <span className={cn("mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border", active ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/30")}>
                  {active && <CheckIcon className="size-3" />}
                </span>
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 text-sm font-medium"><span className={cn("size-2 shrink-0 rounded-full", board.color)} />{board.label}</span>
                  {board.hint && <span className={cn("block text-[11px]", board.blocked ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground")}>{board.hint}</span>}
                </span>
              </button>
            );
          })}
        </div>
        {errors.sources && <FieldError>{errors.sources}</FieldError>}
      </Section>

      {computerBoards.length > 0 && (
        <Section
          title="If your computer is off"
          description={`${listNames.format(computerBoards)} ${computerBoards.length === 1 ? "is" : "are"} searched by a browser on your own computer. This is for runs a schedule or trigger starts.`}
        >
          <ComputerNote enabled={open} />
          <Segmented
            label="If your computer is off"
            value={waitForComputer ? "wait" : "skip"}
            onChange={(next) => setWaitForComputer(next === "wait")}
            options={[{ value: "wait", label: "Wait for it" }, { value: "skip", label: "Skip those boards" }]}
          />
          <p className="text-xs text-muted-foreground">
            {waitForComputer ? "The run waits up to 12 hours and searches once it is back on." : "The run carries on at once with the other boards."}{" "}
            You get a notification either way, and a push if that is on in Settings.
          </p>
          <ToggleRow checked={smsAlert} onChange={(next) => { setSmsAlert(next); clear("smsCredentialId"); clear("smsTo"); }} title="Text me too">
            Sent through your Twilio account, which bills each text. One at most for each run, and none while the last notification is unread.
          </ToggleRow>
          {smsAlert && (
            <>
              <CredentialSelect
                type="TWILIO"
                enabled={open}
                value={smsCredentialId}
                onChange={(next) => { setSmsCredentialId(next); clear("smsCredentialId"); }}
                error={errors.smsCredentialId ? { message: errors.smsCredentialId } : undefined}
              />
              <Field data-invalid={!!errors.smsTo}>
                <FieldLabel htmlFor="job-sms-to">Your phone number</FieldLabel>
                <Input id="job-sms-to" className="font-mono" inputMode="tel" autoComplete="tel" placeholder="+91 98765 43210" value={smsTo} aria-invalid={!!errors.smsTo} onChange={(event) => { setSmsTo(event.target.value); clear("smsTo"); }} />
                {errors.smsTo && <FieldError>{errors.smsTo}</FieldError>}
              </Field>
            </>
          )}
        </Section>
      )}

      <Section title="Posted within">
        <Segmented
          label="Posted within"
          value={freshness}
          onChange={setFreshness}
          options={[{ value: "2days", label: "Past 2 days" }, { value: "week", label: "Past week" }, { value: "all", label: "Any time" }]}
        />
      </Section>

      <Section title="Save listings to" description="A listing that is already saved is never added twice.">
        <StorageFields mode="write" value={storage} onChange={(next) => { setStorage(next); clear("spreadsheet"); }} error={errors.spreadsheet} />
        <label className="flex items-center justify-between gap-4 rounded-lg border px-3 py-2.5 text-sm">
          <span>
            Save full job descriptions
            <span className="block text-xs text-muted-foreground">
              {descriptions
                ? "Opens each new listing's page to read it, a second or two each. LinkedIn does not allow this, so its listings are saved without one."
                : "Only descriptions that boards include in their results are saved, as the remote boards do."}
            </span>
          </span>
          <Switch checked={descriptions} onCheckedChange={setDescriptions} aria-label="Save full job descriptions" />
        </label>
      </Section>

      <ResultVariable
        id="job-variable"
        value={variableName}
        onChange={(next) => { setVariableName(next); clear("variableName"); }}
        error={errors.variableName}
        fallback="jobSearch"
        outputs={[["jobs", "Job listings with title, company, location, link and description"], ["total", "Number of listings found"], ["saved", "Listings saved or updated"], ["descriptionsNote", "How many descriptions were read, and why some listings have none"], ["sourceErrors", "Job boards that could not be reached"]]}
      />
    </NodeDialog>
  );
}
