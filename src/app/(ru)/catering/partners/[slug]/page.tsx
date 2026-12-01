import Partner, { partnerMetadata, type PartnerProps } from "@/views/Partner";

export const dynamic = "force-dynamic";

export function generateMetadata({ params }: PartnerProps) {
  return partnerMetadata("ru", params);
}

export default function Page(props: PartnerProps) {
  return <Partner language="ru" {...props} />;
}
