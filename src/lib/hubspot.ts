import "server-only";
import type { Ticket } from "./requests";

/**
 * Creates editor tickets in HubSpot from the contact form. Needs a HubSpot private app
 * whose only scope is writing tickets, plus the pipeline and first stage requests go to.
 * All three are set in the deployment's environment and never sent to the browser.
 */
const TOKEN = (process.env.HUBSPOT_TICKETS_TOKEN || "").trim();
const PIPELINE = (process.env.HUBSPOT_TICKET_PIPELINE || "").trim();
const STAGE = (process.env.HUBSPOT_TICKET_STAGE || "").trim();

export const hasRequestForm = Boolean(TOKEN && PIPELINE && STAGE);

export async function createTicket(ticket: Ticket): Promise<void> {
  if (!hasRequestForm) throw new Error("HubSpot tickets are not configured");
  const res = await fetch("https://api.hubapi.com/crm/v3/objects/tickets", {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      properties: { subject: ticket.subject, content: ticket.content, hs_pipeline: PIPELINE, hs_pipeline_stage: STAGE },
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`HubSpot answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
}
