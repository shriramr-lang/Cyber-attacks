import { formatDateTime } from "@/lib/format";
import type { SiteStatus } from "@/lib/types";

/** Small data-freshness indicator for the navigation bar. */
export function RefreshIndicator({ status }: { status: SiteStatus | null }) {
  if (!status) return null;
  const last = status.last_refreshed_at ? new Date(status.last_refreshed_at) : null;
  const running = status.last_run_status === "running";
  const fresh = last ? Date.now() - last.getTime() < 26 * 3_600_000 : false;
  const text = running ? "Refreshing" : last ? `Updated ${formatDateTime(last)}` : "Awaiting first refresh";
  const title = running
    ? "The daily refresh is running now."
    : last
      ? fresh ? `Data refreshed ${formatDateTime(last)}. Refreshed every 24 hours.` : `Last refresh ${formatDateTime(last)} — more than a day ago.`
      : "No refresh has completed yet.";
  return (
    <span className="label inline-flex items-center gap-2 text-muted-strong" title={title}>
      <span
        aria-hidden="true"
        className={`inline-block h-1.5 w-1.5 rounded-full ${running ? "animate-pulse bg-accent" : fresh ? "bg-accent" : "bg-muted"}`}
      />
      <span className="sr-only">Data status: </span>
      <span className="hidden md:inline">{text}</span>
      <span className="md:hidden sr-only">{text}</span>
    </span>
  );
}
