/** Shown instead of data when the deployment has no Supabase connection. */
export function NotConfigured({ what = "data" }: { what?: string }) {
  return (
    <div className="border border-dashed border-rule p-6 text-sm">
      <p className="label text-accent">Not configured</p>
      <p className="mt-2 max-w-xl text-muted-strong">
        This deployment is not connected to a database yet, so no {what} can be shown. Set <code className="mono">NEXT_PUBLIC_SUPABASE_URL</code>{" "}
        and <code className="mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> (see the README configuration checklist). Cyberattacks.fyi never shows
        placeholder or sample incidents.
      </p>
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="border-t border-rule py-10">
      <p className="text-lg">{title}</p>
      {children && <div className="mt-2 max-w-xl text-sm text-muted-strong">{children}</div>}
    </div>
  );
}
