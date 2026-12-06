import { spawn } from "node:child_process";
import { createSocket } from "node:dgram";
import { createConnection, isIP } from "node:net";
import { performance } from "node:perf_hooks";
import type {
  Status,
  UptimeDay,
  UptimeObservation,
} from "@/types/index";
import { makeUptimeDays, UPTIME_WINDOW_DAYS } from "../shared/helpers";
import { notifyDiscordStatusChange } from "../notifications/discord";
import { recordServiceStatusChange } from "../incidents/store";
import { statusChecks, type StatusCheckDefinition } from "../config/checks";
import {
  getPersistedServiceStatuses,
  getRecentPersistedStatusChanges,
  getPersistedUptimeObservations,
  pruneExpiredMonitoringData,
  recordUptimeObservations,
  saveServiceStatuses,
  saveStatusTransitions,
} from "../persistence/mongo";

const probeTimeoutMs = 4_000;
const cacheDurationMs = 15_000;
const maxChecks = 24;
const maxPendingAlerts = 100;

export interface ServiceCheckResult {
  id: string;
  name: string;
  category: string;
  method: StatusCheckDefinition["method"];
  status: Status;
  responseMs: number;
  checkedAt: string;
  uptime: UptimeDay[];
  error?: string;
}

export interface StatusChangeEvent {
  id: string;
  name: string;
  category: string;
  status: Status;
  previousStatus?: Status;
  changedAt: string;
  incidentId?: string;
}

type RawServiceCheckResult = Omit<ServiceCheckResult, "uptime">;

interface ProbeResult {
  operational: boolean;
  error?: string;
}

interface StatusSnapshot {
  checkedAt: string;
  services: ServiceCheckResult[];
}

let cachedSnapshot: StatusSnapshot | undefined;
let cacheExpiresAt = 0;
let pendingSnapshot: Promise<StatusSnapshot> | undefined;
const pendingStatusChangeAlerts = new Map<string, StatusChangeEvent>();

class ProbeError extends Error {}

function parseTarget(definition: StatusCheckDefinition, protocol: string) {
  let url: URL;
  try {
    url = new URL(definition.url);
  } catch {
    throw new ProbeError("Invalid configured URL.");
  }

  if (
    url.protocol !== protocol ||
    !url.hostname ||
    url.username ||
    url.password ||
    url.hostname.startsWith("-")
  ) {
    throw new ProbeError("Invalid configured URL.");
  }

  return url;
}

function parsePort(url: URL) {
  const port = Number(url.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ProbeError("A valid port is required.");
  }
  return port;
}

