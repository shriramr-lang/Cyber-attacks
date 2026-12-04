import type { Metadata } from "next";
import { AdminGate } from "@/components/admin/AdminProvider";

export const metadata: Metadata = {
  title: "Editorial dashboard",
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="container-page pb-28 pt-10">
      <AdminGate>{children}</AdminGate>
    </div>
  );
}
