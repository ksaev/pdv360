"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Les réponses de l'associé apparaissent sans recharger : au retour sur l'écran, puis toutes les 30 s. */
export function LiveRefresh() {
  const router = useRouter();
  useEffect(() => {
    const tick = () => document.visibilityState === "visible" && navigator.onLine && router.refresh();
    const t = setInterval(tick, 30_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [router]);
  return null;
}
