import { readBody } from "./urlencoded";
import { Problem, problem } from "./management";
import { chatObject } from "./chat-commands";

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
    return chatObject(JSON.parse(text));
  } catch { throw new Problem(400, "Проверьте формат запроса."); }
}
