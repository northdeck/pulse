import {
  getPendingStatusChangeAlerts,
  getServiceStatusSnapshot,
  markStatusChangeAlertDelivered,
} from "./probes";
import { pruneExpiredIncidents } from "../incidents/store";
import { pruneExpiredMonitoringData } from "../persistence/mongo";
import { notifyDiscordStatusChange } from "../notifications/discord";
import {
  processIncidentNotificationBatch,
  pruneDeliveredIncidentNotifications,
} from "../notifications/incident-outbox-worker";

const monitorIntervalMs = 60_000;
const notificationPollIntervalMs = 5_000;
let monitorTimer: ReturnType<typeof setInterval> | undefined;
let notificationTimer: ReturnType<typeof setInterval> | undefined;
let cycleInProgress = false;
let notificationCycleInProgress = false;

async function runMonitorCycle() {
  if (cycleInProgress) return;
  cycleInProgress = true;

  try {
    await pruneExpiredIncidents();
    await pruneExpiredMonitoringData();
    await pruneDeliveredIncidentNotifications();
    await getServiceStatusSnapshot();
    for (const event of getPendingStatusChangeAlerts()) {
      if (await notifyDiscordStatusChange(event)) {
        markStatusChangeAlertDelivered(event);
      }
    }
  } catch (error) {
    console.error("Status monitor check failed.", error);
  } finally {
    cycleInProgress = false;
  }
}

async function runIncidentNotificationCycle() {
  if (notificationCycleInProgress) return;
  notificationCycleInProgress = true;
  try {
    await processIncidentNotificationBatch();
  } catch (error) {
    console.error("Incident notification outbox processing failed.", error);
  } finally {
    notificationCycleInProgress = false;
  }
}

export function startStatusMonitor() {
  if (monitorTimer) return;

  if (!process.env.DISCORD_STATUS_WEBHOOK_URL) {
    console.warn(
      "Discord alerts are disabled; set DISCORD_STATUS_WEBHOOK_URL."
    );
  }
  if (!process.env.STATUS_PAGE_URL) {
    console.warn("Discord alert links are disabled; set STATUS_PAGE_URL.");
  }

  void runMonitorCycle();
  monitorTimer = setInterval(() => {
    void runMonitorCycle();
  }, monitorIntervalMs);
  monitorTimer.unref();
  void runIncidentNotificationCycle();
  notificationTimer = setInterval(() => {
    void runIncidentNotificationCycle();
  }, notificationPollIntervalMs);
  notificationTimer.unref();
  console.info("Node.js status monitor started with a 60-second interval.");
}
