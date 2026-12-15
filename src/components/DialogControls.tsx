import type { ReactNode } from "react";
import { interfaceText, type Language } from "@/data/locale";

type Controls = { language: Language; onClose: () => void };
const classes = { plain: "dialog-close", modal: "modal__close dialog-close", gallery: "vessel-lightbox__close" };

export function DialogClose({ language, onClose, variant = "plain" }: Controls & { variant?: keyof typeof classes }) {
  return <button type="button" className={classes[variant]} aria-label={interfaceText[language].close} onClick={onClose} />;
}

export function DrawerHeader({ children, ...controls }: Controls & { children: ReactNode }) {
  return (
    <div className="estimate-drawer__top sticky top-0 z-4 flex justify-between items-center gap-2 py-[9px] px-4 border-b border-b-rule bg-paper text-ink">
      <span>{children}</span>
      <DialogClose {...controls} />
    </div>
  );
}
