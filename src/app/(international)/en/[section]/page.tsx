import Section, { sectionMetadata, type SectionProps } from "@/views/Section";

export const dynamic = "force-dynamic";

export function generateMetadata({ params }: Pick<SectionProps, "params">) {
  return sectionMetadata("en", params);
}

export default function Page(props: SectionProps) {
  return <Section language="en" {...props} />;
}
