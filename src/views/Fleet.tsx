import { PageSchema } from "@/components/PageSchema";
import { FleetCatalog, selectFleetPage, type CatalogQuery } from "@/components/rental/FleetCatalog";
import type { Language } from "@/data/locale";
import { fleetPagePath, type FleetSection } from "@/data/rental";
import { pageMetadata } from "@/lib/metadata";
import { fleetContent } from "@/lib/content";

// Keep query-driven catalogs on named routes so unknown sections reach the global 404.
export function fleetPage(language: Language, section: FleetSection) {
  type FleetProps = { searchParams: Promise<CatalogQuery> };
  async function getListing({ searchParams }: FleetProps) {
    const [query, vessels] = await Promise.all([searchParams, fleetContent(section)]);
    return selectFleetPage(section, vessels, query);
  }
  async function generateMetadata(props: FleetProps) {
    const listing = await getListing(props);
    return pageMetadata(language, fleetPagePath(section, listing.numberedPage));
  }
  async function Page(props: FleetProps) {
    const listing = await getListing(props);
    return <><PageSchema language={language} path={fleetPagePath(section, listing.numberedPage)} /><FleetCatalog section={section} listing={listing} language={language} /></>;
  }

  return { generateMetadata, Page };
}
