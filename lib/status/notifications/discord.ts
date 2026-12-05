import { statusGroupAnchorId } from "../shared/helpers";
import type { StatusChangeEvent } from "../monitoring/probes";
import type { Incident, IncidentUpdate } from "@/types/incident";

interface NotificationState {
  delivered: Set<string>;
  pending: Map<string, Promise<boolean>>;
  metrics: NotificationMetrics;
}

interface NotificationMetrics {
  attempts: number;
  retries: number;
  successfulDeliveries: number;
  failedDeliveries: number;
  consecutiveFailures: number;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
}

interface DiscordAlert {
  key: string;
  serviceId: string;
  serviceName: string;
  category: string;
  status: string;
  title: string;
  summary: string;
  statusLabel: string;
  timestampLabel: string;
  occurredAt: string;
  incidentId?: string;
  accentColor: number;
}

const globalState = globalThis as typeof globalThis & {
  __northdeckStatusNotifications?: Partial<NotificationState>;
};
const notificationState: NotificationState = {
  delivered:
    globalState.__northdeckStatusNotifications?.delivered ?? new Set<string>(),
  pending:
    globalState.__northdeckStatusNotifications?.pending ??
    new Map<string, Promise<boolean>>(),
  metrics:
    globalState.__northdeckStatusNotifications?.metrics ?? {
      attempts: 0,
      retries: 0,
      successfulDeliveries: 0,
      failedDeliveries: 0,
      consecutiveFailures: 0,
      lastAttemptAt: null,
      lastSuccessAt: null,
      lastFailureAt: null,
    },
};
globalState.__northdeckStatusNotifications = notificationState;

const requestTimeoutMs = 10_000;
const maxAttempts = 4;
const initialRetryDelayMs = 1_000;
const maxRetryDelayMs = 30_000;

class DiscordDeliveryError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly status?: number,
    readonly retryAfterMs?: number
  ) {
    super(message);
    this.name = "DiscordDeliveryError";
  }
}

function getDiscordWebhookUrl() {
  const value = process.env.DISCORD_STATUS_WEBHOOK_URL;
  if (!value) return undefined;

  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    !["discord.com", "discordapp.com"].includes(url.hostname) ||
    !/^\/api\/webhooks\/\d+\/[^/]+$/.test(url.pathname)
  ) {
    throw new Error(
      "DISCORD_STATUS_WEBHOOK_URL must be a valid Discord webhook URL."
    );
  }

  url.searchParams.set("with_components", "true");
  return url;
}

function getStatusPageUrl() {
  const value = process.env.STATUS_PAGE_URL;
  if (!value) return undefined;

  const url = new URL(value);
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password
  ) {
    throw new Error("STATUS_PAGE_URL must be an absolute HTTP(S) URL.");
  }
  url.search = "";
  url.hash = "";
  return url;
}

