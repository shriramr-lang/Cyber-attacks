import type { Metadata } from "next";
import { StaticPage } from "@/components/StaticPage";
import { CONTACT_EMAIL } from "@/lib/config";

export const metadata: Metadata = {
  title: "Contact",
  description: "Report an error, request a correction or suggest a source for Cyberattacks.fyi.",
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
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
