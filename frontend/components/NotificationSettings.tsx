"use client";

import { useEffect, useState } from "react";
import { getApiBase } from "@/lib/api";

type Prefs = {
  breaking: boolean;
  strikes: boolean;
  regions: string[];
  strike_kinds: string[];
};

const DEFAULT_PREFS: Prefs = { breaking: true, strikes: true, regions: [], strike_kinds: [] };

const STRIKE_KINDS = [
  { id: "airstrike", label: "غارات جوية" },
  { id: "drone", label: "مسيّرات" },
  { id: "artillery", label: "قصف مدفعي" },
  { id: "shelling", label: "قصف" },
];

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; ++i) out[i] = raw.charCodeAt(i);
  return out;
}

async function getSub(): Promise<PushSubscription | null> {
  if (!("serviceWorker" in navigator)) return null;
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

export default function NotificationSettings() {
  const [supported, setSupported] = useState(false);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("unsupported");
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    const ok = typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    setSupported(ok);
    if (!ok) { setPermission("unsupported"); return; }
    setPermission(Notification.permission);
    (async () => {
      try {
        const reg = await navigator.serviceWorker.register("/sw.js");
        await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        setEnabled(!!sub);
        const base = getApiBase();
        const r = await fetch(`${base}/api/push/vapid-public-key`);
        if (r.ok) {
          const d = await r.json();
          setConfigured(Boolean(d.configured && d.publicKey));
          if (sub && d.configured) {
            try {
              const pr = await fetch(`${base}/api/push/prefs?endpoint=${encodeURIComponent(sub.endpoint)}`);
              if (pr.ok) {
                const pd = await pr.json();
                if (pd?.prefs) setPrefs({ ...DEFAULT_PREFS, ...pd.prefs });
              }
            } catch {}
          }
        } else {
          setConfigured(false);
        }
      } catch {
        setConfigured(false);
      }
    })();
  }, []);

  async function syncPrefs(next: Prefs, sub: PushSubscription) {
    const base = getApiBase();
    const json = sub.toJSON() as any;
    await fetch(`${base}/api/push/subscribe`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: sub.endpoint, keys: json.keys, prefs: next }),
    });
  }

  async function enable() {
    setBusy(true); setMsg("");
    try {
      const base = getApiBase();
      const r = await fetch(`${base}/api/push/vapid-public-key`);
      const d = await r.json();
      if (!d?.configured || !d?.publicKey) { setMsg("الإشعارات غير مفعّلة على الخادم بعد."); setConfigured(false); return; }
      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm !== "granted") { setMsg("لم يتم منح إذن الإشعارات."); return; }
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(d.publicKey) });
      }
      await syncPrefs(prefs, sub);
      setEnabled(true);
      setMsg("تم تفعيل الإشعارات.");
    } catch (e) {
      setMsg("تعذّر تفعيل الإشعارات على هذا الجهاز.");
    } finally { setBusy(false); }
  }

  async function disable() {
    setBusy(true); setMsg("");
    try {
      const sub = await getSub();
      if (sub) {
        const base = getApiBase();
        await fetch(`${base}/api/push/unsubscribe`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
        await sub.unsubscribe();
      }
      setEnabled(false);
      setMsg("تم إيقاف الإشعارات.");
    } finally { setBusy(false); }
  }

  async function updatePrefs(patch: Partial<Prefs>) {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    const sub = await getSub();
    if (sub) { try { await syncPrefs(next, sub); } catch {} }
  }

  function toggleKind(kind: string) {
    const has = prefs.strike_kinds.includes(kind);
    const strike_kinds = has ? prefs.strike_kinds.filter((k) => k !== kind) : [...prefs.strike_kinds, kind];
    void updatePrefs({ strike_kinds });
  }

  const regions = [
    { id: "lebanon", label: "لبنان" },
    { id: "palestine", label: "فلسطين" },
    { id: "syria", label: "سوريا" },
    { id: "iraq", label: "العراق" },
    { id: "yemen", label: "اليمن" },
    { id: "iran", label: "إيران" },
  ];
  function toggleRegion(id: string) {
    const has = prefs.regions.includes(id);
    const next = has ? prefs.regions.filter((r) => r !== id) : [...prefs.regions, id];
    void updatePrefs({ regions: next });
  }

  return (
    <div className="mt-6 card p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand">الإشعارات</p>
          <h2 className="mt-1 text-lg font-extrabold text-ink">إشعارات فورية</h2>
          <p className="mt-1 text-sm text-ink-muted">تنبيه عند خبر عاجل أو غارة جديدة، مع خيارات تختارها أنت.</p>
        </div>
        <span className={`badge ${enabled ? "border-brand/40 text-brand-bright" : "border-edge text-ink-muted"}`}>{enabled ? "مفعّلة" : "غير مفعّلة"}</span>
      </div>

      {!supported ? (
        <p className="mt-4 text-sm text-ink-muted">هذا الجهاز/المتصفح لا يدعم إشعارات الويب.</p>
      ) : configured === false ? (
        <p className="mt-4 text-sm text-ink-muted">ميزة الإشعارات غير مفعّلة على الخادم حالياً (بحاجة لمفاتيح VAPID). سنفعّلها قريباً.</p>
      ) : (
        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap gap-2">
            {!enabled ? (
              <button onClick={enable} disabled={busy} className="btn-primary px-4 py-2 text-sm disabled:opacity-60">{busy ? "جارٍ التفعيل…" : "تفعيل الإشعارات"}</button>
            ) : (
              <button onClick={disable} disabled={busy} className="badge border-edge px-4 py-2 text-sm text-ink-muted hover:text-ink disabled:opacity-60">{busy ? "..." : "إيقاف الإشعارات"}</button>
            )}
            {permission === "denied" && <span className="text-xs text-red-400">إذن الإشعارات مرفوض من إعدادات المتصفح.</span>}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex items-center justify-between gap-3 border border-edge px-3 py-2">
              <span className="text-sm text-ink">عاجل</span>
              <input type="checkbox" checked={prefs.breaking} onChange={(e) => void updatePrefs({ breaking: e.target.checked })} />
            </label>
            <label className="flex items-center justify-between gap-3 border border-edge px-3 py-2">
              <span className="text-sm text-ink">غارات/استهدافات</span>
              <input type="checkbox" checked={prefs.strikes} onChange={(e) => void updatePrefs({ strikes: e.target.checked })} />
            </label>
          </div>

          <div>
            <p className="text-xs font-semibold text-ink-muted">مناطق العاجل (اتركها فارغة = كل المناطق)</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {regions.map((r) => {
                const on = prefs.regions.includes(r.id);
                return <button key={r.id} onClick={() => toggleRegion(r.id)} className={`badge ${on ? "border-brand/40 bg-brand/10 text-brand-bright" : "border-edge text-ink-muted"}`}>{r.label}</button>;
              })}
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold text-ink-muted">نوع الغارة (اتركها فارغة = كل الأنواع)</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {STRIKE_KINDS.map((k) => {
                const on = prefs.strike_kinds.includes(k.id);
                return <button key={k.id} onClick={() => toggleKind(k.id)} className={`badge ${on ? "border-brand/40 bg-brand/10 text-brand-bright" : "border-edge text-ink-muted"}`}>{k.label}</button>;
              })}
            </div>
          </div>

          {msg && <p className="text-xs text-ink-muted">{msg}</p>}
        </div>
      )}
    </div>
  );
}
