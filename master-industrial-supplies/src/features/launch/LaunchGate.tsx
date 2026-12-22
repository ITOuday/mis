import { useEffect, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/features/auth/useAuth";
import { fetchStaffRole } from "@/features/admin/catalog/service";
import {
  LaunchRestrictedContext,
  PRELAUNCH_PATH,
  SITE_LAUNCHED,
  isOpenBeforeLaunch,
} from "./gate";

type StaffRoleOf = (userId: string) => Promise<string | null>;

const goTo = (to: string) => window.location.replace(to);

/**
 * Wraps every page. Before launch: open pages render for everyone (with the reduced header and
 * footer for non-staff); other pages render only for signed-in staff, and everyone else is sent
 * to the pre-launch page. On the server the visitor is unknown, so closed pages render nothing.
 */
export function LaunchGate({
  pathname,
  children,
  launched = SITE_LAUNCHED,
  staffRoleOf,
  redirect = goTo,
}: {
  pathname: string;
  children: ReactNode;
  launched?: boolean;
  staffRoleOf?: StaffRoleOf;
  redirect?: (to: string) => void;
}) {
  const { client, user, loading } = useAuth();
  const roleOf: StaffRoleOf | null =
    staffRoleOf ?? (client ? (id) => fetchStaffRole(client, id) : null);
  const role = useQuery({
    queryKey: ["admin", "access", user?.id],
    queryFn: () => roleOf!(user!.id),
    enabled: !launched && !!user && !!roleOf,
    staleTime: 5 * 60 * 1000,
  });
  const open = launched || isOpenBeforeLaunch(pathname);
  const deciding = loading || (!!user && !!roleOf && role.isPending);
  const staff = !!user && !!role.data;
  const sendAway = !launched && !open && !deciding && !staff;

  useEffect(() => {
    if (sendAway) redirect(PRELAUNCH_PATH);
  }, [sendAway, redirect]);

  if (launched) return <>{children}</>;
  if (open)
    return (
      <LaunchRestrictedContext.Provider value={!staff}>
        {children}
      </LaunchRestrictedContext.Provider>
    );
  if (staff) return <>{children}</>;
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <p role="status" className="text-sm text-muted-foreground">
        …
      </p>
    </div>
  );
}
