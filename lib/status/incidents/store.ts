import { randomUUID } from "node:crypto";
import type { Incident, IncidentStatus, IncidentUpdate } from "@/types/incident";
import type { StatusChangeEvent } from "../monitoring/probes";
import { mongoIncidentRepository } from "../persistence/mongo";
import type {
  IncidentPage,
  IncidentRepository,
} from "./repository";
import type { IncidentCursor } from "./pagination";

const retentionWindowMs = 30 * 24 * 60 * 60 * 1000;

export type IncidentEvent =
  | { type: "created" | "updated"; incident: Incident }
  | { type: "deleted"; incidentId: string };

export interface CreateIncidentInput {
  serviceId: string;
  serviceName: string;
  category: string;
  title?: string;
  message?: string;
  startedAt?: string;
}

export interface UpdateIncidentInput {
  status?: IncidentStatus;
  message?: string;
}

export interface IncidentStore {
  createIncident(input: CreateIncidentInput): Promise<Incident>;
  getIncidents(): Promise<Incident[]>;
  getIncidentPage(limit: number, cursor?: IncidentCursor): Promise<IncidentPage>;
  getIncident(id: string): Promise<Incident | undefined>;
  updateIncident(
    id: string,
    input: UpdateIncidentInput,
    timestamp?: string
  ): Promise<Incident | undefined>;
  deleteIncident(id: string): Promise<boolean>;
  recordServiceStatusChange(
    change: StatusChangeEvent
  ): Promise<Incident | undefined>;
  subscribeToIncidents(listener: (event: IncidentEvent) => void): () => void;
  pruneExpiredIncidents(now?: number): Promise<void>;
}

function cloneIncident(incident: Incident): Incident {
  return {
    ...incident,
    updates: incident.updates.map((update) => ({ ...update })),
  };
}

export function createIncidentStore(
  repository: IncidentRepository
): IncidentStore {
  const listeners = new Set<(event: IncidentEvent) => void>();

  function publish(event: IncidentEvent) {
    const publishedEvent =
      event.type === "deleted"
        ? event
        : { ...event, incident: cloneIncident(event.incident) };
    for (const listener of listeners) {
      try {
        listener(publishedEvent);
      } catch (error) {
        console.error("Failed to publish an incident update.", error);
      }
    }
  }

  function getCutoff(now: number) {
    return new Date(now - retentionWindowMs).toISOString();
  }

  async function pruneExpiredIncidents(now = Date.now()) {
    await repository.pruneExpired(new Date(now));
  }

  async function createIncidentRecord(
    input: CreateIncidentInput,
    status: IncidentStatus,
    message: string
  ) {
    const timestamp = input.startedAt ?? new Date().toISOString();
    const initialUpdate: IncidentUpdate = {
      status,
      message,
      createdAt: timestamp,
    };
    const incident: Incident = {
      id: randomUUID(),
      serviceId: input.serviceId,
      serviceName: input.serviceName,
      category: input.category,
      title: input.title?.trim() || `${input.serviceName} is unavailable`,
      status,
      startedAt: timestamp,
      updatedAt: timestamp,
      updates: [initialUpdate],
    };

    await pruneExpiredIncidents();
    const persistedIncident = await repository.create(incident);
    publish({ type: "created", incident: persistedIncident });
    return cloneIncident(persistedIncident);
  }

  async function createIncident(input: CreateIncidentInput) {
    return createIncidentRecord(
      input,
      "investigating",
      input.message?.trim() || "An incident has been reported."
    );
  }

  async function getIncidents() {
    const now = Date.now();
    await pruneExpiredIncidents(now);
    return repository.list(getCutoff(now));
  }

  async function getIncidentPage(limit: number, cursor?: IncidentCursor) {
    const now = Date.now();
    await pruneExpiredIncidents(now);
    return repository.listPage(getCutoff(now), limit, cursor);
  }

  async function getIncident(id: string) {
    const now = Date.now();
    await pruneExpiredIncidents(now);
    return repository.findById(id, getCutoff(now));
  }

  async function updateIncident(
    id: string,
    input: UpdateIncidentInput,
    timestamp = new Date().toISOString()
  ) {
    const now = Date.now();
    await pruneExpiredIncidents(now);
    const cutoff = getCutoff(now);
    const incident = await repository.findById(id, cutoff);
    if (!incident) return undefined;

    const status = input.status ?? incident.status;
    const message =
      input.message?.trim() ||
      (status !== incident.status ? `Incident status changed to ${status}.` : "");
    if (!message) return cloneIncident(incident);

    const updatedIncident = await repository.update(id, cutoff, {
      status,
      message,
      timestamp,
    });
    if (!updatedIncident) return undefined;
    publish({ type: "updated", incident: updatedIncident });
    return cloneIncident(updatedIncident);
  }

  async function deleteIncident(id: string) {
    const now = Date.now();
    await pruneExpiredIncidents(now);
    const deleted = await repository.delete(id, getCutoff(now));
    if (deleted) publish({ type: "deleted", incidentId: id });
    return deleted;
  }

  async function recordServiceStatusChange(change: StatusChangeEvent) {
    const now = Date.now();
    await pruneExpiredIncidents(now);
    const cutoff = getCutoff(now);

    if (change.status === "down") {
      const activeIncident = await repository.findActiveByServiceId(
        change.id,
        cutoff
      );
      if (activeIncident) return cloneIncident(activeIncident);

      return createIncidentRecord(
        {
          serviceId: change.id,
          serviceName: change.name,
          category: change.category,
          title: `${change.name} is unavailable`,
          startedAt: change.changedAt,
        },
        "investigating",
        "Monitoring detected that this service is unavailable."
      );
    }

    if (change.previousStatus === "down" && change.status === "operational") {
      const activeIncident = await repository.findActiveByServiceId(
        change.id,
        cutoff
      );
      if (activeIncident) {
        return updateIncident(
          activeIncident.id,
          {
            status: "resolved",
            message: "Monitoring confirmed that the service has recovered.",
          },
          change.changedAt
        );
      }
    }
  }

  function subscribeToIncidents(listener: (event: IncidentEvent) => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  return {
    createIncident,
    getIncidents,
    getIncidentPage,
    getIncident,
    updateIncident,
    deleteIncident,
    recordServiceStatusChange,
    subscribeToIncidents,
    pruneExpiredIncidents,
  };
}

const globalState = globalThis as typeof globalThis & {
  __northdeckIncidentService?: IncidentStore;
};

const store =
  globalState.__northdeckIncidentService ??
  (globalState.__northdeckIncidentService =
    createIncidentStore(mongoIncidentRepository));

export const createIncident = store.createIncident;
export const getIncidents = store.getIncidents;
export const getIncidentPage = store.getIncidentPage;
export const getIncident = store.getIncident;
export const updateIncident = store.updateIncident;
export const deleteIncident = store.deleteIncident;
export const recordServiceStatusChange = store.recordServiceStatusChange;
export const subscribeToIncidents = store.subscribeToIncidents;
export const pruneExpiredIncidents = store.pruneExpiredIncidents;
