"use client";

import { useRef, useState, type FormEvent } from "react";
import type { Incident, IncidentStatus } from "@/types/incident";
import {
  incidentStatuses,
  isIncident,
  isIncidentStatus,
} from "@/types/incident";
import { statusChecks } from "@/lib/status/config/checks";
import { formatIncidentDateTime, incidentStatusLabel } from "../incidents/format";

interface IncidentPageData {
  incidents: Incident[];
  hasMore: boolean;
  nextCursor: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseIncidentPage(value: unknown): IncidentPageData | undefined {
  if (
    !isRecord(value) ||
    !Array.isArray(value.incidents) ||
    !value.incidents.every(isIncident) ||
    typeof value.hasMore !== "boolean" ||
    (value.nextCursor !== null && typeof value.nextCursor !== "string")
  ) {
    return undefined;
  }

  return {
    incidents: value.incidents,
    hasMore: value.hasMore,
    nextCursor: value.nextCursor,
  };
}

async function readResponse(response: Response): Promise<unknown> {
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error("The server returned an invalid response.");
  }

  if (!response.ok) {
    const message =
      isRecord(payload) && typeof payload.error === "string"
        ? payload.error
        : `The request failed with status ${response.status}.`;
    throw new Error(message);
  }

  return payload;
}

function errorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "An unexpected error occurred. Please try again.";
}

