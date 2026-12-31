"use client";

import { useState } from "react";
import { Capacitor } from "@capacitor/core";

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

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    // avoid tainting canvas for local assets in WebView/APK
    if (/^https?:/i.test(src) && typeof window !== "undefined" && !src.startsWith(window.location.origin)) {
      img.crossOrigin = "anonymous";
    }
    img.src = src;
  });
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

  function flash(msg: string) {
    setNotice(msg);
    setTimeout(() => setNotice(""), 2500);
  }

  const targets = [
    { label: "X", href: `https://twitter.com/intent/tweet?text=${encodeURIComponent(title)}&url=${encoded}` },
    { label: "فيسبوك", href: `https://www.facebook.com/sharer/sharer.php?u=${encoded}` },
    { label: "واتساب", href: `https://wa.me/?text=${text}` },
    { label: "تيليجرام", href: `https://t.me/share/url?url=${encoded}&text=${encodeURIComponent(title)}` },
  ];

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      flash("تم نسخ النص.");
    } catch {
      // fallback for WebView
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
      // Works in browser; in Capacitor opens via system handler when possible.
      const w = window.open(href, "_blank", "noopener,noreferrer");
      if (!w) window.location.href = href;
    } catch {
      window.location.href = href;
    }
  }

  async function shareCard() {
    if (makingCard) return;
    setMakingCard(true);
    try {
      const QRMod: any = await import("qrcode");
      const QRCode = QRMod?.default?.toDataURL ? QRMod.default : QRMod;
      const W = 1200;
      const H = 630;
      const canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext("2d")!;

      ctx.fillStyle = "#1c1917";
      ctx.fillRect(0, 0, W, H);
      const glow = ctx.createRadialGradient(W - 100, 0, 40, W - 100, 0, 420);
      glow.addColorStop(0, "rgba(234,88,12,0.35)");
      glow.addColorStop(1, "rgba(234,88,12,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#ea580c";
      ctx.fillRect(0, 0, W, 8);
      ctx.fillRect(0, H - 4, W, 4);

      try {
        const logo = await loadImage("/logo-source.jpg");
        ctx.save();
        roundRect(ctx, 64, 52, 72, 72, 10);
        ctx.clip();
        ctx.drawImage(logo, 64, 52, 72, 72);
        ctx.restore();
        ctx.strokeStyle = "#ea580c";
        ctx.lineWidth = 2;
        roundRect(ctx, 64, 52, 72, 72, 10);
        ctx.stroke();
      } catch { /* no logo */ }

      ctx.direction = "rtl";
      ctx.textAlign = "right";
      ctx.fillStyle = "#fafaf9";
      ctx.font = "800 40px Tahoma, Arial, sans-serif";
      ctx.fillText("قاسم نيوز", W - 72, 82);
      ctx.fillStyle = "#ea580c";
      ctx.font = "700 18px Tahoma, Arial, sans-serif";
      ctx.fillText("KASSEM NEWS  •  العالم في الصورة الكاملة", W - 72, 118);

      ctx.strokeStyle = "rgba(234,88,12,0.45)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(420, 160);
      ctx.lineTo(W - 72, 160);
      ctx.stroke();

      ctx.fillStyle = "#fafaf9";
      ctx.font = "800 50px Tahoma, Arial, sans-serif";
      ctx.textAlign = "right";
      const afterTitleY = wrapText(ctx, title, W - 72, 230, W - 440, 68, 4);

      if (summary) {
        ctx.fillStyle = "#d6d3d1";
        ctx.font = "400 24px Tahoma, Arial, sans-serif";
        wrapText(ctx, summary, W - 72, afterTitleY + 20, W - 440, 38, 2);
      }

      const qrTarget = fullUrl || "https://raw.githubusercontent.com/dr-kassem/kassem-news/main/frontend/public/downloads/kassem-news.apk";
      try {
        const qrData = await QRCode.toDataURL(qrTarget, {
          margin: 1, width: 260,
          color: { dark: "#1c1917", light: "#fafaf9" },
          errorCorrectionLevel: "M",
        });
        const qrImg = await loadImage(qrData);
        const qrX = 72;
        const qrY = H - 320;
        const qrSize = 240;
        ctx.fillStyle = "#fafaf9";
        roundRect(ctx, qrX - 12, qrY - 12, qrSize + 24, qrSize + 48, 14);
        ctx.fill();
        ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
        ctx.fillStyle = "#44403c";
        ctx.font = "700 16px Tahoma, Arial, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(fullUrl ? "امسح لفتح الخبر" : "امسح لتحميل التطبيق", qrX + qrSize / 2, qrY + qrSize + 28);
      } catch (qrErr) {
        console.warn("QR generation failed", qrErr);
      }

      ctx.textAlign = "right";
      ctx.fillStyle = "#a8a29e";
      ctx.font = "22px Tahoma, Arial, sans-serif";
      const date = new Date().toLocaleDateString("ar-LB", { year: "numeric", month: "long", day: "numeric" });
      ctx.fillText(date, W - 72, H - 58);
      ctx.fillStyle = "#78716c";
      ctx.font = "18px Tahoma, Arial, sans-serif";
      ctx.fillText("قاسم نيوز", W - 72, H - 28);

      const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("no blob");
      const fileName = `kassem-news-share-${Date.now()}.png`;
      const file = new File([blob], fileName, { type: "image/png" });

      // 1) Native share with image (best on mobile)
      if (navigator.canShare) {
        try {
          if (navigator.canShare({ files: [file] })) {
            await navigator.share({ files: [file], title, text: message });
            return;
          }
        } catch (shareErr: any) {
          if (shareErr?.name === "AbortError") return;
          // continue to other fallbacks
        }
      }

      // 2) Show preview modal (reliable in APK/WebView): user can long-press/save/share image
      const objUrl = URL.createObjectURL(blob);
      if (cardUrl && cardUrl.startsWith("blob:")) URL.revokeObjectURL(cardUrl);
      setCardUrl(objUrl);
      setCardFile(file);
      flash("تم تجهيز البطاقة. اضغط مطولاً على الصورة لحفظها أو شاركها.");
    } catch (err) {
      console.error("share card failed", err);
      try { await navigator.clipboard.writeText(message); setCopied(true); setTimeout(() => setCopied(false), 2000); flash("تعذّر إنشاء البطاقة، نُسخ النص."); } catch { flash("تعذّر إنشاء البطاقة على هذا الجهاز."); }
    } finally {
      setMakingCard(false);
    }
  }

  async function sharePreparedCard() {
    if (!cardFile) { flash("لا توجد بطاقة جاهزة."); return; }
    // Native (Capacitor) share via Filesystem -> Share sheet
    if (Capacitor.isNativePlatform()) {
      try {
        const { Filesystem, Directory } = await import("@capacitor/filesystem");
        const { Share } = await import("@capacitor/share");
        const base64 = (cardUrl || "").split(",")[1];
        if (!base64) throw new Error("no image data");
        const fileName = `kassem-news-share-${Date.now()}.png`;
        const written = await Filesystem.writeFile({ path: fileName, data: base64, directory: Directory.Cache });
        await Share.share({
          title,
          text: message,
          files: [written.uri],
          dialogTitle: "مشاركة البطاقة",
        });
        return;
      } catch (e: any) {
        if (e?.name === "AbortError") return;
        // fall through to web fallbacks
      }
    }

    const nav: any = navigator;
    try {
      if (nav.canShare && nav.canShare({ files: [cardFile] })) {
        await nav.share({ files: [cardFile], title, text: message });
        return;
      }
    } catch (e: any) {
      if (e?.name === "AbortError") return;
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
    flash("تم نسخ النص. لم تنجح مشاركة الصورة على هذا الجهاز.");
  }

  async function downloadCard() {
    if (!cardUrl) { flash("لا توجد بطاقة جاهزة."); return; }
    // Native save to Documents then share/open
    if (Capacitor.isNativePlatform()) {
      try {
        const { Filesystem, Directory } = await import("@capacitor/filesystem");
        const { Share } = await import("@capacitor/share");
        const base64 = (cardUrl || "").split(",")[1];
        if (!base64) throw new Error("no image data");
        const fileName = `kassem-news-share-${Date.now()}.png`;
        const written = await Filesystem.writeFile({ path: fileName, data: base64, directory: Directory.Cache });
        try {
          await Share.share({ title: "حفظ البطاقة", files: [written.uri], dialogTitle: "حفظ/مشاركة البطاقة" });
          return;
        } catch {
          // ignore and report path
        }
        flash("تم تجهيز البطاقة. استخدم زر مشاركة الصورة.");
        return;
      } catch (e) {
        console.warn("native save failed", e);
        // fall through
      }
    }
    try {
      const blob = cardFile || await (await fetch(cardUrl)).blob();
      const urlObj = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = urlObj;
      a.download = "kassem-news-share.png";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(urlObj), 4000);
      flash("تم تجهيز البطاقة.");
      return;
    } catch {
      /* continue */
    }
    flash("لم ينجح الحفظ تلقائياً. استخدم زر مشاركة الصورة.");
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
            <a href={cardUrl} download="kassem-news-share.png" target="_blank" rel="noopener noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={cardUrl} alt="بطاقة مشاركة" className="w-full rounded border border-edge" />
            </a>
            <p className="mt-2 text-xs text-ink-muted">اضغط على الصورة لفتحها/حفظها، أو اضغط مطولاً عليها ثم شاركها من المعرض/واتساب.</p>
            {notice && <p className="mt-2 text-xs text-brand-bright">{notice}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={sharePreparedCard} className="btn-primary px-4 py-2 text-sm">مشاركة الصورة</button>
              <button type="button" onClick={downloadCard} className="badge border-edge px-3 py-2 text-sm text-ink-muted">حفظ الصورة</button>
              <a href={cardUrl} download="kassem-news-share.png" target="_blank" rel="noopener noreferrer" className="badge border-edge px-3 py-2 text-sm text-ink-muted">فتح/حفظ</a>
              <button type="button" onClick={copy} className="badge border-edge px-3 py-2 text-sm text-ink-muted">نسخ النص</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
