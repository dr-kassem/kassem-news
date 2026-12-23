"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import ArticleCard from "@/components/ArticleCard";
import EmptyState from "@/components/EmptyState";
import PageHero from "@/components/PageHero";
import Pagination from "@/components/Pagination";
import { api } from "@/lib/api";
import type { ArticlePage, Meta } from "@/lib/types";

export default function SectionPage() {
  const sp = useSearchParams();
  const slug = sp.get("slug") || "";
  const currentPage = Math.max(1, Number(sp.get("page")) || 1);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [data, setData] = useState<ArticlePage | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => { api.meta().then(setMeta); }, []);
  useEffect(() => {
    let on = true; setLoading(true);
    if (!slug) { setData(null); setLoading(false); return; }
    api.articles({ category: slug, page: currentPage, page_size: 12 }).then((d) => { if (on) { setData(d); setLoading(false); } });
    return () => { on = false; };
  }, [slug, currentPage]);

  const category = meta?.categories.find((c) => c.slug === slug);
  const sections = (meta?.categories ?? []).filter((c) => c.show_in_nav);
  if (!loading && !category && meta) return <EmptyState title="القسم غير موجود" actionHref="/" actionLabel="العودة للرئيسية" />;
  const items = data?.items ?? [];
  const [first, ...rest] = items;

  return (
    <div>
      <PageHero kicker={category ? `قسم · ${category.name_en}` : "قسم"} title={category?.name_ar || "قسم"} description={category ? `أحدث أخبار قسم ${category.name_ar} وتغطياته على قاسم نيوز.` : ""} meta={<><span>{data?.total ?? 0} خبر</span><span className="h-3 w-px bg-edge" aria-hidden /><span>صفحة {currentPage}</span></>} />
      {sections.length > 0 && (
        <div className="mb-8 flex flex-wrap gap-2 border-y border-edge py-3">
          {sections.map((c) => <Link key={c.id} href={`/section?slug=${c.slug}`} className={`chip ${c.slug === slug ? "chip-active" : ""}`}>{c.name_ar}</Link>)}
        </div>
      )}
      {loading ? <div className="py-12 text-center text-sm text-ink-muted">جارٍ التحميل…</div> : items.length ? (
        <>
          <ArticleCard article={first} variant="feature" />
          {rest.length > 0 && <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{rest.map((a) => <ArticleCard key={a.id} article={a} />)}</div>}
          <Pagination page={currentPage} pages={data?.pages ?? 1} baseHref={`/section?slug=${encodeURIComponent(slug)}`} />
        </>
      ) : (
        <EmptyState title="لا توجد أخبار في هذا القسم" message="لم تُنشر أخبار في هذا القسم بعد." actionHref="/" actionLabel="العودة للرئيسية" />
      )}
    </div>
  );
}
