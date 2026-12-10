import { setTimeout as wait } from "node:timers/promises";
import { readBody } from "./urlencoded";
import { Problem, problem } from "./management";
import { uuid } from "./chat-store";

export const chatHeaders = { "Cache-Control": "private, no-store, no-transform", "X-Content-Type-Options": "nosniff" };
export function chatError(error: unknown) {
  const result = problem(error);
  return Response.json({ error: result.message }, { status: result.status, headers: chatHeaders });
}

export async function chatInput(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
    throw new Problem(415, "Нужен Content-Type application/json.");
  const text = await readBody(request, 32 * 1024);
  if (text === null) throw new Problem(413, "Слишком большой запрос.");
  try {
    const body = JSON.parse(text);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error();
    return body as Record<string, unknown>;
  } catch { throw new Problem(400, "Проверьте формат запроса."); }
}

export function messageInput(input: Record<string, unknown>) {
  const id = typeof input.id === "string" ? input.id : "";
  const body = typeof input.body === "string" ? input.body.trim() : "";
  if (!uuid.test(id) || !body || body.length > 2000) throw new Problem(422, "Сообщение должно содержать от 1 до 2000 символов.");
  return { id, body };
}

export function streamChat<T>(load: () => Promise<T>, signal: AbortSignal) {
  const stop = new AbortController();
  const cancellation = AbortSignal.any([signal, stop.signal]);
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let previous = "";
      let lastSent = 0;
      const end = Date.now() + 55_000;
      try {
        while (!cancellation.aborted && Date.now() < end) {
          const snapshot = await load();
          const change = JSON.stringify(snapshot, (key, value) => key === "now" ? undefined : value);
          if (cancellation.aborted) break;
          if (previous !== change) {
            previous = change;
            lastSent = Date.now();
            controller.enqueue(encoder.encode("retry: 750\ndata: " + JSON.stringify(snapshot) + "\n\n"));
          } else if (Date.now() - lastSent >= 15_000) {
            lastSent = Date.now();
            controller.enqueue(encoder.encode(": keepalive\n\n"));
          }
          await wait(850, undefined, { signal: cancellation });
        }
      } catch {
        // Reconnecting obtains a complete snapshot, including messages sent while offline.
      } finally { if (!stop.signal.aborted) controller.close(); }
    },
    cancel() { stop.abort(); },
  });
  return new Response(stream, { headers: {
    ...chatHeaders, "Content-Type": "text/event-stream; charset=utf-8", "X-Accel-Buffering": "no",
  } });
}
