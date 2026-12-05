import type { IncidentStatus } from "@/types/incident";

const incidentDateFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  year: "numeric",
});

const incidentDateTimeFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
});

function formatDate(iso: string, formatter: Intl.DateTimeFormat) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : formatter.format(date);
}

export function formatIncidentDate(iso: string) {
  return formatDate(iso, incidentDateFormatter);
}

export function formatIncidentDateTime(iso: string) {
  return formatDate(iso, incidentDateTimeFormatter);
}

export function incidentStatusLabel(status: IncidentStatus) {
  return status.charAt(0).toUpperCase() + status.slice(1);
}
