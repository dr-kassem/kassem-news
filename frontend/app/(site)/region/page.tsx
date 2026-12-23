"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import ArticleCard from "@/components/ArticleCard";
import EmptyState from "@/components/EmptyState";
import PageHero from "@/components/PageHero";
import Pagination from "@/components/Pagination";
import { api } from "@/lib/api";
import type { ArticlePage, Region } from "@/lib/types";

export default function RegionPage() {
  const sp = useSearchParams();
  const slug = sp.get("slug") || "";
  const currentPage = Math.max(1, Number(sp.get("page")) || 1);
  const [regions, setRegions] = useState<Region[]>([]);
  const [data, setData] = useState<ArticlePage | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => { api.regions().then((r) => setRegions(r || [])); }, []);
  useEffect(() => {
    let on = true; setLoading(true);
    if (!slug) { setData(null); setLoading(false); return; }
    api.articles({ region: slug, page: currentPage, page_size: 12 }).then((d) => { if (on) { setData(d); setLoading(false); } });
    return () => { on = false; };
  }, [slug, currentPage]);

  const region = regions.find((r) => r.slug === slug);
  const items = data?.items ?? [];
  const [first, ...rest] = items;

  return (
    <div>
      <PageHero kicker={region ? `منطقة · ${region.name_en}` : "منطقة"} title={region?.name_ar || "منطقة"} description={region ? `رصد وتغطية قاسم نيوز للتطورات في ${region.name_ar}.` : ""} meta={<><span>{data?.total ?? 0} خبر</span><span className="h-3 w-px bg-edge" aria-hidden /><span>صفحة {currentPage}</span></>} />
      {regions.length > 0 && (
        <div className="mb-8 flex flex-wrap gap-2 border-y border-edge py-3">
          {regions.map((r) => <Link key={r.id} href={`/region?slug=${r.slug}`} className={`chip ${r.slug === slug ? "chip-active" : ""}`}>{r.name_ar}</Link>)}
        </div>
      )}
      {loading ? <div className="py-12 text-center text-sm text-ink-muted">جارٍ التحميل…</div> : items.length ? (
        <>
          <ArticleCard article={first} variant="feature" />
          {rest.length > 0 && <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{rest.map((a) => <ArticleCard key={a.id} article={a} />)}</div>}
          <Pagination page={currentPage} pages={data?.pages ?? 1} baseHref={`/region?slug=${encodeURIComponent(slug)}`} />
        </>
      ) : (
        <EmptyState title="لا توجد أخبار لهذه المنطقة" message="لم تُنشر أخبار عن هذه المنطقة بعد." actionHref="/" actionLabel="العودة للرئيسية" />
      )}
    </div>
  );
}
