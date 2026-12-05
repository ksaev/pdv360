"use client";
import { CheckCircle2 } from "lucide-react";
import { useInstallState } from "@/lib/pwa/install";

export function InstalledNotice() {
  if (useInstallState() !== "installed") return null;
  return (
    <p className="flex items-center justify-center gap-2 rounded-xl bg-success-soft px-4 py-3 text-sm font-semibold text-success">
      <CheckCircle2 className="size-5" /> PDV 360 est déjà installé et ouvert en mode application.
    </p>
  );
}
