import {
  claimIncidentNotification,
  getIncidentNotificationOutboxHealth,
  markIncidentNotificationDelivered,
  pruneDeliveredIncidentNotifications,
  retryIncidentNotification,
} from "../persistence/mongo";
import {
  notifyDiscordIncidentCreated,
  notifyDiscordIncidentUpdated,
} from "./discord";
import { createIncidentNotificationWorker } from "./incident-outbox";

const batchSize = 10;

const processNext = createIncidentNotificationWorker(
  {
    claim: claimIncidentNotification,
    markDelivered: markIncidentNotificationDelivered,
    retry: retryIncidentNotification,
  },
  (job) =>
    job.kind === "created"
      ? notifyDiscordIncidentCreated(job.incident, job.eventId)
      : notifyDiscordIncidentUpdated(job.incident, job.update, job.eventId)
);

export async function processIncidentNotificationBatch() {
  let processed = 0;
  while (processed < batchSize && (await processNext())) {
    processed += 1;
  }
  return processed;
}

export {
  getIncidentNotificationOutboxHealth,
  pruneDeliveredIncidentNotifications,
};
