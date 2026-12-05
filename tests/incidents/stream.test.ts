import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { createIncidentStore } from "../../lib/status/incidents/store";
import { createIncidentStreamHandler } from "../../lib/status/incidents/stream";
import { MemoryIncidentRepository } from "./memory-repository";

function readEvent(chunk: Uint8Array | undefined) {
  const text = new TextDecoder().decode(chunk);
  const event = text.match(/^event: (.+)$/m)?.[1];
  const data = text.match(/^data: (.+)$/m)?.[1];
  assert.ok(event);
  assert.ok(data);
  return { event, data: JSON.parse(data) as Record<string, unknown> };
}

test("incident stream sends a snapshot and publishes incident changes", async (t) => {
  const store = createIncidentStore(new MemoryIncidentRepository());
  const get = createIncidentStreamHandler({
    getIncidents: store.getIncidents,
    subscribeToIncidents: store.subscribeToIncidents,
  });
  const response = await get(
    new Request("http://status.test/api/incidents/stream")
  );
  assert.equal(response.headers.get("Content-Type"), "text/event-stream; charset=utf-8");
  assert.ok(response.body);

  const reader = response.body.getReader();
  t.after(() => reader.cancel());

  const snapshot = readEvent((await reader.read()).value);
  assert.equal(snapshot.event, "snapshot");
  assert.ok(Array.isArray(snapshot.data.incidents));

  const incident = await store.createIncident({
    serviceId: randomUUID(),
    serviceName: "Website",
    category: "Core services",
  });
  const created = readEvent((await reader.read()).value);
  assert.equal(created.event, "incident");
  assert.equal(
    (created.data.incident as Record<string, unknown>).id,
    incident.id
  );

  await store.updateIncident(
    incident.id,
    { status: "resolved", message: "The service has recovered." },
    "2026-12-05T12:00:00.000Z"
  );
  const updated = readEvent((await reader.read()).value);
  assert.equal(updated.event, "incident");
  assert.equal(
    (updated.data.incident as Record<string, unknown>).status,
    "resolved"
  );

  assert.equal(await store.deleteIncident(incident.id), true);
  const deleted = readEvent((await reader.read()).value);
  assert.equal(deleted.event, "incident");
  assert.equal(deleted.data.type, "deleted");
  assert.equal(deleted.data.incidentId, incident.id);
  assert.equal(await store.getIncident(incident.id), undefined);
  assert.equal(await store.deleteIncident(incident.id), false);
});
