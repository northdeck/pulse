import type {
  IncidentNotificationJob,
  IncidentNotificationQueue,
} from "./outbox-types";

const initialRetryDelayMs = 30_000;
const maxRetryDelayMs = 30 * 60_000;

export function incidentNotificationRetryDelay(attempt: number) {
  return Math.min(
    initialRetryDelayMs * 2 ** Math.max(0, attempt - 1),
    maxRetryDelayMs
  );
}

export function createIncidentNotificationWorker(
  queue: IncidentNotificationQueue,
  deliver: (job: IncidentNotificationJob) => Promise<boolean>,
  now: () => number = Date.now
) {
  return async function processNext() {
    const job = await queue.claim();
    if (!job) return false;

    let delivered: boolean;
    try {
      delivered = await deliver(job);
    } catch (error) {
      console.error("Incident notification delivery raised an error.", error);
      await queue.retry(
        job,
        new Date(now() + incidentNotificationRetryDelay(job.attempts)),
        "Discord notification delivery raised an error."
      );
      return true;
    }

    if (delivered) {
      await queue.markDelivered(job);
    } else {
      await queue.retry(
        job,
        new Date(now() + incidentNotificationRetryDelay(job.attempts)),
        "Discord webhook delivery failed."
      );
    }
    return true;
  };
}
