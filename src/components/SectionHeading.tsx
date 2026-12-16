import type { ReactNode } from "react";

/** Section header: the title, an optional note and an optional aside. */
export function SectionHeading({
  title,
  children,
  aside,
  id,
  as: Tag = "h2",
}: {
  title: string;
  children?: ReactNode;
  aside?: ReactNode;
  id?: string;
  as?: "h1" | "h2";
}) {
  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
      <div className="max-w-3xl">
        <Tag id={id} className="text-2xl font-bold">
          {title}
        </Tag>
        {children && <div className="mt-1.5 max-w-2xl text-[0.9375rem] text-muted-strong">{children}</div>}
      </div>
      {aside && <div className="shrink-0">{aside}</div>}
    </div>
  );
}
