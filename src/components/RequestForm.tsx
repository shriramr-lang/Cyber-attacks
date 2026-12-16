"use client";

import { useActionState, useState, type ReactNode } from "react";
import { sendRequest, type RequestState } from "@/app/contact/actions";
import { ROLES, TRAP_FIELD, type RequestFields, type RequestKind } from "@/lib/requests";

const NOTE = "We don’t ask who you are, so we can’t reply. Please don’t include personal details.";
const SENT = "Thanks. An editor will check it against the link you sent.";
const FAILED = "This didn’t send. Please try again in a few minutes.";
const INVALID = "Some answers need fixing. They’re marked below.";

const initialState: RequestState = { status: "idle" };

export function RequestForm({ initialKind, initialRecord }: { initialKind: RequestKind; initialRecord: string }) {
  const [state, formAction, pending] = useActionState(sendRequest, initialState);
  const [kind, setKind] = useState<RequestKind>(initialKind);
  const v: Partial<RequestFields> = state.values ?? {};
  const err = state.errors ?? {};

  return (
    <form action={formAction} id="request" className="mt-6 space-y-5 border border-rule p-4 sm:p-5">
      {state.status !== "idle" && (
        <p role="status" className={`rounded-md px-3 py-2 text-sm font-medium ${state.status === "sent" ? "bg-[#EDF3EC] text-[#2F5E3F]" : "bg-[#FDEBEC] text-[#9F2F2D]"}`}>
          {state.status === "sent" ? SENT : state.status === "failed" ? FAILED : INVALID}
        </p>
      )}

      <fieldset>
        <legend className="label text-muted-strong">What would you like to do?</legend>
        <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2 text-base">
          {(
            [
              ["missing", "Report a missing incident"],
              ["correction", "Correct a record"],
            ] as const
          ).map(([value, label]) => (
            <label key={value} className="flex items-center gap-2">
              <input type="radio" name="kind" value={value} checked={kind === value} onChange={() => setKind(value)} className="size-4 accent-[var(--color-ink)]" />
              {label}
            </label>
          ))}
        </div>
        <FieldError id="kind" message={err.kind} />
      </fieldset>

      <Field name="role" label="Who are you? (optional)" error={err.role}>
        <select id="role" name="role" defaultValue={v.role ?? ""} className="field w-full">
          <option value="">Prefer not to say</option>
          {ROLES.map((r) => (
            <option key={r.value} value={r.value}>{r.label}</option>
          ))}
        </select>
      </Field>

      {kind === "missing" ? (
        <>
          <Field name="organisation" label="Organisation that was attacked" error={err.organisation}>
            <input id="organisation" name="organisation" required maxLength={200} defaultValue={v.organisation} className="field w-full" {...describe("organisation", err.organisation)} />
          </Field>
          <Field name="link" label="Link to public reporting" hint="A news report, a regulator’s notice or the organisation’s own statement." error={err.link}>
            <input id="link" name="link" type="url" required maxLength={500} placeholder="https://" defaultValue={v.link} className="field w-full" {...describe("link", err.link, true)} />
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field name="country" label="Country (optional)" error={err.country}>
              <input id="country" name="country" maxLength={80} defaultValue={v.country} className="field w-full" {...describe("country", err.country)} />
            </Field>
            <Field name="date" label="When it happened (optional)" error={err.date}>
              <input id="date" name="date" maxLength={60} defaultValue={v.date} className="field w-full" {...describe("date", err.date)} />
            </Field>
          </div>
          <Field name="details" label="What happened (optional)" error={err.details}>
            <textarea id="details" name="details" rows={4} maxLength={2000} defaultValue={v.details} className="field w-full" {...describe("details", err.details)} />
          </Field>
        </>
      ) : (
        <>
          <Field name="record" label="Record ID or link" hint="For example CA-000123. Every record shows its ID." error={err.record}>
            <input id="record" name="record" required maxLength={300} defaultValue={v.record ?? initialRecord} className="field mono w-full" {...describe("record", err.record, true)} />
          </Field>
          <Field name="problem" label="What is wrong" error={err.problem}>
            <textarea id="problem" name="problem" rows={4} required maxLength={2000} defaultValue={v.problem} className="field w-full" {...describe("problem", err.problem)} />
          </Field>
          <Field name="evidence" label="Link that supports the change" hint="If you work for the organisation, link to its public statement." error={err.evidence}>
            <input id="evidence" name="evidence" type="url" required maxLength={500} placeholder="https://" defaultValue={v.evidence} className="field w-full" {...describe("evidence", err.evidence, true)} />
          </Field>
        </>
      )}

      {/* Hidden from people and screen readers. Bots fill it in, and their requests are dropped. */}
      <div aria-hidden="true" className="absolute -left-[9999px] top-auto h-px w-px overflow-hidden">
        <label>
          Leave this empty
          <input type="text" name={TRAP_FIELD} tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="submit" className="btn btn-accent" disabled={pending}>
          {pending ? "Sending…" : "Send"}
        </button>
        <p className="text-sm text-muted-strong">{NOTE}</p>
      </div>
    </form>
  );
}

function describe(name: string, error: string | undefined, hint = false) {
  const ids = [hint ? `${name}-hint` : "", error ? `${name}-error` : ""].filter(Boolean).join(" ");
  return { "aria-invalid": error ? true : undefined, "aria-describedby": ids || undefined };
}

function Field({ name, label, hint, error, children }: { name: string; label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={name} className="label text-muted-strong">{label}</label>
      {hint && <p id={`${name}-hint`} className="text-sm text-muted-strong">{hint}</p>}
      {children}
      <FieldError id={name} message={error} />
    </div>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={`${id}-error`} className="text-sm font-medium text-accent">{message}</p>
  ) : null;
}
