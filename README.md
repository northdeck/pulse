# Northdeck Status

Northdeck Status is a custom status-monitoring and incident-management
application, not a stock Next.js starter. It combines public service health
pages with Pulse.Admin-only incident tools, persistent history, live updates,
and Discord notifications.

## Architecture

- Next.js 16 App Router and React render public status/history pages and the
  authenticated portal. Route entry points stay in `app/`; page UI is organized
  under `app/views/pages/`.
- The `lib/` modules implement service probes, incident lifecycle and
  persistence, Entra authorization, rate limits, SSE, and Discord delivery.
- Mongoose stores incidents, incident-creation idempotency records, durable
  Discord notification jobs, status transitions, service status, and uptime
  observations in MongoDB. Incident and monitoring history is retained for 30
  days.
- A long-lived Node.js process runs service checks every 60 seconds. SSE
  publishes incident changes to connected status pages.
- Auth.js uses Microsoft Entra. Incident writes and portal pages require the
  `Pulse.Admin` app role.

## Local development

Configure `.env.local` with the required MongoDB, Entra, and optional Discord
settings described below, then run:

```bash
npm run dev
```

Run `npm test`, `npm run lint`, and `npx tsc --noEmit` to validate changes.

## Status monitoring and Discord alerts

The Node.js server starts a status check immediately and repeats it every 60 seconds. Configure these environment variables in `.env.local` for development and in your hosting environment for production:

```env
DISCORD_STATUS_WEBHOOK_URL=https://discord.com/api/webhooks/...
STATUS_PAGE_URL=https://your-public-status-page.example
MONGO_URL=mongodb://...
AVAILABILITY_TARGET_PERCENT=99.9
```

Keep the webhook URL and MongoDB connection string secret; do not commit
`.env.local`. Alerts are sent when monitoring detects an outage or recovery.
Administrator-created and updated incidents are recorded in a MongoDB
transaction together with a durable Discord notification job, then sent by a
background worker rather than delaying the API response. The worker retries
failed deliveries with backoff; the queue uses leases and is safe to claim
across workers. Delivery is at-least-once, so a process crash after Discord
accepts a message but before the job is marked delivered can produce a
duplicate. Components V2 messages include links to the status page and
affected incident. Deleting an incident does not send an alert or retract a
message already sent.

Run this app as a long-lived Node.js server. Monitor timers, automatic-monitor
alert retry state, rate limits, and live SSE subscribers are process-local and
are not shared across instances. Manual incident notifications are durable in
MongoDB; the worker polls every five seconds and retries from 30 seconds up to
30 minutes between attempts.

Discord webhook delivery retries transient failures with bounded exponential
backoff. Structured retry and failure events are written to server logs.
`GET /api/status/discord/health` exposes redacted delivery counters and durable
incident-notification queue counts/timestamps; it never returns webhook
details. The read-only endpoint is unauthenticated. Process-local delivery
counters reset when the Node.js process restarts, while queued jobs remain in
MongoDB.

Incident changes use Server-Sent Events because updates are one-way from the server to the page; a WebSocket is not needed for this flow.

## Incidents API

- `GET /api/incidents?limit=25&cursor=<nextCursor>` returns `{ incidents, hasMore, nextCursor, limit }` (`limit` 1–100; default 25); `POST /api/incidents` creates one for a configured `serviceId` and requires an `Idempotency-Key` header.
- `GET /api/incidents/:id` reads an incident; `PATCH /api/incidents/:id` updates its status or adds an update; `DELETE /api/incidents/:id` permanently deletes it.
- Incident creation, updates, and deletion require an authenticated session containing the `Pulse.Admin` Entra app role. The `/portal/incidents` page provides restricted CRUD testing tools; its changes affect shared incident data.
- Create requests with the same idempotency key and payload return the original incident for at least 24 hours; reusing a key with a different payload returns `409`. The portal retains the key when retrying the same create request after a network error.
- Successful manual creation and updates return `X-Discord-Notification: queued`; this means the durable job was committed, not that Discord has already delivered it. Delivery failures are logged and retried by the worker.
- `GET /api/incidents/stream` streams incident snapshots and changes to the status page using Server-Sent Events.
- [Availability calculation](./docs/uptime-calculation.md) defines observed-check weighting, missing data, per-service and overall values, and the configurable target.
- The [OpenAPI contract](./docs/api-contract.md) documents request/response shapes, authentication, and API versioning; it is also served at `GET /api/openapi.json`. See [incident stream recovery](./docs/incident-event-stream.md) for SSE resume behavior.
- `/history` shows incidents that started in the last 30 days, and `/incidents/:id` shows an incident's status and update timeline. Both pages receive live updates through the incident event stream.
- Each Node process limits incident creation, updates, and deletion to 10 requests per client IP per minute. Configure a trusted proxy to overwrite `X-Real-IP` or `X-Forwarded-For`; requests without a valid client IP share a fallback limit. Limits reset when the process restarts and are not shared across instances.
- Read [the portal incident testing notes](./docs/portal-incidents-testing.md) before using its CRUD tools.
- `MONGO_URL` is required. It must connect to a MongoDB replica set (such as Atlas) because manual incident creation/updates and notification enqueueing use transactions. Mongoose connections are opened lazily and cached per Node.js process; there is no in-memory fallback.
- Apply and verify indexes deliberately with `npm run db:migrate -- apply` and `npm run db:migrate -- verify` before deploying the app; see the [persistence migration guide](./docs/persistence-migrations.md).
- Incidents and their update timelines are stored in MongoDB and retained for 30 days from `startedAt`. Status transitions and daily uptime observations are also persisted for a 30-day history window; the last known service status is retained so changes are detected across restarts. MongoDB TTL indexes clean up expired records, and reads filter expired data immediately.
- MongoDB-backed incident changes are durable, but live SSE notifications are delivered only to subscribers on the same Node.js process.
- Run `npm test` for incident lifecycle, API validation, authorization, retention,
  pagination, idempotency, rate-limit, SSE, and Discord alert tests. Set
  `MONGO_TEST_URL` to an isolated, non-production replica-set database to also
  run the MongoDB deletion and transactional-outbox integration tests. They
  create and remove uniquely identified test records.

