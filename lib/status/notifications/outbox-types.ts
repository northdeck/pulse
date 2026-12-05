import type { Incident, IncidentUpdate } from "@/types/incident";

export interface IncidentNotificationJob {
  eventId: string;
  incidentId: string;
  kind: "created" | "updated";
  incident: Incident;
  update: IncidentUpdate;
  attempts: number;
  leaseToken: string;
}

export interface IncidentNotificationOutboxHealth {
  pendingCount: number;
  processingCount: number;
  retryingCount: number;
  oldestPendingAt: string | null;
  lastFailureAt: string | null;
  lastError: string | null;
}

export interface IncidentNotificationQueue {
  claim(): Promise<IncidentNotificationJob | undefined>;
  markDelivered(job: IncidentNotificationJob): Promise<void>;
  retry(
    job: IncidentNotificationJob,
    availableAt: Date,
    error: string
  ): Promise<void>;
}
