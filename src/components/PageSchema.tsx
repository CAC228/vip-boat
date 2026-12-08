import type { Language } from "@/data/locale";
import { structuredPage } from "@/lib/metadata";

export async function PageSchema({ language, path }: { language: Language; path: string }) {
  const schema = await structuredPage(language, path);
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, "\\u003c") }} />;
}
