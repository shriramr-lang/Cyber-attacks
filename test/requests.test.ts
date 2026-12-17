// Run with: node --experimental-strip-types --test test/requests.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRequest, recordIdFrom, slackEscape, slackMessage, TRAP_FIELD } from "../src/lib/requests.ts";

test("a missing incident with a name and a link becomes a ticket", () => {
  const r = parseRequest({ kind: "missing", role: "press", organisation: "  Acme   Bank ", link: "https://news.example.com/acme", country: "India", details: "Ransomware.\r\n\r\n\r\n\r\nSystems down." }, "/contact");
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.spam, false);
  assert.equal(r.ticket.subject, "Missing incident: Acme Bank");
  assert.match(r.ticket.content, /From: Journalist or researcher/);
  assert.match(r.ticket.content, /Public reporting: https:\/\/news\.example\.com\/acme/);
  assert.match(r.ticket.content, /When: Not given/);
  assert.match(r.ticket.content, /Ransomware\.\n\nSystems down\./);
  assert.match(r.ticket.content, /Sent from: \/contact$/);
});

test("a missing incident needs an organisation and a web link", () => {
  const r = parseRequest({ kind: "missing", link: "javascript:alert(1)" });
  assert.equal(r.ok, false);
  if (r.ok) return;
  assert.ok(r.errors.organisation);
  assert.ok(r.errors.link);
  assert.equal(parseRequest({ kind: "missing", organisation: "Acme", link: "https://localhost/x" }).ok, false);
});

test("a correction needs a record ID, what is wrong and a supporting link", () => {
  const bad = parseRequest({ kind: "correction", record: "the SBI one", problem: "", evidence: "not a link" });
  assert.equal(bad.ok, false);
  if (bad.ok) return;
  assert.deepEqual(Object.keys(bad.errors).sort(), ["evidence", "problem", "record"]);

  const good = parseRequest({ kind: "correction", record: "https://cyberattacks-fyi.vercel.app/incidents/ca-000310-state-bank-of-india", problem: "SBI denied it.", evidence: "https://sbi.co.in/statement", role: "affected" });
  assert.equal(good.ok, true);
  if (!good.ok) return;
  assert.equal(good.ticket.subject, "Correction: CA-000310");
  assert.match(good.ticket.content, /From: I work for the affected organisation/);
  assert.match(good.ticket.content, /Record: CA-000310/);
});

test("unknown request types, roles and over-long answers are handled", () => {
  const r = parseRequest({ kind: "delete everything" });
  assert.equal(r.ok, false);
  if (!r.ok) assert.ok(r.errors.kind);

  const role = parseRequest({ kind: "missing", organisation: "Acme", link: "https://a.example/x", role: "admin" });
  assert.equal(role.ok, true);
  if (role.ok) assert.match(role.ticket.content, /From: Not given/);

  const long = parseRequest({ kind: "missing", organisation: "A".repeat(201), link: "https://a.example/x" });
  assert.equal(long.ok, false);
  if (!long.ok) assert.match(long.errors.organisation ?? "", /under 200 characters/);
});

test("control characters are removed and the trap field marks spam", () => {
  const r = parseRequest({ kind: "missing", organisation: "Acme\u0000\u001b[31m Corp", link: "https://a.example/x", [TRAP_FIELD]: "http://spam.example" });
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.spam, true);
  assert.equal(r.values.organisation, "Acme[31m Corp");
});

test("record IDs are found in IDs and links", () => {
  assert.equal(recordIdFrom("ca-000123"), "CA-000123");
  assert.equal(recordIdFrom("see /incidents/ca-001234-acme"), "CA-001234");
  assert.equal(recordIdFrom("CA-12"), null);
});

test("Slack messages escape links, mentions and channel alerts", () => {
  assert.equal(slackEscape("<!channel> & <https://evil.example|bank.com>"), "&lt;!channel&gt; &amp; &lt;https://evil.example|bank.com&gt;");
  assert.equal(slackEscape("ping @here and @Channel"), "ping @\u200Bhere and @\u200BChannel");

  const r = parseRequest({ kind: "missing", organisation: "Acme <!here>", link: "https://news.example.com/acme" }, "/contact");
  assert.equal(r.ok, true);
  if (!r.ok) return;
  const m = slackMessage(r.ticket);
  assert.equal(m.unfurl_links, false);
  assert.equal(m.unfurl_media, false);
  assert.match(m.text, /^\*Missing incident: Acme &lt;!here&gt;\*\n/);
  assert.match(m.text, /Public reporting: https:\/\/news\.example\.com\/acme/);
  assert.ok(!m.text.includes("<"));
});
