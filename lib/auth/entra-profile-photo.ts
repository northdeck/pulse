const GRAPH_PHOTO_URL =
  "https://graph.microsoft.com/v1.0/me/photos/48x48/$value";
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif"]);

export async function fetchEntraProfilePhoto(
  accessToken: string | undefined,
  fetcher: typeof fetch = fetch
): Promise<string | null> {
  if (!accessToken) {
    console.warn("Entra sign-in did not provide a Graph access token for the profile photo.");
    return null;
  }

  let response: Response;
  try {
    response = await fetcher(GRAPH_PHOTO_URL, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
      signal: AbortSignal.timeout(3_000),
    });
  } catch (error) {
    console.warn("Microsoft Graph profile photo request failed.", error);
    return null;
  }

  if (response.status === 404) return null;
  if (!response.ok) {
    console.warn("Microsoft Graph profile photo request failed.", {
      status: response.status,
    });
    return null;
  }

  const contentType = response.headers
    .get("content-type")
    ?.split(";")[0]
    .trim()
    .toLowerCase();
  if (!contentType || !IMAGE_TYPES.has(contentType)) {
    console.warn("Microsoft Graph returned an unsupported profile photo type.");
    return null;
  }

  try {
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength === 0) {
      console.warn("Microsoft Graph returned an empty profile photo.");
      return null;
    }
    return `data:${contentType};base64,${Buffer.from(bytes).toString("base64")}`;
  } catch (error) {
    console.warn(
      "Microsoft Graph profile photo response could not be read.",
      error
    );
    return null;
  }
}
