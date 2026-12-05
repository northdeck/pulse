import assert from "node:assert/strict";
import test from "node:test";
import { pulseAdminSignInResult } from "../../lib/auth/roles";
import { pulseAdminAuthorizationResponse } from "../../lib/auth/require-pulse-admin";

test("Pulse.Admin sign-in allows only the configured Entra app role", () => {
  assert.equal(pulseAdminSignInResult(["Pulse.Admin"]), true);
  assert.equal(
    pulseAdminSignInResult(["Pulse.Reader"]),
    "/auth/error?error=AccessDenied"
  );
  assert.equal(
    pulseAdminSignInResult(undefined),
    "/auth/error?error=AccessDenied"
  );
  assert.equal(
    pulseAdminSignInResult("Pulse.Admin"),
    "/auth/error?error=AccessDenied"
  );
});

test("incident API authorization requires the Pulse.Admin session role", () => {
  assert.equal(
    pulseAdminAuthorizationResponse(undefined)?.status,
    401
  );
  assert.equal(
    pulseAdminAuthorizationResponse({ roles: ["Pulse.Reader"] })?.status,
    403
  );
  assert.equal(
    pulseAdminAuthorizationResponse({ roles: ["Pulse.Admin"] }),
    undefined
  );
});
