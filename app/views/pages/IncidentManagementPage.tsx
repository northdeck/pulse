import { io } from "next/cache";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { auth } from "@/auth";
import { hasPulseAdminRole } from "@/lib/auth/roles";
import { getIncidentPage } from "@/lib/status/incidents/store";
import { IncidentManagementPanel } from "./IncidentManagementPanel";

async function IncidentManagementContent() {
  await io();
  const session = await auth();
  if (!session?.user) redirect("/auth/login");
  if (!hasPulseAdminRole(session.user.roles)) {
    redirect("/auth/error?error=AccessDenied");
  }

  const initialPage = await getIncidentPage(100);
  return <IncidentManagementPanel initialPage={initialPage} />;
}

export default function IncidentManagementPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-5xl px-5 py-10 sm:px-6">
          <div className="h-8 w-64 animate-pulse rounded bg-white/[0.08]" />
          <div className="mt-4 h-4 w-96 max-w-full animate-pulse rounded bg-white/[0.05]" />
        </main>
      }
    >
      <IncidentManagementContent />
    </Suspense>
  );
}
