"use client";

import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  Layers3,
  Monitor,
} from "lucide-react";
import type { Incident } from "@/types/incident";
import { formatIncidentDateTime, incidentStatusLabel } from "./format";
import { useIncidentStream } from "./useIncidentStream";

export function IncidentDetail({
  initialIncident,
}: {
  initialIncident: Incident;
}) {
  const streamedIncidents = useIncidentStream([initialIncident]);
  const incident = streamedIncidents.find(
    (item) => item.id === initialIncident.id
  );
  if (!incident) {
    return (
      <section
        role="status"
        aria-live="polite"
        className="mt-6 rounded-md border border-(--sp-line) bg-(--sp-card) p-4"
      >
        <h2 className="text-[13px] font-semibold text-(--sp-strong)">
          Incident removed
        </h2>
        <p className="mt-1 text-[11px] leading-[18px] text-(--sp-muted)">
          This incident was deleted or is no longer available.
        </p>
      </section>
    );
  }

  const updates = [...incident.updates].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
  const latestUpdate = updates[0];
  const resolved = incident.status === "resolved";
  const StatusIcon = resolved ? CheckCircle2 : AlertCircle;

  return (
    <div className="mt-6 space-y-3">
      <section
        role="status"
        aria-live="polite"
        className={`rounded-md border border-l-4 p-4 ${
          resolved
            ? "border-(--sp-line) border-l-(--sp-accent) bg-(--sp-card)"
            : "border-(--sp-line) border-l-amber-400 bg-(--sp-card)"
        }`}
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <span
            className={`grid size-8 shrink-0 place-items-center rounded-full ${
              resolved
                ? "bg-(--sp-accent) text-[#061410]"
                : "bg-amber-400 text-[#1a1407]"
            }`}
            aria-hidden="true"
          >
            <StatusIcon size={18} strokeWidth={2.1} />
          </span>
          <div className="min-w-0 flex-1">
            <h2
              className={`text-[13px] font-semibold ${
                resolved ? "text-(--sp-accent)" : "text-amber-200"
              }`}
            >
              {incidentStatusLabel(incident.status)}
            </h2>
            <p className="mt-1 text-[11px] leading-[18px] text-(--sp-strong)">
              {latestUpdate?.message ?? "Our team is looking into this incident."}
            </p>
          </div>
          <div className="border-t border-white/10 pt-3 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-5">
            <p className="text-[11px] text-(--sp-muted)">Started</p>
            <time
              dateTime={incident.startedAt}
              className="mt-1 block text-xs font-medium text-(--sp-strong)"
            >
              {formatIncidentDateTime(incident.startedAt)}
            </time>
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-md border border-(--sp-line) bg-(--sp-card)">
        <header className="flex items-center gap-2.5 border-b border-(--sp-line) px-4 py-3">
          <Layers3
            size={15}
            strokeWidth={1.8}
            className="text-(--sp-muted)"
            aria-hidden="true"
          />
          <h2 className="text-[13px] font-semibold text-(--sp-strong)">
            Affected service
          </h2>
        </header>
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="grid size-8 shrink-0 place-items-center rounded-md border border-cyan-400/15 bg-cyan-500/10 text-cyan-200"
              aria-hidden="true"
            >
              <Monitor size={16} strokeWidth={1.8} />
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-(--sp-strong)">
                {incident.serviceName}
              </p>
              <p className="mt-0.5 text-[11px] text-(--sp-muted)">
                {incident.category}
              </p>
            </div>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-[11px] font-medium ${
              resolved
                ? "bg-(--sp-accent)/10 text-(--sp-accent)"
                : "bg-amber-400/10 text-amber-200"
            }`}
          >
            {incidentStatusLabel(incident.status)}
          </span>
        </div>
      </section>

      <section className="overflow-hidden rounded-md border border-(--sp-line) bg-(--sp-card)">
        <header className="flex items-center gap-2.5 border-b border-(--sp-line) px-4 py-3">
          <Clock3
            size={15}
            strokeWidth={1.8}
            className="text-(--sp-muted)"
            aria-hidden="true"
          />
          <h2 className="text-[13px] font-semibold text-(--sp-strong)">
            Updates
          </h2>
        </header>
        {updates.length === 0 ? (
          <p className="px-4 py-4 text-[11px] text-(--sp-muted)">
            No updates have been posted.
          </p>
        ) : (
          <ol className="px-4 py-4">
            {updates.map((update, index) => (
              <li
                key={`${update.createdAt}-${index}`}
                className="relative pb-4 pl-6 last:pb-0"
              >
                {index < updates.length - 1 && (
                  <span
                    className="absolute top-3 bottom-0 left-[5px] w-px bg-(--sp-line)"
                    aria-hidden="true"
                  />
                )}
                <span
                  className={`absolute top-1 left-0 size-2.5 rounded-full border-2 ${
                    index === 0
                      ? resolved
                        ? "border-(--sp-accent) bg-(--sp-accent)"
                        : "border-amber-400 bg-amber-400"
                      : "border-[#596579] bg-(--sp-card)"
                  }`}
                  aria-hidden="true"
                />
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h3 className="text-[11px] font-semibold text-(--sp-strong)">
                    {incidentStatusLabel(update.status)}
                  </h3>
                  <time
                    dateTime={update.createdAt}
                    className="text-[10px] text-(--sp-muted)"
                  >
                    {formatIncidentDateTime(update.createdAt)}
                  </time>
                </div>
                <p className="mt-1 text-[11px] leading-[17px] text-(--sp-muted)">
                  {update.message}
                </p>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
