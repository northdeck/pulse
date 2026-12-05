import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { createIncidentStore } from "../../lib/status/incidents/store";
import { MemoryIncidentRepository } from "./memory-repository";

test("incident updates preserve the lifecycle and resolution timestamp", async () => {
  const store = createIncidentStore(new MemoryIncidentRepository());
  const startedAt = new Date().toISOString();
  const identifiedAt = new Date(Date.now() + 60_000).toISOString();
  const resolvedAt = new Date(Date.now() + 120_000).toISOString();
  const incident = await store.createIncident({
    serviceId: randomUUID(),
    serviceName: "Portal",
    category: "Core services",
    message: "We are investigating the problem.",
    startedAt,
  });

  assert.equal(incident.status, "investigating");
  assert.equal(incident.updates.length, 1);

  const identified = await store.updateIncident(
    incident.id,
    { status: "identified", message: "The cause has been identified." },
    identifiedAt
  );
  assert.equal(identified?.status, "identified");
  assert.equal(identified?.updates.length, 2);

  const resolved = await store.updateIncident(
    incident.id,
    { status: "resolved", message: "The service is back to normal." },
    resolvedAt
  );
  assert.equal(resolved?.status, "resolved");
  assert.equal(resolved?.resolvedAt, resolvedAt);
  assert.equal((await store.getIncident(incident.id))?.updates.length, 3);
});

test("a service outage creates one incident and recovery resolves it", async () => {
  const store = createIncidentStore(new MemoryIncidentRepository());
  const serviceId = randomUUID();
  const changedAt = new Date().toISOString();
  const outage = {
    id: serviceId,
    name: "Website",
    category: "Core services",
    previousStatus: "operational" as const,
    status: "down" as const,
    changedAt,
  };

  const incident = await store.recordServiceStatusChange(outage);
  assert.ok(incident);
  assert.equal(incident.status, "investigating");

  const duplicate = await store.recordServiceStatusChange({
    ...outage,
    changedAt: new Date(Date.now() + 60_000).toISOString(),
  });
  assert.equal(duplicate?.id, incident.id);
  assert.equal(
    (await store.getIncidents()).filter((item) => item.serviceId === serviceId)
      .length,
    1
  );

  const recoveredAt = new Date(Date.now() + 5 * 60_000).toISOString();
  const recovered = await store.recordServiceStatusChange({
    ...outage,
    previousStatus: "down",
    status: "operational",
    changedAt: recoveredAt,
  });
  assert.equal(recovered?.status, "resolved");
  assert.equal(recovered?.resolvedAt, recoveredAt);
  assert.equal(recovered?.updates.at(-1)?.status, "resolved");
});

test("incidents older than the retention window are removed", async () => {
  const store = createIncidentStore(new MemoryIncidentRepository());
  const recent = await store.recordServiceStatusChange({
    id: randomUUID(),
    name: "Recent service",
    category: "Core services",
    previousStatus: "operational",
    status: "down",
    changedAt: new Date(Date.now() - 29 * 24 * 60 * 60 * 1000).toISOString(),
  });
  const expired = await store.recordServiceStatusChange({
    id: randomUUID(),
    name: "Old service",
    category: "Core services",
    previousStatus: "operational",
    status: "down",
    changedAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString(),
  });

  assert.ok(recent);
  assert.ok(await store.getIncident(recent.id));
  assert.ok(expired);
  assert.equal(await store.getIncident(expired.id), undefined);
});