function parseRetryAfter(response: Response, body: string) {
  const header = response.headers.get("retry-after");
  if (header) {
    const seconds = Number(header);
    if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
    const date = Date.parse(header);
    if (Number.isFinite(date)) return Math.max(0, date - Date.now());
  }

  try {
    const parsed: unknown = JSON.parse(body);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "retry_after" in parsed &&
      typeof parsed.retry_after === "number" &&
      parsed.retry_after >= 0
    ) {
      return parsed.retry_after * 1000;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function retryDelay(attempt: number) {
  const backoff = Math.min(
    initialRetryDelayMs * 2 ** (attempt - 1),
    maxRetryDelayMs
  );
  return Math.round(backoff * (0.8 + Math.random() * 0.4));
}

function sleep(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function redactError(error: unknown) {
  const message = error instanceof Error ? error.message : "Unknown delivery error.";
  return message.replace(
    /https?:\/\/(?:discord(?:app)?\.com)\/api\/webhooks\/\d+\/[^?\s]+/gi,
    "[redacted Discord webhook URL]"
  );
}

async function postDiscordAlert(
  alert: DiscordAlert,
  webhookUrl: URL,
  statusPageUrl: URL
) {
  const incidentUrl = new URL(statusPageUrl);
  if (alert.incidentId) {
    incidentUrl.hash = "";
    incidentUrl.pathname = `${incidentUrl.pathname.replace(/\/+$/, "")}/incidents/${encodeURIComponent(alert.incidentId)}`;
  } else {
    incidentUrl.hash = statusGroupAnchorId(alert.category);
  }
  const occurredAt = Math.floor(Date.parse(alert.occurredAt) / 1000);
  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      flags: 1 << 15,
      allowed_mentions: { parse: [] },
      components: [
        {
          type: 17,
          accent_color: alert.accentColor,
          components: [
            {
              type: 10,
              content: `# ${alert.title}\n> ${alert.summary}\n\n- **Service:** ${alert.serviceName}\n- **Status:** ${alert.statusLabel}\n- **Category:** ${alert.category}\n- **${alert.timestampLabel}:** <t:${occurredAt}:F>`,
            },
            {
              type: 14,
              divider: true,
              spacing: 1,
            },
            {
              type: 1,
              components: [
                {
                  type: 2,
                  style: 5,
                  label: "View status page",
                  url: statusPageUrl.toString(),
                },
                {
                  type: 2,
                  style: 5,
                  label: "View incident",
                  url: incidentUrl.toString(),
                },
              ],
            },
          ],
        },
      ],
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(requestTimeoutMs),
  });

  if (!response.ok) {
    const body = await response.text();
    const retryable =
      response.status === 408 ||
      response.status === 429 ||
      response.status >= 500;
    throw new DiscordDeliveryError(
      `Discord webhook responded with HTTP ${response.status}.`,
      retryable,
      response.status,
      parseRetryAfter(response, body)
    );
  }
  await response.body?.cancel();
  return true;
}

async function deliverWithRetry(alert: DiscordAlert) {
  let webhookUrl: URL | undefined;
  let statusPageUrl: URL | undefined;
  try {
    webhookUrl = getDiscordWebhookUrl();
    statusPageUrl = getStatusPageUrl();
  } catch (error) {
    const timestamp = new Date().toISOString();
    notificationState.metrics.failedDeliveries += 1;
    notificationState.metrics.consecutiveFailures += 1;
    notificationState.metrics.lastFailureAt = timestamp;
    console.error(
      JSON.stringify({
        event: "discord_webhook_delivery_failed",
        serviceId: alert.serviceId,
        status: alert.status,
        attempts: 0,
        error: redactError(error),
      })
    );
    return false;
  }

  if (!webhookUrl || !statusPageUrl) return false;

  const startedAt = Date.now();
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const attemptedAt = new Date().toISOString();
    notificationState.metrics.attempts += 1;
    notificationState.metrics.lastAttemptAt = attemptedAt;

    try {
      await postDiscordAlert(alert, webhookUrl, statusPageUrl);
      notificationState.metrics.successfulDeliveries += 1;
      notificationState.metrics.consecutiveFailures = 0;
      notificationState.metrics.lastSuccessAt = new Date().toISOString();
      console.info(
        JSON.stringify({
          event: "discord_webhook_delivery_succeeded",
          serviceId: alert.serviceId,
          status: alert.status,
          attempts: attempt,
          durationMs: Date.now() - startedAt,
        })
      );
      return true;
    } catch (error) {
      const retryable =
        !(error instanceof DiscordDeliveryError) || error.retryable;
      if (retryable && attempt < maxAttempts) {
        const delayMs = Math.min(
          maxRetryDelayMs,
          error instanceof DiscordDeliveryError && error.retryAfterMs !== undefined
            ? error.retryAfterMs
            : retryDelay(attempt)
        );
        notificationState.metrics.retries += 1;
        console.warn(
          JSON.stringify({
            event: "discord_webhook_retry",
            serviceId: alert.serviceId,
            status: alert.status,
            attempt,
            nextAttempt: attempt + 1,
            delayMs,
            httpStatus:
              error instanceof DiscordDeliveryError ? error.status : undefined,
            error: redactError(error),
          })
        );
        await sleep(delayMs);
        continue;
      }

      const timestamp = new Date().toISOString();
      notificationState.metrics.failedDeliveries += 1;
      notificationState.metrics.consecutiveFailures += 1;
      notificationState.metrics.lastFailureAt = timestamp;
      console.error(
        JSON.stringify({
          event: "discord_webhook_delivery_failed",
          serviceId: alert.serviceId,
          status: alert.status,
          attempts: attempt,
          durationMs: Date.now() - startedAt,
          httpStatus:
            error instanceof DiscordDeliveryError ? error.status : undefined,
          error: redactError(error),
        })
      );
      return false;
    }
  }
  return false;
}

