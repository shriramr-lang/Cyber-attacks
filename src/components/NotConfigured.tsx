/** Shown instead of data when the deployment has no data source. */
export function NotConfigured({ what = "data" }: { what?: string }) {
  return (
    <div className="border border-dashed border-rule p-6 text-sm">
      <p className="label text-accent">Not configured</p>
      <p className="mt-2 max-w-xl text-muted-strong">
        This deployment is not connected to its data yet, so no {what} can be shown. Set <code className="mono">SHEET_API_URL</code> to the
        Google Sheet&apos;s web app URL (see sheet/README.md). Cyberattacks.fyi never shows placeholder or sample incidents.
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
