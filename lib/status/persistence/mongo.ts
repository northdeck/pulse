import { randomUUID } from "node:crypto";
import { IdempotencyConflictError } from "../incidents/idempotency";
import type { Incident } from "@/types/incident";
import type { IncidentUpdate } from "@/types/incident";
import type { Status, UptimeObservation } from "@/types/index";
import { connectToMongo } from "@/lib/database/mongoose";
import type { StatusChangeEvent } from "../monitoring/probes";
import type {
  IncidentNotificationJob,
  IncidentNotificationOutboxHealth,
} from "../notifications/outbox-types";
import type {
  IncidentPage,
  IncidentRepository,
} from "../incidents/repository";
import { encodeIncidentCursor } from "../incidents/pagination";
import { UPTIME_WINDOW_DAYS } from "../shared/helpers";
import {
  IncidentModel,
  IncidentIdempotencyModel,
  IncidentNotificationOutboxModel,
  ServiceStatusModel,
  StatusTransitionModel,
  UptimeObservationModel,
  type IncidentDocument,
  type IncidentNotificationOutboxDocument,
} from "./models";

const dayMs = 24 * 60 * 60 * 1000;
const retentionWindowMs = UPTIME_WINDOW_DAYS * dayMs;
const uptimeRetentionMs = (UPTIME_WINDOW_DAYS + 1) * dayMs;
const maxStatusChanges = 100;
const idempotencyRetentionMs = 24 * 60 * 60 * 1000;
const notificationLeaseMs = 5 * 60 * 1000;
const notificationRetentionMs = 30 * dayMs;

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

function makeNotificationJob(
  incident: Incident,
  kind: "created" | "updated",
  update: IncidentUpdate
): IncidentNotificationOutboxDocument {
  const now = new Date();
  return {
    eventId: randomUUID(),
    incidentId: incident.id,
    kind,
    incident,
    update,
    status: "pending",
    attempts: 0,
    availableAt: now,
    createdAt: now,
  };
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}

function toNotificationJob(
  document: IncidentNotificationOutboxDocument
): IncidentNotificationJob {
  if (!document.leaseToken) {
    throw new Error("Claimed notification job is missing its lease token.");
  }
  return {
    eventId: document.eventId,
    incidentId: document.incidentId,
    kind: document.kind,
    incident: document.incident,
    update: document.update,
    attempts: document.attempts,
    leaseToken: document.leaseToken,
  };
}

