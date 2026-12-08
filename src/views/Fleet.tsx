import { PageSchema } from "@/components/PageSchema";
import { FleetCatalog, type CatalogQuery } from "@/components/rental/FleetCatalog";
import type { Language } from "@/data/locale";
import type { FleetSection } from "@/data/rental";
import { pageMetadata } from "@/lib/metadata";
import { fleetContent } from "@/lib/content";

// Keep query-driven catalogs on named routes so unknown sections reach the global 404.
export function fleetPage(language: Language, section: FleetSection) {
  const path = "/" + section;
  const generateMetadata = () => pageMetadata(language, path);

  async function Page({ searchParams }: { searchParams: Promise<CatalogQuery> }) {
    const [query, vessels] = await Promise.all([searchParams, fleetContent(section)]);
    return <><PageSchema language={language} path={path} /><FleetCatalog section={section} vessels={vessels} query={query} language={language} /></>;
  }

  return { generateMetadata, Page };
}
