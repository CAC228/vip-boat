export type ChatMode = "ai" | "manager";
export type ChatRole = "visitor" | "manager" | "ai";
export type ChatMessage = { id: string; role: ChatRole; body: string; at: number };
export type PublicChat = {
  status: "new" | "ai" | "working" | "manager";
  revision: number;
  messages: ChatMessage[];
};
