const { appendFileSync } = require("node:fs");
const original = global.fetch;
global.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (["api.telegram.org", "platform-api2.max.ru"].includes(url.hostname)) {
    const body = JSON.parse(init.body);
    appendFileSync(
      process.env.TEST_DELIVERIES,
      JSON.stringify({
        host: url.hostname,
        text: body.text,
        chat: body.chat_id || url.searchParams.get("chat_id"),
      }) + "\n",
    );
    return Response.json(url.hostname === "api.telegram.org" ? { ok: true } : { message: { body: { mid: "test" } } });
  }
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname))
    throw new Error("External network disabled for integration test");
  return original(input, init);
};