export function IncidentManagementPanel({
  initialPage,
}: {
  initialPage: IncidentPageData;
}) {
  const [page, setPage] = useState(initialPage);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [serviceId, setServiceId] = useState(statusChecks[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [initialMessage, setInitialMessage] = useState("");
  const createRequest = useRef<{ fingerprint: string; key: string } | null>(
    null
  );

  async function loadFirstPage() {
    setIsLoading(true);
    setError("");
    try {
      const response = await fetch("/api/incidents?limit=100", {
        cache: "no-store",
      });
      const payload = await readResponse(response);
      const nextPage = parseIncidentPage(payload);
      if (!nextPage) {
        throw new Error("The server returned an invalid incident list.");
      }
      setPage(nextPage);
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      setIsLoading(false);
    }
  }

  async function loadMore() {
    if (!page.nextCursor) return;
    setIsLoadingMore(true);
    setError("");
    try {
      const query = new URLSearchParams({
        limit: "100",
        cursor: page.nextCursor,
      });
      const response = await fetch(`/api/incidents?${query}`, {
        cache: "no-store",
      });
      const payload = await readResponse(response);
      const nextPage = parseIncidentPage(payload);
      if (!nextPage) {
        throw new Error("The server returned an invalid incident list.");
      }
      setPage((current) => {
        const existingIds = new Set(
          current.incidents.map((incident) => incident.id)
        );
        return {
          ...nextPage,
          incidents: [
            ...current.incidents,
            ...nextPage.incidents.filter(
              (incident) => !existingIds.has(incident.id)
            ),
          ],
        };
      });
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      setIsLoadingMore(false);
    }
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const requestBody = {
      serviceId,
      title: title.trim(),
      message: initialMessage.trim(),
    };
    const fingerprint = JSON.stringify(requestBody);
    const previousRequest = createRequest.current;
    const idempotencyKey =
      previousRequest?.fingerprint === fingerprint
        ? previousRequest.key
        : crypto.randomUUID();
    createRequest.current = { fingerprint, key: idempotencyKey };
    setIsMutating(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/incidents", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify(requestBody),
      });
      const payload = await readResponse(response);
      if (!isIncident(payload)) {
        throw new Error("The server returned an invalid incident.");
      }
      createRequest.current = null;
      setTitle("");
      setInitialMessage("");
      setNotice(
        response.headers.get("Idempotency-Replayed") === "true"
          ? "This create request was already processed; the existing incident was returned."
          : "Incident created; Discord notification queued."
      );
      setPage((current) => ({
        ...current,
        incidents: [
          payload,
          ...current.incidents.filter((incident) => incident.id !== payload.id),
        ],
      }));
    } catch (createError) {
      setError(errorMessage(createError));
    } finally {
      setIsMutating(false);
    }
  }

  async function handleUpdate(
    id: string,
    status: IncidentStatus,
    message: string
  ): Promise<Incident | undefined> {
    setIsMutating(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/incidents/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          ...(message.trim() ? { message: message.trim() } : {}),
        }),
      });
      const payload = await readResponse(response);
      if (!isIncident(payload)) {
        throw new Error("The server returned an invalid incident.");
      }
      const notificationStatus = response.headers.get("X-Discord-Notification");
      setNotice(
        notificationStatus === "queued"
          ? "Incident updated; Discord notification queued."
          : "Incident updated."
      );
      setPage((current) => ({
        ...current,
        incidents: current.incidents.map((incident) =>
          incident.id === id ? payload : incident
        ),
      }));
      return payload;
    } catch (updateError) {
      setError(errorMessage(updateError));
      return undefined;
    } finally {
      setIsMutating(false);
    }
  }

  async function handleDelete(id: string) {
    setIsMutating(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/incidents/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const payload = await readResponse(response);
      if (!isRecord(payload) || payload.deleted !== true || payload.id !== id) {
        throw new Error("The server did not confirm the incident deletion.");
      }
      setNotice("Incident deleted.");
      setPage((current) => ({
        ...current,
        incidents: current.incidents.filter((incident) => incident.id !== id),
      }));
      return true;
    } catch (deleteError) {
      setError(errorMessage(deleteError));
      return false;
    } finally {
      setIsMutating(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-5 py-10 sm:px-6">
      <header className="mb-8">
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-white/40">
          Pulse.Admin · test tools
        </p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white">
          Incident management
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-white/55">
          Create, update, and delete incidents to test the management API.
          Changes are written to shared incident data; deletion is permanent.
        </p>
      </header>

      {error && (
        <p
          role="alert"
          className="mb-5 rounded-lg border border-red-400/20 bg-red-400/[0.06] px-4 py-3 text-sm text-red-200"
        >
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="mb-5 rounded-lg border border-white/[0.12] bg-white/[0.04] px-4 py-3 text-sm text-white/75"
        >
          {notice}
        </p>
      )}

      <section className="rounded-xl border border-white/[0.1] bg-[#0b0d12]/80 p-5 sm:p-6">
        <h2 className="text-base font-semibold text-white">Create incident</h2>
        <form
          onSubmit={handleCreate}
          className="mt-5 grid gap-4 sm:grid-cols-2"
        >
          <label className="grid gap-1.5 text-xs text-white/60">
            Service
            <select
              required
              value={serviceId}
              onChange={(event) => setServiceId(event.target.value)}
              className="h-10 rounded-lg border border-white/[0.12] bg-[#080a0e] px-3 text-sm text-white outline-none focus:border-white/30"
            >
              {statusChecks.map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name} · {service.category}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1.5 text-xs text-white/60">
            Title <span className="text-white/35">(optional)</span>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={200}
              placeholder="Defaults to “{service} is unavailable”"
              className="h-10 rounded-lg border border-white/[0.12] bg-[#080a0e] px-3 text-sm text-white outline-none placeholder:text-white/25 focus:border-white/30"
            />
          </label>
          <label className="grid gap-1.5 text-xs text-white/60 sm:col-span-2">
            Initial update <span className="text-white/35">(optional)</span>
            <textarea
              value={initialMessage}
              onChange={(event) => setInitialMessage(event.target.value)}
              maxLength={2000}
              rows={3}
              placeholder="An incident has been reported."
              className="resize-y rounded-lg border border-white/[0.12] bg-[#080a0e] px-3 py-2 text-sm text-white outline-none placeholder:text-white/25 focus:border-white/30"
            />
          </label>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={isMutating || statusChecks.length === 0}
              className="rounded-lg border border-white/[0.16] bg-white/[0.06] px-4 py-2.5 text-xs font-medium text-white/80 transition-colors hover:bg-white/[0.1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isMutating ? "Working…" : "Create incident"}
            </button>
          </div>
        </form>
      </section>

      <section className="mt-9" aria-labelledby="incident-list-heading">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2
              id="incident-list-heading"
              className="text-base font-semibold text-white"
            >
              Recent incidents
            </h2>
            <p className="mt-1 text-xs text-white/40">
              Update status or add a timeline message.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setIsLoading(true);
              void loadFirstPage();
            }}
            disabled={isLoading || isMutating}
            className="rounded-md px-2.5 py-1.5 text-xs text-white/55 transition-colors hover:bg-white/[0.06] hover:text-white disabled:opacity-50"
          >
            Refresh
          </button>
        </div>

        {isLoading ? (
          <p role="status" className="py-8 text-sm text-white/45">
            Loading incidents…
          </p>
        ) : page.incidents.length === 0 ? (
          <p className="rounded-xl border border-white/[0.08] bg-white/[0.02] px-5 py-8 text-sm text-white/45">
            No incidents are currently available.
          </p>
        ) : (
          <ol className="space-y-3">
            {page.incidents.map((incident) => (
              <IncidentEditor
                key={incident.id}
                incident={incident}
                disabled={isMutating}
                onUpdate={handleUpdate}
                onDelete={handleDelete}
              />
            ))}
          </ol>
        )}

        {page.hasMore && (
          <button
            type="button"
            onClick={() => void loadMore()}
            disabled={isLoadingMore || isMutating}
            className="mt-4 rounded-lg border border-white/[0.12] px-4 py-2 text-xs text-white/65 transition-colors hover:bg-white/[0.06] disabled:opacity-50"
          >
            {isLoadingMore ? "Loading…" : "Load older incidents"}
          </button>
        )}
      </section>
    </main>
  );
}