async function notifyDiscordAlert(alert: DiscordAlert) {
  const eventKey = alert.key;
  if (notificationState.delivered.has(eventKey)) return true;

  const pendingNotification = notificationState.pending.get(eventKey);
  if (pendingNotification) return pendingNotification;

  const notification = deliverWithRetry(alert);
  notificationState.pending.set(eventKey, notification);
  try {
    const delivered = await notification;
    if (delivered) {
      notificationState.delivered.add(eventKey);
      while (notificationState.delivered.size > 200) {
        const oldest = notificationState.delivered.values().next().value;
        if (oldest === undefined) break;
        notificationState.delivered.delete(oldest);
      }
    }
    return delivered;
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "discord_webhook_delivery_failed",
        serviceId: alert.serviceId,
        status: alert.status,
        attempts: 0,
        error: redactError(error),
      })
    );
    return false;
  } finally {
    notificationState.pending.delete(eventKey);
  }
}

export function notifyDiscordStatusChange(event: StatusChangeEvent) {
  const isDown = event.status === "down";
  return notifyDiscordAlert({
    key: `${event.id}:${event.changedAt}`,
    serviceId: event.id,
    serviceName: event.name,
    category: event.category,
    status: event.status,
    title: isDown ? "Service outage" : "Service recovered",
    summary: isDown
      ? `**${event.name}** is currently unavailable. The team will investigate the issue & update the status page when possible. Please have patience.`
      : `**${event.name}** has recovered and is operational again.`,
    statusLabel: isDown ? "TLOS (Total Loss of Service)" : "Operational",
    timestampLabel: isDown ? "Detected At" : "Recovered At",
    occurredAt: event.changedAt,
    ...(event.incidentId ? { incidentId: event.incidentId } : {}),
    accentColor: isDown ? 0xc0392b : 0x168a70,
  });
}

function getIncidentStatusLabel(status: Incident["status"]) {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function incidentAlert(
  incident: Incident,
  update: IncidentUpdate,
  kind: "created" | "updated"
) {
  const isResolved = incident.status === "resolved";
  return {
    key: `incident:${incident.id}:${kind}:${update.createdAt}`,
    serviceId: incident.serviceId,
    serviceName: incident.serviceName,
    category: incident.category,
    status: incident.status,
    title:
      kind === "created"
        ? "Incident reported"
        : isResolved
          ? "Incident resolved"
          : "Incident updated",
    summary:
      kind === "created"
        ? `**${incident.title}** was reported. ${update.message}`
        : `**${incident.title}** — ${update.message}`,
    statusLabel: getIncidentStatusLabel(incident.status),
    timestampLabel: kind === "created" ? "Reported At" : "Updated At",
    occurredAt: update.createdAt,
    incidentId: incident.id,
    accentColor: isResolved ? 0x168a70 : 0xc0392b,
  } satisfies DiscordAlert;
}

export function notifyDiscordIncidentCreated(
  incident: Incident,
  eventId?: string
) {
  const initialUpdate = incident.updates[0];
  if (!initialUpdate) {
    throw new Error("Cannot notify Discord about an incident without an update.");
  }
  const alert = incidentAlert(incident, initialUpdate, "created");
  return notifyDiscordAlert(
    eventId ? { ...alert, key: `outbox:${eventId}` } : alert
  );
}

export function notifyDiscordIncidentUpdated(
  incident: Incident,
  update: IncidentUpdate,
  eventId?: string
) {
  const alert = incidentAlert(incident, update, "updated");
  return notifyDiscordAlert(
    eventId ? { ...alert, key: `outbox:${eventId}` } : alert
  );
}

export function getDiscordDeliveryHealth() {
  const configured = Boolean(
    process.env.DISCORD_STATUS_WEBHOOK_URL && process.env.STATUS_PAGE_URL
  );
  const metrics = notificationState.metrics;
  const status = !configured
    ? "disabled"
    : metrics.lastAttemptAt === null && metrics.lastFailureAt === null
      ? "unknown"
      : metrics.consecutiveFailures > 0
        ? "degraded"
        : "healthy";

  return {
    status,
    configured,
    ...metrics,
  };
}
