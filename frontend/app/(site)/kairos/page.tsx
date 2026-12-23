"use client";

import { useEffect, useState } from "react";
import ArticleCard from "@/components/ArticleCard";
import EmptyState from "@/components/EmptyState";
import PageHero from "@/components/PageHero";
import { api } from "@/lib/api";
import type { Article, KairosState } from "@/lib/types";

export default function KairosPage() {
  const [items, setItems] = useState<Article[]>([]);
  const [state, setState] = useState<KairosState | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => { Promise.all([api.kairos(20), api.kairosState()]).then(([a,s])=>{ setItems(a||[]); setState(s); setLoading(false); }); }, []);
  const [lead, ...rest] = items;
  return (
    <div>
      <PageHero kicker="تحليل آلي · موقف معلن" title="تحليلات كاييروس" tone="live" description="كاييروس هو طبقة تحليل آلية داخل قاسم نيوز. يكتب بوضوح من موقف محور المقاومة، ويعيد بناء الحدث من المصادر المفتوحة ويعرض توقعات قابلة للخطأ." meta={<>{state?.enabled && <><span className="badge border-brand/40 bg-brand/10 text-brand-bright">مفعّل</span><span className="h-3 w-px bg-edge" aria-hidden /></>}<span>{items.length} تحليل</span>{state?.interval_hours ? <><span className="h-3 w-px bg-edge" aria-hidden /><span>كل {state.interval_hours} ساعات</span></> : null}</>} />
      <div className="mb-8 grid gap-3 sm:grid-cols-3">
        <div className="stat-tile"><p className="text-[11px] font-bold text-ink-muted">الهوية</p><p className="mt-1 text-sm font-bold text-ink">kairosAI</p><p className="mt-1 text-[12px] leading-relaxed text-ink-muted">كاتب تحليلي آلي، غير بشري.</p></div>
        <div className="stat-tile"><p className="text-[11px] font-bold text-ink-muted">الموقف</p><p className="mt-1 text-sm font-bold text-ink">محور المقاومة</p><p className="mt-1 text-[12px] leading-relaxed text-ink-muted">موقف معلن وثابت، بلا ادّعاء حياد.</p></div>
        <div className="stat-tile"><p className="text-[11px] font-bold text-ink-muted">المنهج</p><p className="mt-1 text-sm font-bold text-ink">إعادة بناء + توقعات</p><p className="mt-1 text-[12px] leading-relaxed text-ink-muted">تحليل من المصادر المفتوحة مع سيناريوهات مرجّحة.</p></div>
      </div>
      {loading ? <div className="py-12 text-center text-sm text-ink-muted">جارٍ التحميل…</div> : items.length ? (<>
        <ArticleCard article={lead} variant="feature" />
        {rest.length > 0 && <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{rest.map((a) => <ArticleCard key={a.id} article={a} />)}</div>}
      </>) : <EmptyState title="لا توجد تحليلات منشورة بعد" message="يُنشر تحليل كاييروس دورياً عندما تتوافر مواد كافية. يمكن تفعيله وتوليده من لوحة الإدارة." actionHref="/" actionLabel="العودة للرئيسية" />}
    </div>
  );
}
