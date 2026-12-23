"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import ArticleCard from "@/components/ArticleCard";
import EmptyState from "@/components/EmptyState";
import PageHero from "@/components/PageHero";
import Pagination from "@/components/Pagination";
import SearchBox from "@/components/SearchBox";
import { api } from "@/lib/api";
import type { ArticlePage } from "@/lib/types";

export default function SearchPage() {
  const sp = useSearchParams();
  const query = (sp.get("q") || "").trim();
  const currentPage = Math.max(1, Number(sp.get("page")) || 1);
  const [data, setData] = useState<ArticlePage | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let on = true;
    if (!query) { setData(null); return; }
    setLoading(true);
    api.articles({ q: query, page: currentPage, page_size: 12 }, 0).then((d) => { if (on) { setData(d); setLoading(false); } });
    return () => { on = false; };
  }, [query, currentPage]);

  const items = data?.items ?? [];
  return (
    <div>
      <PageHero kicker="البحث في الأرشيف" title="ابحث في الأخبار" description="ابحث في العناوين والملخصات والتغطيات المنشورة على قاسم نيوز." />
      <div className="paper-panel mb-8 p-4 sm:p-5"><SearchBox className="mx-auto max-w-2xl" /></div>
      {query ? (
        <>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-edge pb-3">
            <p className="text-sm text-ink-muted">نتائج البحث عن <span className="font-bold text-ink">«{query}»</span></p>
            <p className="text-xs font-bold text-brand-bright">{data?.total ?? 0} نتيجة</p>
          </div>
          {loading ? <div className="py-12 text-center text-sm text-ink-muted">جارٍ البحث…</div> : items.length ? (
            <>
              <div className="grid gap-4 lg:grid-cols-2">{items.map((a, i) => <ArticleCard key={a.id} article={a} variant="horizontal" index={(currentPage - 1) * 12 + i + 1} />)}</div>
              <Pagination page={currentPage} pages={data?.pages ?? 1} baseHref={`/search?q=${encodeURIComponent(query)}`} />
            </>
          ) : <EmptyState title="لا توجد نتائج" message="لم نعثر على أخبار مطابقة لبحثك. جرّب كلمة أقصر أو مختلفة." actionHref="/" actionLabel="العودة للرئيسية" />}
        </>
      ) : <EmptyState title="ابدأ بكتابة كلمة بحث" message="أدخل كلمة للبحث في العناوين والملخصات." actionHref="/" actionLabel="العودة للرئيسية" />}
    </div>
  );
}
