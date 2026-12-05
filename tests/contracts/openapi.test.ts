import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { GET as listIncidents } from "../../app/api/incidents/route";
import { GET as getStatus } from "../../app/api/status/route";

interface OpenApiDocument {
  openapi: string;
  info: { version: string };
  paths: Record<string, Record<string, unknown>>;
}

function walk(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) files.push(...walk(path));
    else if (entry === "route.ts") files.push(path);
  }
  return files;
}

test("published OpenAPI contract covers every application API route", () => {
  const spec = JSON.parse(
    readFileSync(join(process.cwd(), "docs", "openapi.json"), "utf8")
  ) as OpenApiDocument;
  assert.equal(spec.openapi, "3.1.0");
  assert.match(spec.info.version, /^\d+\.\d+\.\d+$/);

  const stream = spec.paths["/api/incidents/stream"]?.get as
    | {
        description?: string;
        parameters?: Array<{ name?: string }>;
        "x-sse-events"?: Record<string, unknown>;
      }
    | undefined;
  assert.ok(stream, "OpenAPI is missing the incident SSE route");
  assert.deepEqual(
    new Set((stream.parameters ?? []).map((parameter) => parameter.name)),
    new Set(["Last-Event-ID", "since"])
  );
  assert.ok(stream["x-sse-events"]?.snapshot);
  assert.ok(stream["x-sse-events"]?.incident);
  assert.ok(stream["x-sse-events"]?.reset);
  assert.match(stream.description ?? "", /500 events/);
  assert.match(stream.description ?? "", /15 minutes/);
  assert.match(stream.description ?? "", /reset/i);
  assert.match(stream.description ?? "", /snapshot/i);

  const methods = new Set(["GET", "POST", "PATCH", "PUT", "DELETE", "HEAD", "OPTIONS"]);
  const actual = new Map<string, Set<string>>();

  for (const routeFile of walk(join(process.cwd(), "app", "api"))) {
    const source = readFileSync(routeFile, "utf8");
    let routePath = routeFile
      .slice(join(process.cwd(), "app").length)
      .replaceAll("\\", "/")
      .replace("/api", "/api")
      .replace(/\/route\.ts$/, "")
      .replace(/\[\.\.\.([^\]]+)\]/g, "{$1}")
      .replace(/\[([^\]]+)\]/g, "{$1}");
    if (!routePath) routePath = "/";

    const routeMethods = new Set(
      [...source.matchAll(/\b(?:export\s+(?:async\s+)?function\s+(GET|POST|PATCH|PUT|DELETE|HEAD|OPTIONS)|export\s+const\s+(GET|POST|PATCH|PUT|DELETE|HEAD|OPTIONS)\b)/g)]
        .flatMap((match) => [match[1], match[2]])
        .filter((method): method is string => Boolean(method && methods.has(method)))
    );
    actual.set(routePath, routeMethods);
  }

  for (const [routePath, routeMethods] of actual) {
    assert.ok(spec.paths[routePath], `OpenAPI is missing actual route ${routePath}`);
    for (const method of routeMethods) {
      assert.ok(
        spec.paths[routePath][method.toLowerCase()],
        `OpenAPI is missing ${method} ${routePath}`
      );
    }
  }

  for (const routePath of Object.keys(spec.paths)) {
    assert.ok(actual.has(routePath), `OpenAPI documents missing route ${routePath}`);
  }
});

test("representative status and incident route behavior matches the contract", async () => {
  const emptyStatusId = await getStatus(
    new Request("http://status.test/api/status?id=")
  );
  assert.equal(emptyStatusId.status, 400);
  assert.deepEqual(await emptyStatusId.json(), {
    error: "A status check id is required.",
  });

  const invalidLimit = await listIncidents(
    new Request("http://status.test/api/incidents?limit=101")
  );
  assert.equal(invalidLimit.status, 400);
  assert.deepEqual(await invalidLimit.json(), {
    error: "Provide a valid cursor and a limit between 1 and 100.",
  });

  const invalidCursor = await listIncidents(
    new Request("http://status.test/api/incidents?cursor=not-a-cursor")
  );
  assert.equal(invalidCursor.status, 400);
});
