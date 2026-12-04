import type { Metadata } from "next";
import { AdminGate } from "@/components/admin/AdminProvider";
import { DEMO_MODE } from "@/lib/config";

export const metadata: Metadata = {
  title: "Editorial dashboard",
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="container-page pb-28 pt-10">
      {DEMO_MODE ? (
        <div className="mx-auto max-w-md py-16">
          <p className="label text-accent">Editorial dashboard</p>
          <h1 className="mt-3 text-3xl tracking-tight">Not available in the demo</h1>
          <p className="mt-4 text-sm leading-relaxed text-muted-strong">
            This is a demonstration with fictional records, so the editorial dashboard is switched off. On the real site, editors sign in here
            to review the queue, correct records, manage sources and publish the Daily Briefing.
          </p>
        </div>
      ) : (
        <AdminGate>{children}</AdminGate>
      )}
    </div>
  );
}
