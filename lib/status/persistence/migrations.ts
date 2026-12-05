import type { Db, Document } from "mongodb";

export interface PersistenceIndexSpec {
  collection: string;
  name: string;
  key: Record<string, 1 | -1>;
  unique?: boolean;
  expireAfterSeconds?: number;
}

export interface PersistenceIndexInfo {
  name: string;
  key: Record<string, number>;
  unique?: boolean;
  expireAfterSeconds?: number;
}

export interface PersistenceMigration {
  version: number;
  name: string;
  indexes: readonly PersistenceIndexSpec[];
}

export interface AppliedPersistenceMigration {
  version: number;
  name: string;
  appliedAt: Date;
}

export interface PersistenceMigrationStore {
  getAppliedMigrations(): Promise<AppliedPersistenceMigration[]>;
  recordMigration(
    migration: PersistenceMigration,
    appliedAt: Date
  ): Promise<void>;
  createIndex(index: PersistenceIndexSpec): Promise<void>;
  listIndexes(collection: string): Promise<PersistenceIndexInfo[]>;
}

export const PERSISTENCE_MIGRATIONS: readonly PersistenceMigration[] = [
  {
    version: 1,
    name: "create-required-persistence-indexes",
    indexes: [
      {
        collection: "statusincidents",
        name: "id_1",
        key: { id: 1 },
        unique: true,
      },
      {
        collection: "statusincidents",
        name: "serviceId_1",
        key: { serviceId: 1 },
      },
      {
        collection: "statusincidents",
        name: "expiresAt_1",
        key: { expiresAt: 1 },
        expireAfterSeconds: 0,
      },
      {
        collection: "statusincidents",
        name: "startedAt_-1_id_-1",
        key: { startedAt: -1, id: -1 },
      },
      {
        collection: "statusincidents",
        name: "serviceId_1_status_1",
        key: { serviceId: 1, status: 1 },
      },
      {
        collection: "statustransitions",
        name: "eventId_1",
        key: { eventId: 1 },
        unique: true,
      },
      {
        collection: "statustransitions",
        name: "expiresAt_1",
        key: { expiresAt: 1 },
        expireAfterSeconds: 0,
      },
      {
        collection: "statustransitions",
        name: "changedAt_-1_eventId_-1",
        key: { changedAt: -1, eventId: -1 },
      },
      {
        collection: "servicestatuses",
        name: "serviceId_1",
        key: { serviceId: 1 },
        unique: true,
      },
      {
        collection: "uptimeobservations",
        name: "expiresAt_1",
        key: { expiresAt: 1 },
        expireAfterSeconds: 0,
      },
      {
        collection: "uptimeobservations",
        name: "serviceId_1_date_1",
        key: { serviceId: 1, date: 1 },
        unique: true,
      },
      {
        collection: "incidentidempotencies",
        name: "key_1",
        key: { key: 1 },
        unique: true,
      },
      {
        collection: "incidentidempotencies",
        name: "expiresAt_1",
        key: { expiresAt: 1 },
        expireAfterSeconds: 0,
      },
      {
        collection: "incidentnotificationoutboxes",
        name: "eventId_1",
        key: { eventId: 1 },
        unique: true,
      },
      {
        collection: "incidentnotificationoutboxes",
        name: "status_1_availableAt_1_createdAt_1",
        key: { status: 1, availableAt: 1, createdAt: 1 },
      },
      {
        collection: "incidentnotificationoutboxes",
        name: "status_1_leaseUntil_1",
        key: { status: 1, leaseUntil: 1 },
      },
      {
        collection: "incidentnotificationoutboxes",
        name: "status_1_deliveredAt_1",
        key: { status: 1, deliveredAt: 1 },
      },
    ],
  },
];

const migrationCollectionName = "status_persistence_migrations";

interface MigrationRecord extends Document {
  _id: number;
  name: string;
  appliedAt: Date;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isMissingCollectionError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  return (
    ("code" in error && error.code === 26) ||
    ("codeName" in error && error.codeName === "NamespaceNotFound")
  );
}

function isIndexCompatible(
  expected: PersistenceIndexSpec,
  actual: PersistenceIndexInfo
): boolean {
  return (
    JSON.stringify(expected.key) === JSON.stringify(actual.key) &&
    (expected.unique ?? false) === (actual.unique ?? false) &&
    expected.expireAfterSeconds === actual.expireAfterSeconds
  );
}

