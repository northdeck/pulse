"use client";

import Link from "next/link";
import { StatusDot } from "./StatusDot";
import { useIncidentStream } from "../incidents/useIncidentStream";

export function IncidentHistory({ now }: { now: string }) {
  const incidents = useIncidentStream([]);
  const cutoff = Date.parse(now) - 30 * 24 * 60 * 60 * 1000;
  const recentIncidents = incidents.filter(
    (incident) => Date.parse(incident.startedAt) >= cutoff
  );

  const latestIncident = recentIncidents[0];

  return (
    <section className="mt-6">
      <section
        role="status"
        aria-live="polite"
        className="overflow-hidden rounded-[6px] border border-(--sp-line) bg-(--sp-card)"
      >
        <div className="flex h-10 items-center gap-2 px-4">
          <StatusDot
            status={
              recentIncidents.some((incident) => incident.status !== "resolved")
                ? "down"
                : "operational"
            }
          />
          <h2 className="text-xs font-semibold tracking-[-0.0125em]">
            {latestIncident ? "Recent incidents" : "No recent incidents"}
          </h2>
          {recentIncidents.length > 0 && (
            <span className="ml-auto text-[10px] text-(--sp-muted)">
              {recentIncidents.length} in 30 days
            </span>
          )}
        </div>
        <div className="border-t border-(--sp-line) px-4 py-2.5 text-[11px] leading-5">
          {latestIncident ? (
            <>
              <p className="text-(--sp-strong)">{latestIncident.title}</p>
              <Link
                href={`/incidents/${encodeURIComponent(latestIncident.id)}`}
                className="mt-1 inline-flex text-(--sp-muted) underline decoration-(--sp-line) underline-offset-2 transition-colors hover:text-(--sp-strong)"
              >
                View incident details
              </Link>
            </>
          ) : (
            <p className="text-(--sp-muted)">
              There have been no recent incidents.
            </p>
          )}
        </div>
      </section>
    </section>
  );
}
