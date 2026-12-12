import { connection } from "next/server";
import { readSite } from "@/lib/content";
import type { Metadata } from "next";
import { preload } from "react-dom";
import "@/app/globals.css";
import "@/app/prototype.css";
import "@/app/experience.css";
import "@/app/chat.css";
import { EnquireProvider } from "@/components/EnquireProvider";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { VisitorChat } from "@/components/VisitorChat";
import { interfaceText, type Language } from "@/data/locale";
import { origin } from "@/lib/metadata";

export const metadata: Metadata = { metadataBase: origin };
const fontPreload = { as: "font", type: "font/woff2", crossOrigin: "anonymous" } as const;
// Preserve the user gesture if a visitor presses play before React has hydrated.
const earlyMedia = `document.addEventListener("click",function(event){
  var button=event.target.closest && event.target.closest("[data-media-start]");
  var host=button && button.closest("[data-media-boot]");
  if(!host) return;
  var player=host.querySelector("video,iframe");
  if(!player) return;
  event.stopImmediatePropagation();
  host.setAttribute("data-media-started","");
  if(!player.hasAttribute("src")) player.src=player.dataset.src;
  if(player.tagName==="VIDEO"){
    if(player.classList.contains("hero__video")) player.addEventListener("playing",function(){player.dataset.visible="";},{once:true});
    player.play().catch(function(){});
  }
},true);
// The VK player may finish before the page hydrates, including on a replay.
document.addEventListener("load",function(event){
  var frame=event.target;
  if(frame.matches && frame.matches("iframe[data-vk-review][src]")){
    frame.contentWindow.postMessage({method:"init"},new URL(frame.src).origin);
  }
},true);
window.addEventListener("message",function(event){
  var data=event.data;
  if(!data || !["https://vk.ru","https://vkvideo.ru","https://vk.com"].includes(event.origin)) return;
  // VK can move straight from the final timeupdate to the next video's inited event.
  var finished=data.event==="ended" || (data.event==="timeupdate" && Number.isFinite(data.time) &&
    Number.isFinite(data.duration) && data.duration>0 && data.time>=data.duration);
  var selected=data.event==="inited" && /^-?[0-9]+_[0-9]+$/.test(data.videoId) && data.videoId;
  if(!finished && !selected) return;
  var frames=document.querySelectorAll("iframe[data-vk-review][src]");
  for(var i=0;i<frames.length;i++){
    var frame=frames[i];
    if(frame.contentWindow!==event.source) continue;
    if(!finished && selected===frame.dataset.vkReview) return;
    var host=frame.closest(".external-media");
    frame.removeAttribute("src");
    host.removeAttribute("data-media-started");
    host.dispatchEvent(new Event("vk-review-ended"));
    break;
  }
});`;

export default async function SiteLayout({ children, language }: { children: React.ReactNode; language: Language }) {
  await connection();
  if (language === "ru") preload("/fonts/manrope-cyrillic.woff2", fontPreload);
  preload("/fonts/manrope-latin.woff2", fontPreload);
  const { name, phone, phoneHref, socials } = await readSite();
  return (
    <html lang={language === "zh" ? "zh-Hans" : language}>
      <body>
        <script dangerouslySetInnerHTML={{ __html: earlyMedia }} />
        <a className="skip-link" href="#main-content">{interfaceText[language].skip}</a>
        <EnquireProvider language={language}>
          <Header language={language} site={{ name, phone, phoneHref, socials }} />
          <main id="main-content" tabIndex={-1}>{children}</main>
          <Footer language={language} />
          <VisitorChat language={language} />
        </EnquireProvider>
      </body>
    </html>
  );
}
