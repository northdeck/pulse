import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import type { StatusChangeEvent } from "../../lib/status/monitoring/probes";
import type { Incident } from "../../types/incident";
import {
  notifyDiscordIncidentCreated,
  notifyDiscordIncidentUpdated,
  notifyDiscordStatusChange,
} from "../../lib/status/notifications/discord";

test("outage and recovery alerts link to the specific incident", async (t) => {
  const previousWebhook = process.env.DISCORD_STATUS_WEBHOOK_URL;
  const previousStatusPage = process.env.STATUS_PAGE_URL;
  const previousFetch = globalThis.fetch;
  const calls: Array<{ url: string; body: string }> = [];
  const incidentId = randomUUID();

  process.env.DISCORD_STATUS_WEBHOOK_URL =
    "https://discord.com/api/webhooks/123456789012345678/test-token";
  process.env.STATUS_PAGE_URL = "https://status.example.test";
  globalThis.fetch = async (input, init) => {
    calls.push({ url: String(input), body: String(init?.body) });
    return new Response(null, { status: 204 });
  };

  t.after(() => {
    if (previousWebhook === undefined) {
      delete process.env.DISCORD_STATUS_WEBHOOK_URL;
    } else {
      process.env.DISCORD_STATUS_WEBHOOK_URL = previousWebhook;
    }
    if (previousStatusPage === undefined) {
      delete process.env.STATUS_PAGE_URL;
    } else {
      process.env.STATUS_PAGE_URL = previousStatusPage;
    }
    globalThis.fetch = previousFetch;
  });

  const outage: StatusChangeEvent = {
    id: randomUUID(),
    incidentId,
    name: "Client Portal",
    category: "Core services",
    previousStatus: "operational",
    status: "down",
    changedAt: "2026-12-05T12:00:00.000Z",
  };
  const recovery: StatusChangeEvent = {
    ...outage,
    previousStatus: "down",
    status: "operational",
    changedAt: "2026-12-05T12:05:00.000Z",
  };

  assert.equal(await notifyDiscordStatusChange(outage), true);
  assert.equal(await notifyDiscordStatusChange(recovery), true);
  assert.equal(calls.length, 2);

  const outagePayload = JSON.parse(calls[0].body) as {
    components: Array<{
      components: Array<{
        content?: string;
        components?: Array<{ url?: string }>;
      }>;
    }>;
  };
  const recoveryPayload = JSON.parse(calls[1].body) as typeof outagePayload;
  const outageContainer = outagePayload.components[0];
  const recoveryContainer = recoveryPayload.components[0];

  assert.match(outageContainer.components[0].content ?? "", /Service outage/);
  assert.match(recoveryContainer.components[0].content ?? "", /Service recovered/);
  assert.equal(
    outageContainer.components[2].components?.[1].url,
    `https://status.example.test/incidents/${incidentId}`
  );
  assert.equal(
    recoveryContainer.components[2].components?.[1].url,
    `https://status.example.test/incidents/${incidentId}`
  );
});

test("manual incident creation and updates notify Discord", async (t) => {
  const previousWebhook = process.env.DISCORD_STATUS_WEBHOOK_URL;
  const previousStatusPage = process.env.STATUS_PAGE_URL;
  const previousFetch = globalThis.fetch;
  const calls: string[] = [];

  process.env.DISCORD_STATUS_WEBHOOK_URL =
    "https://discord.com/api/webhooks/123456789012345678/test-token";
  process.env.STATUS_PAGE_URL = "https://status.example.test";
  globalThis.fetch = async (_input, init) => {
    calls.push(String(init?.body));
    return new Response(null, { status: 204 });
  };

  t.after(() => {
    if (previousWebhook === undefined) {
      delete process.env.DISCORD_STATUS_WEBHOOK_URL;
    } else {
      process.env.DISCORD_STATUS_WEBHOOK_URL = previousWebhook;
    }
    if (previousStatusPage === undefined) {
      delete process.env.STATUS_PAGE_URL;
    } else {
      process.env.STATUS_PAGE_URL = previousStatusPage;
    }
    globalThis.fetch = previousFetch;
  });

  const incident: Incident = {
    id: randomUUID(),
    serviceId: "client-portal",
    serviceName: "Client Portal",
    category: "Core services",
    title: "Portal sign-in is unavailable",
    status: "investigating",
    startedAt: "2026-12-05T12:00:00.000Z",
    updatedAt: "2026-12-05T12:00:00.000Z",
    updates: [
      {
        status: "investigating",
        message: "We are investigating sign-in failures.",
        createdAt: "2026-12-05T12:00:00.000Z",
      },
    ],
  };

  assert.equal(await notifyDiscordIncidentCreated(incident), true);
  const update = {
    status: "monitoring" as const,
    message: "A fix is deployed and being monitored.",
    createdAt: "2026-12-05T12:05:00.000Z",
  };
  assert.equal(
    await notifyDiscordIncidentUpdated(
      { ...incident, status: "monitoring", updatedAt: update.createdAt },
      update
    ),
    true
  );
  assert.equal(calls.length, 2);

  const createdPayload = JSON.parse(calls[0]) as {
    components: Array<{ components: Array<{ content?: string }> }>;
  };
  const updatedPayload = JSON.parse(calls[1]) as typeof createdPayload;
  assert.match(
    createdPayload.components[0].components[0].content ?? "",
    /Incident reported/
  );
  assert.match(
    updatedPayload.components[0].components[0].content ?? "",
    /Incident updated/
  );
  assert.match(
    updatedPayload.components[0].components[0].content ?? "",
    /A fix is deployed and being monitored/
  );
});
