import Home, { homeMetadata } from "@/views/Home";

export const dynamic = "force-dynamic";
export const generateMetadata = () => homeMetadata("en");

export default function Page() {
  return <Home language="en" />;
}
