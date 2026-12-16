import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import Link from "next/link";
import { StaticPage } from "@/components/StaticPage";

export const metadata: Metadata = pageMetadata({
  title: "Disclaimer",
  description: "The limits of the Cyberattacks.fyi database and how to request a correction.",
  path: "/disclaimer",
});

export default function DisclaimerPage() {
  return (
    <StaticPage title="Disclaimer">
      <p>
        Cyberattacks.fyi summarises information that has already been made public by news organisations, researchers, companies and
        government bodies. Each record links to its sources, and those sources are the authority on what was reported.
      </p>
      <ul>
        <li>
          <strong>Publicly reported incidents only.</strong> The database is not a complete record of cyberattacks. Absence from it does not
          mean an organisation has not been attacked, and presence in it does not imply negligence.
        </li>
        <li>
          <strong>Alleged and reported incidents are not confirmed.</strong> Claims by criminal groups in particular are often exaggerated or
          false. Records are labelled accordingly.
        </li>
        <li>
          <strong>Automated processing.</strong> Records are extracted with the help of a language model and reviewed according to the{" "}
          <Link href="/methodology">methodology</Link>. Errors are possible. Figures such as affected counts and financial impact are as
          reported at the time and may change.
        </li>
        <li>
          <strong>No personal data.</strong> This site does not host, link to or describe the contents of stolen data, and never publishes
          personal information or credentials.
        </li>
        <li>
          <strong>Not advice.</strong> Nothing here is security, legal or investment advice.
        </li>
      </ul>
      <p>
        Organisations named in a record can request a correction or an update, for example when an incident has been resolved or a
        claim has been disproved. See <Link href="/contact">Contact</Link>.
      </p>
    </StaticPage>
  );
}
