"use client";

import { useEffect } from "react";
import { getApiBase } from "@/lib/api";
import {
  consumePendingNativeUrl,
  FCM_ENABLED_KEY,
  FCM_TOKEN_KEY,
  isNativeApp,
  normalizePrefs,
  openNotificationUrl,
  registerFcmToken,
  saveLocalPrefs,
} from "@/lib/fcm";

/** Native Android FCM bootstrap: token registration + notification tap routing. */
export default function NativeFcm() {
  useEffect(() => {
    if (!isNativeApp()) return;
    let cancelled = false;
    const cleanups: Array<() => void> = [];

    async function boot() {
      const pending = await consumePendingNativeUrl();
      if (pending && !cancelled) openNotificationUrl(pending);

      const onOpen = (ev: Event) => {
        const detail = (ev as CustomEvent).detail;
        openNotificationUrl(typeof detail === "string" ? detail : detail?.url);
      };
      window.addEventListener("kassemNotificationOpen", onOpen);
      cleanups.push(() => window.removeEventListener("kassemNotificationOpen", onOpen));

      try {
        const { PushNotifications } = await import("@capacitor/push-notifications");
        const action = await PushNotifications.addListener(
          "pushNotificationActionPerformed",
          (notification: any) => {
            const data = notification?.notification?.data || {};
            openNotificationUrl(data.url || data.link || notification?.notification?.link);
          }
        );
        cleanups.push(() => void action.remove());

        const reg = await PushNotifications.addListener("registration", async (t: { value: string }) => {
          if (!t?.value || cancelled) return;
          localStorage.setItem(FCM_TOKEN_KEY, t.value);
          try {
            await fetch(`${getApiBase()}/api/push/fcm/register`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ token: t.value }),
            });
          } catch {
            /* ignore */
          }
        });
        cleanups.push(() => void reg.remove());
      } catch (e) {
        console.warn("fcm listeners failed", e);
      }

      let enabled = true;
      try {
        enabled = localStorage.getItem(FCM_ENABLED_KEY) !== "0";
      } catch {
        /* ignore */
      }
      if (!enabled) return;

      const token = await registerFcmToken();
      if (!token || cancelled) return;
      try {
        const r = await fetch(`${getApiBase()}/api/push/fcm/prefs?token=${encodeURIComponent(token)}`);
        if (r.ok) {
          const d = await r.json();
          if (d?.prefs) saveLocalPrefs(normalizePrefs(d.prefs));
        }
      } catch {
        /* ignore */
      }
    }

    void boot();
    return () => {
      cancelled = true;
      cleanups.forEach((fn) => fn());
    };
  }, []);

  return null;
}
