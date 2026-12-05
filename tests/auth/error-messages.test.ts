import assert from "node:assert/strict";
import test from "node:test";
import { getAuthErrorMessage } from "../../lib/auth/error-messages";

test("Auth.js access denial explains the Pulse.Admin requirement", () => {
  const message = getAuthErrorMessage("AccessDenied");
  assert.match(message.title, /access/i);
  assert.match(message.description, /Pulse\.Admin/);
});

test("OAuth callback and unknown errors return safe guidance", () => {
  assert.match(
    getAuthErrorMessage("OAuthCallbackError").description,
    /consent/i
  );
  assert.equal(
    getAuthErrorMessage("unexpected-error").title,
    "We couldn’t sign you in"
  );
  assert.equal(getAuthErrorMessage("constructor").title, "We couldn’t sign you in");
});
