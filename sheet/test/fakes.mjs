// In-memory fakes of the Apps Script services Code.gs uses, and a loader that
// runs Code.gs against them. Used by code.test.mjs and serve.mjs.
import { readFileSync } from "node:fs";
import vm from "node:vm";

export const KEY = "test-key-0123456789abcdefghijklmnop";
const code = readFileSync(new URL("../Code.gs", import.meta.url), "utf8");

/** Stores a value the way Sheets does when a script writes it. */
function asSheetsStores(v) {
  if (typeof v !== "string") return v;
  if (v.startsWith("'")) return v.slice(1);
  if (v.startsWith("=") || v.startsWith("+")) throw new Error(`a formula was written: ${v}`);
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return new Date(`${v}T00:00:00Z`);
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  if (/^(true|false)$/i.test(v)) return v.toLowerCase() === "true";
  return v;
}

class FakeSheet {
  constructor(name) { this.name = name; this.cells = []; }
  width() { return Math.max(1, ...this.cells.map((r) => r.length)); }
  getDataRange() {
    return { getValues: () => (this.cells.length ? this.cells.map((r) => Array.from({ length: this.width() }, (_, i) => r[i] ?? "")) : [[""]]) };
  }
  getLastRow() { return this.cells.length; }
  set(r, c, v) {
    while (this.cells.length < r) this.cells.push([]);
    const row = this.cells[r - 1];
    while (row.length < c) row.push("");
    row[c - 1] = asSheetsStores(v);
  }
  getRange(row, col) {
    return {
      setValues: (vals) => vals.forEach((r, i) => r.forEach((v, j) => this.set(row + i, col + j, v))),
      setValue: (v) => this.set(row, col, v),
    };
  }
  setFrozenRows() {}
  /** Test helper: the tab as objects keyed by header. */
  objects() {
    const [header, ...rows] = this.cells;
    return rows.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ""])));
  }
}

export function makeContext(responses) {
  const sheets = new Map();
  const spreadsheet = {
    getSheetByName: (n) => sheets.get(n) ?? null,
    insertSheet: (n) => { const s = new FakeSheet(n); sheets.set(n, s); return s; },
    getSpreadsheetTimeZone: () => "Etc/UTC",
  };
  const triggers = [];
  const fetched = [];
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => spreadsheet },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: (s) => ({ body: s, setMimeType() { return this; } }) },
    Utilities: { formatDate: (d) => d.toISOString().slice(0, 10) },
    ScriptApp: {
      getProjectTriggers: () => triggers,
      newTrigger: (fn) => { const t = { fn, getHandlerFunction: () => fn }; const chain = { timeBased: () => chain, everyDays: () => chain, atHour: () => chain, create: () => { triggers.push(t); return t; } }; return chain; },
    },
    UrlFetchApp: {
      fetch: (url) => {
        fetched.push(url);
        const hit = Object.entries(responses).find(([prefix]) => url.startsWith(prefix));
        return { getResponseCode: () => (hit ? 200 : 404), getContentText: () => (hit ? hit[1] : "not found") };
      },
      fetchAll: (requests) => requests.map((r) => ctx.UrlFetchApp.fetch(r.url, r)),
    },
  };
  vm.createContext(ctx);
  vm.runInContext(code.replace("const WRITE_KEY = '';", `const WRITE_KEY = '${KEY}';`) +
    "\n;globalThis.api = { doGet, doPost, collect, setup, parseFeed_, canonicalUrl_, cell_, readTable_, articleText_ };", ctx);
  return { api: ctx.api, sheets, triggers, fetched, ctx };
}

export const post = (api, body) => JSON.parse(api.doPost({ postData: { contents: JSON.stringify({ key: KEY, ...body }) } }).body);
export const get = (api, view) => JSON.parse(api.doGet({ parameter: { view } }).body);
