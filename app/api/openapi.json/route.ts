import openApiSpec from "../../../docs/openapi.json";

export async function GET() {
  return Response.json(openApiSpec, {
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
