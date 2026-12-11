export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build") {
    const { openStore } = await import("./lib/store");
    try {
      await openStore();
    } catch (error) {
      if (process.env.NODE_ENV !== "production") throw error;
      // Next.js может оставить процесс запущенным после ошибки в register().
      const cause = error as NodeJS.ErrnoException;
      console.error("VIP Boat storage initialization failed", cause instanceof SyntaxError ? "Invalid legacy JSON" : cause.code || cause.message);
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
