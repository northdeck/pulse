import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import test from "node:test";
import {
  pulseAdminAuthorizationResponse,
} from "../../lib/auth/require-pulse-admin";
import { createDeleteIncidentHandler } from "../../lib/status/incidents/delete-handler";
import { createIncidentStore, type IncidentStore } from "../../lib/status/incidents/store";
import { mongoIncidentRepository } from "../../lib/status/persistence/mongo";
import { MemoryIncidentRepository } from "./memory-repository";

const mongoTestUrl = process.env.MONGO_TEST_URL?.trim();

function createHandler(
  store: IncidentStore,
  user: { roles?: unknown } | null | undefined
) {
  return createDeleteIncidentHandler({
    requirePulseAdmin: async () => pulseAdminAuthorizationResponse(user),
    checkWriteRateLimit: () => undefined,
    deleteIncident: store.deleteIncident,
  });
}

function deleteRequest(id: string) {
  return new Request(`http://status.test/api/incidents/${id}`, {
    method: "DELETE",
  });
}

function deleteContext(id: string) {
  return { params: Promise.resolve({ id }) };
}

test("incident deletion requires authentication and Pulse.Admin", async () => {
  const store = createIncidentStore(new MemoryIncidentRepository());
  const incident = await store.createIncident({
    serviceId: randomUUID(),
    serviceName: "Portal",
    category: "Core services",
  });

  const unauthenticated = await createHandler(store, undefined)(
    deleteRequest(incident.id),
    deleteContext(incident.id)
  );
  const unauthorized = await createHandler(store, {
    roles: ["Pulse.Reader"],
  })(deleteRequest(incident.id), deleteContext(incident.id));

  assert.equal(unauthenticated.status, 401);
  assert.equal(unauthorized.status, 403);
  assert.ok(await store.getIncident(incident.id));
});

test("incident deletion returns 404 when the incident does not exist", async () => {
  const store = createIncidentStore(new MemoryIncidentRepository());
  const id = randomUUID();
  const response = await createHandler(store, { roles: ["Pulse.Admin"] })(
    deleteRequest(id),
    deleteContext(id)
  );

  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "Incident not found." });
});

test("incident deletion removes the incident and publishes a deletion event", async () => {
  const store = createIncidentStore(new MemoryIncidentRepository());
  const incident = await store.createIncident({
    serviceId: randomUUID(),
    serviceName: "Portal",
    category: "Core services",
  });
  let publishedEvent: unknown;
  const unsubscribe = store.subscribeToIncidents((event) => {
    publishedEvent = event;
  });

  try {
    const response = await createHandler(store, { roles: ["Pulse.Admin"] })(
      deleteRequest(incident.id),
      deleteContext(incident.id)
    );

    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.deepEqual(await response.json(), {
      id: incident.id,
      deleted: true,
    });
    assert.equal(await store.getIncident(incident.id), undefined);
    assert.deepEqual(publishedEvent, {
      type: "deleted",
      incidentId: incident.id,
    });
  } finally {
    unsubscribe();
  }
});

test(
  "MongoDB deletion persists through the DELETE handler",
  { skip: !mongoTestUrl },
  async () => {
    if (mongoTestUrl === process.env.MONGO_URL?.trim()) {
      throw new Error("MONGO_TEST_URL must not point to MONGO_URL.");
    }
    const previousMongoUrl = process.env.MONGO_URL;
    process.env.MONGO_URL = mongoTestUrl;
    const store = createIncidentStore(mongoIncidentRepository);
    let incidentId: string | undefined;
    let incidentDeleted = false;
    let publishedEvent: unknown;
    let unsubscribe = () => {};

    try {
      const incident = await store.createIncident({
        serviceId: `delete-test-${randomUUID()}`,
        serviceName: "Deletion integration test",
        category: "Test services",
        title: "Temporary incident for deletion integration test",
      });
      incidentId = incident.id;
      unsubscribe = store.subscribeToIncidents((event) => {
        publishedEvent = event;
      });

      const response = await createHandler(store, {
        roles: ["Pulse.Admin"],
      })(deleteRequest(incident.id), deleteContext(incident.id));

      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), {
        id: incident.id,
        deleted: true,
      });
      incidentDeleted = true;
      assert.equal(await store.getIncident(incident.id), undefined);
      assert.deepEqual(publishedEvent, {
        type: "deleted",
        incidentId: incident.id,
      });
    } finally {
      unsubscribe();
      try {
        if (incidentId && !incidentDeleted) {
          await store.deleteIncident(incidentId);
        }
      } finally {
        try {
          await mongoose.disconnect();
        } finally {
          if (previousMongoUrl === undefined) {
            delete process.env.MONGO_URL;
          } else {
            process.env.MONGO_URL = previousMongoUrl;
          }
        }
      }
    }
  }
);
