"use server";

import { headers } from "next/headers";
import { postRequest } from "@/lib/slack";
import { parseRequest, type FieldErrors, type RequestFields } from "@/lib/requests";

export interface RequestState {
  status: "idle" | "sent" | "invalid" | "failed";
  errors?: FieldErrors;
  values?: Partial<RequestFields>;
}

/** Posts a contact form submission to the editors' Slack channel. Anyone can call this, so every field is checked again here. */
export async function sendRequest(_prev: RequestState, formData: FormData): Promise<RequestState> {
  const raw: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (!k.startsWith("$ACTION") && typeof v === "string") raw[k] = v;

  const referer = (await headers()).get("referer");
  let sentFrom: string | null = null;
  try {
    if (referer) sentFrom = new URL(referer).pathname;
  } catch {
    sentFrom = null;
  }

  const parsed = parseRequest(raw, sentFrom);
  if (!parsed.ok) return { status: "invalid", errors: parsed.errors, values: parsed.values };
  // A filled-in trap field means a bot: thank it and send nothing.
  if (parsed.spam) return { status: "sent" };
  try {
    await postRequest(parsed.ticket);
    return { status: "sent" };
  } catch (e) {
    console.error("contact request not sent:", e instanceof Error ? e.message : e);
    return { status: "failed", values: parsed.values };
  }
}
