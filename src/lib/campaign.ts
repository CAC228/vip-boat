const campaignFields = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"];
const sessionKey = "vip-boat-campaign";

export function campaignParams(values: URLSearchParams) {
  const campaign = new URLSearchParams();
  for (const key of campaignFields) {
    const value = values.get(key)?.trim().slice(0, 160);
    if (value) campaign.set(key, value);
  }
  return campaign;
}

export function visitCampaign() {
  const current = campaignParams(new URLSearchParams(window.location.search));
  try {
    if (current.size) sessionStorage.setItem(sessionKey, current.toString());
    else return campaignParams(new URLSearchParams(sessionStorage.getItem(sessionKey) ?? ""));
  } catch { /* The current URL still works when browser storage is disabled. */ }
  return current;
}
