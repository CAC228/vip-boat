type Level = "debug" | "info" | "warn" | "error";

const order: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const hidden = /token|password|secret|authorization|key|contact/i;

function threshold() {
  const level = process.env.VIP_BOAT_LOG_LEVEL?.trim().toLowerCase();
  return order[level as Level] ?? order.info;
}

export function errorInfo(error: unknown) {
  if (!(error instanceof Error)) return { error: String(error).slice(0, 200) };
  const cause = (error as { cause?: { code?: string; message?: string } }).cause;
  return {
    error: error.name + ": " + error.message.slice(0, 200),
    code: (error as { code?: string }).code ?? cause?.code,
    cause: cause?.message?.slice(0, 200),
  };
}

export function log(level: Level, event: string, data: Record<string, unknown> = {}) {
  if (order[level] < threshold()) return;
  const safe = Object.fromEntries(Object.entries(data)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => [key, hidden.test(key) ? "[hidden]" : value]));
  const line = "[vip-boat] " + JSON.stringify({ time: new Date().toISOString(), level, event, ...safe });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}
