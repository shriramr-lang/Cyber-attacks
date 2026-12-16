import type { ReactNode } from "react";

export function StaticPage({ title, lead, children }: { title: string; lead?: ReactNode; children: ReactNode }) {
  return (
    <div className="container-page pt-10 sm:pt-14">
      <header className="max-w-[42rem]">
        <h1 className="text-headline font-bold">{title}</h1>
        {lead && <p className="mt-3 text-lg text-muted-strong">{lead}</p>}
      </header>
      <div className="prose-editorial mt-8 max-w-[42rem] text-base leading-[1.7]">{children}</div>
    </div>
  );
}
