"use client";

import { useState } from "react";
import type { ComponentGroup as Group } from "@/types/index";
import {
  aggregateDays,
  aggregateStatus,
  groupUptime,
  statusLabel,
  statusGroupAnchorId,
  uptimeAvailability,
} from "@/lib/status/shared/helpers";
import { UptimeBars } from "./UptimeBars";
import { StatusDot } from "./StatusDot";

export function ComponentGroup({
  group,
  targetPercent,
}: {
  group: Group;
  targetPercent: number;
}) {
  const [open, setOpen] = useState(false);
  const avg = groupUptime(group);
  const belowTarget = avg !== null && avg < targetPercent;
  const status = aggregateStatus(group.components.map((component) => component.status));
  const groupAnchor = statusGroupAnchorId(group.name);
  const listId = `${groupAnchor}-components`;

  return (
    <li
      id={groupAnchor}
      className="border-t border-(--sp-line) first:border-t-0"
    >
      <div className="px-4 py-2.5">
        <div className="flex h-6 items-center gap-2">
          <StatusDot status={status} />
          <span className="min-w-0 truncate text-[11px] font-medium text-(--sp-strong)">
            {group.name}
          </span>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls={listId}
            className="flex cursor-pointer items-center gap-0.5 rounded text-[11px] text-(--sp-muted) hover:text-(--sp-strong)"
          >
            {group.components.length} component
            {group.components.length === 1 ? "" : "s"}
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              className={`size-3.5 transition-transform ${open ? "rotate-90" : ""}`}
              aria-hidden
            >
              <path d="m9 18 6-6-6-6" />
            </svg>
          </button>
          <span className="ml-auto shrink-0 text-[11px] text-(--sp-muted)">
            {avg === null
              ? "—"
              : `${avg.toFixed(3)}% availability${belowTarget ? " · below target" : ""}`}
          </span>
        </div>
        <UptimeBars
          days={aggregateDays(group, targetPercent)}
          targetPercent={targetPercent}
          label={avg === null ? "no data" : `${avg.toFixed(3)}% availability`}
        />
      </div>

      <div
        id={listId}
        aria-hidden={!open}
        className={`grid overflow-hidden transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${
          open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
        }`}
      >
        <ul className="min-h-0 overflow-hidden border-t border-(--sp-line) bg-(--sp-sunken)">
          {group.components.map((c, i) => {
            const uptime = uptimeAvailability(c.uptime);
            const belowTarget = uptime !== null && uptime < targetPercent;
            const observedDates = c.uptime.filter((day) => (day.checks ?? 0) > 0).length;
            return (
              <li
                key={c.key}
                className={`py-3 pr-4 pl-8 ${i > 0 ? "border-t border-(--sp-line)" : ""}`}
              >
                <div className="flex h-7 items-center gap-2">
                  <StatusDot status={c.status} />
                  <span className="min-w-0 truncate text-[11px] font-medium text-(--sp-strong)">
                    {c.label}
                  </span>
                  <span
                    className={`shrink-0 text-[11px] ${
                      c.status === "operational"
                        ? "text-(--sp-accent)"
                        : c.status === "degraded"
                        ? "text-amber-600"
                        : c.status === "down"
                        ? "text-red-600"
                        : "text-(--sp-muted)"
                    }`}
                  >
                    {statusLabel(c.status)}
                  </span>
                  {c.status === "operational" && c.responseMs !== undefined && (
                    <span
                      className="text-[11px] tabular-nums text-(--sp-muted)"
                      title="Last response time"
                    >
                      {c.responseMs} ms
                    </span>
                  )}
                  <span className="ml-auto shrink-0 text-[11px] text-(--sp-muted)">
                    {uptime === null
                      ? "—"
                      : `${uptime.toFixed(3)}% availability · ${observedDates}/${c.uptime.length} dates${
                          belowTarget ? " · below target" : ""
                        }`}
                  </span>
                </div>
                <UptimeBars
                  days={c.uptime}
                  targetPercent={targetPercent}
                  label={uptime === null ? "no data" : `${uptime.toFixed(3)}% availability`}
                />
              </li>
            );
          })}
        </ul>
      </div>
    </li>
  );
}