Incident history and detail reads remain public. Incident creation, updates,
and deletion require an authenticated session with the `Pulse.Admin` role.

## Microsoft Entra sign-in

The sign-in page is available at `/auth/login` and uses Microsoft Entra as the
only sign-in method. Successful sign-in redirects to `/portal`, which requires
an authenticated session and displays the account name and profile photo when
available. The legacy `/auth/callback` path is redirected to `/portal`.
Configure `AUTH_SECRET`,
`AUTH_MICROSOFT_ENTRA_ID_ID`, `AUTH_MICROSOFT_ENTRA_ID_SECRET`, and
`AUTH_MICROSOFT_ENTRA_ID_ISSUER` in `.env.local` and in the deployment
environment. Set the issuer to your tenant's v2.0 endpoint
(`https://login.microsoftonline.com/<TENANT_ID>/v2.0`) to restrict sign-in to
that tenant. Generate `AUTH_SECRET` with `npx auth secret`. Keep client secrets
out of `.env.example` and source control.

Register a **Web** redirect URI for local development:
`http://localhost:3000/api/auth/callback/microsoft-entra-id`, and register the
matching production URI with your public domain. The Microsoft Entra button
starts the Auth.js OIDC authorization-code flow and creates an eight-hour
session. To restrict access to the `Pulse.Admin` group, define an enabled app
role with value `Pulse.Admin` and allowed member type **Users/Groups** in the
app registration. Assign the `Pulse.Admin` group to that app role under the
enterprise application's **Users and groups** page. The sign-in callback
redirects accounts without the `Pulse.Admin` role claim to a safe access-denied
page, and incident write APIs require an authenticated session with that role.
Keep the group-to-role assignment in Entra;
the application does not look up group membership by display name. Failed or
canceled sign-in attempts return to `/auth/error` with safe guidance for
consent, configuration, and role-assignment issues.

The OpenID Connect claims do not reliably include a profile photo. At
sign-in, the server uses the delegated Microsoft Graph `User.Read` permission
to request the signed-in user's 48px photo. A missing photo or any Graph error
uses the portal's initials avatar instead. The Graph access token is used only
for this server-side request and is not included in the session. In the Entra
app registration, add Microsoft Graph **Delegated** permission `User.Read`;
users must consent to the requested permission, or an administrator must grant
consent if tenant policy requires it.

Pull requests run the CI workflow (`npm ci`, tests, lint, TypeScript, and a
production build). CI supplies clearly non-production placeholders for
`AUTH_SECRET`, `AUTH_MICROSOFT_ENTRA_ID_ID`,
`AUTH_MICROSOFT_ENTRA_ID_SECRET`, and `AUTH_MICROSOFT_ENTRA_ID_ISSUER`, plus a
loopback-only `MONGO_URL` placeholder for the build. No production credentials,
real tenant, or database service are needed. Configure real values only in the
deployment environment.

## Library organization

Status-domain logic lives in `lib/status/`, grouped into `config/`, `content/`, `feeds/`, `incidents/`, `monitoring/`, `notifications/`, and `shared/`. The Node monitor implementation is in `lib/status/monitoring/`; the root `instrumentation.ts` remains as the Next.js-required entrypoint. Keep future domain modules in sibling directories under `lib/`.

## Deployment

Run this as a long-lived Node.js service with MongoDB and the required
environment variables configured. A serverless or multi-instance deployment
does not share monitoring timers, Discord retry/deduplication state, rate
limits, or active SSE subscribers between processes.
