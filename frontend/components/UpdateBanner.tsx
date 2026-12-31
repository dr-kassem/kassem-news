"use client";

import { useEffect, useState } from "react";
import { APK_URL, APP_VERSION, VERSION_URL } from "@/lib/version";

type Remote = { version?: string; apkUrl?: string; notes?: string };

export default function UpdateBanner() {
  const [remote, setRemote] = useState<Remote | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let on = true;
    (async () => {
      try {
        const res = await fetch(`${VERSION_URL}?t=${Date.now()}`, { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as Remote;
        if (!on || !data?.version) return;
        const seen = localStorage.getItem("kassem_update_dismissed");
        if (seen === data.version) setDismissed(true);
        setRemote(data);
      } catch {
        /* ignore */
      }
    })();
    return () => { on = false; };
  }, []);

  const hasUpdate = !!remote?.version && remote.version !== APP_VERSION;
  if (!hasUpdate || dismissed) return null;

  const url = remote?.apkUrl || APK_URL;
  return (
    <div className="fixed inset-x-0 bottom-0 z-50 border-t border-brand/40 bg-surface/98 p-3 backdrop-blur">
      <div className="container-page flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm font-bold text-ink">يتوفر تحديث جديد للتطبيق</p>
          <p className="mt-0.5 text-xs text-ink-muted">
            إصدار {remote?.version}{remote?.notes ? ` — ${remote.notes}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-primary px-4 py-2 text-sm"
          >
            تنزيل التحديث
          </a>
          <button
            onClick={() => { localStorage.setItem("kassem_update_dismissed", remote?.version || ""); setDismissed(true); }}
            className="badge border-edge px-3 py-2 text-sm text-ink-muted"
          >
            لاحقاً
          </button>
        </div>
      </div>
    </div>
  );
}
