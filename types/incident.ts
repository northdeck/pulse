export const incidentStatuses = [
  "investigating",
  "identified",
  "monitoring",
  "resolved",
] as const;

export type IncidentStatus = (typeof incidentStatuses)[number];

export interface IncidentUpdate {
  status: IncidentStatus;
  message: string;
  createdAt: string;
}

export interface Incident {
  id: string;
  serviceId: string;
  serviceName: string;
  category: string;
  title: string;
  status: IncidentStatus;
  startedAt: string;
  updatedAt: string;
  resolvedAt?: string;
  updates: IncidentUpdate[];
}

export function isIncidentStatus(value: unknown): value is IncidentStatus {
  return (
    typeof value === "string" &&
    incidentStatuses.includes(value as IncidentStatus)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isIncidentUpdate(value: unknown): value is IncidentUpdate {
  return (
    isRecord(value) &&
    isIncidentStatus(value.status) &&
    typeof value.message === "string" &&
    typeof value.createdAt === "string"
  );
}

export function isIncident(value: unknown): value is Incident {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.serviceId === "string" &&
    typeof value.serviceName === "string" &&
    typeof value.category === "string" &&
    typeof value.title === "string" &&
    isIncidentStatus(value.status) &&
    typeof value.startedAt === "string" &&
    typeof value.updatedAt === "string" &&
    (value.resolvedAt === undefined || typeof value.resolvedAt === "string") &&
    Array.isArray(value.updates) &&
    value.updates.every(isIncidentUpdate)
  );
}
