export type Boat = {
  slug: string;
  name: string;
  href: string;
  capacity: number;
  length: string;
  priceOld: number | null;
  price: number;
  amenities: string[];
  images: string[];
};

export type VesselDescriptionBlock = {
  title?: string;
  text?: string;
  titleEn?: string;
  textEn?: string;
  titleZh?: string;
  textZh?: string;
  photo?: string;
  table?: string[][];
};

export type VesselDeckPlan = { title: string; titleEn?: string; titleZh?: string; photo: string };

export type CatalogMaterial = { title: string; text?: string; photo?: string; href?: string };
export type GuestReview = { name: string; text: string; rating: number };
export type LocalizedCopy = {
  name?: string;
  description?: string;
  body?: string;
  faq?: string;
  specifications?: string[];
  amenities?: string[];
  pier?: string;
};
export type CatalogCopy = {
  en?: LocalizedCopy;
  zh?: LocalizedCopy;
  bodyRu?: string;
  faqRu?: string;
  specifications?: string[];
  materials?: CatalogMaterial[];
  guestReviews?: GuestReview[];
};
