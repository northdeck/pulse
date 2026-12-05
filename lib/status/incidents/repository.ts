import type { Incident, IncidentStatus } from "@/types/incident";
import type { IncidentCursor } from "./pagination";

export interface IncidentPage {
  incidents: Incident[];
  hasMore: boolean;
  nextCursor: string | null;
}

export interface IncidentUpdateCommand {
  status: IncidentStatus;
  message: string;
  timestamp: string;
}

export interface IncidentRepository {
  create(incident: Incident): Promise<Incident>;
  findById(id: string, cutoff: string): Promise<Incident | undefined>;
  findActiveByServiceId(
    serviceId: string,
    cutoff: string
  ): Promise<Incident | undefined>;
  list(cutoff: string): Promise<Incident[]>;
  listPage(
    cutoff: string,
    limit: number,
    cursor?: IncidentCursor
  ): Promise<IncidentPage>;
  update(
    id: string,
    cutoff: string,
    command: IncidentUpdateCommand
  ): Promise<Incident | undefined>;
  delete(id: string, cutoff: string): Promise<boolean>;
  pruneExpired(now: Date): Promise<void>;
}
