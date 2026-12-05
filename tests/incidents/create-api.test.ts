import assert from "node:assert/strict";
import test from "node:test";
import { pulseAdminAuthorizationResponse } from "../../lib/auth/require-pulse-admin";
import { createIncidentHandler } from "../../lib/status/incidents/create-handler";
import { createIncidentStore } from "../../lib/status/incidents/store";
import { MemoryIncidentRepository } from "./memory-repository";
import { statusChecks } from "../../lib/status/config/checks";

function createRequest(
  body: Record<string, unknown>,
  idempotencyKey?: string
) {
  return new Request("http://status.test/api/incidents", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body: JSON.stringify(body),
  });
}

test("incident creation requires Pulse.Admin and an idempotency key", async () => {
  const store = createIncidentStore(new MemoryIncidentRepository());
  const create = createIncidentHandler({
    requirePulseAdmin: async () => pulseAdminAuthorizationResponse(undefined),
    checkWriteRateLimit: () => undefined,
    createIncidentIdempotently: store.createIncidentIdempotently,
  });
  const body = { serviceId: statusChecks[0].id };

  assert.equal((await create(createRequest(body))).status, 401);

  const adminCreate = createIncidentHandler({
    requirePulseAdmin: async () =>
      pulseAdminAuthorizationResponse({ roles: ["Pulse.Admin"] }),
    checkWriteRateLimit: () => undefined,
    createIncidentIdempotently: store.createIncidentIdempotently,
  });
  assert.equal((await adminCreate(createRequest(body))).status, 400);
});

test("incident creation retries with the same key return the original incident", async () => {
  const store = createIncidentStore(new MemoryIncidentRepository());
  const create = createIncidentHandler({
    requirePulseAdmin: async () =>
      pulseAdminAuthorizationResponse({ roles: ["Pulse.Admin"] }),
    checkWriteRateLimit: () => undefined,
    createIncidentIdempotently: store.createIncidentIdempotently,
  });
  const body = {
    serviceId: statusChecks[0].id,
    title: "Portal login failure",
    message: "We are investigating.",
  };

  const first = await create(createRequest(body, "create-req-1"));
  const replay = await create(createRequest(body, "create-req-1"));
  const conflict = await create(
    createRequest({ ...body, title: "Different incident" }, "create-req-1")
  );
  const firstIncident = await first.json();
  const replayIncident = await replay.json();

  assert.equal(first.status, 201);
  assert.equal(first.headers.get("X-Discord-Notification"), "queued");
  assert.equal(first.headers.get("Idempotency-Replayed"), "false");
  assert.equal(replay.status, 200);
  assert.equal(replay.headers.get("Idempotency-Replayed"), "true");
  assert.equal(replayIncident.id, firstIncident.id);
  assert.equal(conflict.status, 409);
  assert.equal((await store.getIncidents()).length, 1);
});
