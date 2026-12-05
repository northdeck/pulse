import { randomUUID } from "node:crypto";
import type { Incident } from "@/types/incident";
import type { Status, UptimeObservation } from "@/types/index";
import { connectToMongo } from "@/lib/database/mongoose";
import type { StatusChangeEvent } from "../monitoring/probes";
import type {
  IncidentPage,
  IncidentRepository,
} from "../incidents/repository";
import { encodeIncidentCursor } from "../incidents/pagination";
import { UPTIME_WINDOW_DAYS } from "../shared/helpers";
import {
  IncidentModel,
  ServiceStatusModel,
  StatusTransitionModel,
  UptimeObservationModel,
  type IncidentDocument,
} from "./models";

const dayMs = 24 * 60 * 60 * 1000;
const retentionWindowMs = UPTIME_WINDOW_DAYS * dayMs;
const uptimeRetentionMs = (UPTIME_WINDOW_DAYS + 1) * dayMs;
const maxStatusChanges = 100;

export interface ServiceObservationInput {
  id: string;
  status: Status;
  checkedAt: string;
}

function toIncident(document: IncidentDocument): Incident {
  return {
    id: document.id,
    serviceId: document.serviceId,
    serviceName: document.serviceName,
    category: document.category,
    title: document.title,
    status: document.status,
    startedAt: document.startedAt,
    updatedAt: document.updatedAt,
    ...(document.resolvedAt ? { resolvedAt: document.resolvedAt } : {}),
    updates: document.updates.map((update) => ({ ...update })),
  };
}

function getExpiration(timestamp: string, durationMs = retentionWindowMs) {
  const epoch = Date.parse(timestamp);
  if (!Number.isFinite(epoch)) {
    throw new Error("A valid timestamp is required for persistent status data.");
  }
  return new Date(epoch + durationMs);
}

export const mongoIncidentRepository: IncidentRepository = {
  async create(incident) {
    await connectToMongo();
    const document = await IncidentModel.create({
      ...incident,
      expiresAt: getExpiration(incident.startedAt),
    });
    return toIncident(document.toObject());
  },

  async findById(id, cutoff) {
    await connectToMongo();
    const document = await IncidentModel.findOne({
      id,
      startedAt: { $gte: cutoff },
      expiresAt: { $gt: new Date() },
    })
      .lean()
      .exec();
    return document ? toIncident(document) : undefined;
  },

  async findActiveByServiceId(serviceId, cutoff) {
    await connectToMongo();
    const document = await IncidentModel.findOne({
      serviceId,
      status: { $ne: "resolved" },
      startedAt: { $gte: cutoff },
      expiresAt: { $gt: new Date() },
    })
      .sort({ startedAt: -1, id: -1 })
      .lean()
      .exec();
    return document ? toIncident(document) : undefined;
  },

  async list(cutoff) {
    await connectToMongo();
    const documents = await IncidentModel.find({
      startedAt: { $gte: cutoff },
      expiresAt: { $gt: new Date() },
    })
      .sort({ startedAt: -1, id: -1 })
      .lean()
      .exec();
    return documents.map(toIncident);
  },

  async listPage(cutoff, limit, cursor) {
    await connectToMongo();
    const filter: Record<string, unknown> = {
      startedAt: { $gte: cutoff },
      expiresAt: { $gt: new Date() },
    };
    if (cursor) {
      filter.$or = [
        { startedAt: { $lt: cursor.startedAt } },
        { startedAt: cursor.startedAt, id: { $lt: cursor.id } },
      ];
    }

    const documents = await IncidentModel.find(filter)
      .sort({ startedAt: -1, id: -1 })
      .limit(limit + 1)
      .lean()
      .exec();
    const hasMore = documents.length > limit;
    const incidents = documents.slice(0, limit).map(toIncident);
    const lastIncident = incidents.at(-1);
    return {
      incidents,
      hasMore,
      nextCursor: hasMore && lastIncident ? encodeIncidentCursor(lastIncident) : null,
    } satisfies IncidentPage;
  },

  async update(id, cutoff, command) {
    await connectToMongo();
    const update: {
      $set: Record<string, string>;
      $push: { updates: { status: Incident["status"]; message: string; createdAt: string } };
      $unset?: { resolvedAt: number };
    } = {
      $set: {
        status: command.status,
        updatedAt: command.timestamp,
        ...(command.status === "resolved"
          ? { resolvedAt: command.timestamp }
          : {}),
      },
      $push: {
        updates: {
          status: command.status,
          message: command.message,
          createdAt: command.timestamp,
        },
      },
    };
    if (command.status !== "resolved") update.$unset = { resolvedAt: 1 };

    const document = await IncidentModel.findOneAndUpdate(
      {
        id,
        startedAt: { $gte: cutoff },
        expiresAt: { $gt: new Date() },
      },
      update,
      { new: true, runValidators: true }
    )
      .lean()
      .exec();
    return document ? toIncident(document) : undefined;
  },

  async delete(id, cutoff) {
    await connectToMongo();
    const result = await IncidentModel.deleteOne({
      id,
      startedAt: { $gte: cutoff },
      expiresAt: { $gt: new Date() },
    }).exec();
    return result.deletedCount === 1;
  },

  async pruneExpired(now) {
    await connectToMongo();
    await IncidentModel.deleteMany({ expiresAt: { $lte: now } }).exec();
  },
};

