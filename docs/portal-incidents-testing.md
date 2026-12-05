# Portal incident tools (testing only)

`/portal/incidents` is an internal testing page for the incident creation,
update, and deletion APIs. It is available only to signed-in users whose Entra
session contains the `Pulse.Admin` app role.

This page is **not a sandbox**. Changes are written to the configured MongoDB
database and affect the shared incident history:

- Creating an incident makes it visible on the public status pages and queues
  a Discord alert.
- Updating an incident changes its status or public timeline and queues a
  Discord alert when it adds a timeline update.
- Discord delivery happens asynchronously. The outbox retries failed
  deliveries; inspect `GET /api/status/discord/health` and server logs for
  delivery and retry status.
- Deleting an incident permanently removes it. Deletions do not send a Discord
  alert or retract messages already sent.

See the [API contract](./api-contract.md) or `GET /api/openapi.json` for
request constraints, authentication requirements, response shapes, and status
codes.

Use a staging/test database and a test Discord webhook when exercising the
page. Avoid creating test incidents in production. Create requests use an
idempotency key retained for 24 hours, so retrying the same form submission
does not create another incident. The API rate limit is ten write requests per
client IP per minute per Node.js process.
