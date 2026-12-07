"use client";

import { useEffect, useRef, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import z from "zod";
import { FileTextIcon, InfoIcon, MailIcon, PaperclipIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { VariableInfo } from "@/lib/workflow-variables";
import { UploadFileButton } from "@/features/files/components/upload-file-button";
import { GoogleAccountPanel } from "@/features/google/components/google-account-panel";
import { HAS_TOKEN, Note, ResultVariable, Section, TemplateText, VARIABLE_NAME_HINT, VariableChips, insertAtCursor, isVariableName, useLastTextField } from "../shared/fields";
import { AsideTitle, NodeDialog } from "../shared/node-dialog";
import { getResumeInfo } from "./actions";

const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;

const schema = z.object({
  variableName: z.string().refine(isVariableName, VARIABLE_NAME_HINT),
  to: z.string().trim().min(1, "Add the recipient").refine((to) => EMAIL.test(to) || HAS_TOKEN.test(to), "Enter one email address, or a variable that holds one"),
  subject: z.string().trim().min(1, "Add a subject"),
  body: z.string().trim().min(1, "Write the message"),
  attachResume: z.boolean(),
  attachments: z.array(z.object({ id: z.string(), name: z.string() })),
});
export type GmailSendForm = z.infer<typeof schema>;

type TextField = "to" | "subject" | "body";

const toValues = (data?: Partial<GmailSendForm>): GmailSendForm => ({
  variableName: data?.variableName ?? "emailResult",
  to: data?.to ?? "",
  subject: data?.subject ?? "",
  body: data?.body ?? "",
  attachResume: data?.attachResume ?? false,
  attachments: data?.attachments ?? [],
});

/** One line of the composer: a label and a borderless field. */
function ComposerLine({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 border-b px-3">
      <label htmlFor={htmlFor} className="w-14 shrink-0 text-sm text-muted-foreground">{label}</label>
      {children}
    </div>
  );
}

const bare = "h-10 rounded-none border-0 bg-transparent px-0 shadow-none focus-visible:ring-0 dark:bg-transparent";

export function GmailSendDialog({ open, onOpenChange, onSubmit, defaultValues, availableVariables = [] }: {
  open: boolean; onOpenChange: (open: boolean) => void; onSubmit: (values: GmailSendForm) => void;
  defaultValues?: Partial<GmailSendForm>; availableVariables?: VariableInfo[];
}) {
  const form = useForm<GmailSendForm>({ resolver: zodResolver(schema), defaultValues: toValues(defaultValues) });
  const values = useWatch({ control: form.control }) as GmailSendForm;
  const [resumeName, setResumeName] = useState<string | null>(null);
  const [fromEmail, setFromEmail] = useState<string | null>(null);
  const lastField = useLastTextField();
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);
  const errors = form.formState.errors;

  useEffect(() => {
    if (!open) return;
    form.reset(toValues(defaultValues));
    getResumeInfo().then((resume) => setResumeName(resume?.fileName ?? null)).catch(() => setResumeName(null));
  }, [open, defaultValues, form]);

  const insertVariable = (token: string) => {
    const element = lastField.current();
    const name: TextField = element?.name === "to" || element?.name === "subject" ? element.name : "body";
    form.setValue(name, insertAtCursor(element ?? bodyRef.current, form.getValues(name) ?? "", token), { shouldDirty: true });
  };

  const attachmentNames = [...(values.attachResume && resumeName ? [resumeName] : []), ...(values.attachments ?? []).map((file) => file.name)];

  const preview = (
    <div>
      <AsideTitle>Preview</AsideTitle>
      <article className="overflow-hidden rounded-xl border bg-background text-sm shadow-xs">
        <div className="space-y-1 border-b px-4 py-3 text-xs">
          <p className="truncate"><span className="text-muted-foreground">From </span>{fromEmail ?? "Your Gmail"}</p>
          <div className="flex gap-1"><span className="shrink-0 text-muted-foreground">To </span>{values.to ? <TemplateText text={values.to} className="min-w-0 truncate" /> : <span className="text-muted-foreground/60">recipient</span>}</div>
        </div>
        <div className="space-y-2 px-4 py-3">
          {values.subject ? <TemplateText text={values.subject} className="font-semibold" /> : <p className="font-semibold text-muted-foreground/60">Subject</p>}
          {values.body ? <TemplateText text={values.body} className="text-[13px] leading-relaxed" /> : <p className="text-muted-foreground/60">Your message</p>}
        </div>
        {attachmentNames.length > 0 && (
          <div className="flex flex-wrap gap-1.5 border-t px-4 py-2.5">
            {attachmentNames.map((name, index) => (
              <span key={`${name}-${index}`} className="inline-flex max-w-full items-center gap-1 rounded-md border bg-muted/40 px-1.5 py-0.5 text-[11px]">
                <PaperclipIcon className="size-3 shrink-0" /><span className="truncate">{name}</span>
              </span>
            ))}
          </div>
        )}
      </article>
      <p className="mt-3 text-xs text-muted-foreground">Highlighted words are variables. They are filled in when the workflow runs. The email is sent as plain text.</p>
    </div>
  );

  return (
    <NodeDialog
      open={open}
      onOpenChange={onOpenChange}
      icon={MailIcon}
      title="Send Gmail"
      description="Sends an email from your Gmail each time the workflow reaches this step."
      onSubmit={form.handleSubmit((submitted) => {
        onSubmit({ ...submitted, to: submitted.to.trim(), subject: submitted.subject.trim() });
        onOpenChange(false);
      })}
      onFocusCapture={lastField.onFocusCapture}
      aside={preview}
      footer={<span className="inline-flex items-center gap-1.5"><InfoIcon className="size-3.5" />Each run sends a real email. Test with your own address first.</span>}
    >
      <GoogleAccountPanel need="gmail" onAccess={(access) => setFromEmail(access.email)} />

      <Section title="Email">
        <div className={cn("overflow-hidden rounded-xl border bg-background focus-within:border-ring/60", (errors.to || errors.subject || errors.body) && "border-destructive/50")}>
          <ComposerLine label="To" htmlFor="gmail-to">
            <Input {...form.register("to")} id="gmail-to" data-variables className={bare} placeholder="person@example.com or {{googleForm.respondentEmail}}" aria-invalid={!!errors.to} autoComplete="off" spellCheck={false} />
          </ComposerLine>
          <ComposerLine label="Subject" htmlFor="gmail-subject">
            <Input {...form.register("subject")} id="gmail-subject" data-variables className={bare} placeholder="Thanks for signing up" aria-invalid={!!errors.subject} />
          </ComposerLine>
          <Controller name="body" control={form.control} render={({ field }) => (
            <Textarea
              {...field}
              ref={(element) => { field.ref(element); bodyRef.current = element }}
              id="gmail-body"
              aria-label="Message"
              data-variables
              aria-invalid={!!errors.body}
              placeholder={"Hi {{googleSheet.row.name}},\n\nWrite your message here…"}
              className="min-h-48 resize-y rounded-none border-0 bg-transparent px-3 py-3 shadow-none focus-visible:ring-0 dark:bg-transparent"
            />
          )} />
          <div className="border-t bg-muted/30 px-3 py-2">
            <VariableChips variables={availableVariables} onInsert={insertVariable} empty="Connect a trigger or AI step before this one to fill the email with its data." />
          </div>
        </div>
        {[errors.to, errors.subject, errors.body].filter(Boolean).map((error) => <FieldError key={error!.message}>{error!.message}</FieldError>)}
      </Section>

      <Section title="Attachments" description="PDF, Word, text or images, up to 10 MB each and 18 MB in total.">
        <Controller name="attachResume" control={form.control} render={({ field }) => (
          <label className="flex items-center justify-between gap-4 rounded-lg border px-3 py-2.5 text-sm">
            <span className="flex min-w-0 items-center gap-2.5">
              <FileTextIcon className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0">
                Attach my resume
                <span className="block truncate text-xs text-muted-foreground">
                  {resumeName ? `${resumeName}, from the Job Search Campaign page` : "Upload one on the Job Search Campaign page first"}
                </span>
              </span>
            </span>
            <Switch checked={field.value} onCheckedChange={field.onChange} disabled={!resumeName && !field.value} />
          </label>
        )} />
        <Controller name="attachments" control={form.control} render={({ field }) => (
          <div className="space-y-2">
            {field.value.map((file) => (
              <div key={file.id} className="flex items-center gap-2.5 rounded-lg border bg-muted/30 px-3 py-2 text-sm">
                <PaperclipIcon className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{file.name}</span>
                <Button type="button" variant="ghost" size="icon" className="size-7 text-muted-foreground hover:text-destructive" aria-label={`Remove ${file.name}`} onClick={() => field.onChange(field.value.filter((item) => item.id !== file.id))}>
                  <XIcon className="size-3.5" />
                </Button>
              </div>
            ))}
            <UploadFileButton label="Attach a file" onUploaded={(file) => field.onChange([...field.value, { id: file.id, name: file.name }])} />
          </div>
        )} />
      </Section>

      {!availableVariables.length && !values.to && (
        <Note icon={InfoIcon}>Tip: put a trigger like Google Sheets or Google Form before this step to email each new person automatically.</Note>
      )}

      <Controller name="variableName" control={form.control} render={({ field, fieldState }) => (
        <ResultVariable
          id="gmail-variable"
          value={field.value}
          onChange={field.onChange}
          error={fieldState.error?.message}
          fallback="emailResult"
          outputs={[["sent", "Whether Gmail accepted the message"], ["messageId", "Gmail message ID"], ["threadId", "Gmail thread ID"]]}
        />
      )} />
    </NodeDialog>
  );
}
