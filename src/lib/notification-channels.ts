export const channelLabels = { telegram: "Telegram", max: "MAX", email: "Электронная почта" } as const;
export type Channel = keyof typeof channelLabels;

export function enabledChannels() {
  const enabled = new Set((process.env.VIP_BOAT_NOTIFY_CHANNELS || "").split(",").map((key) => key.trim()));
  return (Object.keys(channelLabels) as Channel[]).filter((key) => enabled.has(key));
}
