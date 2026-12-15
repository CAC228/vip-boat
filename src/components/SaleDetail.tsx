import Link from "next/link";
import { InteriorHeading } from "@/components/rental/InteriorHeading";
import { MediaCarousel } from "@/components/MediaCarousel";
import { Photo } from "@/components/Photo";
import { EnquireButton } from "@/components/EnquireButton";
import { VesselFacts } from "@/components/rental/VesselFacts";
import { VesselPlans } from "@/components/rental/VesselPlans";
import { description } from "@/components/rental/CatalogDetails";
import { interfaceText, localized, type Language } from "@/data/locale";
import type { SaleListing } from "@/data/site";
import { fullSizePhoto } from "@/lib/media";
import { httpsUrl } from "@/lib/media-urls";
import { saleText } from "@/lib/content";
import { t } from "@/i18n/messages";

export function SaleDetail({ item, language }: { item: SaleListing & { slug: string }; language: Language }) {
  const copy = t(language);
  const labels = copy.saleDetail;
  const text = saleText(item, language);
  const photos = item.photos?.length ? item.photos : [item.image];
  const frames = photos.map((asset, index) => <Photo key={asset + index} src={asset} label={`${text.name} · ${index + 1}`}
    sizes="(max-width: 860px) 94vw, 55vw" priority={index === 0} />);
  const planTitle = (plan: NonNullable<SaleListing["deckPlans"]>[number]) =>
    (language === "en" ? plan.titleEn : language === "zh" ? plan.titleZh : undefined)?.trim() || plan.title;
  const plans = (item.deckPlans ?? []).map(plan => ({
    title: planTitle(plan),
    photo: <Photo src={plan.photo} label={planTitle(plan)} sizes="(max-width: 1066px) 90vw, 960px" />,
    href: fullSizePhoto(plan.photo),
  }));
  const video = item.videoLink ? httpsUrl(item.videoLink) : undefined;
  return <>
    <InteriorHeading title={text.name} subtitle={text.meta} home={{ href: localized(language), label: interfaceText[language].home }}
      parent={{ href: localized(language, "/prodazha-yacht"), label: copy.pages["prodazha-yacht"].title }} />
    <div className="interior-content sale-detail">
      <article className="editorial-feature">
        <MediaCarousel frames={frames} label={labels.photos} language={language} className="editorial-carousel" />
        <div className="editorial-feature__body">
          <p className="sale-detail__price"><span>{labels.price}</span> <b>{text.price}</b></p>
          <div className="editorial-actions">
            <EnquireButton note={text.name}>{labels.ask}</EnquireButton>
            {video && <a className="link-arrow" href={video} target="_blank" rel="noreferrer">{labels.video} ↗</a>}
          </div>
          <VesselFacts specifications={text.specifications} amenities={[]} language={language} />
        </div>
      </article>
      {text.description && <section className="catalog-details max-w-[78ch] wrap-anywhere" lang={language}>
        <h2 className="vessel-section-title">{labels.about}</h2>
        {description(text.description, copy.details.illustration)}
      </section>}
      {plans.length > 0 && <VesselPlans plans={plans} language={language} />}
      <p><Link className="link-arrow" href={localized(language, "/prodazha-yacht")}>← {copy.pages["prodazha-yacht"].title}</Link></p>
    </div>
  </>;
}
