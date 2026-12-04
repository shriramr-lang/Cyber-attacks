import type { ReactNode } from "react";

export function StaticPage({ eyebrow = "Cyberattacks.fyi", title, lead, children }: { eyebrow?: string; title: string; lead?: ReactNode; children: ReactNode }) {
  return (
    <div className="container-page pt-14">
      <header className="border-b border-ink pb-10">
        <p className="label text-muted-strong">{eyebrow}</p>
        <h1 className="mt-3 text-headline font-medium uppercase">{title}</h1>
        {lead && <p className="mt-5 max-w-2xl text-xl leading-relaxed text-muted-strong">{lead}</p>}
      </header>
      <div className="prose-editorial mt-10 max-w-[42rem] text-[1.0625rem] leading-relaxed">{children}</div>
    </div>
  );
}
