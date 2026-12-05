# Portal incident tools (testing only)

`/portal/incidents` is an internal testing page for the incident creation,
update, and deletion APIs. It is available only to signed-in users whose Entra
session contains the `Pulse.Admin` app role.

This page is **not a sandbox**. Changes are written to the configured MongoDB
database and affect the shared incident history:

- Creating an incident makes it visible on the public status pages and sends a
  Discord alert when the webhook is configured.
- Updating an incident changes its status or public timeline and sends a
  Discord alert when configured.
- Deleting an incident permanently removes it. Deletions do not send a Discord
  alert or retract messages already sent.

Use a staging/test database and a test Discord webhook when exercising the
page. Avoid creating test incidents in production. The API rate limit is ten
write requests per client IP per minute per Node.js process.
