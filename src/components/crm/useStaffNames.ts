// BF_PORTAL_UI_REVIEW_v1 - staff names by user id (from BF-Server's team list), for showing an owner by name.
import { useEffect, useState } from "react";
import { api } from "@/api";

export function useStaffNames(enabled: boolean): Record<string, string> {
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!enabled) return;
    void api<{ users?: Array<{ id: string; name: string }> }>("/api/team/users")
      .then((r) => setNames(Object.fromEntries((r?.users ?? []).map((u) => [u.id, u.name]))))
      .catch(() => setNames({}));
  }, [enabled]);
  return names;
}
