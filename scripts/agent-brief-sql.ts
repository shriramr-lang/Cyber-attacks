// Prints the SQL that defines agent.instructions() from the current extraction
// prompt and schema. Save the output as a new migration after changing either:
//   deno run scripts/agent-brief-sql.ts > supabase/migrations/<timestamp>_agent_brief.sql
import { agentBriefSql } from "../supabase/functions/_shared/agent-brief.ts";

console.log(agentBriefSql());
