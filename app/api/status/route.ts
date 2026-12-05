import { getServiceStatusSnapshot } from "@/lib/status/monitoring/probes";

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const hasServiceId = query.has("id");
  const serviceId = query.get("id");
  if (hasServiceId && !serviceId) {
    return Response.json(
      { error: "A status check id is required." },
      { status: 400 }
    );
  }

  const snapshot = await getServiceStatusSnapshot();

  if (serviceId) {
    const service = snapshot.services.find((item) => item.id === serviceId);
    if (!service) {
      return Response.json({ error: "Status check not found." }, { status: 404 });
    }
    return Response.json(service, {
      headers: { "Cache-Control": "no-store" },
    });
  }

  return Response.json(snapshot, {
    headers: { "Cache-Control": "no-store" },
  });
}