async function probeHttp(
  definition: Extract<StatusCheckDefinition, { method: "HTTP" }>
): Promise<ProbeResult> {
  const protocol = urlProtocol(definition.url);
  if (protocol !== "http:" && protocol !== "https:") {
    throw new ProbeError("HTTP checks require an http or https URL.");
  }
  const url = parseTarget(definition, protocol);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), probeTimeoutMs);
  try {
    const response = await fetch(url, {
      method: definition.httpMethod ?? "GET",
      redirect: "manual",
      signal: controller.signal,
      cache: "no-store",
    });
    const operational = response.status >= 200 && response.status < 400;
    await response.body?.cancel();
    return {
      operational,
      error: operational ? undefined : `HTTP ${response.status}`,
    };
  } catch {
    return {
      operational: false,
      error: controller.signal.aborted ? "Request timed out." : "Request failed.",
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

function urlProtocol(value: string) {
  try {
    return new URL(value).protocol;
  } catch {
    return "";
  }
}

function probeTcp(
  definition: Extract<StatusCheckDefinition, { method: "TCP" }>
): Promise<ProbeResult> {
  const url = parseTarget(definition, "tcp:");
  const port = parsePort(url);
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (url.pathname !== "/" || url.search || url.hash) {
    throw new ProbeError("TCP checks require a host and port only.");
  }

  return new Promise((resolve) => {
    const socket = createConnection({ host, port });
    let settled = false;
    const timeoutId = setTimeout(() => {
      finish({ operational: false, error: "Connection timed out." });
    }, probeTimeoutMs);

    function finish(result: ProbeResult) {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      socket.destroy();
      resolve(result);
    }

    socket.once("connect", () => finish({ operational: true }));
    socket.once("error", () =>
      finish({ operational: false, error: "Connection failed." })
    );
  });
}

function probeUdp(
  definition: Extract<StatusCheckDefinition, { method: "UDP" }>
): Promise<ProbeResult> {
  const url = parseTarget(definition, "udp:");
  const port = parsePort(url);
  if (url.pathname !== "/" || url.search || url.hash) {
    throw new ProbeError("UDP checks require a host and port only.");
  }
  if (!definition.udpPayload) {
    throw new ProbeError("UDP checks require a udpPayload.");
  }

  const host = url.hostname.replace(/^\[|\]$/g, "");
  const socket = createSocket(isIP(host) === 6 ? "udp6" : "udp4");

  return new Promise((resolve) => {
    let settled = false;
    const timeoutId = setTimeout(() => {
      finish({ operational: false, error: "No UDP response before timeout." });
    }, probeTimeoutMs);

    function finish(result: ProbeResult) {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      socket.close();
      resolve(result);
    }

    socket.once("message", (message) => {
      const expected = definition.expectedResponse;
      const operational = !expected || message.toString().includes(expected);
      finish({
        operational,
        error: operational ? undefined : "Unexpected UDP response.",
      });
    });
    socket.once("error", () =>
      finish({ operational: false, error: "UDP request failed." })
    );
    socket.send(definition.udpPayload, port, host, (error) => {
      if (error) finish({ operational: false, error: "UDP request failed." });
    });
  });
}

function probeIcmp(
  definition: Extract<StatusCheckDefinition, { method: "ICMP" }>
): Promise<ProbeResult> {
  const url = parseTarget(definition, "icmp:");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (
    url.port ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    (!isIP(host) && !/^[a-zA-Z0-9.-]+$/.test(host))
  ) {
    throw new ProbeError("Invalid ICMP host.");
  }

  return new Promise((resolve) => {
    let settled = false;
    const args =
      process.platform === "win32"
        ? ["-n", "1", "-w", String(probeTimeoutMs), host]
        : ["-c", "1", "-W", String(Math.ceil(probeTimeoutMs / 1000)), host];
    const timeoutId = setTimeout(() => {
      child.kill();
      finish({ operational: false, error: "ICMP request timed out." });
    }, probeTimeoutMs + 500);
    const child = spawn("ping", args, { stdio: "ignore", windowsHide: true });

    function finish(result: ProbeResult) {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      resolve(result);
    }

    child.once("error", () =>
      finish({ operational: false, error: "ICMP checks are unavailable." })
    );
    child.once("close", (code) =>
      finish(
        code === 0
          ? { operational: true }
          : { operational: false, error: "ICMP request failed." }
      )
    );
  });
}

async function probe(definition: StatusCheckDefinition): Promise<ProbeResult> {
  switch (definition.method) {
    case "HTTP":
      return probeHttp(definition);
    case "TCP":
      return probeTcp(definition);
    case "UDP":
      return probeUdp(definition);
    case "ICMP":
      return probeIcmp(definition);
  }
}

async function checkService(
  definition: StatusCheckDefinition,
  checkedAt: string
): Promise<RawServiceCheckResult> {
  const start = performance.now();
  let result: ProbeResult;
  try {
    result = await probe(definition);
  } catch (error) {
    result = {
      operational: false,
      error:
        error instanceof ProbeError
          ? error.message
          : "Check configuration is invalid.",
    };
  }

  return {
    id: definition.id,
    name: definition.name,
    category: definition.category,
    method: definition.method,
    status: result.operational ? "operational" : "down",
    responseMs: Math.round(performance.now() - start),
    checkedAt,
    ...(result.error ? { error: result.error } : {}),
  };
}

async function refreshStatusSnapshot(): Promise<StatusSnapshot> {
  if (statusChecks.length > maxChecks) {
    throw new Error(`Configure no more than ${maxChecks} status checks.`);
  }

  const ids = new Set<string>();
  for (const check of statusChecks) {
    if (!check.id || ids.has(check.id)) {
      throw new Error("Every configured status check must have a unique id.");
    }
    ids.add(check.id);
  }

  const checkedAt = new Date().toISOString();
  const serviceResults = await Promise.all(
    statusChecks.map((check) => checkService(check, checkedAt))
  );
  const changes = await recordStatusChanges(serviceResults);
  for (const change of changes) {
    const incident = await recordServiceStatusChange(change);
    if (incident) change.incidentId = incident.id;
  }
  await saveStatusTransitions(changes);
  await saveServiceStatuses(serviceResults);
  const dailyObservations = await recordDailyObservations(serviceResults);
  const referenceDate = new Date(checkedAt);
  const snapshot = {
    checkedAt,
    services: serviceResults.map((service) => ({
      ...service,
      uptime: makeUptimeDays(
        dailyObservations.get(service.id) ?? [],
        referenceDate
      ),
    })),
  };
  for (const change of changes) {
    if (change.status === "down" || change.previousStatus === "down") {
      const eventKey = `${change.id}:${change.changedAt}`;
      pendingStatusChangeAlerts.set(eventKey, change);
      while (pendingStatusChangeAlerts.size > maxPendingAlerts) {
        const oldest = pendingStatusChangeAlerts.keys().next().value;
        if (oldest === undefined) break;
        pendingStatusChangeAlerts.delete(oldest);
      }
      void notifyDiscordStatusChange(change);
    }
  }
  cachedSnapshot = snapshot;
  cacheExpiresAt = Date.now() + cacheDurationMs;
  return snapshot;
}

async function recordStatusChanges(services: RawServiceCheckResult[]) {
  const previousStatuses = await getPersistedServiceStatuses(
    services.map((service) => service.id)
  );
  const changes: StatusChangeEvent[] = [];

  for (const service of services) {
    const previousStatus = previousStatuses.get(service.id);
    if (previousStatus === service.status) continue;

    const change: StatusChangeEvent = {
      id: service.id,
      name: service.name,
      category: service.category,
      status: service.status,
      ...(previousStatus ? { previousStatus } : {}),
      changedAt: service.checkedAt,
    };
    changes.push(change);
  }

  return changes;
}

async function recordDailyObservations(services: RawServiceCheckResult[]) {
  const checkedAt = services[0]?.checkedAt;
  if (!checkedAt) return new Map<string, UptimeObservation[]>();
  const lastDate = checkedAt.slice(0, 10);

  const firstDate = new Date(
    Date.parse(`${lastDate}T00:00:00Z`) -
      (UPTIME_WINDOW_DAYS - 1) * 24 * 60 * 60 * 1000
  )
    .toISOString()
    .slice(0, 10);
  await recordUptimeObservations(services);
  await pruneExpiredMonitoringData(new Date(checkedAt), firstDate);
  return getPersistedUptimeObservations(
    services.map((service) => service.id),
    firstDate,
    lastDate
  );
}

export async function getServiceStatusSnapshot(): Promise<StatusSnapshot> {
  if (cachedSnapshot && Date.now() < cacheExpiresAt) return cachedSnapshot;
  if (pendingSnapshot) return pendingSnapshot;

  pendingSnapshot = refreshStatusSnapshot();
  try {
    return await pendingSnapshot;
  } finally {
    pendingSnapshot = undefined;
  }
}

export async function getRecentStatusChanges() {
  return getRecentPersistedStatusChanges();
}

export function getPendingStatusChangeAlerts() {
  return [...pendingStatusChangeAlerts.values()];
}

export function markStatusChangeAlertDelivered(event: StatusChangeEvent) {
  pendingStatusChangeAlerts.delete(`${event.id}:${event.changedAt}`);
}