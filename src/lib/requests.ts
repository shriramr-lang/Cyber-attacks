/**
 * Requests sent from the contact form: a missing incident or a correction to a record.
 * The form collects no contact details. Everything here is untrusted input, so it is
 * cleaned, length-checked and turned into a plain-text ticket for an editor.
 * Kept free of imports so it can be tested on its own.
 */

export type RequestKind = "missing" | "correction";

export const ROLES = [
  { value: "affected", label: "I work for the affected organisation" },
  { value: "press", label: "Journalist or researcher" },
  { value: "security", label: "Security professional" },
  { value: "other", label: "Other" },
] as const;

export interface RequestFields {
  kind: string;
  role: string;
  organisation: string;
  link: string;
  country: string;
  date: string;
  details: string;
  record: string;
  problem: string;
  evidence: string;
}

export type FieldErrors = Partial<Record<keyof RequestFields, string>>;

export interface Ticket {
  subject: string;
  content: string;
}

export type Parsed =
  | { ok: true; ticket: Ticket; spam: boolean; values: RequestFields }
  | { ok: false; errors: FieldErrors; values: RequestFields };

/** The hidden field people never see. Bots that fill in every input fill this in too. */
export const TRAP_FIELD = "website";

const LIMITS: Record<keyof RequestFields, number> = {
  kind: 20,
  role: 20,
  organisation: 200,
  link: 500,
  country: 80,
  date: 60,
  details: 2000,
  record: 300,
  problem: 2000,
  evidence: 500,
};

const KEYS = Object.keys(LIMITS) as (keyof RequestFields)[];
const MULTILINE = new Set<keyof RequestFields>(["details", "problem"]);

function clean(value: unknown, multiline: boolean): string {
  if (typeof value !== "string") return "";
  const noControls = value.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "");
  const text = multiline ? noControls.replace(/\n{3,}/g, "\n\n") : noControls.replace(/\s+/g, " ");
  return text.trim();
}

function isWebLink(value: string): boolean {
  try {
    const u = new URL(value);
    return (u.protocol === "https:" || u.protocol === "http:") && u.hostname.includes(".");
  } catch {
    return false;
  }
}

/** Finds a record ID such as CA-000123 in what was typed or pasted, including a link to an incident page. */
export function recordIdFrom(value: string): string | null {
  const m = value.match(/\bCA-(\d{6,})\b/i);
  return m ? `CA-${m[1]}` : null;
}

function roleLabel(value: string): string {
  return ROLES.find((r) => r.value === value)?.label ?? "Not given";
}

export function parseRequest(raw: Record<string, unknown>, sentFrom?: string | null): Parsed {
  const values = Object.fromEntries(KEYS.map((k) => [k, clean(raw[k], MULTILINE.has(k))])) as unknown as RequestFields;
  const errors: FieldErrors = {};
  for (const k of KEYS) if (values[k].length > LIMITS[k]) errors[k] = `Please keep this under ${LIMITS[k].toLocaleString("en-GB")} characters.`;

  if (values.kind !== "missing" && values.kind !== "correction") errors.kind = "Choose what you would like to do.";
  if (values.role && !ROLES.some((r) => r.value === values.role)) values.role = "";

  if (values.kind === "missing") {
    if (!values.organisation && !errors.organisation) errors.organisation = "Name the organisation that was attacked.";
    if (!errors.link && !isWebLink(values.link)) errors.link = "Add a link to a news report, notice or statement, starting with https://.";
  }
  if (values.kind === "correction") {
    if (!errors.record && !recordIdFrom(values.record)) errors.record = "Add the record ID, for example CA-000123, or the link to the record.";
    if (!values.problem && !errors.problem) errors.problem = "Say what is wrong.";
    if (!errors.evidence && !isWebLink(values.evidence)) errors.evidence = "Add a link that supports the change, starting with https://.";
  }

  if (Object.keys(errors).length) return { ok: false, errors, values };

  const spam = clean(raw[TRAP_FIELD], false) !== "";
  const from = sentFrom ? `\n\nSent from: ${clean(sentFrom, false).slice(0, 300)}` : "";
  const ticket: Ticket =
    values.kind === "missing"
      ? {
          subject: `Missing incident: ${values.organisation}`.slice(0, 250),
          content: [
            "Request: missing incident",
            `From: ${roleLabel(values.role)}`,
            `Organisation: ${values.organisation}`,
            `Public reporting: ${values.link}`,
            `Country: ${values.country || "Not given"}`,
            `When: ${values.date || "Not given"}`,
            "",
            "What happened:",
            values.details || "Not given",
          ].join("\n") + from,
        }
      : {
          subject: `Correction: ${recordIdFrom(values.record)}`,
          content: [
            "Request: correction",
            `From: ${roleLabel(values.role)}`,
            `Record: ${recordIdFrom(values.record)}`,
            `Supporting link: ${values.evidence}`,
            "",
            "What is wrong:",
            values.problem,
          ].join("\n") + from,
        };
  return { ok: true, ticket, spam, values };
}

/** Escapes text for Slack: no links, mentions or channel alerts can be smuggled in. */
export function slackEscape(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/@(channel|here|everyone)\b/gi, "@\u200B$1");
}

/** The message posted to the editors' Slack channel for one request. */
export function slackMessage(ticket: Ticket) {
  const text = [
    `*${slackEscape(ticket.subject)}*`,
    slackEscape(ticket.content),
    "",
    "_Sent through the public contact form. Check each link before opening it._",
  ].join("\n");
  return { text, unfurl_links: false, unfurl_media: false };
}
