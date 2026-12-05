# Persistence index migrations

MongoDB indexes are managed explicitly by the versioned migration runner.
Normal application connections disable Mongoose automatic index creation, and
application code must not call `Model.init()` to build indexes. Add future
schema/index changes as a new migration version in
`lib/status/persistence/migrations.ts`; do not edit an already-released
migration.

## Deployment order

1. Back up the database and rehearse the migration against a representative
   staging database. Set `MONGO_URL` for the migration process using the
   deployment secret manager; the CLI does not load or print `.env` contents.
2. Deploy the release artifact containing the migration definitions, then run
   `npm run db:migrate -- apply` once, from a controlled deployment step.
   Do not run migrations concurrently from multiple application replicas.
3. Run `npm run db:migrate -- verify`. Start or scale the application only
   after verification succeeds.

`apply` creates any missing indexes for unapplied migration versions and
records a version only after all of its indexes exist. Index creation is
idempotent, so an interrupted migration can be rerun after resolving its
reported cause. Existing data that violates a required unique index causes the
migration to fail rather than modifying or deleting those records. Correct
the duplicates deliberately, then rerun.

`verify` is read-only. It checks the migration ledger and each required index's
name, key pattern, uniqueness, and TTL setting. It does not remove extra
indexes. Both commands require a MongoDB connection through `MONGO_URL`.

## Compatibility and operational effects

Migration version 1 adds indexes for the existing incident, transition,
service-status, uptime-observation, idempotency, and notification-outbox
collections; it does not transform documents. Existing application versions
can continue using the same collections and fields, but releases that disable
automatic index creation rely on the migration being applied first. Test
against a copy or representative dataset before production, especially if
unique keys may contain duplicates.

The migration adds TTL indexes for existing `expiresAt` fields. MongoDB deletes
expired documents asynchronously after the indexes are created; this cleanup
is irreversible. TTL cleanup timing is controlled by MongoDB and is not an
exact-time retention guarantee.

## Rollback limitations

These migrations have no automatic down operation. Rolling back application
code does not roll back an applied migration or restore documents removed by
TTL cleanup. Indexes should normally remain in place across an application
rollback. If an index must be removed, assess the compatibility and data
integrity impact and perform that operation manually under a separate,
reviewed recovery plan. Do not delete migration-ledger records to simulate a
rollback.

## Tests

`npm test` includes migration tests using representative legacy-shaped
documents and an in-memory migration-store fixture. Those tests verify
idempotent application, read-only drift detection, and clear failure when
existing records violate a unique index. They require no production database
credentials. They do not replace staging verification against MongoDB.
