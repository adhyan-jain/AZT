import type { Metadata } from "next";
import AdminShell from "@/components/admin/admin-shell";
import AdminGuard from "./AdminGuard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Editor Desk",
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <AdminGuard>
      <AdminShell>{children}</AdminShell>
    </AdminGuard>
  );
}
