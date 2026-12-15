export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build") {
    const { log, errorInfo } = await import("./lib/log");
    const { trustExtraCertificates } = await import("./lib/trusted-ca");
    const ca = trustExtraCertificates();
    log(ca.applied ? "info" : "warn", "startup.certificates", ca);
    const { openStore } = await import("./lib/store");
    try {
      await openStore();
      log("info", "startup.database", { ok: true });
    } catch (error) {
      log("error", "startup.database", errorInfo(error));
      if (process.env.NODE_ENV !== "production") throw error;
      process.exit(1);
    }
    const { startNotifications } = await import("./lib/notification-worker");
    startNotifications();
    const { startChatSocket } = await import("./lib/chat-socket-server");
    try { await startChatSocket(); }
    catch (error) {
      if (process.env.NODE_ENV !== "production") throw error;
      console.error("VIP Boat chat listener unavailable", (error as NodeJS.ErrnoException).code);
      process.exit(1);
    }
    if (process.env.VIP_BOAT_CHAT_AI_ENABLED === "true" && process.env.GIGACHAT_AUTH_KEY?.trim()) {
      const { startChatWorker } = await import("./lib/chat-worker");
      startChatWorker();
    }
  }
}
