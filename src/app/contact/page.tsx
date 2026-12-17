import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { RequestForm } from "@/components/RequestForm";
import { StaticPage } from "@/components/StaticPage";
import { CONTACT_EMAIL } from "@/lib/config";
import { hasRequestForm } from "@/lib/slack";
import { recordIdFrom } from "@/lib/requests";

export const metadata: Metadata = pageMetadata({
  title: "Contact",
  description: "Report a missing incident or request a correction to a Cyberattacks.fyi record.",
  path: "/contact",
});

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function ContactPage({ searchParams }: { searchParams: SP }) {
  if (!hasRequestForm) return <EmailOnly />;
  const sp = await searchParams;
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const record = recordIdFrom(first(sp.record)) ?? "";
  const kind = first(sp.type) === "correction" || record ? "correction" : "missing";
  return (
    <>
      <StaticPage title="Contact" lead="Tell us about an attack we have missed, or a record that needs correcting.">
        <p>An editor checks every request against the link you send. Nothing is published or changed without a public source.</p>
        <p>Please do not send stolen data, credentials or personal information. It will be deleted without being read.</p>
      </StaticPage>
      <div className="container-page">
        <div className="max-w-[42rem]">
          <RequestForm initialKind={kind} initialRecord={record} />
        </div>
      </div>
    </>
  );
}

/** Shown until the Slack webhook is set. */
function EmailOnly() {
  return (
    <StaticPage title="Contact" lead="Corrections, missing incidents and source suggestions are welcome.">
      {CONTACT_EMAIL ? (
        <p>
          Email{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="mono">
            {CONTACT_EMAIL}
          </a>
          .
        </p>
      ) : (
        <p className="text-muted-strong">A contact address has not been configured for this deployment yet.</p>
      )}
      <h2>When writing in</h2>
      <ul>
        <li>For a correction, include the record ID (for example <span className="mono">CA-000123</span>) and a link to the source that supports the change.</li>
        <li>To suggest an incident, send a link to public reporting that names the affected organisation.</li>
        <li>To suggest a source, include its feed or API address and a note on its reliability.</li>
      </ul>
      <p>Please do not send stolen data, credentials or personal information. It will be deleted without being read.</p>
    </StaticPage>
  );
}
