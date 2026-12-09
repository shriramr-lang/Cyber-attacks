// Prints a scheduled task's prompt with the web app URL and write key filled
// in: sheet/DAILY_TASK.md (the daily run, the default), sheet/ENRICH_TASK.md
// (adds technical analysis to existing records) or sheet/REVISE_TASK.md
// (rewrites stored text to the editorial standard). The output contains the
// key, so never commit it; paste it only into the task.
//   node scripts/sheet-task-prompt.mjs <web-app-url> <file-holding-the-write-key> [daily|enrich|revise]
import { readFileSync } from "node:fs";

const [url, keyFile, kind = "daily"] = process.argv.slice(2);
const TEMPLATES = { daily: "DAILY_TASK.md", enrich: "ENRICH_TASK.md", revise: "REVISE_TASK.md" };
if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url ?? "") || !keyFile || !TEMPLATES[kind]) {
  console.error("usage: node scripts/sheet-task-prompt.mjs https://script.google.com/macros/s/<id>/exec <key-file> [daily|enrich|revise]");
  process.exit(1);
}
const key = readFileSync(keyFile, "utf8").trim();
if (!/^[\w-]{24,}$/.test(key)) throw new Error("The key file must hold the write key (24+ letters, digits, - or _).");
const body = (name) => {
  const text = readFileSync(new URL(`../sheet/${name}`, import.meta.url), "utf8");
  return text.slice(text.indexOf("\n---\n") + 5);
};
const prompt = body(TEMPLATES[kind])
  .replace("{{EDITORIAL_STANDARD}}", body("EDITORIAL_STANDARD.md").trimEnd())
  .replace("{{TECHNICAL_FIELDS}}", body("TECHNICAL_FIELDS.md").trimEnd());
if (/\{\{\w+\}\}/.test(prompt.replaceAll("{{SHEET_API_URL}}", "").replaceAll("{{WRITE_KEY}}", ""))) throw new Error("Unfilled placeholder in the template.");
process.stdout.write(prompt.replaceAll("{{SHEET_API_URL}}", url).replaceAll("{{WRITE_KEY}}", key));
