import Home, { homeMetadata } from "@/views/Home";

export const dynamic = "force-dynamic";
export const generateMetadata = () => homeMetadata("zh");

export default function Page() {
  return <Home language="zh" />;
}
