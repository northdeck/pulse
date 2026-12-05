import type { Incident } from "../../types/incident";
import { paginateIncidents } from "../../lib/status/incidents/pagination";
import type {
  IncidentPage,
  IncidentRepository,
  IncidentUpdateCommand,
  ManualIncidentCreateResult,
} from "../../lib/status/incidents/repository";
import { IdempotencyConflictError } from "../../lib/status/incidents/idempotency";

const retentionWindowMs = 30 * 24 * 60 * 60 * 1000;

function cloneIncident(incident: Incident): Incident {
  return {
    ...incident,
    updates: incident.updates.map((update) => ({ ...update })),
  };
}

export class MemoryIncidentRepository implements IncidentRepository {
  private readonly incidents = new Map<string, Incident>();
  private readonly idempotencyRecords = new Map<
    string,
    { requestHash: string; incident: Promise<Incident> }
  >();

  async create(incident: Incident) {
    this.incidents.set(incident.id, cloneIncident(incident));
    return cloneIncident(incident);
  }

  async createIdempotently(
    incident: Incident,
    idempotencyKey: string,
    requestHash: string
  ): Promise<ManualIncidentCreateResult> {
    const existing = this.idempotencyRecords.get(idempotencyKey);
    if (existing) {
      if (existing.requestHash !== requestHash) {
        throw new IdempotencyConflictError();
      }
      return {
        incident: cloneIncident(await existing.incident),
        replayed: true,
      };
    }

    const creation = this.create(incident);
    this.idempotencyRecords.set(idempotencyKey, {
      requestHash,
      incident: creation,
    });
    try {
      return { incident: cloneIncident(await creation), replayed: false };
    } catch (error) {
      this.idempotencyRecords.delete(idempotencyKey);
      throw error;
    }
  }

  async findById(id: string, cutoff: string) {
    const incident = this.incidents.get(id);
    if (!incident || incident.startedAt < cutoff) return undefined;
    return cloneIncident(incident);
  }

  async findActiveByServiceId(serviceId: string, cutoff: string) {
    const incident = [...this.incidents.values()]
      .filter(
        (item) =>
          item.serviceId === serviceId &&
          item.status !== "resolved" &&
          item.startedAt >= cutoff
      )
      .sort(
        (a, b) =>
          b.startedAt.localeCompare(a.startedAt) || b.id.localeCompare(a.id)
      )[0];
    return incident ? cloneIncident(incident) : undefined;
  }

  async list(cutoff: string) {
    return [...this.incidents.values()]
      .filter((incident) => incident.startedAt >= cutoff)
      .sort(
        (a, b) =>
          b.startedAt.localeCompare(a.startedAt) || b.id.localeCompare(a.id)
      )
      .map(cloneIncident);
  }

  async listPage(
    cutoff: string,
    limit: number,
    cursor?: Parameters<IncidentRepository["listPage"]>[2]
  ): Promise<IncidentPage> {
    return paginateIncidents(await this.list(cutoff), limit, cursor);
  }

  async update(id: string, cutoff: string, command: IncidentUpdateCommand) {
    const incident = await this.findById(id, cutoff);
    if (!incident) return undefined;

    incident.status = command.status;
    incident.updatedAt = command.timestamp;
    if (command.status === "resolved") {
      incident.resolvedAt = command.timestamp;
    } else {
      delete incident.resolvedAt;
    }
    incident.updates.push({
      status: command.status,
      message: command.message,
      createdAt: command.timestamp,
    });
    this.incidents.set(id, incident);
    return cloneIncident(incident);
  }

  async updateWithNotification(
    id: string,
    cutoff: string,
    command: IncidentUpdateCommand
  ) {
    return this.update(id, cutoff, command);
  }

  async delete(id: string, cutoff: string) {
    if (!(await this.findById(id, cutoff))) return false;
    return this.incidents.delete(id);
  }

  async pruneExpired(now: Date) {
    const cutoff = now.getTime() - retentionWindowMs;
    for (const [id, incident] of this.incidents) {
      const startedAt = Date.parse(incident.startedAt);
      if (!Number.isFinite(startedAt) || startedAt < cutoff) {
        this.incidents.delete(id);
      }
    }
  }
}
