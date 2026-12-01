import Detail, { detailMetadata } from "@/views/Detail";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };

function vesselParams(params: Props["params"]) {
  return params.then(({ slug }) => ({ section: "arenda-parusnyh-yacht", slug }));
}

export function generateMetadata({ params }: Props) {
  return detailMetadata("ru", vesselParams(params));
}

export default function Page({ params }: Props) {
  return <Detail language="ru" params={vesselParams(params)} />;
}
