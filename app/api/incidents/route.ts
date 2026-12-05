import {
  createIncidentIdempotently,
  getIncidentPage,
} from "@/lib/status/incidents/store";
import {
  parseIncidentCursor,
  parseIncidentPageSize,
} from "@/lib/status/incidents/pagination";
import { checkIncidentWriteRateLimit } from "@/lib/status/incidents/rate-limit";
import { requirePulseAdmin } from "@/lib/auth/require-pulse-admin";
import { createIncidentHandler } from "@/lib/status/incidents/create-handler";

export async function GET(request: Request) {
  const searchParams = new URL(request.url).searchParams;
  const pageSize = parseIncidentPageSize(searchParams.get("limit"));
  const cursorValue = searchParams.get("cursor");
  const cursor =
    cursorValue === null ? undefined : parseIncidentCursor(cursorValue);

  if (pageSize === undefined || (cursorValue !== null && !cursor)) {
    return Response.json(
      { error: "Provide a valid cursor and a limit between 1 and 100." },
      { status: 400 }
    );
  }

  const page = await getIncidentPage(pageSize, cursor);
  return Response.json(
    { ...page, limit: pageSize },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export const POST = createIncidentHandler({
  requirePulseAdmin,
  checkWriteRateLimit: checkIncidentWriteRateLimit,
  createIncidentIdempotently,
});
