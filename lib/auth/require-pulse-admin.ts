import { auth } from "@/auth";
import { hasPulseAdminRole } from "./roles";

export function pulseAdminAuthorizationResponse(
  user: { roles?: unknown } | null | undefined
) {
  if (!user) {
    return Response.json(
      { error: "Authentication is required." },
      {
        status: 401,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }

  if (!hasPulseAdminRole(user.roles)) {
    return Response.json(
      { error: "Pulse.Admin access is required." },
      {
        status: 403,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }
}

export async function requirePulseAdmin() {
  const session = await auth();
  return pulseAdminAuthorizationResponse(session?.user);
}
