export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { startStatusMonitor } = await import(
    "./lib/status/monitoring/node-runtime"
  );
  startStatusMonitor();
}
