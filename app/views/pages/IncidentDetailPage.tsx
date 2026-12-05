import { io } from "next/cache";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getIncident } from "@/lib/status/incidents/store";
import { IncidentDetail } from "../incidents/IncidentDetail";
import { IncidentPageShell } from "../incidents/IncidentPageShell";

export default function IncidentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<IncidentDetailFallback />}>
      <IncidentDetailContent params={params} />
    </Suspense>
  );
}

async function IncidentDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await io();
  const { id } = await params;
  const incident = await getIncident(id);
  if (!incident) notFound();

  return (
    <IncidentPageShell
      title={incident.title}
      description={`${incident.serviceName} · ${incident.category}`}
      backHref="/history"
      backLabel="Incident history"
    >
      <IncidentDetail initialIncident={incident} />
    </IncidentPageShell>
  );
}

function IncidentDetailFallback() {
  return (
    <IncidentPageShell
      title="Loading incident"
      description="Fetching the latest incident details."
      backHref="/history"
      backLabel="Incident history"
    >
      <div
        role="status"
        aria-label="Loading incident details"
        className="mt-8 space-y-3"
      >
        <div className="h-4 w-full animate-pulse rounded bg-white/[0.06]" />
        <div className="h-4 w-4/5 animate-pulse rounded bg-white/[0.06]" />
        <div className="h-24 animate-pulse rounded-xl bg-white/[0.04]" />
      </div>
    </IncidentPageShell>
  );
}
