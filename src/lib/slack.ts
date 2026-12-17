import "server-only";
import { slackMessage, type Ticket } from "./requests";

/**
 * Posts contact form requests to a Slack channel through an incoming webhook.
 * The webhook address is a secret: it is set in the deployment's environment as
 * SLACK_REQUESTS_WEBHOOK_URL and never sent to the browser. Without it the
 * contact page shows guidance in place of the form.
 */
const WEBHOOK = (process.env.SLACK_REQUESTS_WEBHOOK_URL || "").trim();

export const hasRequestForm = /^https:\/\/hooks\.slack\.com\/\S+$/.test(WEBHOOK);

export async function postRequest(ticket: Ticket): Promise<void> {
  if (!hasRequestForm) throw new Error("The Slack webhook is not configured");
  const res = await fetch(WEBHOOK, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(slackMessage(ticket)),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  // Slack answers "ok" on success; anything else names the problem (for example no_service).
  if (!res.ok) throw new Error(`Slack answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
}
