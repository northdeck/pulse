import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { GET as listIncidents } from "../../app/api/incidents/route";
import {
  defaultIncidentPageSize,
  parseIncidentCursor,
  parseIncidentPageSize,
} from "../../lib/status/incidents/pagination";
import { createIncidentStore } from "../../lib/status/incidents/store";
import { checkIncidentWriteRateLimit } from "../../lib/status/incidents/rate-limit";
import {
  validateCreateIncidentBody,
  validateUpdateIncidentBody,
} from "../../lib/status/incidents/validation";
import { MemoryIncidentRepository } from "./memory-repository";
import { statusChecks } from "../../lib/status/config/checks";

test("incident listing uses a stable cursor across pages", async () => {
  const store = createIncidentStore(new MemoryIncidentRepository());
  const now = Date.now();
  const created = await Promise.all(
    [0, 1, 2].map((offset) =>
      store.createIncident({
        serviceId: randomUUID(),
        serviceName: "Portal",
        category: "Core services",
        startedAt: new Date(now - offset * 1000).toISOString(),
      })
    )
  );

  const firstPage = await store.getIncidentPage(2);
  assert.deepEqual(
    firstPage.incidents.map((incident) => incident.id),
    created.slice(0, 2).map((incident) => incident.id)
  );
  assert.equal(firstPage.hasMore, true);
  assert.ok(firstPage.nextCursor);

  const cursor = parseIncidentCursor(firstPage.nextCursor);
  assert.ok(cursor);
  const secondPage = await store.getIncidentPage(2, cursor);
  assert.deepEqual(
    secondPage.incidents.map((incident) => incident.id),
    [created[2].id]
  );
  assert.equal(secondPage.hasMore, false);
  assert.equal(secondPage.nextCursor, null);
  assert.equal(parseIncidentPageSize(null), defaultIncidentPageSize);
});

test("incident listing rejects invalid cursor and page size", async () => {
  const invalidLimit = await listIncidents(
    new Request("http://status.test/api/incidents?limit=101")
  );
  const invalidCursor = await listIncidents(
    new Request("http://status.test/api/incidents?cursor=not-a-cursor")
  );
  assert.equal(invalidLimit.status, 400);
  assert.equal(invalidCursor.status, 400);
  assert.equal(parseIncidentPageSize("0"), undefined);
});

test("incident creation validates input and accepts a configured service", () => {
  const missingService = validateCreateIncidentBody({ serviceId: " " });
  assert.equal(missingService.ok, false);
  if (!missingService.ok) assert.equal(missingService.status, 400);

  const unknownService = validateCreateIncidentBody({
    serviceId: "not-configured",
  });
  assert.equal(unknownService.ok, false);
  if (!unknownService.ok) assert.equal(unknownService.status, 404);

  const tooLong = validateCreateIncidentBody({
    serviceId: statusChecks[0].id,
    title: "x".repeat(201),
  });
  assert.equal(tooLong.ok, false);

  const valid = validateCreateIncidentBody({
    serviceId: statusChecks[0].id,
    title: "Portal access issue",
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.service.id, statusChecks[0].id);
    assert.equal(valid.title, "Portal access issue");
  }
});

test("incident updates reject invalid status and accept valid updates", () => {
  const invalid = validateUpdateIncidentBody({ status: "unknown-status" });
  assert.equal(invalid.ok, false);

  const valid = validateUpdateIncidentBody({
    status: "monitoring",
    message: "The fix is being monitored.",
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.status, "monitoring");
    assert.equal(valid.message, "The fix is being monitored.");
  }
});

test("incident write rate limiter returns 429 after ten requests in one minute", () => {
  const request = new Request("http://status.test/api/incidents", {
    method: "POST",
    headers: { "X-Real-IP": "198.51.100.12" },
  });
  for (let attempt = 0; attempt < 10; attempt += 1) {
    assert.equal(checkIncidentWriteRateLimit(request), undefined);
  }

  const limited = checkIncidentWriteRateLimit(request);
  assert.equal(limited?.status, 429);
  assert.ok(Number(limited?.headers.get("Retry-After")) > 0);
});

test("incident write limits are isolated by HTTP method", () => {
  const headers = { "X-Real-IP": "198.51.100.13" };
  const createRequest = new Request("http://status.test/api/incidents", {
    method: "POST",
    headers,
  });
  const deleteRequest = new Request("http://status.test/api/incidents/incident-id", {
    method: "DELETE",
    headers,
  });

  for (let attempt = 0; attempt < 10; attempt += 1) {
    assert.equal(checkIncidentWriteRateLimit(createRequest), undefined);
  }
  assert.equal(checkIncidentWriteRateLimit(createRequest)?.status, 429);
  assert.equal(checkIncidentWriteRateLimit(deleteRequest), undefined);
});
