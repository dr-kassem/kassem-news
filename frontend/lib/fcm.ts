"use client";

import { getApiBase } from "@/lib/api";

export type Mode = "instant" | "silent" | "off";
export type Prefs = {
  breaking: boolean;
  strikes: boolean;
  regions: string[];
  strike_kinds: string[];
  categories: Record<string, boolean>;
  modes: Record<string, Mode>;
};

export const FCM_TOKEN_KEY = "kassem_fcm_token";
export const FCM_ENABLED_KEY = "kassem_fcm_enabled";
export const PUSH_PREFS_KEY = "kassem_push_prefs";

export function isNativeApp(): boolean {
  return typeof window !== "undefined" && Boolean((window as any).Capacitor?.isNativePlatform?.());
}

export function loadLocalPrefs(): Prefs | null {
  try {
    const raw = localStorage.getItem(PUSH_PREFS_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveLocalPrefs(prefs: Prefs) {
  try {
    localStorage.setItem(PUSH_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* ignore */
  }
}

export function normalizePrefs(input: any): Prefs {
  return {
    breaking: input?.breaking ?? true,
    strikes: input?.strikes ?? true,
    regions: Array.isArray(input?.regions) ? input.regions : [],
    strike_kinds: Array.isArray(input?.strike_kinds) ? input.strike_kinds : [],
    categories: { ...(input?.categories || {}) },
    modes: { ...(input?.modes || {}) },
  };
}

export async function fcmConfigured(): Promise<boolean> {
  try {
    const r = await fetch(`${getApiBase()}/api/push/fcm/status`);
    if (!r.ok) return false;
    const d = await r.json();
    return Boolean(d?.configured);
  } catch {
    return false;
  }
}

export async function registerFcmToken(prefs?: Prefs | null): Promise<string | null> {
  if (!isNativeApp()) return null;
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    let status = await PushNotifications.checkPermissions();
    if (status.receive !== "granted") {
      status = await PushNotifications.requestPermissions();
    }
    if (status.receive !== "granted") return null;

    const token = await new Promise<string>((resolve, reject) => {
      let done = false;
      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          reject(new Error("fcm-token-timeout"));
        }
      }, 12000);
      (async () => {
        try {
          await PushNotifications.addListener("registration", (t: { value: string }) => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            resolve(t.value);
          });
          await PushNotifications.addListener("registrationError", (err: { error: string }) => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            reject(new Error(err.error || "fcm-registration-error"));
          });
          await PushNotifications.register();
        } catch (e) {
          if (!done) {
            done = true;
            clearTimeout(timer);
            reject(e);
          }
        }
      })();
    });

    if (!token) return null;
    localStorage.setItem(FCM_TOKEN_KEY, token);
    localStorage.setItem(FCM_ENABLED_KEY, "1");

    const toSend = prefs || loadLocalPrefs();
    if (!/^[A-Za-z0-9:_-]{20,1000}$/.test(token)) return null;
    const r = await fetch(`${getApiBase()}/api/push/fcm/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, prefs: toSend || {} }),
    });
    if (r.ok) {
      const d = await r.json();
      if (d?.prefs) saveLocalPrefs(normalizePrefs(d.prefs));
    }
    return token;
  } catch (e) {
    console.warn("fcm register failed", e);
    return null;
  }
}

export async function fetchFcmPrefs(token: string): Promise<any | null> {
  if (!isNativeApp() || !/^[A-Za-z0-9:_-]{20,1000}$/.test(token)) return null;
  try {
    const r = await fetch(`${getApiBase()}/api/push/fcm/prefs/get`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

export async function getStoredFcmToken(): Promise<string | null> {
  if (!isNativeApp()) return null;
  try {
    const existing = localStorage.getItem(FCM_TOKEN_KEY);
    if (existing) return existing;
  } catch {
    /* ignore */
  }
  return registerFcmToken();
}

export async function syncFcmPrefs(prefs: Prefs): Promise<boolean> {
  saveLocalPrefs(prefs);
  if (!isNativeApp()) return false;
  const token = await getStoredFcmToken();
  if (!token) return false;
  try {
    const r = await fetch(`${getApiBase()}/api/push/fcm/prefs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, prefs }),
    });
    return r.ok;
  } catch {
    return false;
  }
}

export async function disableFcmToken(): Promise<void> {
  try {
    localStorage.setItem(FCM_ENABLED_KEY, "0");
    const token = localStorage.getItem(FCM_TOKEN_KEY);
    if (token) {
      await fetch(`${getApiBase()}/api/push/fcm/unregister`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      }).catch(() => {});
    }
  } catch {
    /* ignore */
  }
}

export function notificationPath(raw: string | undefined | null): string | null {
  if (!raw) return null;
  let path = String(raw).trim();
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) {
    try {
      const u = new URL(path);
      path = u.pathname + u.search;
    } catch {
      return null;
    }
  }
  if (!path.startsWith("/")) path = "/" + path;
  // Static mobile export uses trailing slashes for route folders.
  path = path.replace(/^\/([^/?#]+)(?=\?|$)/, "/$1/");
  return path;
}

export function openNotificationUrl(raw: string | undefined | null) {
  const path = notificationPath(raw);
  if (!path) return;
  try {
    window.location.assign(path);
  } catch {
    window.location.href = path;
  }
}

export async function consumePendingNativeUrl(): Promise<string | null> {
  if (!isNativeApp()) return null;
  try {
    const plugin = (window as any).Capacitor?.Plugins?.KassemFcm;
    if (plugin?.getPendingUrl) {
      const res = await plugin.getPendingUrl();
      if (res?.url) return String(res.url);
    }
  } catch {
    /* ignore */
  }
  return null;
}