function makeIncidentUpdateQuery(command: {
  status: Incident["status"];
  message: string;
  timestamp: string;
}) {
  const update: {
    $set: Record<string, string>;
    $push: {
      updates: {
        status: Incident["status"];
        message: string;
        createdAt: string;
      };
    };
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
  return update;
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

  async createIdempotently(incident, idempotencyKey, requestHash) {
    const connection = await connectToMongo();

    try {
      return await connection.connection.transaction(async (session) => {
        const existing = await IncidentIdempotencyModel.findOne({
          key: idempotencyKey,
        })
          .session(session)
          .lean()
          .exec();
        if (existing) {
          if (existing.requestHash !== requestHash) {
            throw new IdempotencyConflictError();
          }
          return { incident: existing.incident, replayed: true };
        }

        const update = incident.updates[0];
        if (!update) {
          throw new Error("Cannot notify about an incident without an update.");
        }
        await IncidentModel.create(
          [
            {
              ...incident,
              expiresAt: getExpiration(incident.startedAt),
            },
          ],
          { session }
        );
        await IncidentIdempotencyModel.create(
          [
            {
              key: idempotencyKey,
              requestHash,
              incident,
              createdAt: new Date(),
              expiresAt: new Date(Date.now() + idempotencyRetentionMs),
            },
          ],
          { session }
        );
        await IncidentNotificationOutboxModel.create(
          [makeNotificationJob(incident, "created", update)],
          { session }
        );
        return { incident, replayed: false };
      });
    } catch (error) {
      if (error instanceof IdempotencyConflictError) throw error;
      if (!isDuplicateKeyError(error)) throw error;

      const existing = await IncidentIdempotencyModel.findOne({
        key: idempotencyKey,
      })
        .lean()
        .exec();
      if (!existing) throw error;
      if (existing.requestHash !== requestHash) {
        throw new IdempotencyConflictError();
      }
      return { incident: existing.incident, replayed: true };
    }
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
    const document = await IncidentModel.findOneAndUpdate(
      {
        id,
        startedAt: { $gte: cutoff },
        expiresAt: { $gt: new Date() },
      },
      makeIncidentUpdateQuery(command),
      { new: true, runValidators: true }
    )
      .lean()
      .exec();
    return document ? toIncident(document) : undefined;
  },

  async updateWithNotification(id, cutoff, command) {
    const connection = await connectToMongo();
    return connection.connection.transaction(async (session) => {
      const updateQuery = makeIncidentUpdateQuery(command);
      const document = await IncidentModel.findOneAndUpdate(
        {
          id,
          startedAt: { $gte: cutoff },
          expiresAt: { $gt: new Date() },
        },
        updateQuery,
        { new: true, runValidators: true, session }
      )
        .lean()
        .exec();
      if (!document) return undefined;

      const incident = toIncident(document);
      const update = incident.updates.at(-1);
      if (!update) {
        throw new Error("Updated incident is missing its timeline entry.");
      }
      await IncidentNotificationOutboxModel.create(
        [makeNotificationJob(incident, "updated", update)],
        { session }
      );
      return incident;
    });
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

export async function claimIncidentNotification(): Promise<
  IncidentNotificationJob | undefined
> {
  await connectToMongo();
  const now = new Date();
  const leaseToken = randomUUID();
  const document = await IncidentNotificationOutboxModel.findOneAndUpdate(
    {
      $or: [
        { status: "pending", availableAt: { $lte: now } },
        { status: "processing", leaseUntil: { $lte: now } },
      ],
    },
    {
      $set: {
        status: "processing",
        leaseUntil: new Date(now.getTime() + notificationLeaseMs),
        leaseToken,
      },
      $inc: { attempts: 1 },
    },
    {
      new: true,
      sort: { availableAt: 1, createdAt: 1 },
    }
  )
    .lean()
    .exec();
  return document ? toNotificationJob(document) : undefined;
}

export async function markIncidentNotificationDelivered(
  job: IncidentNotificationJob
) {
  await connectToMongo();
  const result = await IncidentNotificationOutboxModel.updateOne(
    {
      eventId: job.eventId,
      status: "processing",
      leaseToken: job.leaseToken,
    },
    {
      $set: { status: "delivered", deliveredAt: new Date() },
      $unset: {
        leaseUntil: 1,
        leaseToken: 1,
        lastError: 1,
      },
    }
  ).exec();
  if (result.modifiedCount !== 1) {
    throw new Error("Could not confirm delivery of the claimed notification.");
  }
}

export async function retryIncidentNotification(
  job: IncidentNotificationJob,
  availableAt: Date,
  error: string
) {
  await connectToMongo();
  const result = await IncidentNotificationOutboxModel.updateOne(
    {
      eventId: job.eventId,
      status: "processing",
      leaseToken: job.leaseToken,
    },
    {
      $set: {
        status: "pending",
        availableAt,
        lastError: error,
        lastFailureAt: new Date(),
      },
      $unset: {
        leaseUntil: 1,
        leaseToken: 1,
      },
    }
  ).exec();
  if (result.modifiedCount !== 1) {
    throw new Error("Could not reschedule the claimed notification.");
  }
}

export async function getIncidentNotificationOutboxHealth(): Promise<IncidentNotificationOutboxHealth> {
  await connectToMongo();
  const [
    pendingCount,
    processingCount,
    retryingCount,
    oldestPending,
    latestFailure,
  ] = await Promise.all([
    IncidentNotificationOutboxModel.countDocuments({ status: "pending" }).exec(),
    IncidentNotificationOutboxModel.countDocuments({
      status: "processing",
    }).exec(),
    IncidentNotificationOutboxModel.countDocuments({
      status: "pending",
      attempts: { $gt: 0 },
    }).exec(),
    IncidentNotificationOutboxModel.findOne({ status: "pending" })
      .sort({ createdAt: 1 })
      .select({ createdAt: 1 })
      .lean()
      .exec(),
    IncidentNotificationOutboxModel.findOne({
      lastFailureAt: { $exists: true },
    })
      .sort({ lastFailureAt: -1 })
      .select({ lastFailureAt: 1, lastError: 1 })
      .lean()
      .exec(),
  ]);
  return {
    pendingCount,
    processingCount,
    retryingCount,
    oldestPendingAt: oldestPending?.createdAt.toISOString() ?? null,
    lastFailureAt: latestFailure?.lastFailureAt?.toISOString() ?? null,
    lastError: latestFailure?.lastError ?? null,
  };
}

export async function pruneDeliveredIncidentNotifications(now = new Date()) {
  await connectToMongo();
  await IncidentNotificationOutboxModel.deleteMany({
    status: "delivered",
    deliveredAt: { $lte: new Date(now.getTime() - notificationRetentionMs) },
  }).exec();
}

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
