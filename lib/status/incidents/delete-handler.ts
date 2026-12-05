interface DeleteIncidentHandlerDependencies {
  requirePulseAdmin(): Promise<Response | undefined>;
  checkWriteRateLimit(request: Request): Response | undefined;
  deleteIncident(id: string): Promise<boolean>;
}

export function createDeleteIncidentHandler({
  requirePulseAdmin,
  checkWriteRateLimit,
  deleteIncident,
}: DeleteIncidentHandlerDependencies) {
  return async function DELETE(
    request: Request,
    context: { params: Promise<{ id: string }> }
  ) {
    const unauthorized = await requirePulseAdmin();
    if (unauthorized) return unauthorized;

    const rateLimitResponse = checkWriteRateLimit(request);
    if (rateLimitResponse) return rateLimitResponse;

    const { id } = await context.params;
    const deleted = await deleteIncident(id);
    if (!deleted) {
      return Response.json({ error: "Incident not found." }, { status: 404 });
    }
    return Response.json(
      { id, deleted: true },
      { headers: { "Cache-Control": "no-store" } }
    );
  };
}
