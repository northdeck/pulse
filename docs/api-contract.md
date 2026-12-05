# API contract

The machine-readable contract is [`openapi.json`](./openapi.json). The same
document is served by `GET /api/openapi.json`.

## Authentication

Public status, incident reads, RSS, Discord health, and the contract itself are
unauthenticated. Incident creation, updates, and deletion use the Auth.js
session cookie established through `/auth/login`. The session user must have
the Entra app role `Pulse.Admin`. The Auth.js catch-all at `/api/auth/*` handles
Microsoft Entra sign-in, callback, and session operations; it is documented in
OpenAPI but remains framework-managed rather than a versioned custom API.

## Errors and limits

JSON errors use `{ "error": "..." }`. Validation failures are `400`; missing
authentication is `401`; missing `Pulse.Admin` is `403`; missing resources are
`404`; idempotency-key payload conflicts are `409`; and process-local write
limits are `429`.

Incident writes are limited separately by HTTP method to 10 requests per valid
client IP per minute. A `Retry-After` header is returned at the limit. These
limits reset with the Node process and are not shared across instances.

## Pagination

`GET /api/incidents` defaults to 25 incidents and accepts `limit` from 1 to
100. The response includes `hasMore` and an opaque `nextCursor`. Send the
cursor in the next request as `cursor`. Cursor content is not an API data
contract and may change; callers must treat it as opaque.

## Headers and side effects

Create requests require `Idempotency-Key` (1–128 characters: letters, digits,
`.`, `_`, `:`, `-`). Replays with the same key and payload return `200`;
different payloads return `409`. Retention is at least 24 hours. Successful
create/update responses include `X-Discord-Notification: queued` or
`not-needed`; this reports durable enqueueing, not delivery.

Incident history and reads cover 30 days.

## Incident event stream

`GET /api/incidents/stream` is a Server-Sent Events stream. Snapshot and
incident events carry SSE `id` fields. Clients may resume by sending the most
recent ID as `Last-Event-ID` or by passing `?since=<id>`. `Last-Event-ID`
takes precedence if both are supplied.

When the cursor is available, the stream replays subsequent incident
create/update/delete events from a process-local window containing the most
recent 500 events or events from the last 15 minutes, whichever limit is
reached first. Cursor values from a restarted process, another instance, or
outside the window cause a `reset` event followed by a fresh `snapshot`.
After reset, clients must replace their local incident state with the snapshot.
Heartbeats are comment-only lines (`: heartbeat`). Slow consumers may be
disconnected and should reconnect using their last received SSE ID.

The event history is not durable or shared across Node.js instances. See
[the stream recovery notes](./incident-event-stream.md).

## Versioning and deprecation

The contract major version is `1.0.0`.

- Additive fields and enum values are backward-compatible; clients must ignore
  unknown fields.
- Breaking request or response changes require a new versioned path (for
  example, `/api/v2/...`) and a major OpenAPI version increment.
- A deprecated operation remains available for at least 90 days after its
  deprecation announcement and until its documented replacement is available.
  Responses include a `Sunset` header when a retirement date is known.
- Before migration, update clients to the replacement operation in the latest
  OpenAPI document and stop depending on undocumented fields, error text, or
  cursor encodings.
- A deprecated operation is removed no sooner than 90 days after the
  deprecation announcement.
- During the deprecation window, clients should support both documented
  response shapes, migrate to the replacement, then retest against the latest
  contract before the old operation is retired.
