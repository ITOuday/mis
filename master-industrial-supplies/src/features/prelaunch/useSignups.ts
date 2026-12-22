import { useQuery } from "@tanstack/react-query";
import type { PrelaunchAdminApi } from "./service";

/** All pre-launch sign-ups (admins only; shared by the admin tab, its counter and Reports). */
export function usePrelaunchSignups(api: PrelaunchAdminApi | null) {
  return useQuery({
    queryKey: ["admin", "prelaunch"],
    queryFn: () => api!.list(),
    enabled: !!api,
  });
}
