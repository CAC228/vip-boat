import { robotsDocument, robotsEditor } from "@/lib/seo-settings";

export const dynamic = "force-dynamic";
export async function GET() {
  const { rules } = await robotsEditor();
  return new Response(robotsDocument(rules), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache" } });
}
