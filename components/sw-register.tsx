"use client";
import { useEffect } from "react";
// Abonnement immédiat à l'invite d'installation (beforeinstallprompt arrive tôt).
import "@/lib/pwa/install";

export function SwRegister() {
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);
  return null;
}
