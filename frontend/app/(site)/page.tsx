"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import ArticleCard from "@/components/ArticleCard";
import EmptyState from "@/components/EmptyState";
import LeadStory from "@/components/LeadStory";
import LiveUpdates from "@/components/LiveUpdates";
import MostRead from "@/components/MostRead";
import Newsletter from "@/components/Newsletter";
import SectionBlock from "@/components/SectionBlock";
import { api } from "@/lib/api";
import type { Article, ArticlePage, EventItem } from "@/lib/types";

export default function HomePage() {
  const [lead, setLead] = useState<Article | null>(null);
  const [latest, setLatest] = useState<ArticlePage | null>(null);
  const [middleEast, setMiddleEast] = useState<ArticlePage | null>(null);
  const [lebanon, setLebanon] = useState<ArticlePage | null>(null);
  const [world, setWorld] = useState<ArticlePage | null>(null);
  const [politics, setPolitics] = useState<ArticlePage | null>(null);
  const [economy, setEconomy] = useState<ArticlePage | null>(null);
  const [tech, setTech] = useState<ArticlePage | null>(null);
  const [events, setEvents] = useState<EventItem[] | null>(null);
  const [mostRead, setMostRead] = useState<Article[] | null>(null);
  const [kairos, setKairos] = useState<Article[] | null>(null);
  const [ready, setReady] = useState(false);
  const [offline, setOffline] = useState(false);
  const [slow, setSlow] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const load = useCallback(async (silent = false) => {
    if (!silent) { setOffline(false); setSlow(false); }
    const slowTimer = setTimeout(() => setSlow(true), 8000);
    try {
      const health = await api.health();
      if (!health) { if (!silent) setOffline(true); return; }
      const [l, la, me, lb, w, po, ec, te, ev, mr, k] = await Promise.all([
        api.lead(), api.articles({ page_size: 12 }), api.articles({ region: "middle-east", page_size: 6 }),
        api.articles({ region: "lebanon", page_size: 6 }), api.articles({ category: "world", page_size: 6 }),
        api.articles({ category: "politics", page_size: 3 }), api.articles({ category: "economy", page_size: 3 }),
        api.articles({ category: "technology", page_size: 3 }), api.events(), api.mostRead(), api.kairos(4),
      ]);
      setLead(l); setLatest(la); setMiddleEast(me); setLebanon(lb); setWorld(w);
      setPolitics(po); setEconomy(ec); setTech(te); setEvents(ev); setMostRead(mr); setKairos(k);
      setOffline(false);
    } finally {
      clearTimeout(slowTimer);
      setSlow(false);
      setReady(true);
    }
  }, []);

  useEffect(() => { load(); }, [load, attempt]);
  useEffect(() => {
    const onRefresh = () => load(true);
    window.addEventListener("kassem:refresh", onRefresh);
    return () => window.removeEventListener("kassem:refresh", onRefresh);
  }, [load]);

  if (!ready) return (
    <div className="py-16 text-center text-sm text-ink-muted">
      <p>جارٍ التحميل…</p>
      {slow && <p className="mt-3 text-xs">قد يستغرق استيقاظ خادم الأخبار دقيقةً واحدة.</p>}
    </div>
  );
  if (offline) return (
    <div className="mx-auto max-w-md card p-6 text-center">
      <p className="kicker">تعذّر الاتصال</p>
      <h1 className="mt-2 font-display text-xl font-extrabold">خادم الأخبار غير متاح حالياً</h1>
      <p className="mt-3 text-sm leading-relaxed text-ink-muted">
        قد يكون خادم Render المجاني في طور الاستيقاظ. تحقق من اتصال الإنترنت ثم أعد المحاولة بعد لحظات.
      </p>
      <button type="button" onClick={() => setAttempt((n) => n + 1)} className="btn-primary mt-5 px-5 py-2.5 text-sm">
        إعادة المحاولة
      </button>
    </div>
  );
  const latestItems = latest?.items ?? [];
  if (!lead && latestItems.length === 0) return <EmptyState />;
  const leadStory = lead ?? latestItems[0];
  const secondary = latestItems.filter((a) => a.id !== leadStory.id).slice(0, 4);
  const recentGrid = latestItems.filter((a) => a.id !== leadStory.id).slice(4, 12);

  return (
    <div className="space-y-12">
      <LeadStory article={leadStory} />
      {secondary.length > 0 && (
        <section>
          <div className="section-title mb-5"><h2>أهم العناوين</h2><span className="text-[11px] text-ink-muted">تحديث مباشر</span></div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {secondary.map((a, i) => <ArticleCard key={a.id} article={a} variant="horizontal" index={i + 1} />)}
          </div>
        </section>
      )}
      <div className="grid gap-8 lg:grid-cols-12">
        <div className="space-y-12 lg:col-span-8">
          <SectionBlock title="أحدث الأخبار" moreHref="/breaking" articles={recentGrid} grid={3} />
          <SectionBlock title="لبنان" moreHref="/region?slug=lebanon" articles={lebanon?.items ?? []} grid={2} featureFirst />
          <SectionBlock title="الشرق الأوسط" moreHref="/region?slug=middle-east" articles={middleEast?.items ?? []} grid={2} />
          <SectionBlock title="العالم" moreHref="/section?slug=world" articles={world?.items ?? []} grid={2} />
        </div>
        <aside className="space-y-6 lg:col-span-4 lg:border-r lg:border-edge lg:pr-6">
          <LiveUpdates events={events ?? []} latest={latestItems} />
          {mostRead && mostRead.length > 0 && <MostRead articles={mostRead} />}
          {kairos && kairos.length > 0 && (
            <section className="paper-panel p-4">
              <p className="kicker mb-1">قراءة في المشهد</p>
              <div className="section-title mb-3"><h2>تحليلات كاييروس</h2></div>
              {kairos.map((a) => <ArticleCard key={a.id} article={a} variant="compact" />)}
              <Link href="/kairos" className="link-arrow mt-4">كل التحليلات ←</Link>
            </section>
          )}
        </aside>
      </div>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        <SectionBlock title="سياسة" moreHref="/section?slug=politics" articles={politics?.items ?? []} />
        <SectionBlock title="اقتصاد" moreHref="/section?slug=economy" articles={economy?.items ?? []} />
        <SectionBlock title="تكنولوجيا" moreHref="/section?slug=technology" articles={tech?.items ?? []} />
      </div>
      <Newsletter />
    </div>
  );
}
