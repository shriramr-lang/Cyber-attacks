import type { ReactNode } from "react";

/** Editorial section header: mono index number, title and an optional aside. */
export function SectionHeading({
  index,
  title,
  children,
  aside,
  id,
  as: Tag = "h2",
}: {
  index?: string;
  title: string;
  children?: ReactNode;
  aside?: ReactNode;
  id?: string;
  as?: "h1" | "h2";
}) {
  return (
    <div className="flex flex-col gap-4 border-t border-current/15 pt-5 md:flex-row md:items-end md:justify-between">
      <div className="max-w-3xl">
        {index && <p className="label mb-3 opacity-70">{index}</p>}
        <Tag id={id} className="text-2xl font-medium uppercase tracking-[-0.01em] sm:text-3xl">
          {title}
        </Tag>
        {children && <div className="mt-3 max-w-2xl text-[0.9375rem] leading-relaxed opacity-80">{children}</div>}
      </div>
      {aside && <div className="shrink-0">{aside}</div>}
    </div>
  );
}
