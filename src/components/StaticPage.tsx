import type { ReactNode } from "react";

export function StaticPage({ title, lead, children }: { title: string; lead?: ReactNode; children: ReactNode }) {
  return (
    <div className="container-page pt-8">
      <header className="border-b-4 border-ink pb-6">
        <h1 className="text-headline font-bold">{title}</h1>
        {lead && <p className="mt-3 max-w-2xl text-xl">{lead}</p>}
      </header>
      <div className="prose-editorial mt-8 max-w-[42rem] text-[1.0625rem] leading-relaxed">{children}</div>
    </div>
  );
}
