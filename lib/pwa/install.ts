"use client";
// Installation de la PWA : capture de l'invite native (Chrome, Edge, Samsung Internet…),
// détection du mode installé et de la plateforme. L'événement `beforeinstallprompt`
// arrive tôt : ce module s'abonne dès son import (depuis le layout racine).
import { useSyncExternalStore } from "react";

type InstallPromptEvent = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
export type Platform = "ios" | "android" | "desktop" | "other";

let deferred: InstallPromptEvent | null = null;
let installedNow = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // on affiche notre propre bouton
    deferred = e as InstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    installedNow = true;
    emit();
  });
  window.matchMedia?.("(display-mode: standalone)").addEventListener?.("change", emit);
}

function standalone() {
  return (
    installedNow ||
    window.matchMedia?.("(display-mode: standalone)").matches ||
    window.matchMedia?.("(display-mode: window-controls-overlay)").matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export function detectPlatform(ua = typeof navigator !== "undefined" ? navigator.userAgent : ""): Platform {
  const iPadOS = typeof navigator !== "undefined" && navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  if (/iPhone|iPad|iPod/i.test(ua) || iPadOS) return "ios";
  if (/Android/i.test(ua)) return "android";
  if (/Windows|Macintosh|Linux|CrOS/i.test(ua)) return "desktop";
  return "other";
}

/** "installed" | "prompt" (invite native disponible) | "ios" (instructions Safari) | "manual" | "ssr" */
export type InstallState = "installed" | "prompt" | "ios" | "manual" | "ssr";

function snapshot(): InstallState {
  if (standalone()) return "installed";
  if (deferred) return "prompt";
  if (detectPlatform() === "ios") return "ios";
  return "manual";
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useInstallState(): InstallState {
  return useSyncExternalStore(subscribe, snapshot, () => "ssr");
}

/** Ouvre l'invite native. Renvoie true si l'utilisateur a accepté. */
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const e = deferred;
  deferred = null; // une invite ne peut servir qu'une fois
  await e.prompt();
  const { outcome } = await e.userChoice;
  emit();
  return outcome === "accepted";
}

// Bandeau masqué par l'utilisateur (par appareil)
const DISMISS_KEY = "pdv360:install-dismissed";
export function useInstallDismissed() {
  return useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(DISMISS_KEY) === "1",
    () => true,
  );
}
export function dismissInstall() {
  localStorage.setItem(DISMISS_KEY, "1");
  emit();
}
