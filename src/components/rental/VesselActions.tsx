import type { ReactNode } from "react";

export function VesselActions({ children }: { children: ReactNode }) {
  return <div className="vessel-actions flex items-center flex-wrap gap-2 pt-3.5 pb-4 px-0 border-b border-b-rule">{children}</div>;
}
