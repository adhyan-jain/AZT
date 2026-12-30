"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LoadingState, NoAccess } from "@/components/azt/messages";
import { buttonClass } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";

export default function AdminGuard({ children }: { children: React.ReactNode }) {
  const { user, loading, isAdmin } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace("/login");
    }
  }, [loading, user, router]);

  if (loading) {
    return (
      <div className="page-wrap py-8">
        <LoadingState />
      </div>
    );
  }

  if (!user) {
    return null;
  }

  if (!isAdmin) {
    return (
      <main className="page-wrap py-8">
        <NoAccess text="बदलाव चाहिए तो अख़बार के मालिक से कहें।">
          <Link href="/" className={buttonClass()}>
            वेबसाइट पर लौटें
          </Link>
        </NoAccess>
      </main>
    );
  }

  return <>{children}</>;
}