export async function getPersistedServiceStatuses(serviceIds: string[]) {
  await connectToMongo();
  const documents = await ServiceStatusModel.find({
    serviceId: { $in: serviceIds },
  })
    .lean()
    .exec();
  return new Map(documents.map((document) => [document.serviceId, document.status]));
}

export async function saveServiceStatuses(services: ServiceObservationInput[]) {
  if (services.length === 0) return;
  await connectToMongo();
  await ServiceStatusModel.bulkWrite(
    services.map((service) => ({
      updateOne: {
        filter: { serviceId: service.id },
        update: {
          $set: { status: service.status, checkedAt: service.checkedAt },
          $setOnInsert: { serviceId: service.id },
        },
        upsert: true,
      },
    }))
  );
}

export async function saveStatusTransitions(events: StatusChangeEvent[]) {
  if (events.length === 0) return;
  await connectToMongo();
  await StatusTransitionModel.insertMany(
    events.map((event) => ({
      ...event,
      eventId: randomUUID(),
      expiresAt: getExpiration(event.changedAt),
    }))
  );
}

export async function getRecentPersistedStatusChanges() {
  await connectToMongo();
  const documents = await StatusTransitionModel.find({
    expiresAt: { $gt: new Date() },
  })
    .sort({ changedAt: -1, eventId: -1 })
    .limit(maxStatusChanges)
    .lean()
    .exec();
  return documents.map(
    (document): StatusChangeEvent => ({
      id: document.id,
      name: document.name,
      category: document.category,
      status: document.status,
      ...(document.previousStatus
        ? { previousStatus: document.previousStatus }
        : {}),
      changedAt: document.changedAt,
      ...(document.incidentId ? { incidentId: document.incidentId } : {}),
    })
  );
}

export async function recordUptimeObservations(services: ServiceObservationInput[]) {
  if (services.length === 0) return;
  await connectToMongo();
  await UptimeObservationModel.bulkWrite(
    services.map((service) => {
      const date = service.checkedAt.slice(0, 10);
      const expiresAt = getExpiration(
        `${date}T00:00:00.000Z`,
        uptimeRetentionMs
      );
      return {
        updateOne: {
          filter: { serviceId: service.id, date },
          update: {
            $inc: {
              checks: 1,
              operationalChecks: service.status === "operational" ? 1 : 0,
            },
            $set: { expiresAt },
            $setOnInsert: { serviceId: service.id, date },
          },
          upsert: true,
        },
      };
    })
  );
}

export async function getPersistedUptimeObservations(
  serviceIds: string[],
  firstDate: string,
  lastDate: string
) {
  await connectToMongo();
  const documents = await UptimeObservationModel.find({
    serviceId: { $in: serviceIds },
    date: { $gte: firstDate, $lte: lastDate },
  })
    .sort({ date: 1 })
    .lean()
    .exec();
  const observations = new Map<string, UptimeObservation[]>();
  for (const document of documents) {
    const serviceObservations = observations.get(document.serviceId) ?? [];
    serviceObservations.push({
      date: document.date,
      checks: document.checks,
      operationalChecks: document.operationalChecks,
    });
    observations.set(document.serviceId, serviceObservations);
  }
  return observations;
}

export async function pruneExpiredMonitoringData(
  now = new Date(),
  firstRetainedDate?: string
) {
  await connectToMongo();
  const cutoffDate =
    firstRetainedDate ??
    new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) -
        (UPTIME_WINDOW_DAYS - 1) * dayMs
    )
      .toISOString()
      .slice(0, 10);

  await Promise.all([
    StatusTransitionModel.deleteMany({ expiresAt: { $lte: now } }).exec(),
    UptimeObservationModel.deleteMany({ date: { $lt: cutoffDate } }).exec(),
  ]);
}
