import { createHash } from "node:crypto";
import type { CreateIncidentInput, ManualIncidentCreateResult } from "./store";
import {
  IdempotencyConflictError,
  parseIdempotencyKey,
} from "./idempotency";
import { validateCreateIncidentBody } from "./validation";

interface CreateIncidentHandlerDependencies {
  requirePulseAdmin(): Promise<Response | undefined>;
  checkWriteRateLimit(request: Request): Response | undefined;
  createIncidentIdempotently(
    input: CreateIncidentInput,
    idempotencyKey: string,
    requestHash: string
  ): Promise<ManualIncidentCreateResult>;
}

async function readBody(request: Request) {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

export function createIncidentHandler({
  requirePulseAdmin,
  checkWriteRateLimit,
  createIncidentIdempotently,
}: CreateIncidentHandlerDependencies) {
  return async function POST(request: Request) {
    const unauthorized = await requirePulseAdmin();
    if (unauthorized) return unauthorized;

    const rateLimitResponse = checkWriteRateLimit(request);
    if (rateLimitResponse) return rateLimitResponse;

    const idempotencyKey = parseIdempotencyKey(
      request.headers.get("Idempotency-Key")
    );
    if (!idempotencyKey) {
      return Response.json(
        { error: "A valid Idempotency-Key header is required." },
        { status: 400 }
      );
    }

    const validation = validateCreateIncidentBody(await readBody(request));
    if (!validation.ok) {
      return Response.json(
        { error: validation.error },
        { status: validation.status }
      );
    }

    const input = {
      serviceId: validation.service.id,
      serviceName: validation.service.name,
      category: validation.service.category,
      title: validation.title,
      message: validation.message,
    };
    const requestHash = createHash("sha256")
      .update(
        JSON.stringify({
          serviceId: input.serviceId,
          title: input.title?.trim() ?? "",
          message: input.message?.trim() || "An incident has been reported.",
        })
      )
      .digest("hex");
    let result: ManualIncidentCreateResult;
    try {
      result = await createIncidentIdempotently(
        input,
        idempotencyKey,
        requestHash
      );
    } catch (error) {
      if (error instanceof IdempotencyConflictError) {
        return Response.json({ error: error.message }, { status: 409 });
      }
      throw error;
    }

    return Response.json(result.incident, {
      status: result.replayed ? 200 : 201,
      headers: {
        "Cache-Control": "no-store",
        "X-Discord-Notification": "queued",
        "Idempotency-Replayed": String(result.replayed),
      },
    });
  };
}
