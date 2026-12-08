import Home, { homeMetadata } from "@/views/Home";

export const generateMetadata = () => homeMetadata("ru");
export const revalidate = 120;

export default function Page() {
  return <Home language="ru" />;
}
