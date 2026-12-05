import {
  getPendingStatusChangeAlerts,
  getServiceStatusSnapshot,
  markStatusChangeAlertDelivered,
} from "./probes";
import { pruneExpiredIncidents } from "../incidents/store";
import { pruneExpiredMonitoringData } from "../persistence/mongo";
import { notifyDiscordStatusChange } from "../notifications/discord";

const monitorIntervalMs = 60_000;
let monitorTimer: ReturnType<typeof setInterval> | undefined;
let cycleInProgress = false;

async function runMonitorCycle() {
  if (cycleInProgress) return;
  cycleInProgress = true;

  try {
    await pruneExpiredIncidents();
    await pruneExpiredMonitoringData();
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
  console.info("Node.js status monitor started with a 60-second interval.");
}
