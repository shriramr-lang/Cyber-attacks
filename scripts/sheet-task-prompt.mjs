// Prints the daily scheduled task's prompt: sheet/DAILY_TASK.md with the web
// app URL and write key filled in. The output contains the key, so never
// commit it; paste it only into the scheduled task.
//   node scripts/sheet-task-prompt.mjs <web-app-url> <file-holding-the-write-key>
import { readFileSync } from "node:fs";

const [url, keyFile] = process.argv.slice(2);
if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url ?? "") || !keyFile) {
  console.error("usage: node scripts/sheet-task-prompt.mjs https://script.google.com/macros/s/<id>/exec <key-file>");
  process.exit(1);
}
const key = readFileSync(keyFile, "utf8").trim();
if (!/^[\w-]{24,}$/.test(key)) throw new Error("The key file must hold the write key (24+ letters, digits, - or _).");
const template = readFileSync(new URL("../sheet/DAILY_TASK.md", import.meta.url), "utf8");
const prompt = template.slice(template.indexOf("\n---\n") + 5);
process.stdout.write(prompt.replaceAll("{{SHEET_API_URL}}", url).replaceAll("{{WRITE_KEY}}", key));
