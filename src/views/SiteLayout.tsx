import type { Metadata } from "next";
import { preload } from "react-dom";
import "@/app/globals.css";
import "@/app/prototype.css";
import "@/app/experience.css";
import { EnquireProvider } from "@/components/EnquireProvider";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { interfaceText, type Language } from "@/data/locale";
import { origin } from "@/lib/metadata";

export const metadata: Metadata = { metadataBase: origin };
const fontPreload = { as: "font", type: "font/woff2", crossOrigin: "anonymous" } as const;

export default function SiteLayout({ children, language }: { children: React.ReactNode; language: Language }) {
  if (language === "ru") preload("/fonts/manrope-cyrillic.woff2", fontPreload);
  preload("/fonts/manrope-latin.woff2", fontPreload);
  return (
    <html lang={language === "zh" ? "zh-Hans" : language}>
      <body>
        <a className="skip-link" href="#main-content">{interfaceText[language].skip}</a>
        <EnquireProvider language={language}>
          <Header language={language} />
          <main id="main-content" tabIndex={-1}>{children}</main>
          <Footer language={language} />
        </EnquireProvider>
      </body>
    </html>
  );
}
