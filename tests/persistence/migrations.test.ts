import assert from "node:assert/strict";
import test from "node:test";
import {
  IncidentIdempotencyModel,
  IncidentModel,
  IncidentNotificationOutboxModel,
  ServiceStatusModel,
  StatusTransitionModel,
  UptimeObservationModel,
} from "../../lib/status/persistence/models";
import {
  applyPendingPersistenceMigrations,
  PERSISTENCE_MIGRATIONS,
  verifyPersistenceMigrations,
  type AppliedPersistenceMigration,
  type PersistenceIndexInfo,
  type PersistenceIndexSpec,
  type PersistenceMigration,
  type PersistenceMigrationStore,
} from "../../lib/status/persistence/migrations";

type FixtureDocument = Record<string, unknown>;

const representativeDocuments: Record<string, FixtureDocument[]> = {
  statusincidents: [
    { id: "incident-1", serviceId: "api", status: "investigating" },
    { id: "incident-2", serviceId: "web", status: "resolved" },
  ],
  statustransitions: [
    { eventId: "event-1", changedAt: "2026-01-01T10:00:00.000Z" },
    { eventId: "event-2", changedAt: "2026-01-01T10:01:00.000Z" },
  ],
  servicestatuses: [
    { serviceId: "api", status: "operational" },
    { serviceId: "web", status: "degraded" },
  ],
  uptimeobservations: [
    { serviceId: "api", date: "2026-01-01" },
    { serviceId: "web", date: "2026-01-01" },
  ],
  incidentidempotencies: [{ key: "request-1" }, { key: "request-2" }],
  incidentnotificationoutboxes: [
    { eventId: "notification-1", status: "pending" },
    { eventId: "notification-2", status: "delivered" },
  ],
};

class FixtureMigrationStore implements PersistenceMigrationStore {
  readonly documents = structuredClone(representativeDocuments);
  readonly indexes = new Map<string, PersistenceIndexInfo[]>();
  readonly migrations: AppliedPersistenceMigration[] = [];

  async getAppliedMigrations() {
    return this.migrations.map((migration) => ({ ...migration }));
  }

  async recordMigration(migration: PersistenceMigration, appliedAt: Date) {
    this.migrations.push({
      version: migration.version,
      name: migration.name,
      appliedAt,
    });
  }

  async createIndex(expected: PersistenceIndexSpec) {
    const collectionIndexes = this.indexes.get(expected.collection) ?? [];
    const existing = collectionIndexes.find(
      (index) => index.name === expected.name
    );
    if (existing) {
      if (!compatibleIndexes(expected, existing)) {
        throw new Error(`Index options conflict for ${expected.name}.`);
      }
      return;
    }

    if (expected.unique) {
      const seen = new Set<string>();
      for (const document of this.documents[expected.collection] ?? []) {
        const key = Object.keys(expected.key)
          .map((field) => JSON.stringify(document[field] ?? null))
          .join("|");
        if (seen.has(key)) {
          throw new Error(`Duplicate key violates ${expected.collection}.${expected.name}.`);
        }
        seen.add(key);
      }
    }

    collectionIndexes.push({
      name: expected.name,
      key: expected.key,
      ...(expected.unique === undefined ? {} : { unique: expected.unique }),
      ...(expected.expireAfterSeconds === undefined
        ? {}
        : { expireAfterSeconds: expected.expireAfterSeconds }),
    });
    this.indexes.set(expected.collection, collectionIndexes);
  }

  async listIndexes(collection: string) {
    return [...(this.indexes.get(collection) ?? [])];
  }
}

function compatibleIndexes(
  expected: PersistenceIndexSpec,
  actual: PersistenceIndexInfo
) {
  return (
    JSON.stringify(expected.key) === JSON.stringify(actual.key) &&
    (expected.unique ?? false) === (actual.unique ?? false) &&
    expected.expireAfterSeconds === actual.expireAfterSeconds
  );
}

test("v1 migration indexes match the indexes declared by the Mongoose models", () => {
  const models = [
    IncidentModel,
    StatusTransitionModel,
    ServiceStatusModel,
    UptimeObservationModel,
    IncidentIdempotencyModel,
    IncidentNotificationOutboxModel,
  ];
  const migrationIndexes = PERSISTENCE_MIGRATIONS[0]?.indexes ?? [];
  const declaredIndexes = models.flatMap((model) =>
    model.schema.indexes().map(([key, options]) => {
      const name =
        options.name ??
        Object.entries(key)
          .map(([field, direction]) => `${field}_${direction}`)
          .join("_");
      return {
        collection: model.collection.name,
        name,
        key,
        unique: options.unique ?? false,
        ...(options.expireAfterSeconds === undefined
          ? {}
          : { expireAfterSeconds: options.expireAfterSeconds }),
      };
    })
  );

  const migrationEntries = migrationIndexes
    .map((index) => ({
      collection: index.collection,
      name: index.name,
      key: index.key,
      unique: index.unique ?? false,
      ...(index.expireAfterSeconds === undefined
        ? {}
        : { expireAfterSeconds: index.expireAfterSeconds }),
    }))
    .sort((left, right) => `${left.collection}.${left.name}`.localeCompare(`${right.collection}.${right.name}`));
  const modelEntries = declaredIndexes
    .map((index) => ({
      ...index,
      unique: index.unique,
    }))
    .sort((left, right) => `${left.collection}.${left.name}`.localeCompare(`${right.collection}.${right.name}`));

  assert.deepEqual(migrationEntries, modelEntries);
});

test("migration applies to representative existing documents and is idempotent", async () => {
  const store = new FixtureMigrationStore();

  assert.deepEqual(await applyPendingPersistenceMigrations(store), [1]);
  assert.deepEqual(await applyPendingPersistenceMigrations(store), []);
  assert.deepEqual(await verifyPersistenceMigrations(store), []);
  assert.equal(
    [...store.indexes.values()].reduce((count, indexes) => count + indexes.length, 0),
    PERSISTENCE_MIGRATIONS[0]?.indexes.length
  );
});

test("verification reports a missing index without modifying migration state", async () => {
  const store = new FixtureMigrationStore();
  await applyPendingPersistenceMigrations(store);
  store.indexes.set(
    "statusincidents",
    store.indexes.get("statusincidents")?.filter((index) => index.name !== "id_1") ?? []
  );

  const issues = await verifyPersistenceMigrations(store);
  assert.deepEqual(store.migrations.map((migration) => migration.version), [1]);
  assert.ok(issues.some((issue) => issue.includes("statusincidents.id_1")));
});

test("unique-index conflicts fail clearly and leave the migration unrecorded", async () => {
  const store = new FixtureMigrationStore();
  store.documents.statusincidents?.push({
    id: "incident-1",
    serviceId: "another-service",
    status: "investigating",
  });

  await assert.rejects(
    applyPendingPersistenceMigrations(store),
    /migration 1 .* failed and was not recorded.*duplicate key/i
  );
  assert.deepEqual(store.migrations, []);
});
