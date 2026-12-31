"use client";

import { useState } from "react";

type Props = { title: string; url: string; summary?: string; shareUrl?: string };

function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number, maxLines = 4) {
  const words = (text || "").trim().split(/\s+/).filter(Boolean);
  let line = "";
  let lines = 0;
  for (let n = 0; n < words.length; n++) {
    const test = line ? `${line} ${words[n]}` : words[n];
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, y);
      line = words[n];
      y += lineHeight;
      lines++;
      if (lines >= maxLines - 1) {
        const rest = [line, ...words.slice(n + 1)].join(" ");
        let last = rest;
        while (ctx.measureText(last + "…").width > maxWidth && last.length > 5) last = last.slice(0, -2).trimEnd();
        ctx.fillText((last !== rest ? last + "…" : last), x, y);
        return y + lineHeight;
      }
    } else {
      line = test;
    }
  }
  if (line) { ctx.fillText(line, x, y); y += lineHeight; }
  return y;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export default function ShareControls({ title, url, summary, shareUrl }: Props) {
  const [copied, setCopied] = useState(false);
  const [makingCard, setMakingCard] = useState(false);
  const [notice, setNotice] = useState("");
  const [cardUrl, setCardUrl] = useState<string>("");
  const [cardFile, setCardFile] = useState<File | null>(null);
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const isLocalApp = origin.startsWith("capacitor://") || origin.startsWith("http://localhost") || origin.startsWith("https://localhost");
  const fullUrl = shareUrl || (isLocalApp ? "" : (typeof window !== "undefined" ? new URL(url, origin).toString() : url));
  const message = fullUrl ? `${title}\n${fullUrl}` : title;
  const encoded = encodeURIComponent(fullUrl || "https://github.com/dr-kassem/kassem-news");
  const text = encodeURIComponent(message);

  const targets = [
    { label: "واتساب", href: `https://wa.me/?text=${text}` },
    { label: "تيليغرام", href: `https://t.me/share/url?url=${encoded}&text=${encodeURIComponent(title)}` },
    { label: "X", href: `https://twitter.com/intent/tweet?text=${encodeURIComponent(title)}&url=${encoded}` },
    { label: "فيسبوك", href: `https://www.facebook.com/sharer/sharer.php?u=${encoded}` },
  ];

  function flash(msg: string) {
    setNotice(msg);
    setTimeout(() => setNotice(""), 2600);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      flash("تم نسخ النص.");
    } catch {
      try {
        const ta = document.createElement("textarea");
        ta.value = message;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand("copy");
        ta.remove();
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
        flash("تم نسخ النص.");
      } catch {
        setCopied(false);
        flash("تعذّر النسخ.");
      }
    }
  }

  async function shareNative() {
    const nav: any = navigator;
    if (nav.share) {
      try {
        await nav.share({ title, text: message, url: fullUrl || undefined });
        return;
      } catch (e: any) {
        if (e?.name === "AbortError") return;
      }
    }
    await copy();
  }

  function openExternal(href: string) {
    try {
      const w = window.open(href, "_blank", "noopener,noreferrer");
      if (!w) window.location.href = href;
    } catch {
      window.location.href = href;
    }
  }

  function nativeShareCard(): Promise<boolean> {
    return (async () => {
      try {
        const Cap: any = (window as any).Capacitor;
        const plugin = Cap?.Plugins?.ShareCard;
        if (!plugin?.share) return false;
        const base64 = (cardUrl || "").split(",")[1];
        if (!base64) return false;
        await plugin.share({ base64, title, text: message });
        return true;
      } catch (e) {
        console.warn("native share card failed", e);
        return false;
      }
    })();
  }

  async function shareCard() {
    setMakingCard(true);
    setNotice("");
    try {
      const W = 1080;
      const H = 1350;
      const canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no-canvas");

      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, "#1a1613");
      bg.addColorStop(1, "#0f0d0b");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      ctx.fillStyle = "#e86a1a";
      ctx.fillRect(0, 0, W, 14);

      ctx.fillStyle = "#f5f0ea";
      ctx.textAlign = "right";
      ctx.direction = "rtl";
      ctx.font = "bold 54px 'Tajawal','Noto Naskh Arabic',Arial,sans-serif";
      ctx.fillText("قاسم نيوز", W - 72, 120);
      ctx.fillStyle = "#c9beb0";
      ctx.font = "28px 'Tajawal','Noto Naskh Arabic',Arial,sans-serif";
      ctx.fillText("KASSEM NEWS", W - 72, 162);

      ctx.strokeStyle = "rgba(232,106,26,0.35)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(72, 200);
      ctx.lineTo(W - 72, 200);
      ctx.stroke();

      ctx.fillStyle = "#f5f0ea";
      ctx.font = "bold 62px 'Tajawal','Noto Naskh Arabic',Arial,sans-serif";
      const titleYEnd = wrapText(ctx, title, W - 72, 320, W - 144, 84, 5);

      if (summary) {
        ctx.fillStyle = "#d7cdc1";
        ctx.font = "36px 'Noto Naskh Arabic','Tajawal',Arial,sans-serif";
        wrapText(ctx, summary, W - 72, Math.max(titleYEnd + 40, 620), W - 144, 58, 5);
      }

      const qrSize = 250;
      const qrX = 72;
      const qrY = H - 72 - qrSize;
      const qrTarget = fullUrl || "https://github.com/dr-kassem/kassem-news";
      try {
        const QRCode = (await import("qrcode")).default;
        const qrDataUrl = await QRCode.toDataURL(qrTarget, {
          width: qrSize,
          margin: 1,
          color: { dark: "#111111", light: "#f5f0ea" },
        });
        const qrImg = new Image();
        await new Promise<void>((resolve, reject) => {
          qrImg.onload = () => resolve();
          qrImg.onerror = () => reject(new Error("qr-load"));
          qrImg.src = qrDataUrl;
        });
        ctx.fillStyle = "#f5f0ea";
        roundRect(ctx, qrX - 12, qrY - 12, qrSize + 24, qrSize + 24, 12);
        ctx.fill();
        ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
      } catch {
        ctx.fillStyle = "#c9beb0";
        ctx.font = "24px Tajawal,Arial,sans-serif";
        ctx.fillText("kassem.news", qrX + qrSize, qrY + qrSize - 10);
      }

      ctx.textAlign = "right";
      ctx.fillStyle = "#e86a1a";
      ctx.font = "bold 30px 'Tajawal','Noto Naskh Arabic',Arial,sans-serif";
      ctx.fillText("العالم في الصورة الكاملة", W - 72, H - 150);
      ctx.fillStyle = "#c9beb0";
      ctx.font = "24px 'Tajawal','Noto Naskh Arabic',Arial,sans-serif";
      const d = new Date().toLocaleDateString("ar-LB", { year: "numeric", month: "long", day: "numeric" });
      ctx.fillText(d, W - 72, H - 108);

      const blob: Blob = await new Promise((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob"))), "image/png", 0.95)
      );
      const fileName = `kassem-news-share-${Date.now()}.png`;
      const file = new File([blob], fileName, { type: "image/png" });

      const dataUrl = canvas.toDataURL("image/png");
      setCardUrl(dataUrl);
      setCardFile(file);

      // Try native share immediately on Android
      const Cap: any = (window as any).Capacitor;
      if (Cap?.isNativePlatform?.()) {
        const ok = await nativeShareCardWithData(dataUrl, title, message);
        if (ok) return;
        flash("تم تجهيز البطاقة. اضغط زر مشاركة الصورة.");
        return;
      }

      // Web share with files
      if (navigator.canShare) {
        try {
          if (navigator.canShare({ files: [file] })) {
            await navigator.share({ files: [file], title, text: message });
            return;
          }
        } catch (shareErr: any) {
          if (shareErr?.name === "AbortError") return;
        }
      }

      flash("تم تجهيز البطاقة. اضغط مطولاً على الصورة لحفظها أو شاركها.");
    } catch (e) {
      console.error("share card failed", e);
      flash("تعذّر تجهيز البطاقة. جرّب نسخ النص.");
    } finally {
      setMakingCard(false);
    }
  }

  async function nativeShareCardWithData(dataUrl: string, t: string, txt: string): Promise<boolean> {
    try {
      const Cap: any = (window as any).Capacitor;
      const plugin = Cap?.Plugins?.ShareCard;
      if (!plugin?.share) return false;
      const base64 = (dataUrl || "").split(",")[1];
      if (!base64) return false;
      await plugin.share({ base64, title: t, text: txt });
      return true;
    } catch (e) {
      console.warn("native share failed", e);
      return false;
    }
  }

  async function sharePreparedCard() {
    if (!cardUrl) { flash("لا توجد بطاقة جاهزة."); return; }
    const Cap: any = (window as any).Capacitor;
    if (Cap?.isNativePlatform?.()) {
      const ok = await nativeShareCardWithData(cardUrl, title, message);
      if (ok) return;
      flash("لم تنجح مشاركة الصورة. جرّب الضغط المطوّل على الصورة.");
      return;
    }

    const nav: any = navigator;
    if (cardFile) {
      try {
        if (nav.canShare && nav.canShare({ files: [cardFile] })) {
          await nav.share({ files: [cardFile], title, text: message });
          return;
        }
      } catch (e: any) {
        if (e?.name === "AbortError") return;
      }
    }
    try {
      if (nav.share) {
        await nav.share({ title, text: message, url: fullUrl || undefined });
        flash("تمت مشاركة النص (مشاركة الصورة غير مدعومة على هذا الجهاز).");
        return;
      }
    } catch (e: any) {
      if (e?.name === "AbortError") return;
    }
    await copy();
    flash("تم نسخ النص. اضغط مطولاً على الصورة لحفظها.");
  }

  async function downloadCard() {
    if (!cardUrl) { flash("لا توجد بطاقة جاهزة."); return; }
    const Cap: any = (window as any).Capacitor;
    if (Cap?.isNativePlatform?.()) {
      const ok = await nativeShareCardWithData(cardUrl, title, message);
      if (ok) return;
      flash("اضغط مطولاً على الصورة لحفظها.");
      return;
    }
    try {
      const a = document.createElement("a");
      a.href = cardUrl;
      a.download = "kassem-news-share.png";
      document.body.appendChild(a);
      a.click();
      a.remove();
      flash("تم تجهيز البطاقة.");
      return;
    } catch {
      /* continue */
    }
    flash("اضغط مطولاً على الصورة لحفظها.");
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-ink-muted">مشاركة:</span>
      <button onClick={shareNative} className="badge border-brand/40 bg-brand/10 text-brand-bright hover:bg-brand/20 transition-colors">
        مشاركة
      </button>
      {targets.map((t) => (
        <button
          key={t.label}
          type="button"
          onClick={() => openExternal(t.href)}
          className="badge border-edge text-ink-muted hover:text-ink hover:border-brand transition-colors"
        >
          {t.label}
        </button>
      ))}
      <button onClick={copy} className="badge border-edge text-ink-muted hover:text-ink hover:border-brand transition-colors">
        {copied ? "تم النسخ" : "نسخ النص"}
      </button>
      <button onClick={shareCard} disabled={makingCard} className="badge border-brand/40 bg-brand/10 text-brand-bright hover:bg-brand/20 transition-colors disabled:opacity-60">
        {makingCard ? "جارٍ التحضير…" : "بطاقة مشاركة"}
      </button>
      {notice && <span className="w-full text-xs text-ink-muted">{notice}</span>}

      {cardUrl && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/70 p-4" role="dialog" aria-modal="true">
          <div className="mx-auto my-4 w-full max-w-lg rounded-lg border border-edge bg-surface p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="text-sm font-bold text-ink">بطاقة المشاركة</p>
              <button type="button" onClick={() => setCardUrl("")} className="badge border-edge text-ink-muted">إغلاق</button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={cardUrl} alt="بطاقة مشاركة" className="w-full rounded border border-edge" />
            <p className="mt-2 text-xs text-ink-muted">اضغط زر مشاركة الصورة. إذا ما زبط، اضغط مطولاً على الصورة.</p>
            {notice && <p className="mt-2 text-xs text-brand-bright">{notice}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={sharePreparedCard} className="btn-primary px-4 py-2 text-sm">مشاركة الصورة</button>
              <button type="button" onClick={downloadCard} className="badge border-edge px-3 py-2 text-sm text-ink-muted">حفظ/مشاركة</button>
              <button type="button" onClick={copy} className="badge border-edge px-3 py-2 text-sm text-ink-muted">نسخ النص</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
