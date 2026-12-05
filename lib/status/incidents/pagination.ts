import { Buffer } from "node:buffer";
import type { Incident } from "@/types/incident";

export const defaultIncidentPageSize = 25;
export const maxIncidentPageSize = 100;

export interface IncidentCursor {
  startedAt: string;
  id: string;
}

export function parseIncidentPageSize(value: string | null) {
  if (value === null) return defaultIncidentPageSize;
  if (!/^[1-9]\d*$/.test(value)) return undefined;

  const pageSize = Number(value);
  return pageSize <= maxIncidentPageSize ? pageSize : undefined;
}

export function parseIncidentCursor(value: string): IncidentCursor | undefined {
  if (!/^[A-Za-z0-9_-]{1,256}$/.test(value)) return undefined;

  try {
    const decoded: unknown = JSON.parse(
      Buffer.from(value, "base64url").toString("utf8")
    );
    if (
      typeof decoded !== "object" ||
      decoded === null ||
      !("startedAt" in decoded) ||
      !("id" in decoded) ||
      typeof decoded.startedAt !== "string" ||
      !Number.isFinite(Date.parse(decoded.startedAt)) ||
      typeof decoded.id !== "string" ||
      decoded.id.length === 0 ||
      decoded.id.length > 200
    ) {
      return undefined;
    }
    return { startedAt: decoded.startedAt, id: decoded.id };
  } catch {
    return undefined;
  }
}

export function encodeIncidentCursor(incident: Incident) {
  return Buffer.from(
    JSON.stringify({ startedAt: incident.startedAt, id: incident.id })
  ).toString("base64url");
}

export function paginateIncidents(
  incidents: Incident[],
  pageSize: number,
  cursor?: IncidentCursor
) {
  const afterCursor = cursor
    ? incidents.filter(
        (incident) =>
          incident.startedAt < cursor.startedAt ||
          (incident.startedAt === cursor.startedAt &&
            incident.id.localeCompare(cursor.id) < 0)
      )
    : incidents;
  const page = afterCursor.slice(0, pageSize + 1);
  const hasMore = page.length > pageSize;
  const visibleIncidents = page.slice(0, pageSize);

  return {
    incidents: visibleIncidents,
    hasMore,
    nextCursor:
      hasMore && visibleIncidents.length > 0
        ? encodeIncidentCursor(visibleIncidents[visibleIncidents.length - 1])
        : null,
  };
}
