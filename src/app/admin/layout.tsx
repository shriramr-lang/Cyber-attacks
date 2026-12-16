import type { Metadata } from "next";
import { AdminGate } from "@/components/admin/AdminProvider";
import { DEMO_MODE, hasSheet } from "@/lib/config";

export const metadata: Metadata = {
  title: "Editorial dashboard",
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="container-page pb-28 pt-10">
      {DEMO_MODE ? (
        <div className="mx-auto max-w-md py-16">
          <p className="label text-accent">Editorial dashboard</p>
          <h1 className="mt-3 text-3xl tracking-tight">Not available in the demo</h1>
          <p className="mt-4 text-sm leading-relaxed text-muted-strong">
            This is a demonstration with fictional records, so the editorial dashboard is switched off. On the real site, editors sign in here
            to review the queue, correct records, manage sources and publish the Daily Briefing.
          </p>
        </div>
      ) : hasSheet ? (
        <SheetNotice />
      ) : (
        <AdminGate>{children}</AdminGate>
      )}
    </div>
  );
}

/** With the Google Sheet backend, editors work in the sheet itself. */
function SheetNotice() {
  const editUrl = process.env.SHEET_EDIT_URL;
  return (
    <div className="mx-auto max-w-xl py-16">
      <p className="label text-accent">Editorial dashboard</p>
      <h1 className="mt-3 text-3xl tracking-tight">Editing happens in the Google Sheet</h1>
      <div className="mt-4 space-y-3 text-sm leading-relaxed text-muted-strong">
        <p>
          New reports are extracted every morning by a scheduled Claude task and written to the project&apos;s Google Sheet. Editors with access
          to the sheet review and correct records there:
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>incidents</strong>: set <code className="mono">status</code> to <code className="mono">published</code>,{" "}
            <code className="mono">review</code> or <code className="mono">rejected</code>. Records waiting for a decision have a{" "}
            <code className="mono">review_note</code>.
          </li>
          <li>
            <strong>feeds</strong>: add, pause or remove sources.
          </li>
          <li>
            <strong>runs</strong> and <strong>queue</strong>: what each daily run did, and the articles still waiting.
          </li>
        </ul>
        <p>The website picks up changes within five minutes.</p>
      </div>
      {editUrl && /^https:\/\/docs\.google\.com\//.test(editUrl) && (
        <a href={editUrl} className="mt-6 inline-block border border-rule px-4 py-2 text-sm" rel="noreferrer">
          Open the sheet
        </a>
      )}
    </div>
  );
}
