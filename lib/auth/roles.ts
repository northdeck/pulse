export const pulseAdminRole = "Pulse.Admin";

export function getRoleNames(roles: unknown) {
  return Array.isArray(roles)
    ? roles.filter((role): role is string => typeof role === "string")
    : [];
}

export function hasPulseAdminRole(roles: unknown) {
  return getRoleNames(roles).includes(pulseAdminRole);
}

export function pulseAdminSignInResult(roles: unknown) {
  return hasPulseAdminRole(roles)
    ? true
    : "/auth/error?error=AccessDenied";
}
