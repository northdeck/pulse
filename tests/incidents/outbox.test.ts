import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import test from "node:test";
import { createIncidentStore } from "../../lib/status/incidents/store";
import { IdempotencyConflictError, parseIdempotencyKey } from "../../lib/status/incidents/idempotency";
import { createIncidentNotificationWorker, incidentNotificationRetryDelay } from "../../lib/status/notifications/incident-outbox";
import type {
  IncidentNotificationJob,
  IncidentNotificationQueue,
} from "../../lib/status/notifications/outbox-types";
import {
  IncidentIdempotencyModel,
  IncidentModel,
  IncidentNotificationOutboxModel,
} from "../../lib/status/persistence/models";
import { mongoIncidentRepository } from "../../lib/status/persistence/mongo";
import { MemoryIncidentRepository } from "./memory-repository";

const mongoTestUrl = process.env.MONGO_TEST_URL?.trim();

function createJob(attempts = 1): IncidentNotificationJob {
  const timestamp = new Date().toISOString();
  const incidentId = randomUUID();
  return {
    eventId: randomUUID(),
    incidentId,
    kind: "created",
    incident: {
      id: incidentId,
      serviceId: "client-portal",
      serviceName: "Client Portal",
      category: "Core services",
      title: "Portal is unavailable",
      status: "investigating",
      startedAt: timestamp,
      updatedAt: timestamp,
      updates: [
        {
          status: "investigating",
          message: "We are investigating.",
          createdAt: timestamp,
        },
      ],
    },
    update: {
      status: "investigating",
      message: "We are investigating.",
      createdAt: timestamp,
    },
    attempts,
    leaseToken: randomUUID(),
  };
}

test("idempotency keys are bounded printable tokens", () => {
  assert.equal(parseIdempotencyKey("  request-123  "), "request-123");
  assert.equal(parseIdempotencyKey(""), undefined);
  assert.equal(parseIdempotencyKey("bad key"), undefined);
  assert.equal(parseIdempotencyKey("x".repeat(129)), undefined);
});

test("incident creation replays the original result for the same key and payload", async () => {
  const store = createIncidentStore(new MemoryIncidentRepository());
  const input = {
    serviceId: "client-portal",
    serviceName: "Client Portal",
    category: "Core services",
    title: "Portal login is unavailable",
    message: "We are investigating login failures.",
  };
  const createdEvents: string[] = [];
  store.subscribeToIncidents((event) => {
    if (event.type === "created") createdEvents.push(event.incident.id);
  });

  const first = await store.createIncidentIdempotently(
    input,
    "create-request-1",
    "payload-hash-1"
  );
  const replay = await store.createIncidentIdempotently(
    input,
    "create-request-1",
    "payload-hash-1"
  );

  assert.equal(first.replayed, false);
  assert.equal(replay.replayed, true);
  assert.equal(replay.incident.id, first.incident.id);
  assert.deepEqual(createdEvents, [first.incident.id]);
  await assert.rejects(
    store.createIncidentIdempotently(
        { ...input, title: "Different incident" },
        "create-request-1",
        "different-payload-hash"
    ),
    IdempotencyConflictError
  );
});

test("notification worker marks delivery and schedules durable retries", async () => {
  const job = createJob();
  const now = 1_800_000_000_000;
  const state: {
    nextJob: IncidentNotificationJob | undefined;
    delivered: string[];
    retries: Array<{ eventId: string; availableAt: Date; error: string }>;
  } = {
    nextJob: job,
    delivered: [],
    retries: [],
  };
  const queue: IncidentNotificationQueue = {
    async claim() {
      const next = state.nextJob;
      state.nextJob = undefined;
      return next;
    },
    async markDelivered(claimedJob) {
      state.delivered.push(claimedJob.eventId);
    },
    async retry(claimedJob, availableAt, error) {
      state.retries.push({
        eventId: claimedJob.eventId,
        availableAt,
        error,
      });
    },
  };

  const processFailure = createIncidentNotificationWorker(
    queue,
    async () => false,
    () => now
  );
  assert.equal(await processFailure(), true);
  assert.deepEqual(state.retries, [
    {
      eventId: job.eventId,
      availableAt: new Date(now + 30_000),
      error: "Discord webhook delivery failed.",
    },
  ]);
  assert.equal(incidentNotificationRetryDelay(2), 60_000);
  assert.equal(incidentNotificationRetryDelay(20), 30 * 60_000);

  state.nextJob = createJob(2);
  const successJob = state.nextJob;
  const processSuccess = createIncidentNotificationWorker(
    queue,
    async () => true,
    () => now
  );
  assert.equal(await processSuccess(), true);
  assert.deepEqual(state.delivered, [successJob.eventId]);
});

test(
  "MongoDB transactions persist idempotency and notification jobs with mutations",
  { skip: !mongoTestUrl },
  async () => {
    if (mongoTestUrl === process.env.MONGO_URL?.trim()) {
      throw new Error("MONGO_TEST_URL must not point to MONGO_URL.");
    }
    const previousMongoUrl = process.env.MONGO_URL;
    process.env.MONGO_URL = mongoTestUrl;
    const store = createIncidentStore(mongoIncidentRepository);
    const idempotencyKey = randomUUID();
    let incidentId: string | undefined;

    try {
      const input = {
        serviceId: `outbox-test-${randomUUID()}`,
        serviceName: "Outbox integration test",
        category: "Test services",
        title: "Temporary incident for outbox integration test",
        message: "A temporary notification will be queued.",
      };
      const created = await store.createIncidentIdempotently(
        input,
        idempotencyKey,
        "integration-test-hash"
      );
      incidentId = created.incident.id;
      const replay = await store.createIncidentIdempotently(
        input,
        idempotencyKey,
        "integration-test-hash"
      );
      assert.equal(created.replayed, false);
      assert.equal(replay.replayed, true);
      assert.equal(replay.incident.id, created.incident.id);

      const updated = await store.updateIncident(
        created.incident.id,
        { status: "monitoring", message: "The fix is being monitored." },
        undefined,
        { notifyDiscord: true }
      );
      assert.ok(updated);

      const jobs = await IncidentNotificationOutboxModel.find({
        incidentId: created.incident.id,
      })
        .sort({ createdAt: 1 })
        .lean()
        .exec();
      assert.equal(jobs.length, 2);
      assert.deepEqual(
        jobs.map((job) => job.kind),
        ["created", "updated"]
      );
      assert.equal(jobs[1].update.message, "The fix is being monitored.");

      const idempotencyRecord = await IncidentIdempotencyModel.findOne({
        key: idempotencyKey,
      })
        .lean()
        .exec();
      assert.equal(idempotencyRecord?.incident.id, created.incident.id);
    } finally {
      try {
        if (incidentId) {
          await Promise.all([
            IncidentModel.deleteOne({ id: incidentId }).exec(),
            IncidentNotificationOutboxModel.deleteMany({
              incidentId,
            }).exec(),
            IncidentIdempotencyModel.deleteOne({
              key: idempotencyKey,
            }).exec(),
          ]);
        }
      } finally {
        try {
          await mongoose.disconnect();
        } finally {
          if (previousMongoUrl === undefined) {
            delete process.env.MONGO_URL;
          } else {
            process.env.MONGO_URL = previousMongoUrl;
          }
        }
      }
    }
  }
);
