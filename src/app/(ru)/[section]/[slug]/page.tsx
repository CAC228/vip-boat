import Detail, { detailMetadata, type DetailProps } from "@/views/Detail";
export const dynamic = "force-dynamic";

export function generateMetadata({ params }: DetailProps) {
  return detailMetadata("ru", params);
}

export default function Page(props: DetailProps) {
  return <Detail language="ru" {...props} />;
}
