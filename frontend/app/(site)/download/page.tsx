import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "تحميل التطبيق",
  description: "حمّل تطبيق قاسم نيوز على هاتفك الأندرويد.",
};

export default function DownloadPage() {
  return (
    <main className="container-page py-8 sm:py-12">
      <div className="mx-auto max-w-2xl card p-6 sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand">Android</p>
        <h1 className="mt-2 font-display text-3xl font-extrabold text-ink sm:text-4xl">
          تحميل تطبيق قاسم نيوز
        </h1>
        <p className="mt-4 text-sm leading-7 text-ink-muted">
          حمّل تطبيق قاسم نيوز على هاتف Android لمتابعة آخر الأخبار والتحليلات مباشرة.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <a
            href="/downloads/kassem-news.apk"
            download="kassem-news.apk"
            className="btn-primary px-5 py-3 text-sm"
          >
            تحميل التطبيق (APK)
          </a>
          <span className="text-xs text-ink-muted">الإصدار الحالي · Android</span>
        </div>

        <div className="mt-8 space-y-3 border-t border-edge pt-5 text-sm text-ink-muted">
          <p>• بعد التحميل، قد تحتاج لتفعيل تثبيت التطبيقات من مصادر غير معروفة على هاتفك.</p>
          <p>• التطبيق يعمل بشكل مستقل ويحتاج اتصالاً بالإنترنت لجلب آخر الأخبار.</p>
          <p>• إذا لم يبدأ التحميل، افتح الرابط مباشرة: <a className="link-muted underline" href="/downloads/kassem-news.apk">/downloads/kassem-news.apk</a></p>
        </div>
      </div>
    </main>
  );
}
