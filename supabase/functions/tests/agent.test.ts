// The scheduled Claude task reads its instructions from agent.instructions().
// They must match the prompt and schema the API path uses.
import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import { agentBrief, agentBriefSql } from "../_shared/agent-brief.ts";
import { EXTRACTION_SYSTEM_PROMPT } from "../_shared/extraction.ts";

const migrations = new URL("../../migrations/", import.meta.url);

Deno.test("the brief carries the API prompt and the result schema", () => {
  const brief = agentBrief();
  assert(brief.includes(EXTRACTION_SYSTEM_PROMPT));
  for (const key of ["item_id", "classification", "incidents", "advisory", "organisation_name", "attribution_basis"]) {
    assert(brief.includes(`"${key}"`), `schema key ${key}`);
  }
  assert(brief.includes("agent.next_batch") && brief.includes("agent.submit") && brief.includes("agent.process_now"));
});

Deno.test("the latest migration defining agent.instructions() matches the current brief", () => {
  const files = [...Deno.readDirSync(migrations)].map((e) => e.name).filter((n) => n.endsWith(".sql")).sort();
  const defining = files.filter((n) => Deno.readTextFileSync(new URL(n, migrations)).includes("function agent.instructions()"));
  assert(defining.length > 0, "no migration defines agent.instructions()");
  const latest = Deno.readTextFileSync(new URL(defining.at(-1)!, migrations));
  assert(
    latest.includes(agentBriefSql()),
    `${defining.at(-1)} is out of date: run deno run scripts/agent-brief-sql.ts > supabase/migrations/<timestamp>_agent_brief.sql`,
  );
  assertEquals(agentBriefSql().split("$brief$").length, 3, "one dollar-quoted body");
});
