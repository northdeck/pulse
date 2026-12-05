import assert from "node:assert/strict";
import test from "node:test";
import { fetchEntraProfilePhoto } from "../../lib/auth/entra-profile-photo";

test("fetches a Graph photo with the delegated access token", async () => {
  let requestUrl = "";
  let authorization = "";

  const image = await fetchEntraProfilePhoto("server-only-token", async (input, init) => {
    requestUrl = String(input);
    authorization = new Headers(init?.headers).get("authorization") ?? "";
    return new Response(new Uint8Array([1, 2, 3]), {
      headers: { "content-type": "image/png" },
    });
  });

  assert.equal(
    requestUrl,
    "https://graph.microsoft.com/v1.0/me/photos/48x48/$value"
  );
  assert.equal(authorization, "Bearer server-only-token");
  assert.equal(image, "data:image/png;base64,AQID");
});

test("missing photos and Graph errors return no image", async () => {
  assert.equal(
    await fetchEntraProfilePhoto("token", async () => new Response(null, { status: 404 })),
    null
  );
  assert.equal(
    await fetchEntraProfilePhoto("token", async () => new Response(null, { status: 403 })),
    null
  );
});

test("network, unsupported content, and missing-token failures return no image", async () => {
  assert.equal(
    await fetchEntraProfilePhoto("token", async () => {
      throw new Error("network unavailable");
    }),
    null
  );
  assert.equal(
    await fetchEntraProfilePhoto(
      "token",
      async () => new Response("not an image", {
        headers: { "content-type": "text/plain" },
      })
    ),
    null
  );
  assert.equal(await fetchEntraProfilePhoto(undefined), null);
});
