import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { allows } from "@/lib/workflow";
import type { AllowedActions } from "@/types/api";

/** `can(action)` for the signed-in user. Everything is hidden until the list arrives. */
export function usePermissions() {
  const [list, setList] = useState<AllowedActions>();
  useEffect(() => {
    api.get<{ data: { allowedActions: AllowedActions } }>("/api/auth/permissions").then(
      (res) => setList(res.data.allowedActions),
      () => setList([]),
    );
  }, []);
  return (action: string) => allows(list, action);
}
