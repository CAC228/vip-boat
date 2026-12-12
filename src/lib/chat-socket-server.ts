import { once } from "node:events";
import { createServer } from "node:http";
import type { Pool, PoolClient, Notification } from "pg";
import { WebSocket, WebSocketServer } from "ws";
import { adminRevision } from "./admin-auth";
import { chatCommand, chatObject, chatSnapshot } from "./chat-commands";
import { uuid } from "./chat-store";
import { chatSocketPath, chatSocketProtocol, chatSocketRuntime, takeChatTicket } from "./chat-ticket";
import { Problem, problem } from "./management";
import { notificationPool } from "./store";

type Grant = NonNullable<Awaited<ReturnType<typeof takeChatTicket>>>;
type ChatChange = { schema: string; id: string; visitor: string };
type Peer = {
  ws: WebSocket;
  grant: Grant;
  alive: boolean;
  refresh: () => void;
};
const channel = "vip_boat_chat_changes";

async function listenForChanges(pool: Pool, update: (change?: ChatChange) => void) {
  let client: PoolClient | undefined;
  let disconnected = false;
  function retry() {
    if (disconnected) return;
    disconnected = true;
    if (client) {
      client.off("notification", notify);
      client.off("error", retry);
      client.off("end", retry);
      client.release(true);
    }
    setTimeout(() => void listenForChanges(pool, update), 1000).unref();
  }
  let schema: string | undefined;
  function notify(event: Notification) {
    if (event.channel !== channel || !event.payload) return;
    try {
      const change = JSON.parse(event.payload) as ChatChange;
      if (change.schema === schema) update(change);
    } catch { /* Ignore a notification that this app did not create. */ }
  }
  try {
    client = await pool.connect();
    client.once("error", retry);
    client.once("end", retry);
    schema = (await client.query<{ name: string }>("SELECT current_schema() AS name")).rows[0].name;
    client.on("notification", notify);
    await client.query("LISTEN " + channel);
    if (!disconnected) update();
  } catch { retry(); }
}

function addPeer(ws: WebSocket, grant: Grant, peers: Set<Peer>) {
  const { subscription } = grant;
  let lastSnapshot = "";
  let reading = false, dirty = false, writing = false;

  function send(packet: object) {
    if (ws.readyState !== WebSocket.OPEN) return;
    if (ws.bufferedAmount > 2 * 1024 * 1024) ws.close(1013, "Please reconnect");
    else ws.send(JSON.stringify(packet));
  }

  async function checkAdmin() {
    if (subscription.kind === "visitor") return true;
    if (typeof grant.adminRevision === "number" && await adminRevision() === grant.adminRevision) return true;
    ws.close(4401, "Admin login expired");
    return false;
  }

  async function refresh() {
    dirty = true;
    if (reading || ws.readyState !== WebSocket.OPEN) return;
    reading = true;
    try {
      while (dirty && ws.readyState === WebSocket.OPEN) {
        dirty = false;
        if (!await checkAdmin()) return;
        const snapshot = await chatSnapshot(subscription);
        const change = JSON.stringify(snapshot, (key, value) => key === "now" ? undefined : value);
        if (change !== lastSnapshot) {
          lastSnapshot = change;
          send({ type: "snapshot", snapshot });
        }
      }
    } catch { ws.close(1011, "Cannot load chat"); }
    finally { reading = false; }
  }

  const peer = { ws, grant, alive: true, refresh: () => void refresh() };
  peers.add(peer);
  ws.on("pong", () => { peer.alive = true; });
  ws.on("error", () => ws.terminate());
  ws.once("close", () => peers.delete(peer));
  ws.on("message", async (raw, binary) => {
    let requestId: string | undefined;
    try {
      if (binary) throw new Problem(400, "Чат принимает текстовые сообщения.");
      let packet: Record<string, unknown>;
      try { packet = chatObject(JSON.parse(raw.toString())); }
      catch { throw new Problem(400, "Проверьте формат запроса."); }
      if (typeof packet.requestId !== "string" || !uuid.test(packet.requestId)) throw new Problem(400, "Проверьте номер запроса.");
      requestId = packet.requestId;
      if (writing) {
        send({ type: "error", requestId, status: 429, error: "Подождите подтверждения предыдущего действия." });
        return;
      }
      writing = true;
      try {
        if (!await checkAdmin()) return;
        await chatCommand(subscription, chatObject(packet.input));
      } finally { writing = false; }
      send({ type: "ack", requestId });
      void refresh();
    } catch (error) {
      const failure = problem(error);
      send({ type: "error", requestId, status: failure.status, error: failure.message });
    }
  });
  peer.refresh();
}

async function start() {
  const pool = await notificationPool();
  const host = process.env.VIP_BOAT_CHAT_WS_HOST || "127.0.0.1";
  const port = Number(process.env.VIP_BOAT_CHAT_WS_PORT || 0);
  const peers = new Set<Peer>();
  const websocket = new WebSocketServer({
    noServer: true, maxPayload: 16 * 1024, perMessageDeflate: false,
    handleProtocols: () => chatSocketProtocol,
  });
  const server = createServer({ headersTimeout: 10_000 }, (_request, response) => {
    response.writeHead(426, { Upgrade: "websocket" }).end();
  });
  server.on("upgrade", async (request, socket, head) => {
    const reject = () => {
      if (!socket.destroyed) socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
    };
    socket.once("error", () => socket.destroy());
    if (request.url !== chatSocketPath || request.method !== "GET") return reject();
    try {
      const grant = await takeChatTicket(request.headers["sec-websocket-protocol"], request.headers.origin);
      if (!grant) return reject();
      if (socket.destroyed) return;
      websocket.handleUpgrade(request, socket, head, ws => addPeer(ws, grant, peers));
    } catch { reject(); }
  });
  server.listen(port, host);
  await once(server, "listening");
  const bound = server.address();
  if (!bound || typeof bound === "string") throw new Error("Chat WebSocket port unavailable");
  chatSocketRuntime.vipBoatChatPort = bound.port;
  server.unref();
  setInterval(() => {
    for (const peer of peers) {
      if (!peer.alive) peer.ws.terminate();
      else if (peer.ws.readyState === WebSocket.OPEN) {
        peer.alive = false;
        peer.ws.ping();
      }
    }
  }, 25_000).unref();
  await listenForChanges(pool, change => {
    for (const peer of peers) {
      const { subscription } = peer.grant;
      if (!change || subscription.kind === "inbox" ||
        (subscription.kind === "dialog" && subscription.id === change.id) ||
        (subscription.kind === "visitor" && subscription.key === change.visitor)) peer.refresh();
    }
  });
}

export function startChatSocket() {
  const state = globalThis as typeof globalThis & { vipBoatChatServer?: Promise<void> };
  state.vipBoatChatServer ??= start();
  return state.vipBoatChatServer;
}
