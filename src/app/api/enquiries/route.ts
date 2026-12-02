import { randomUUID } from "node:crypto";
import { consentDocuments, enquiryText } from "@/data/enquiries";
import { isLanguage, localized } from "@/data/locale";
import { writeJson } from "@/lib/store";
import { readUrlEncoded } from "@/lib/urlencoded";
import { campaignParams } from "@/lib/campaign";

const maxBody = 24 * 1024;
const ownerFields = [["boat", 100], ["type", 70], ["capacity", 7], ["pier", 150], ["rate", 80], ["photos", 800]] as const;

export async function POST(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return new Response(null, { status: 403 });
  const form = await readUrlEncoded(request, maxBody);
  if (!form) return new Response(null, { status: 400 });
  const locale = form.get("language") ?? "";
  const language = isLanguage(locale) ? locale : "ru";
  const wantsJson = request.headers.get("accept")?.includes("application/json");
  const success = () => {
    const location = localized(language, "/spasibo");
    return wantsJson ? Response.json({ location }) : new Response(null, { status: 303, headers: { Location: location } });
  };
  if (form.get("website")?.trim()) return success();

  const value = (key: string) => form.get(key)?.trim() ?? "";
  const name = value("name"), contact = value("contact"), message = value("message"), estimate = value("estimate");
  const owner = form.get("kind") === "owner";
  const boat = Object.fromEntries(ownerFields.map(([key]) => [key, value(key)]));
  const consent = consentDocuments.every(([key]) => form.get(key) === "1");
  const invalidOwner = owner && (!boat.boat || !boat.type || !boat.pier || !/^[1-9]\d{0,6}$/.test(boat.capacity) ||
    ownerFields.some(([key, limit]) => boat[key].length > limit));
  if (!name || name.length > 80 || !contact || contact.length > 120 || message.length > 800 || estimate.length > 3000 ||
    !consent || invalidOwner) {
    return wantsJson ? Response.json({ error: enquiryText[language].failure }, { status: 400 }) :
      new Response(enquiryText[language].failure, { status: 400, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }

  const createdAt = new Date();
  const id = String(createdAt.getTime()) + "-" + randomUUID();
  const campaign = campaignParams(form);
  try {
    await writeJson("leads/" + id, { id, createdAt: createdAt.toISOString(), language, name, contact, message, estimate,
      consent: consentDocuments.map(([key]) => key), ...(owner ? { boat } : {}),
      ...(campaign.size ? { campaign: Object.fromEntries(campaign) } : {}) });
  } catch (error) {
    console.error("Could not save an enquiry", (error as NodeJS.ErrnoException).code);
    return wantsJson ? Response.json({ error: enquiryText[language].failure }, { status: 503 }) :
      new Response(enquiryText[language].failure, { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  return success();
}
