import { EventEmitter } from "node:events";

export type ChatChange = { id: string; visitor: string };

const state = globalThis as typeof globalThis & { vipBoatChatEvents?: EventEmitter };
const events = state.vipBoatChatEvents ??= new EventEmitter().setMaxListeners(0);

export function publishChatChange(change: ChatChange) {
  events.emit("change", change);
}

export function subscribeChatChanges(listener: (change: ChatChange) => void) {
  events.on("change", listener);
  return () => { events.off("change", listener); };
}