function validateMigrationHistory(
  appliedMigrations: AppliedPersistenceMigration[],
  migrations: readonly PersistenceMigration[]
): string[] {
  const knownVersions = new Set(migrations.map((migration) => migration.version));
  const issues: string[] = [];

  for (const applied of appliedMigrations) {
    const migration = migrations.find(
      (candidate) => candidate.version === applied.version
    );
    if (!migration) {
      issues.push(
        `Database records unsupported migration version ${applied.version} (${applied.name}).`
      );
    } else if (migration.name !== applied.name) {
      issues.push(
        `Migration version ${applied.version} is recorded as "${applied.name}", but this release expects "${migration.name}".`
      );
    }
  }

  for (const migration of migrations) {
    if (!knownVersions.has(migration.version)) continue;
    const applied = appliedMigrations.find(
      (candidate) => candidate.version === migration.version
    );
    if (!applied) {
      issues.push(
        `Migration ${migration.version} (${migration.name}) has not been applied.`
      );
    }
  }

  return issues;
}

export async function applyPendingPersistenceMigrations(
  store: PersistenceMigrationStore,
  migrations: readonly PersistenceMigration[] = PERSISTENCE_MIGRATIONS
): Promise<number[]> {
  const applied = await store.getAppliedMigrations();
  const invalidHistory = applied.filter((record) => {
    const migration = migrations.find(
      (candidate) => candidate.version === record.version
    );
    return !migration || migration.name !== record.name;
  });
  if (invalidHistory.length > 0) {
    throw new Error(
      `Migration history is incompatible with this release: ${invalidHistory
        .map((record) => `${record.version} (${record.name})`)
        .join(", ")}. No migrations were applied.`
    );
  }

  const appliedVersions = new Set(applied.map((migration) => migration.version));
  const pending = migrations
    .filter((migration) => !appliedVersions.has(migration.version))
    .sort((left, right) => left.version - right.version);
  const completed: number[] = [];

  for (const migration of pending) {
    try {
      for (const index of migration.indexes) {
        await store.createIndex(index);
      }
      await store.recordMigration(migration, new Date());
      completed.push(migration.version);
    } catch (error) {
      throw new Error(
        `Persistence migration ${migration.version} (${migration.name}) failed and was not recorded. Resolve the cause and rerun; index creation is designed to be idempotent. Cause: ${errorMessage(error)}`
      );
    }
  }

  return completed;
}

export async function verifyPersistenceMigrations(
  store: PersistenceMigrationStore,
  migrations: readonly PersistenceMigration[] = PERSISTENCE_MIGRATIONS
): Promise<string[]> {
  const applied = await store.getAppliedMigrations();
  const issues = validateMigrationHistory(applied, migrations);
  const indexCache = new Map<string, PersistenceIndexInfo[]>();

  for (const migration of migrations) {
    for (const expected of migration.indexes) {
      let actualIndexes = indexCache.get(expected.collection);
      if (!actualIndexes) {
        actualIndexes = await store.listIndexes(expected.collection);
        indexCache.set(expected.collection, actualIndexes);
      }
      const actual = actualIndexes.find((index) => index.name === expected.name);
      if (!actual) {
        issues.push(
          `Missing index ${expected.collection}.${expected.name} from migration ${migration.version}.`
        );
      } else if (!isIndexCompatible(expected, actual)) {
        issues.push(
          `Index ${expected.collection}.${expected.name} does not match the required key or options.`
        );
      }
    }
  }

  return issues;
}

export function createMongoPersistenceMigrationStore(
  database: Db
): PersistenceMigrationStore {
  const migrationCollection =
    database.collection<MigrationRecord>(migrationCollectionName);

  return {
    async getAppliedMigrations() {
      const records = await migrationCollection.find({}).toArray();
      return records.map((record) => ({
        version: record._id,
        name: record.name,
        appliedAt: record.appliedAt,
      }));
    },

    async recordMigration(migration, appliedAt) {
      await migrationCollection.updateOne(
        { _id: migration.version },
        {
          $setOnInsert: {
            name: migration.name,
            appliedAt,
          },
        },
        { upsert: true }
      );
    },

    async createIndex(index) {
      await database.collection(index.collection).createIndex(index.key, {
        name: index.name,
        ...(index.unique === undefined ? {} : { unique: index.unique }),
        ...(index.expireAfterSeconds === undefined
          ? {}
          : { expireAfterSeconds: index.expireAfterSeconds }),
      });
    },

    async listIndexes(collection) {
      try {
        const indexes = await database
          .collection(collection)
          .listIndexes()
          .toArray();
        return indexes.map((index) => ({
          name: index.name,
          key: index.key as Record<string, number>,
          ...(index.unique === undefined ? {} : { unique: index.unique }),
          ...(index.expireAfterSeconds === undefined
            ? {}
            : { expireAfterSeconds: index.expireAfterSeconds }),
        }));
      } catch (error) {
        if (isMissingCollectionError(error)) return [];
        throw error;
      }
    },
  };
}
