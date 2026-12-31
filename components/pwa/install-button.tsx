"use client";
import Link from "next/link";
import { useState } from "react";
import { Download, Share, SquarePlus, X } from "lucide-react";
import { toast } from "sonner";
import { dismissInstall, promptInstall, useInstallDismissed, useInstallState } from "@/lib/pwa/install";
import { cn } from "@/lib/utils";

/** Étapes Safari (iPhone / iPad) : Apple ne propose pas d'invite d'installation automatique. */
export function IosSteps({ className }: { className?: string }) {
  return (
    <ol className={cn("space-y-2 text-sm", className)}>
      <li className="flex items-start gap-2">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-white">1</span>
        <span>
          Ouvrez cette page dans <strong>Safari</strong>, puis touchez <Share className="inline size-4 align-text-bottom" aria-label="Partager" /> <strong>Partager</strong>.
        </span>
      </li>
      <li className="flex items-start gap-2">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-white">2</span>
        <span>
          Choisissez <SquarePlus className="inline size-4 align-text-bottom" aria-hidden /> <strong>Sur l&apos;écran d&apos;accueil</strong>.
        </span>
      </li>
      <li className="flex items-start gap-2">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-white">3</span>
        <span>
          Touchez <strong>Ajouter</strong> : PDV 360 apparaît avec son icône et s&apos;ouvre en plein écran.
        </span>
      </li>
    </ol>
  );
}

/**
 * Bouton « Installer l'application ».
 * - Invite native disponible → l'ouvre.
 * - iPhone / iPad → affiche les étapes Safari.
 * - Sinon → renvoie vers la page /installer (instructions par navigateur).
 * - Déjà installée → rien.
 */
export function InstallButton({
  className,
  tone = "dark",
  label = "Installer l'application",
  hideManual = false,
}: {
  className?: string;
  tone?: "dark" | "light" | "plain";
  label?: string;
  /** Sur la page /installer elle-même : pas de lien vers soi-même quand aucune invite n'est disponible. */
  hideManual?: boolean;
}) {
  const state = useInstallState();
  const [ios, setIos] = useState(false);
  if (state === "installed" || state === "ssr") return null;
  const base =
    tone === "dark"
      ? "text-white/85 hover:bg-white/8 hover:text-white"
      : tone === "plain"
        ? "min-h-11 rounded-lg text-foreground hover:bg-muted"
        : "bg-primary text-white hover:bg-primary/90 shadow-sm";

  if (state === "manual")
    return hideManual ? null : (
      <Link href="/installer" className={cn("flex min-h-10 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium", base, className)}>
        <Download className="size-[18px]" /> {label}
      </Link>
    );

  return (
    <div className={cn("w-full", className)}>
      <button
        type="button"
        onClick={async () => {
          if (state === "ios") return setIos((v) => !v);
          const ok = await promptInstall();
          if (ok) toast.success("PDV 360 est installé sur cet appareil");
        }}
        className={cn("flex min-h-10 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium", base)}
      >
        <Download className="size-[18px]" /> {label}
      </button>
      {ios && <IosSteps className={cn("mt-2 rounded-xl p-3", tone === "dark" ? "bg-white/8 text-white" : "bg-muted")} />}
    </div>
  );
}

/** Bandeau discret (mobile) proposant l'installation ; masquable définitivement sur l'appareil. */
export function InstallBanner() {
  const state = useInstallState();
  const dismissed = useInstallDismissed();
  const [ios, setIos] = useState(false);
  if (dismissed || state === "installed" || state === "ssr" || state === "manual") return null;
  return (
    <div className="mb-4 rounded-2xl bg-navy p-3 text-white shadow-sm md:hidden">
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/icons/icon-192.png" alt="" className="size-10 rounded-xl" />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold">Installer PDV 360</div>
          <div className="text-xs text-white/70">Accès direct depuis l&apos;écran d&apos;accueil, plein écran, utilisable hors connexion.</div>
        </div>
        <button
          type="button"
          className="h-9 shrink-0 rounded-lg bg-primary px-3 text-sm font-semibold"
          onClick={async () => {
            if (state === "ios") return setIos((v) => !v);
            if (await promptInstall()) toast.success("PDV 360 est installé sur cet appareil");
          }}
        >
          Installer
        </button>
        <button type="button" aria-label="Masquer" onClick={dismissInstall} className="grid size-8 shrink-0 place-items-center rounded-lg text-white/60 hover:bg-white/10">
          <X className="size-4" />
        </button>
      </div>
      {ios && <IosSteps className="mt-3 rounded-xl bg-white/8 p-3" />}
    </div>
  );
}
