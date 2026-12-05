import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { createIncidentStore } from "../../lib/status/incidents/store";
import { createIncidentStreamHandler } from "../../lib/status/incidents/stream";
import type { Incident } from "../../types/incident";
import { MemoryIncidentRepository } from "./memory-repository";

function readEvent(chunk: Uint8Array | undefined) {
  const text = new TextDecoder().decode(chunk);
  const id = text.match(/^id: (.+)$/m)?.[1];
  const event = text.match(/^event: (.+)$/m)?.[1];
  const data = text.match(/^data: (.+)$/m)?.[1];
  assert.ok(event);
  assert.ok(data);
  return { id, event, data: JSON.parse(data) as Record<string, unknown> };
}

test("incident stream sends a snapshot and publishes incident changes", async (t) => {
  const store = createIncidentStore(new MemoryIncidentRepository());
  const get = createIncidentStreamHandler({
    getIncidents: store.getIncidents,
    subscribeToIncidentEvents: store.subscribeToIncidentEvents,
    getIncidentEventCursor: store.getIncidentEventCursor,
    getIncidentEventsAfter: store.getIncidentEventsAfter,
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
  assert.ok(snapshot.id);
  assert.ok(Array.isArray(snapshot.data.incidents));

  const incident = await store.createIncident({
    serviceId: randomUUID(),
    serviceName: "Website",
    category: "Core services",
  });
  const created = readEvent((await reader.read()).value);
  assert.equal(created.event, "incident");
  assert.ok(created.id);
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

test("incident stream replays only events after Last-Event-ID", async (t) => {
  const store = createIncidentStore(new MemoryIncidentRepository());
  const initialCursor = store.getIncidentEventCursor();
  const incident = await store.createIncident({
    serviceId: randomUUID(),
    serviceName: "Website",
    category: "Core services",
  });
  const createdEvent = store.getIncidentEventsAfter(initialCursor).events[0];
  assert.ok(createdEvent);
  await store.updateIncident(incident.id, {
    status: "monitoring",
    message: "Recovery is underway.",
  });
  await store.deleteIncident(incident.id);

  const get = createIncidentStreamHandler({
    getIncidents: store.getIncidents,
    subscribeToIncidentEvents: store.subscribeToIncidentEvents,
    getIncidentEventCursor: store.getIncidentEventCursor,
    getIncidentEventsAfter: store.getIncidentEventsAfter,
  });
  const response = await get(
    new Request("http://status.test/api/incidents/stream", {
      headers: { "Last-Event-ID": createdEvent.id },
    })
  );
  assert.ok(response.body);
  const reader = response.body.getReader();
  t.after(() => reader.cancel());

  const replayed = readEvent((await reader.read()).value);
  assert.equal(replayed.event, "incident");
  assert.notEqual(replayed.event, "snapshot");
  assert.equal(
    (replayed.data.incident as { id: string }).id,
    incident.id
  );
  assert.ok(replayed.id);

  const deleted = readEvent((await reader.read()).value);
  assert.equal(deleted.event, "incident");
  assert.equal(deleted.data.type, "deleted");
  assert.equal(deleted.data.incidentId, incident.id);
  assert.notEqual(deleted.id, replayed.id);
});

test("incident stream buffers changes while its initial snapshot loads", async (t) => {
  const store = createIncidentStore(new MemoryIncidentRepository());
  let resolveSnapshot!: (incidents: Incident[]) => void;
  const snapshot = new Promise<Incident[]>((resolve) => {
    resolveSnapshot = resolve;
  });
  const get = createIncidentStreamHandler({
    getIncidents: () => snapshot,
    subscribeToIncidentEvents: store.subscribeToIncidentEvents,
    getIncidentEventCursor: store.getIncidentEventCursor,
    getIncidentEventsAfter: store.getIncidentEventsAfter,
  });
  const response = await get(
    new Request("http://status.test/api/incidents/stream")
  );
  assert.ok(response.body);
  const reader = response.body.getReader();
  t.after(() => reader.cancel());

  const incident = await store.createIncident({
    serviceId: randomUUID(),
    serviceName: "Website",
    category: "Core services",
  });
  resolveSnapshot([]);

  const initialSnapshot = readEvent((await reader.read()).value);
  assert.equal(initialSnapshot.event, "snapshot");
  assert.deepEqual(initialSnapshot.data.incidents, []);
  const buffered = readEvent((await reader.read()).value);
  assert.equal(buffered.event, "incident");
  assert.equal(
    (buffered.data.incident as { id: string }).id,
    incident.id
  );
});

test("incident stream does not replay a buffered change already in the snapshot", async (t) => {
  const store = createIncidentStore(new MemoryIncidentRepository());
  let resolveSnapshot!: (incidents: Incident[]) => void;
  const snapshot = new Promise<Incident[]>((resolve) => {
    resolveSnapshot = resolve;
  });
  const get = createIncidentStreamHandler({
    getIncidents: () => snapshot,
    subscribeToIncidentEvents: store.subscribeToIncidentEvents,
    getIncidentEventCursor: store.getIncidentEventCursor,
    getIncidentEventsAfter: store.getIncidentEventsAfter,
  });
  const response = await get(
    new Request("http://status.test/api/incidents/stream")
  );
  assert.ok(response.body);
  const reader = response.body.getReader();
  t.after(() => reader.cancel());

  const incident = await store.createIncident({
    serviceId: randomUUID(),
    serviceName: "Website",
    category: "Core services",
  });
  resolveSnapshot(await store.getIncidents());
  const initialSnapshot = readEvent((await reader.read()).value);
  assert.equal(initialSnapshot.event, "snapshot");
  assert.equal((initialSnapshot.data.incidents as unknown[]).length, 1);

  await store.updateIncident(incident.id, {
    status: "monitoring",
    message: "Recovery is underway.",
  });
  const event = readEvent((await reader.read()).value);
  assert.equal(event.event, "incident");
  assert.equal(
    (event.data.incident as { status: string }).status,
    "monitoring"
  );
});

test("expired incident stream cursors reset to a fresh snapshot", async (t) => {
  const store = createIncidentStore(new MemoryIncidentRepository());
  const oldCursor = store.getIncidentEventCursor();
  for (let index = 0; index < 501; index += 1) {
    await store.createIncident({
      serviceId: `service-${index}`,
      serviceName: "Website",
      category: "Core services",
    });
  }

  const get = createIncidentStreamHandler({
    getIncidents: store.getIncidents,
    subscribeToIncidentEvents: store.subscribeToIncidentEvents,
    getIncidentEventCursor: store.getIncidentEventCursor,
    getIncidentEventsAfter: store.getIncidentEventsAfter,
  });
  const response = await get(
    new Request("http://status.test/api/incidents/stream", {
      headers: { "Last-Event-ID": oldCursor },
    })
  );
  assert.ok(response.body);
  const reader = response.body.getReader();
  t.after(() => reader.cancel());

  const reset = readEvent((await reader.read()).value);
  assert.equal(reset.event, "reset");
  const snapshot = readEvent((await reader.read()).value);
  assert.equal(snapshot.event, "snapshot");
  assert.ok(snapshot.id);
  assert.equal((snapshot.data.incidents as unknown[]).length, 501);
});

test("slow incident stream consumers are disconnected when their buffer fills", async (t) => {
  let publish: ((event: {
    id: string;
    event: {
      type: "created";
      incident: {
        id: string;
        serviceId: string;
        serviceName: string;
        category: string;
        title: string;
        status: "investigating";
        startedAt: string;
        updatedAt: string;
        updates: { status: "investigating"; message: string; createdAt: string }[];
      };
    };
  }) => void) | undefined;
  const get = createIncidentStreamHandler({
    getIncidents: async () => [],
    subscribeToIncidentEvents(listener) {
      publish = listener;
      return () => {};
    },
    getIncidentEventCursor: () => "instance:0",
    getIncidentEventsAfter: () => ({ canReplay: false, events: [] }),
  });
  const response = await get(
    new Request("http://status.test/api/incidents/stream")
  );
  assert.ok(response.body);
  const reader = response.body.getReader();
  t.after(() => reader.cancel());
  assert.equal(readEvent((await reader.read()).value).event, "snapshot");
  assert.ok(publish);

  const largeValue = "x".repeat(12_000);
  for (let index = 1; index <= 30; index += 1) {
    publish({
      id: `instance:${index}`,
      event: {
        type: "created",
        incident: {
          id: `incident-${index}`,
          serviceId: `service-${index}`,
          serviceName: largeValue,
          category: "Core services",
          title: "Incident",
          status: "investigating",
          startedAt: "2026-12-05T00:00:00.000Z",
          updatedAt: "2026-12-05T00:00:00.000Z",
          updates: [
            {
              status: "investigating",
              message: "Incident reported.",
              createdAt: "2026-12-05T00:00:00.000Z",
            },
          ],
        },
      },
    });
  }

  let done = false;
  while (!done) {
    done = (await reader.read()).done;
  }
  assert.equal(done, true);
});
