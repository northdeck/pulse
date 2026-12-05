import type {
  ComponentGroup,
  DayStatus,
  Status,
  UptimeDay,
  UptimeObservation,
} from "@/types/index";

export const UPTIME_WINDOW_DAYS = 30;

export function statusLabel(status: Status) {
  switch (status) {
    case "operational":
      return "Operational";
    case "degraded":
      return "Partial Loss of Status";
    case "down":
      return "Down";
    case "unknown":
      return "No data";
  }
}

export function statusGroupAnchorId(category: string) {
  const slug = category
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `group-${slug || "services"}`;
}

export function makeUptimeDays(
  observations: UptimeObservation[],
  referenceDate = new Date(),
  days = UPTIME_WINDOW_DAYS
): UptimeDay[] {
  const byDate = new Map(observations.map((observation) => [observation.date, observation]));
  const end = Date.UTC(
    referenceDate.getUTCFullYear(),
    referenceDate.getUTCMonth(),
    referenceDate.getUTCDate()
  );

  return Array.from({ length: days }, (_, index) => {
    const date = new Date(end - (days - index - 1) * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const observation = byDate.get(date);
    return {
      date,
      checks: observation?.checks ?? 0,
      operationalChecks: observation?.operationalChecks ?? 0,
      percent:
        observation && observation.checks > 0
          ? (observation.operationalChecks / observation.checks) * 100
          : null,
    };
  });
}

export function aggregateStatus(statuses: Status[]): Status {
  if (statuses.length === 0) return "unknown";
  if (statuses.every((status) => status === "operational")) return "operational";
  if (statuses.every((status) => status === "down")) return "down";
  return "degraded";
}

export function groupUptime(group: ComponentGroup): number | null {
  const vals = group.components
    .map((component) => uptimeAvailability(component.uptime))
    .filter((percent): percent is number => percent !== null);
  if (!vals.length) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

export function uptimeAvailability(days: UptimeDay[]): number | null {
  const checks = days.reduce((total, day) => total + (day.checks ?? 0), 0);
  if (checks === 0) return null;
  const operationalChecks = days.reduce(
    (total, day) => total + (day.operationalChecks ?? 0),
    0
  );
  return (operationalChecks / checks) * 100;
}

export function averageAvailability(values: Array<number | null>): number | null {
  const observed = values.filter((value): value is number => value !== null);
  return observed.length
    ? observed.reduce((total, value) => total + value, 0) / observed.length
    : null;
}

export function aggregateDays(
  group: ComponentGroup,
  targetPercent = 99.9
): UptimeDay[] {
  const length = Math.max(...group.components.map((c) => c.uptime.length), 0);
  return Array.from({ length }, (_, i) => {
    const date = group.components[0]?.uptime[i]?.date ?? "";
    const vals = group.components
      .map((c) => c.uptime[i]?.percent)
      .filter((p): p is number => p !== null && p !== undefined);
    const percent = averageAvailability(vals);
    return {
      date,
      percent,
      status: dayStatus(percent, targetPercent),
    };
  });
}

export function dayStatus(percent: number | null, targetPercent = 99.9): DayStatus {
  if (percent === null) return "empty";
  if (percent >= targetPercent) return "up";
  if (percent >= Math.min(95, targetPercent)) return "degraded";
  return "down";
}
