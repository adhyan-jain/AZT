"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "./messages";

/** Load failure with a retry that re-renders the server page. */
export function LoadError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Notice
      tone="error"
      action={
        <Button variant="secondary" busy={pending} onClick={onRetry ?? (() => start(() => router.refresh()))}>
          दोबारा कोशिश करें
        </Button>
      }
    >
      {message}
    </Notice>
  );
}
