/**
 * Starts a lightweight server-side scheduler that advances event states and
 * releases letters when their delivery time arrives, independent of any open
 * browser. In multi-instance or serverless environments the idempotent SQL
 * functions make it safe for several workers to tick concurrently; a cron job
 * can also call GET /api/cron/tick with the CRON_SECRET header.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.SSWE_DISABLE_SCHEDULER === "1") return;

  const g = globalThis as typeof globalThis & { __ssweSchedulerStarted?: boolean };
  if (g.__ssweSchedulerStarted) return;
  g.__ssweSchedulerStarted = true;

  const intervalMs = Math.max(15_000, Number(process.env.SSWE_TICK_INTERVAL_MS || 60_000));
  setInterval(async () => {
    try {
      const { runTick } = await import("./lib/services/tick");
      await runTick();
    } catch (e) {
      console.error("[sswe] scheduler tick failed", (e as Error)?.message || e);
    }
  }, intervalMs).unref?.();
}
