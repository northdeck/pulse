import { io } from "next/cache";
import { Suspense } from "react";
import { getIncidents } from "@/lib/status/incidents/store";
import { IncidentHistoryList } from "../incidents/IncidentHistoryList";
import { IncidentPageShell } from "../incidents/IncidentPageShell";

const historyWindowMs = 30 * 24 * 60 * 60 * 1000;

async function getHistoryData() {
  const now = Date.now();
  const cutoff = now - historyWindowMs;
  const incidents = (await getIncidents()).filter((incident) => {
    const startedAt = Date.parse(incident.startedAt);
    return startedAt >= cutoff && startedAt <= now;
  });
  return {
    incidents,
    since: new Date(cutoff).toISOString(),
  };
}

export default function HistoryPage() {
  return (
    <Suspense fallback={<IncidentHistoryFallback />}>
      <IncidentHistoryContent />
    </Suspense>
  );
}

async function IncidentHistoryContent() {
  await io();
  const { incidents, since } = await getHistoryData();

  return (
    <IncidentPageShell
      title="Incident history"
      description="A record of incidents reported in the last 30 days."
      backHref="/"
      backLabel="Back to status"
    >
      <IncidentHistoryList initialIncidents={incidents} since={since} />
    </IncidentPageShell>
  );
}

function IncidentHistoryFallback() {
  return (
    <IncidentPageShell
      title="Incident history"
      description="A record of incidents reported in the last 30 days."
      backHref="/"
      backLabel="Back to status"
    >
      <div
        role="status"
        aria-label="Loading incident history"
        className="mt-8 space-y-3"
      >
        <div className="h-4 w-32 animate-pulse rounded bg-white/[0.06]" />
        <div className="h-20 rounded-lg bg-white/[0.04]" />
        <div className="h-20 rounded-lg bg-white/[0.04]" />
      </div>
    </IncidentPageShell>
  );
}