function IncidentEditor({
  incident,
  disabled,
  onUpdate,
  onDelete,
}: {
  incident: Incident;
  disabled: boolean;
  onUpdate: (
    id: string,
    status: IncidentStatus,
    message: string
  ) => Promise<Incident | undefined>;
  onDelete: (id: string) => Promise<boolean>;
}) {
  const [status, setStatus] = useState(incident.status);
  const [message, setMessage] = useState("");

  async function submitUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const updatedIncident = await onUpdate(incident.id, status, message);
    if (updatedIncident) {
      setStatus(updatedIncident.status);
      setMessage("");
    }
  }

  async function confirmDelete() {
    const confirmed = window.confirm(
      `Permanently delete “${incident.title}”? This cannot be undone.`
    );
    if (confirmed) await onDelete(incident.id);
  }

  const latestUpdate = incident.updates.at(-1);

  return (
    <li className="rounded-xl border border-white/[0.1] bg-[#0b0d12]/75 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-white">
            {incident.title}
          </h3>
          <p className="mt-1 text-xs text-white/45">
            {incident.serviceName} · {incident.category} ·{" "}
            {incidentStatusLabel(incident.status)}
          </p>
          <p className="mt-2 text-xs leading-5 text-white/65">
            {latestUpdate?.message ?? "No update message."}
          </p>
          <time
            dateTime={incident.updatedAt}
            className="mt-2 block text-[11px] text-white/35"
          >
            Updated {formatIncidentDateTime(incident.updatedAt)}
          </time>
        </div>
        <button
          type="button"
          onClick={() => void confirmDelete()}
          disabled={disabled}
          className="rounded-md border border-red-300/20 px-3 py-1.5 text-xs text-red-200/75 transition-colors hover:bg-red-400/[0.08] hover:text-red-100 disabled:opacity-40"
        >
          Delete
        </button>
      </div>

      <form
        onSubmit={submitUpdate}
        className="mt-4 grid gap-3 border-t border-white/[0.07] pt-4 sm:grid-cols-[180px_1fr_auto]"
      >
        <label className="grid gap-1 text-[11px] text-white/45">
          Status
          <select
            value={status}
            onChange={(event) => {
              if (isIncidentStatus(event.target.value)) {
                setStatus(event.target.value);
              }
            }}
            disabled={disabled}
            className="h-9 rounded-md border border-white/[0.12] bg-[#080a0e] px-2.5 text-xs text-white outline-none focus:border-white/30 disabled:opacity-50"
          >
            {incidentStatuses.map((value) => (
              <option key={value} value={value}>
                {incidentStatusLabel(value)}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-[11px] text-white/45">
          Timeline message <span className="text-white/30">(optional)</span>
          <input
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            maxLength={2000}
            placeholder="Add an update to the timeline"
            disabled={disabled}
            className="h-9 rounded-md border border-white/[0.12] bg-[#080a0e] px-2.5 text-xs text-white outline-none placeholder:text-white/25 focus:border-white/30 disabled:opacity-50"
          />
        </label>
        <button
          type="submit"
          disabled={
            disabled ||
            (status === incident.status && message.trim().length === 0)
          }
          className="self-end rounded-md border border-white/[0.14] px-3 py-2 text-xs text-white/70 transition-colors hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-40"
        >
          Save update
        </button>
      </form>
    </li>
  );
}
