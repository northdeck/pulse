"use client";

import Link from "next/link";
import type { Incident } from "@/types/incident";
import { formatIncidentDateTime, incidentStatusLabel } from "./format";
import { useIncidentStream } from "./useIncidentStream";

export function IncidentHistoryList({
  initialIncidents,
  since,
}: {
  initialIncidents: Incident[];
  since: string;
}) {
  const streamedIncidents = useIncidentStream(initialIncidents);
  const cutoff = Date.parse(since);
  const incidents = streamedIncidents
    .filter((incident) => Date.parse(incident.startedAt) >= cutoff)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));

  if (incidents.length === 0) {
    return (
      <section
        role="status"
        aria-live="polite"
        className="mt-8 rounded-lg border border-(--sp-line) bg-(--sp-card) px-5 py-6"
      >
        <h2 className="text-sm font-semibold text-(--sp-strong)">
          No incidents in the last 30 days
        </h2>
        <p className="mt-1.5 text-xs leading-5 text-(--sp-muted)">
          There have been no reported incidents during this period.
        </p>
      </section>
    );
  }

  return (
    <section aria-label="Incidents from the last 30 days" className="mt-8">
      <p className="mb-3 text-xs text-(--sp-muted)">
        {incidents.length} {incidents.length === 1 ? "incident" : "incidents"}{" "}
        in the last 30 days
      </p>
      <ol className="space-y-3">
        {incidents.map((incident) => {
          const active = incident.status !== "resolved";
          const latestUpdate = incident.updates[incident.updates.length - 1];
          return (
            <li key={incident.id}>
              <Link
                href={`/incidents/${encodeURIComponent(incident.id)}`}
                className="group block overflow-hidden rounded-lg border border-(--sp-line) bg-(--sp-card) transition-colors hover:border-[#46546e] hover:bg-(--sp-sunken) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5eead4]"
              >
                <div
                  className={`flex min-h-11 items-center justify-between gap-3 border-b border-(--sp-line) px-4 ${
                    active ? "bg-red-500/5" : "bg-[#0e9f8e]/5"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className={`size-2 shrink-0 rounded-full ${
                        active ? "bg-red-500" : "bg-(--sp-accent)"
                      }`}
                      aria-hidden="true"
                    />
                    <span className="truncate text-sm font-semibold text-(--sp-strong)">
                      {incident.title}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 text-[11px] ${
                      active ? "text-red-300" : "text-(--sp-accent)"
                    }`}
                  >
                    {incidentStatusLabel(incident.status)}
                  </span>
                </div>
                <div className="px-4 py-3">
                  <p className="text-xs leading-5 text-(--sp-strong)">
                    {latestUpdate?.message ?? "No update details available."}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-(--sp-muted)">
                    <span>
                      {incident.serviceName} <span aria-hidden="true">·</span>{" "}
                      {incident.category}
                    </span>
                    <time dateTime={incident.updatedAt}>
                      Updated {formatIncidentDateTime(incident.updatedAt)}
                    </time>
                  </div>
                </div>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
