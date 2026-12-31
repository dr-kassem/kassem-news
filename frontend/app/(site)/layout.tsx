"use client";

import { useEffect, useState } from "react";
import AssistantWidget from "@/components/AssistantWidget";
import AutoRefresh from "@/components/AutoRefresh";
import BreakingTicker from "@/components/BreakingTicker";
import SiteFooter from "@/components/SiteFooter";
import SiteHeader from "@/components/SiteHeader";
import UpdateBanner from "@/components/UpdateBanner";
import UtilityBar from "@/components/UtilityBar";
import { api } from "@/lib/api";
import type { Article } from "@/lib/types";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  const [breaking, setBreaking] = useState<Article[]>([]);
  useEffect(() => { api.breaking().then((d) => setBreaking(d || [])); }, []);
  return (
    <>
      <AutoRefresh />
      <UtilityBar />
      <SiteHeader />
      <BreakingTicker items={breaking} />
      <main className="container-page py-6">{children}</main>
      <SiteFooter />
      <AssistantWidget />
      <UpdateBanner />
    </>
  );
}
