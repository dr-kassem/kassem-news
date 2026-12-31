import Link from "next/link";
import Logo from "./Logo";

export default function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-edge bg-surface/60">
      <div className="border-b-4 border-brand" aria-hidden />
      <div className="container-page grid gap-8 py-10 md:grid-cols-2">
        <div>
          <Logo />
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-ink-muted">
            قاسم نيوز — العالم في الصورة الكاملة.
          </p>
        </div>
        <div className="md:text-left">
          <p className="kicker mb-3">التطبيق</p>
          <Link href="/download" className="btn-primary inline-flex px-4 py-2 text-sm">
            تحميل تطبيق قاسم نيوز (Android)
          </Link>
        </div>
      </div>
      <div className="border-t border-edge">
        <div className="container-page py-4 text-xs text-ink-muted">
          <span>Kassem News — العالم في الصورة الكاملة</span>
        </div>
      </div>
    </footer>
  );
}
