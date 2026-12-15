import Detail, { detailMetadata, type DetailProps } from "@/views/Detail";
export const dynamic = "force-dynamic";

export function generateMetadata({ params }: DetailProps) {
  return detailMetadata("zh", params);
}

export default function Page(props: DetailProps) {
  return <Detail language="zh" {...props} />;
}
