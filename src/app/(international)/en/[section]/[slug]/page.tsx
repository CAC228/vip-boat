import Detail, { detailMetadata, generateStaticParams, type DetailProps } from "@/views/Detail";
export { generateStaticParams };
export const revalidate = 120;

export function generateMetadata({ params }: DetailProps) {
  return detailMetadata("en", params);
}

export default function Page(props: DetailProps) {
  return <Detail language="en" {...props} />;
}
