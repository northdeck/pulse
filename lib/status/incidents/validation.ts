import { statusChecks, type StatusCheckDefinition } from "../config/checks";
import { isIncidentStatus, type IncidentStatus } from "@/types/incident";

type CreateIncidentValidation =
  | {
      ok: true;
      service: StatusCheckDefinition;
      title?: string;
      message?: string;
    }
  | { ok: false; status: 400 | 404; error: string };

type UpdateIncidentValidation =
  | { ok: true; status?: IncidentStatus; message?: string }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function validateCreateIncidentBody(
  body: unknown
): CreateIncidentValidation {
  if (!isRecord(body) || typeof body.serviceId !== "string" || !body.serviceId.trim()) {
    return {
      ok: false,
      status: 400,
      error: "A configured serviceId is required.",
    };
  }

  const service = statusChecks.find((check) => check.id === body.serviceId);
  if (!service) {
    return {
      ok: false,
      status: 404,
      error: "Configured service not found.",
    };
  }

  if (
    (body.title !== undefined &&
      (typeof body.title !== "string" || body.title.length > 200)) ||
    (body.message !== undefined &&
      (typeof body.message !== "string" || body.message.length > 2000))
  ) {
    return {
      ok: false,
      status: 400,
      error: "title must be at most 200 characters and message at most 2000.",
    };
  }

  return {
    ok: true,
    service,
    ...(typeof body.title === "string" ? { title: body.title } : {}),
    ...(typeof body.message === "string" ? { message: body.message } : {}),
  };
}

export function validateUpdateIncidentBody(
  body: unknown
): UpdateIncidentValidation {
  if (
    !isRecord(body) ||
    (body.status === undefined && body.message === undefined) ||
    (body.status !== undefined && !isIncidentStatus(body.status)) ||
    (body.message !== undefined &&
      (typeof body.message !== "string" ||
        body.message.length === 0 ||
        body.message.length > 2000))
  ) {
    return {
      ok: false,
      error: "Provide a valid status and/or a message up to 2000 characters.",
    };
  }

  return {
    ok: true,
    status: isIncidentStatus(body.status) ? body.status : undefined,
    message: typeof body.message === "string" ? body.message : undefined,
  };
}
