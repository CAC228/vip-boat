import Home, { homeMetadata } from "@/views/Home";

export const generateMetadata = () => homeMetadata("ru");
export const dynamic = "force-dynamic";

export default function Page() {
  return <Home language="ru" />;
}
