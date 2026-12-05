import { getServiceStatusSnapshot } from "@/lib/status/monitoring/probes";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const snapshot = await getServiceStatusSnapshot();
  const service = snapshot.services.find((item) => item.id === id);

  if (!service) {
    return Response.json({ error: "Status check not found." }, { status: 404 });
  }

  return Response.json(service, {
    headers: { "Cache-Control": "no-store" },
  });
}
