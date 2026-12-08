import type { MetadataRoute } from "next";
import { origin, pageDirectory } from "@/lib/seo-pages";
import { isIndexable, isSelfCanonical, savedOverrides } from "@/lib/seo-settings";

export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [pages, saved] = await Promise.all([pageDirectory(), savedOverrides()]);
  return pages.flatMap(({ address, redirected, noindex, draft }) => {
    const config = saved.get(address);
    return !draft && !redirected && isIndexable(noindex, config?.indexing) && isSelfCanonical(address, config?.canonical)
      ? [{ url: new URL(address, origin).href }] : [];
  });
}
